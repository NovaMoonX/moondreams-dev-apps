package dev.moondreams.waybi.tracking.android

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/**
 * Sends recorded arrivals and departures that are still waiting (`GeofenceController`), as an urgent background job
 * that needs a connection: it runs straight away when the phone is online and the moment it comes back online when
 * not, even after Waybi's process has ended, so an alert isn't left waiting for the next location fix (owner, Dec 22,
 * on late alerts). A write that doesn't go through is tried again with backoff from 30 seconds.
 */
class VisitSendWorker(context: Context, params: WorkerParameters) : Worker(context, params) {

    override fun doWork(): Result {
        TrackingController.init(applicationContext)
        TrackingController.counters.add("visits.job")
        return if (GeofenceController.sendWaitingAndWait(applicationContext)) Result.success() else Result.retry()
    }

    // Before Android 12 an expedited job runs as a short foreground service, which needs a notification. Android 12
    // and later run it as an expedited job with none, so no foreground service type is needed.
    override fun getForegroundInfo(): ForegroundInfo = ForegroundInfo(NOTIFICATION_ID, notification(applicationContext))

    companion object {
        private const val WORK = "waybi-visits"
        private const val CHANNEL = "waybi-tracking"
        private const val NOTIFICATION_ID = 4121

        /** Asks for a send; a job already waiting or running is followed by this one, so nothing recorded is missed. */
        fun enqueue(context: Context) {
            val request = OneTimeWorkRequestBuilder<VisitSendWorker>()
                .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(WORK, ExistingWorkPolicy.APPEND_OR_REPLACE, request)
        }

        private fun notification(context: Context): Notification {
            val manager = context.getSystemService(NotificationManager::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL) == null) {
                manager.createNotificationChannel(NotificationChannel(CHANNEL, "Sharing your location", NotificationManager.IMPORTANCE_LOW))
            }
            return NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.waybi_tracking_notification)
                .setContentTitle("Waybi is sending an arrival or departure")
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .build()
        }
    }
}
