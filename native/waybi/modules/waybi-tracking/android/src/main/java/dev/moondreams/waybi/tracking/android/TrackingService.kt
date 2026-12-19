package dev.moondreams.waybi.tracking.android

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.location.Location
import android.os.Build
import android.os.IBinder
import android.os.Looper
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import dev.moondreams.waybi.tracking.Event
import dev.moondreams.waybi.tracking.Point
import dev.moondreams.waybi.tracking.Profile
import dev.moondreams.waybi.tracking.Source

/**
 * Keeps tracking alive with the app closed. It asks the fused location provider for what the
 * core's profile wants, always listens passively for fixes other apps paid for (doc v0.4 §4.4),
 * and listens to the activity sensor when the person allowed it.
 */
class TrackingService : Service() {
    private lateinit var fused: FusedLocationProviderClient
    private var active: Pair<Profile, Long>? = null
    private var passiveOn = false
    private var activityOn = false

    private val activeCallback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) = result.locations.forEach { deliver(it, passive = false) }
    }
    private val passiveCallback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) = result.locations.forEach { deliver(it, passive = true) }
    }

    override fun onCreate() {
        super.onCreate()
        TrackingController.init(this)
        fused = LocationServices.getFusedLocationProviderClient(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        } catch (e: Exception) {
            // Android refuses a location service without location permission, or one started from the background.
            Log.w(TAG, "could not start in the foreground", e)
            TrackingController.counters.add("errors.foregroundStart")
            stopSelf()
            return START_NOT_STICKY
        }
        TrackingController.attach(this)
        // Started again by the system after the process died: pick up where the saved state was.
        if (intent == null) TrackingController.resumeIfTracking(this)
        return START_STICKY
    }

    override fun onDestroy() {
        stopUpdates()
        TrackingController.detach(this)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    /** Called on the controller's thread; the location client is thread safe. */
    fun applyProfile(profile: Profile, intervalMs: Long) {
        if (profile == Profile.OFF) {
            stopUpdates()
            return
        }
        startPassiveAndActivity()
        if (active == profile to intervalMs) return
        fused.removeLocationUpdates(activeCallback)
        active = profile to intervalMs
        if (profile == Profile.PASSIVE) return
        val priority = when (profile) {
            Profile.LOW_POWER -> Priority.PRIORITY_LOW_POWER
            Profile.BALANCED -> Priority.PRIORITY_BALANCED_POWER_ACCURACY
            else -> Priority.PRIORITY_HIGH_ACCURACY
        }
        val request = LocationRequest.Builder(priority, intervalMs)
            .setMinUpdateIntervalMillis(intervalMs / 2)
            .setWaitForAccurateLocation(false)
            .build()
        try {
            fused.requestLocationUpdates(request, activeCallback, Looper.getMainLooper())
        } catch (e: SecurityException) {
            Log.w(TAG, "location permission missing", e)
            TrackingController.counters.add("errors.permission")
        }
    }

    private fun startPassiveAndActivity() {
        if (!passiveOn) {
            try {
                val request = LocationRequest.Builder(Priority.PRIORITY_PASSIVE, 0).build()
                fused.requestLocationUpdates(request, passiveCallback, Looper.getMainLooper())
                passiveOn = true
            } catch (e: SecurityException) {
                TrackingController.counters.add("errors.permission")
            }
        }
        if (!activityOn) {
            try {
                ActivityRecognition.getClient(this).requestActivityUpdates(ACTIVITY_INTERVAL_MS, ActivityReceiver.pendingIntent(this))
                activityOn = true
            } catch (e: SecurityException) {
                // Physical activity not allowed: the core works from locations alone.
                TrackingController.counters.add("activity.notAllowed")
                activityOn = true
            }
        }
    }

    private fun stopUpdates() {
        fused.removeLocationUpdates(activeCallback)
        fused.removeLocationUpdates(passiveCallback)
        runCatching { ActivityRecognition.getClient(this).removeActivityUpdates(ActivityReceiver.pendingIntent(this)) }
        active = null
        passiveOn = false
        activityOn = false
    }

    private fun deliver(location: Location, passive: Boolean) {
        TrackingController.counters.add(if (passive) "samples.passive" else "samples.requested")
        val source = when {
            passive -> Source.PASSIVE
            location.provider == "gps" -> Source.GPS
            location.provider == "network" -> Source.NETWORK
            else -> Source.FUSED
        }
        val point = Point(
            atMs = location.time,
            lat = location.latitude,
            lon = location.longitude,
            accuracyM = if (location.hasAccuracy()) location.accuracy.toDouble() else 9_999.0,
            speedMps = if (location.hasSpeed()) location.speed.toDouble() else null,
            source = source,
        )
        TrackingController.send(Event.Sample(TrackingController.now(), point))
    }

    private fun notification(): Notification {
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL) == null) {
            manager.createNotificationChannel(NotificationChannel(CHANNEL, "Sharing your location", NotificationManager.IMPORTANCE_LOW))
        }
        val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
            PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE)
        }
        return NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(applicationInfo.icon)
            .setContentTitle("Waybi is keeping an eye out")
            .setContentText("Sharing your location with the people you picked")
            .setOngoing(true)
            .setContentIntent(open)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private companion object {
        const val TAG = "WaybiTracking"
        const val CHANNEL = "waybi-tracking"
        const val NOTIFICATION_ID = 4120
        const val ACTIVITY_INTERVAL_MS = 60_000L
    }
}
