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
import com.google.android.gms.tasks.Tasks
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.database.DatabaseException
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.database.ServerValue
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
        val batch = TrackingController.waitingPoints(uid, BATCH)
        if (batch.isEmpty()) return Result.success()
        val updates = HashMap<String, Any>()
        for ((at, row) in batch) updates["waybi/points/$uid/$at"] = row
        val (newestAt, newest) = batch.last()
        // How far off this phone's clock is, for day history (functions/src/apps/waybi/phoneClock.ts, #1842): the
        // phone's time now beside the server's, for the points this batch carries. Only this person can read it.
        updates["waybi/clock/$uid/$newestAt"] = mapOf(
            "fromMs" to batch.first().first,
            "sentAtMs" to System.currentTimeMillis(),
            "updatedAt" to ServerValue.TIMESTAMP,
        )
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
        val database = FirebaseDatabase.getInstance()
        try {
            Tasks.await(database.reference.updateChildren(updates), 60, TimeUnit.SECONDS)
        } catch (e: TimeoutException) {
            // The SDK would keep this write queued and send it later beside the retry's copy: drop it.
            database.purgeOutstandingWrites()
            counters.add("sync.timedOut")
            return Result.retry()
        } catch (e: ExecutionException) {
            val cause = e.cause
            // A write that can't reach the server waits in the SDK rather than failing, so a failed task is a refusal.
            if (cause is DatabaseException || cause?.message?.contains("Permission denied", ignoreCase = true) == true) {
                // The rules refused the batch: trying again sends the same refusal. Counted, and left waiting.
                Log.w(TAG, "upload refused", cause)
                counters.add("sync.refused")
                return Result.failure()
            }
            throw e
        }
        TrackingController.uploaded(batch.map { (at, row) -> at to (row["reason"] as String) })
        counters.add("sync.batches")
        counters.add("sync.points", batch.size.toLong())
        if (batch.size == BATCH) Scheduler.askAgainAfterRun(SyncUrgency.NOW)
        return Result.success()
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
    }
}
