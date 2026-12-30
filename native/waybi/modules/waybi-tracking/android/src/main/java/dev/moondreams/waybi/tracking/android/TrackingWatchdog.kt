package dev.moondreams.waybi.tracking.android

import android.content.Context
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/**
 * Every 15 minutes while tracking is on (the shortest WorkManager allows), checks that it still runs and picks it up
 * if not, with Waybi closed (Dec 24: power saving ended tracking on a phone, and nothing brought it back for 17 hours,
 * until the app was opened). Android may still refuse to start the service from here; then the background location
 * request goes on in its place (TrackingController.keepGoingWithoutService), which background location allows. After
 * a long gap with no spot it also asks for a fresh one at once (Event.Resume). WorkManager holds the check back while
 * power saving or Doze is on and runs it soon after either ends; a force stop cancels it, as it does everything.
 */
class TrackingWatchdog(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        TrackingController.init(applicationContext)
        TrackingController.counters.add("watchdog.runs")
        val missing = !TrackingController.isServiceRunning()
        if (missing) TrackingController.counters.add("watchdog.serviceMissing")
        TrackingController.timeline(if (missing) "15-minute check: service missing" else "15-minute check: service running")
        TrackingController.resumeIfTracking(applicationContext)
        // Android often refuses the start from here; a geofence event may start it instead (SpotFence, #2051).
        if (missing) TrackingController.spotFenceCheck(applicationContext)
        return Result.success()
    }

    companion object {
        private const val WORK = "waybi-tracking-watchdog"

        /** Tracking is on: keep the check scheduled (an existing one is kept, so its clock isn't reset). */
        fun keep(context: Context) {
            val request = PeriodicWorkRequestBuilder<TrackingWatchdog>(15, TimeUnit.MINUTES).build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, request)
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(WORK)
        }
    }
}
