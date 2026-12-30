package dev.moondreams.waybi.tracking.android

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.PowerManager
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import dev.moondreams.waybi.tracking.Profile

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
    private val main = Handler(Looper.getMainLooper())
    /** When each recent fix was measured (elapsed realtime, ms). Locked: stopUpdates clears it from the tracking thread. */
    private val recentFixes = ArrayDeque<Long>()

    private val activeCallback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) = result.locations.forEach {
            if (isNewFix(it, withinMs = 0)) TrackingController.sample(it, passive = false) else TrackingController.counters.add("samples.repeated")
        }
    }
    private val passiveCallback = object : LocationCallback() {
        // The passive request also hears the app's own fixes, sometimes before the app's own request does: waiting a
        // moment lets the own copy arrive first, so a copy is never taken for a free extra and the own one turned away.
        override fun onLocationResult(result: LocationResult) = result.locations.forEach { l ->
            main.postDelayed({
                when {
                    !isNewFix(l, withinMs = 1_000) -> TrackingController.counters.add("samples.passiveOwn")
                    // A newer fix already went in while this one waited: the core would only turn it away as out of order.
                    isOlderThanNewest(l) -> TrackingController.counters.add("samples.passiveLate")
                    else -> TrackingController.sample(l, passive = true)
                }
            }, PASSIVE_DELAY_MS)
        }
    }

    private fun isNewFix(l: Location, withinMs: Long): Boolean {
        val at = l.elapsedRealtimeNanos / 1_000_000
        synchronized(recentFixes) {
            if (recentFixes.any { kotlin.math.abs(it - at) <= withinMs }) return false
            recentFixes.addLast(at)
            if (recentFixes.size > RECENT_FIXES) recentFixes.removeFirst()
        }
        return true
    }

    private fun isOlderThanNewest(l: Location): Boolean = synchronized(recentFixes) {
        val at = l.elapsedRealtimeNanos / 1_000_000
        recentFixes.any { it > at }
    }

    override fun onCreate() {
        super.onCreate()
        TrackingController.init(this)
        fused = LocationServices.getFusedLocationProviderClient(this)
        // Sent only to receivers registered while the app runs, so the service listens while it is up.
        ContextCompat.registerReceiver(this, powerSave, IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED)
        ContextCompat.registerReceiver(this, locationSwitch, IntentFilter(LocationManager.PROVIDERS_CHANGED_ACTION), ContextCompat.RECEIVER_NOT_EXPORTED)
    }

    /** Location switched off or back on in the phone's settings while Waybi runs (Dec 29: told right away, with sound). */
    private val locationSwitch = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val manager = context.getSystemService(LocationManager::class.java) ?: return
            if (LocationManagerCompat.isLocationEnabled(manager)) {
                PowerSaveNotice.locationBack(context)
            } else {
                val skipped = PowerSaveNotice.postLocationOff(context)
                TrackingController.counters.add(if (skipped == null) "locationOff.notified" else "locationOff.skipped.$skipped")
            }
        }
    }

    private val powerSave = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            TrackingController.powerSaveChanged(TrackingController.powerSave())
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        } catch (e: Exception) {
            // Android refuses a location service without location permission, or one started from the background
            // (a restart after the system ended the app is one). The why is counted for the test screen.
            Log.w(TAG, "could not start in the foreground", e)
            TrackingController.counters.add("errors.foregroundStart")
            TrackingController.counters.add("foregroundStart.refused.${e.javaClass.simpleName}")
            if (intent == null) TrackingController.counters.add("foregroundStart.refused.afterSystemRestart")
            TrackingController.startFailed()
            stopSelf()
            return START_NOT_STICKY
        }
        TrackingController.attach(this)
        // Started again by the system after the process died (Android may not allow this on 12 and
        // later; then the next app open, restart or update resumes it): pick up the saved state.
        if (intent == null) {
            TrackingController.counters.add("resumes.system")
            TrackingController.restoreState()
        }
        return START_STICKY
    }

    override fun onDestroy() {
        TrackingController.counters.flush()
        runCatching { unregisterReceiver(powerSave) }
        runCatching { unregisterReceiver(locationSwitch) }
        main.removeCallbacksAndMessages(null)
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
            // By default a fix as old as the interval may be handed over (5 minutes at low power), which the core then
            // turns away as too old; a minute keeps the first fix after a change usable.
            .setMaxUpdateAgeMillis(minOf(intervalMs, MAX_FIX_AGE_MS))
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
                // At most one passive fix every 30 seconds, even while another app navigates at 1 Hz.
                val request = LocationRequest.Builder(Priority.PRIORITY_PASSIVE, PASSIVE_MIN_MS).setMinUpdateIntervalMillis(PASSIVE_MIN_MS).build()
                fused.requestLocationUpdates(request, passiveCallback, Looper.getMainLooper())
                passiveOn = true
            } catch (e: SecurityException) {
                TrackingController.counters.add("errors.permission")
            }
        }
        // Retried on every profile change, so Physical activity allowed later is picked up.
        if (!activityOn) {
            if (!activityAllowed()) {
                // Not allowed: the core works from locations alone.
                TrackingController.counters.add("activity.notAllowed")
            } else {
                activityOn = true
                try {
                    ActivityRecognition.getClient(this)
                        .requestActivityUpdates(ACTIVITY_INTERVAL_MS, ActivityReceiver.pendingIntent(this))
                        .addOnFailureListener {
                            activityOn = false
                            TrackingController.counters.add("errors.activity")
                        }
                } catch (e: SecurityException) {
                    activityOn = false
                    TrackingController.counters.add("errors.activity")
                }
            }
        }
    }

    private fun activityAllowed(): Boolean {
        val permission = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            Manifest.permission.ACTIVITY_RECOGNITION
        } else {
            "com.google.android.gms.permission.ACTIVITY_RECOGNITION"
        }
        return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED
    }

    private fun stopUpdates() {
        fused.removeLocationUpdates(activeCallback)
        fused.removeLocationUpdates(passiveCallback)
        runCatching { ActivityRecognition.getClient(this).removeActivityUpdates(ActivityReceiver.pendingIntent(this)) }
        active = null
        passiveOn = false
        activityOn = false
        synchronized(recentFixes) { recentFixes.clear() }
    }

    /**
     * One fix now, as power saving turns on (TrackingController.powerSaveChanged): it may close Waybi next, so the spot
     * the circles see is as new as the phone allows. Goes through the core like any fix (it keeps it or not), and what
     * waits goes up at once. Best effort: power saving may hold GPS back.
     */
    fun lastSpot() {
        main.post {
            try {
                fused.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, com.google.android.gms.tasks.CancellationTokenSource().token)
                    .addOnSuccessListener { l ->
                        if (l != null && isNewFix(l, withinMs = 0)) {
                            TrackingController.sample(l, passive = false)
                            TrackingController.counters.add("powerSave.lastSpot")
                        } else {
                            TrackingController.counters.add("powerSave.lastSpotNone")
                        }
                        SyncWorker.Scheduler.request(this, dev.moondreams.waybi.tracking.SyncUrgency.NOW)
                    }
                    .addOnFailureListener { TrackingController.counters.add("powerSave.lastSpotNone") }
            } catch (e: SecurityException) {
                TrackingController.counters.add("errors.permission")
            }
        }
    }

    /**
     * Back in the foreground if Android took that away while the service kept running (Dec 24, Nova's Mac: with power
     * saving and background limits, the service stayed alive without its notification, and nothing ever asked again,
     * so it only got background spots, even with Waybi open). Called when Waybi opens or a check runs; Android allows
     * it while Waybi is on screen. Runs on the main thread.
     */
    fun ensureForeground() {
        main.post {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && foregroundServiceType != 0) return@post
            try {
                ServiceCompat.startForeground(this, NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
                TrackingController.counters.add("service.foregroundAgain")
            } catch (e: Exception) {
                Log.w(TAG, "could not go back to the foreground", e)
                TrackingController.counters.add("foregroundAgain.refused.${e.javaClass.simpleName}")
            }
        }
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
            .setSmallIcon(R.drawable.waybi_tracking_notification)
            .setContentTitle("Waybi is keeping an eye out")
            // True also while the location isn't updating or can't be read, when the server's "Your location isn't
            // updating" may sit right under it (Dec 30): it never says the location is being shared right now.
            .setContentText("Shares your spot when your phone can find you")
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
        const val PASSIVE_MIN_MS = 30_000L
        const val PASSIVE_DELAY_MS = 1_500L
        const val RECENT_FIXES = 32
        const val MAX_FIX_AGE_MS = 60_000L
    }
}
