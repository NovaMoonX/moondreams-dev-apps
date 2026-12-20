package dev.moondreams.waybi.tracking.android

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.google.android.gms.location.ActivityRecognitionResult
import com.google.android.gms.location.DetectedActivity
import dev.moondreams.waybi.tracking.Activity
import dev.moondreams.waybi.tracking.Event

/** The wake the core asked for. */
class WakeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        TrackingController.init(context)
        TrackingController.counters.add("wakes")
        // An inexact alarm can't start a foreground service; if the service died, the gap is counted
        // (errors.serviceMissing) and the next app open, restart or update resumes it.
        TrackingController.send(Event.Tick(TrackingController.now()))
    }
}

/** The activity sensor's latest guess, normalized for the core. */
class ActivityReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (!ActivityRecognitionResult.hasResult(intent)) return
        val result = ActivityRecognitionResult.extractResult(intent) ?: return
        val best = result.mostProbableActivity
        val activity = when (best.type) {
            DetectedActivity.STILL -> Activity.STILL
            DetectedActivity.ON_FOOT, DetectedActivity.WALKING, DetectedActivity.RUNNING -> Activity.WALKING
            DetectedActivity.ON_BICYCLE -> Activity.CYCLING
            DetectedActivity.IN_VEHICLE -> Activity.DRIVING
            else -> Activity.UNKNOWN
        }
        TrackingController.init(context)
        TrackingController.counters.add("activity.updates")
        TrackingController.send(Event.ActivityChange(TrackingController.now(), activity, best.confidence))
    }

    companion object {
        fun pendingIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(
            context, 1, Intent(context, ActivityReceiver::class.java),
            // Mutable: Play services adds the result to the intent.
            PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }
}

/** After a restart or an app update, tracking carries on if it was on. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        TrackingController.init(context)
        TrackingController.counters.add("resumes.${if (intent.action == Intent.ACTION_BOOT_COMPLETED) "boot" else "update"}")
        TrackingController.resumeIfTracking(context)
    }
}
