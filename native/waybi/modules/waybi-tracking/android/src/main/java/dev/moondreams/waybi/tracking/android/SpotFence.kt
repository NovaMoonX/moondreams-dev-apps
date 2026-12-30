package dev.moondreams.waybi.tracking.android

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingEvent
import com.google.android.gms.location.GeofencingRequest
import com.google.android.gms.location.LocationServices
import dev.moondreams.waybi.tracking.SpotFencePolicy

/**
 * A geofence around the person's last spot, put up when the 15-minute check (TrackingWatchdog) finds the tracking
 * service missing (#2051, Dec 29). Android doesn't let an app start its location service from the background, so after
 * power saving or a restart Waybi may track without it and get a fix only a few times an hour, or none (#2022's run: none
 * in 26 minutes). A geofence event is one of the few things that may start it (Android's "Restrictions on starting a
 * foreground service from the background"), and the fence is asked to fire at once on being put up, inside or outside, so
 * a person sitting still gets the event too, and so does one who left while the mode was on.
 *
 * Only on the phone: nothing is saved or sent. Never while the person isn't sharing (Hidden, a break everywhere, only
 * watching: the sharing window the app hands PowerSaveNotice), never while tracking is stopped, and removed on Stop and
 * sign-out. When it may go up is SpotFencePolicy's: never while power saving is on (a try then would only be spent), at
 * most once in 45 minutes and three times, then every 6 hours, starting fresh once the mode has gone off or the service
 * runs again. One geofence, beside the places
 * (GeofenceController leaves room for it).
 */
object SpotFence {
    private const val PREFS = "waybi_spot_fence"
    private const val LAST_AT = "lastAt"
    private const val TRIES = "tries"
    private const val SAW_POWER_SAVE = "sawPowerSave"
    private const val ID = "waybi.spot"
    const val RADIUS_M = 150f

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** The 15-minute check found the service missing while tracking: put the fence up, if SpotFencePolicy says now. */
    fun putIfDue(context: Context, lat: Double, lon: Double, sharing: Boolean, powerSave: Boolean, nowMs: Long): String? {
        val p = prefs(context)
        val before = SpotFencePolicy.Tries(p.getInt(TRIES, 0), p.getLong(LAST_AT, -1L).takeIf { it >= 0 }, p.getBoolean(SAW_POWER_SAVE, false))
        val d = SpotFencePolicy.decide(before, nowMs, sharing, powerSave)
        p.edit().putInt(TRIES, d.tries.count).putLong(LAST_AT, d.tries.lastAtMs ?: -1L).putBoolean(SAW_POWER_SAVE, d.tries.sawPowerSave).apply()
        if (d.why != null) return d.why
        val fence = Geofence.Builder()
            .setRequestId(ID)
            .setCircularRegion(lat, lon, RADIUS_M)
            .setTransitionTypes(Geofence.GEOFENCE_TRANSITION_ENTER or Geofence.GEOFENCE_TRANSITION_EXIT)
            .setExpirationDuration(Geofence.NEVER_EXPIRE)
            .build()
        // Fires at once on being put up, inside (enter) or outside (exit): the event is what may start the service.
        val request = GeofencingRequest.Builder()
            .setInitialTrigger(GeofencingRequest.INITIAL_TRIGGER_ENTER or GeofencingRequest.INITIAL_TRIGGER_EXIT)
            .addGeofence(fence)
            .build()
        return try {
            val client = LocationServices.getGeofencingClient(context)
            client.removeGeofences(SpotFenceReceiver.pendingIntent(context))
            client.addGeofences(request, SpotFenceReceiver.pendingIntent(context))
                .addOnSuccessListener {
                    TrackingController.counters.add("spotFence.put")
                    TrackingController.timeline("spot fence up")
                }
                .addOnFailureListener { TrackingController.counters.add("errors.spotFence") }
            null
        } catch (e: SecurityException) {
            "noPermission"
        }
    }

    /** The service runs again: the fence has done its job, and the count starts again. */
    fun serviceBack(context: Context) {
        val p = prefs(context)
        if (!p.contains(TRIES)) return
        p.edit().clear().apply()
        remove(context)
        TrackingController.timeline("spot fence removed: the service is back")
    }

    /** Tracking stopped or the person signed out. */
    fun remove(context: Context) {
        runCatching { LocationServices.getGeofencingClient(context).removeGeofences(SpotFenceReceiver.pendingIntent(context)) }
        prefs(context).edit().clear().apply()
    }
}

/** The spot fence's event: a chance Android gives to start the tracking service from the background. */
class SpotFenceReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        TrackingController.init(context)
        val event = GeofencingEvent.fromIntent(intent)
        if (event == null || event.hasError()) {
            TrackingController.counters.add("errors.spotFenceEvent")
            return
        }
        val entered = event.geofenceTransition == Geofence.GEOFENCE_TRANSITION_ENTER
        TrackingController.counters.add(if (entered) "spotFence.enter" else "spotFence.exit")
        TrackingController.timeline(if (entered) "spot fence event: enter" else "spot fence event: exit")
        TrackingController.resumeFromSpotFence(context)
    }

    companion object {
        fun pendingIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(
            context, 12, Intent(context, SpotFenceReceiver::class.java),
            // Mutable: Play services adds the event to the intent.
            PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }
}
