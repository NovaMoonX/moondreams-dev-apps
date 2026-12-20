package dev.moondreams.waybi.tracking.android

import android.content.Context
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.google.android.gms.tasks.Tasks
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.database.ServerValue
import dev.moondreams.waybi.tracking.Event
import dev.moondreams.waybi.tracking.SyncUrgency
import java.util.concurrent.TimeUnit

/**
 * Uploads kept points in batches (#1594, doc v0.4 §9). Each batch is one multi-path update:
 * the points under `waybi/points/{uid}/{measured time}`, so a retried batch overwrites rather than
 * duplicates, and the newest of them as `waybi/live/{uid}`. WorkManager waits for a network,
 * retries with backoff and survives the process dying. The phone's copy is marked uploaded only
 * after the database accepted the batch.
 */
class SyncWorker(context: Context, params: WorkerParameters) : Worker(context, params) {

    override fun doWork(): Result {
        TrackingController.init(applicationContext)
        val counters = TrackingController.counters
        Scheduler.ran()
        val uid = FirebaseAuth.getInstance().currentUser?.uid
        if (uid == null) {
            // Nobody signed in: the points wait on the phone, and the next ask tries again.
            counters.add("sync.signedOut")
            return Result.success()
        }
        val batch = TrackingController.waitingPoints(BATCH)
        if (batch.isEmpty()) return Result.success()
        val updates = HashMap<String, Any>()
        for ((at, row) in batch) updates["waybi/points/$uid/$at"] = row
        val (newestAt, newest) = batch.last()
        val state = TrackingController.state
        updates["waybi/live/$uid"] = newest.filterKeys { it != "reason" } + mapOf(
            "atMs" to newestAt,
            "mode" to state.mode.name,
            "freshness" to state.freshness.name,
            "updatedAt" to ServerValue.TIMESTAMP,
        )
        return try {
            Tasks.await(FirebaseDatabase.getInstance().reference.updateChildren(updates), 60, TimeUnit.SECONDS)
            TrackingController.uploaded(batch.map { it.first })
            counters.add("sync.batches")
            counters.add("sync.points", batch.size.toLong())
            // A full batch means more are waiting: carry on straight away.
            if (batch.size == BATCH) Scheduler.request(applicationContext, SyncUrgency.NOW)
            Result.success()
        } catch (e: Exception) {
            Log.w(TAG, "upload failed", e)
            counters.add("sync.failed")
            Result.retry()
        }
    }

    /** Turns the core's upload asks into one pending upload, moved earlier when a more urgent ask comes. */
    object Scheduler {
        private const val WORK = "waybi-sync"

        @Volatile
        private var pendingAtMs: Long? = null

        fun request(context: Context, urgency: SyncUrgency) {
            val delayMs = when (urgency) {
                SyncUrgency.NOW -> 0L
                SyncUrgency.SOON -> 30_000L
                SyncUrgency.BATCHED -> 300_000L
            }
            val at = System.currentTimeMillis() + delayMs
            val pending = pendingAtMs
            // An upload already set for earlier covers this ask.
            if (pending != null && pending <= at) return
            pendingAtMs = at
            val request = OneTimeWorkRequestBuilder<SyncWorker>()
                .setInitialDelay(delayMs, TimeUnit.MILLISECONDS)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(WORK, ExistingWorkPolicy.REPLACE, request)
        }

        fun ran() {
            pendingAtMs = null
        }
    }

    private companion object {
        const val TAG = "WaybiTracking"
        const val BATCH = 500
    }
}
