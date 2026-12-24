package dev.moondreams.waybi.tracking.android

import android.content.Context
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.Tasks
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.database.DatabaseException
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.database.ServerValue
import dev.moondreams.waybi.tracking.BatchUpload
import dev.moondreams.waybi.tracking.SyncUrgency
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/**
 * Uploads kept points in batches (#1594, doc v0.4 §9). Each batch is one multi-path update:
 * the points under `waybi/points/{uid}/{measured time}`, so a retried batch overwrites rather than
 * duplicates, and the newest as `waybi/live/{uid}` when it is newer than anything sent before.
 * Only the signed-in account's own points go up. WorkManager waits for a network and retries
 * with backoff; the phone's copy is marked uploaded only after the database accepted the batch.
 */
class SyncWorker(context: Context, params: WorkerParameters) : Worker(context, params) {

    override fun doWork(): Result {
        Scheduler.started()
        var outcome: Result = Result.success()
        try {
            outcome = upload()
            return outcome
        } catch (e: Exception) {
            Log.w(TAG, "upload failed", e)
            TrackingController.counters.add("sync.failed")
            outcome = Result.retry()
            return outcome
        } finally {
            Scheduler.finished(applicationContext, failed = outcome is Result.Retry)
        }
    }

    private fun upload(): Result {
        TrackingController.init(applicationContext)
        val counters = TrackingController.counters
        FirebaseSetup.ensure(applicationContext)
        val uid = FirebaseAuth.getInstance().currentUser?.uid
        if (uid == null) {
            // Nobody signed in: the points wait, and signing in asks for an upload.
            counters.add("sync.signedOut")
            return Result.success()
        }
        val step = upload.run(uid) { nextBatch(uid) }
        return when (step) {
            BatchUpload.Step.Nothing -> Result.success()
            is BatchUpload.Step.Landed -> {
                val batch = step.batch
                TrackingController.uploaded(batch)
                counters.add("sync.batches")
                counters.add("sync.points", batch.size.toLong())
                // More may be waiting: a full batch, or the points kept while an earlier batch was still queued.
                Scheduler.askAgainAfterRun(SyncUrgency.NOW)
                Result.success()
            }
            BatchUpload.Step.StillQueued -> {
                // Left queued in the SDK, never cancelled: cancelling would also drop the app's own writes, such as
                // a level change or a break (#1831). The next run waits on this same write instead of sending a copy.
                counters.add("sync.timedOut")
                Result.retry()
            }
            is BatchUpload.Step.Refused -> {
                // The rules refused the batch: trying again sends the same refusal. Counted, and left waiting.
                Log.w(TAG, "upload refused", step.cause)
                counters.add("sync.refused")
                Result.failure()
            }
        }
    }

    /** The oldest waiting points, as one multi-path update, and what to mark uploaded once it lands. */
    private fun nextBatch(uid: String): Pair<Map<String, Any>, List<Pair<Long, String>>>? {
        val batch = TrackingController.waitingPoints(uid, BATCH)
        if (batch.isEmpty()) return null
        val updates = HashMap<String, Any>()
        for ((at, row) in batch) updates["waybi/points/$uid/$at"] = row
        val (newestAt, newest) = batch.last()
        val sentBefore = TrackingController.newestUploadedAt(uid)
        // Catching up oldest first after days offline: the latest spot only ever moves forward.
        if (sentBefore == null || newestAt >= sentBefore) {
            val state = TrackingController.state
            // This write replaces the whole spot, so the reason the app put on it while stopped goes up with it.
            val stopped = TrackingController.stoppedReason()?.let { mapOf("stopped" to it) } ?: emptyMap()
            updates["waybi/live/$uid"] = newest.filterKeys { it != "reason" } + mapOf(
                "atMs" to newestAt,
                "mode" to state.mode.name,
                "freshness" to state.freshness.name,
                "updatedAt" to ServerValue.TIMESTAMP,
            ) + stopped
        }
        return updates to batch.map { (at, row) -> at to (row["reason"] as String) }
    }

