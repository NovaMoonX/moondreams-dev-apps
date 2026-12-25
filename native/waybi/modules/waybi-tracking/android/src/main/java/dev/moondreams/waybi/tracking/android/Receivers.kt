package dev.moondreams.waybi.tracking.android

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.google.android.gms.location.ActivityRecognitionResult
import com.google.android.gms.location.DetectedActivity
import com.google.android.gms.location.LocationResult
import dev.moondreams.waybi.tracking.Activity
import dev.moondreams.waybi.tracking.Event

/** The wake the core asked for. */
class WakeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        TrackingController.init(context)
        TrackingController.counters.add("wakes")
        TrackingController.send(Event.Tick(TrackingController.now()))
        // With the service gone, tracking goes on through the fallback until a start is allowed again.
        TrackingController.checkService()
    }
}

/** Locations Android sends while the foreground service is gone (the fallback request). */
class LocationReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val result = LocationResult.extractResult(intent) ?: return
        TrackingController.init(context)
        TrackingController.fallbackFixes(result.locations)
    }

    companion object {
        fun pendingIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(
            context, 2, Intent(context, LocationReceiver::class.java),
            // Mutable: Play services adds the locations to the intent.
            PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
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
        if (best.confidence >= 75) GeofenceController.moving(context, TrackingController.now(), activity)
        TrackingController.checkService()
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