    /**
     * Turns the core's upload asks into one upload at a time. A waiting upload moves earlier for a
     * more urgent ask; an ask while one runs is kept and asked again when it ends; while a failed
     * upload waits for its retry, asks wait with it, so backoff isn't reset by every new point.
     */
    object Scheduler {
        private const val WORK = "waybi-sync"

        private var pendingAtMs: Long? = null
        private var running = false
        private var retrying = false
        private var afterRun: SyncUrgency? = null

        @Synchronized
        fun request(context: Context, urgency: SyncUrgency) {
            if (running) {
                // Keep the most urgent ask (NOW over SOON over BATCHED).
                afterRun = listOfNotNull(afterRun, urgency).maxBy { it.ordinal }
                return
            }
            if (retrying) return
            val delayMs = delayOf(urgency)
            val at = System.currentTimeMillis() + delayMs
            val pending = pendingAtMs ?: waitingFromBefore(context)
            if (pending != null && pending <= at) return
            pendingAtMs = at
            WorkManager.getInstance(context).enqueueUniqueWork(WORK, ExistingWorkPolicy.REPLACE, build(delayMs))
        }

        @Synchronized
        fun askAgainAfterRun(urgency: SyncUrgency) {
            afterRun = urgency
        }

        @Synchronized
        fun started() {
            running = true
            pendingAtMs = null
        }

        @Synchronized
        fun finished(context: Context, failed: Boolean) {
            running = false
            retrying = failed
            val again = afterRun
            afterRun = null
            if (!failed && again != null) request(context, again)
        }

        /** After the process died this object forgot the waiting upload: ask WorkManager. */
        private fun waitingFromBefore(context: Context): Long? {
            val infos = runCatching { WorkManager.getInstance(context).getWorkInfosForUniqueWork(WORK).get(2, TimeUnit.SECONDS) }.getOrNull()
            val waiting = infos?.firstOrNull { it.state == WorkInfo.State.ENQUEUED } ?: return null
            // Its exact time isn't kept; treat it as due within the batching window, so only sooner asks move it.
            return waiting.nextScheduleTimeMillis.takeIf { it > 0 && it != Long.MAX_VALUE } ?: (System.currentTimeMillis() + delayOf(SyncUrgency.BATCHED))
        }

        private fun delayOf(urgency: SyncUrgency) = when (urgency) {
            SyncUrgency.NOW -> 0L
            SyncUrgency.SOON -> 30_000L
            SyncUrgency.BATCHED -> 300_000L
        }

        private fun build(delayMs: Long) = OneTimeWorkRequestBuilder<SyncWorker>()
            .setInitialDelay(delayMs, TimeUnit.MILLISECONDS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
    }

    private companion object {
        const val TAG = "WaybiTracking"
        const val BATCH = 500

        /** The process's one batch upload, so a batch that timed out is waited on by the next run, not sent again. */
        val upload = BatchUpload<Task<Void>, List<Pair<Long, String>>>(FirebaseTarget)
    }

    /** The database, seen through the core's upload rules (BatchUpload). */
    private object FirebaseTarget : BatchUpload.Target<Task<Void>> {
        override fun send(updates: Map<String, Any>): Task<Void> =
            FirebaseDatabase.getInstance().reference.updateChildren(updates)

        override fun await(handle: Task<Void>, timeoutMs: Long): BatchUpload.Outcome = try {
            Tasks.await(handle, timeoutMs, TimeUnit.MILLISECONDS)
            BatchUpload.Outcome.Landed
        } catch (e: TimeoutException) {
            BatchUpload.Outcome.TimedOut
        } catch (e: ExecutionException) {
            val cause = e.cause
            // A write that can't reach the server waits in the SDK rather than failing, so a failed task is a refusal.
            if (cause is DatabaseException || cause?.message?.contains("Permission denied", ignoreCase = true) == true) {
                BatchUpload.Outcome.Refused(cause ?: e)
            } else {
                throw e
            }
        }
    }
}
