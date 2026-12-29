package dev.moondreams.waybi.tracking.android

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingEvent
import com.google.android.gms.location.GeofencingRequest
import com.google.android.gms.location.LocationServices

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
 * sign-out. Put up at most once in 45 minutes and at most three times before the service is back, so a phone where it
 * doesn't help doesn't do it all day; the count starts again once the service runs. One geofence, beside the places
 * (GeofenceController leaves room for it).
 */
object SpotFence {
    private const val PREFS = "waybi_spot_fence"
    private const val LAST_AT = "lastAt"
    private const val TRIES = "tries"
    private const val ID = "waybi.spot"
    const val RADIUS_M = 150f
    const val EVERY_MS = 45 * 60_000L
    const val MAX_TRIES = 3

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** The 15-minute check found the service missing while tracking: put the fence up, if it may go up now. */
    fun putIfDue(context: Context, lat: Double, lon: Double, sharing: Boolean, nowMs: Long): String? {
        if (!sharing) return "notSharing"
        val p = prefs(context)
        if (p.getInt(TRIES, 0) >= MAX_TRIES) return "tooManyTries"
        if (nowMs - p.getLong(LAST_AT, 0L) < EVERY_MS) return "tooSoon"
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
                .addOnSuccessListener { TrackingController.counters.add("spotFence.put") }
                .addOnFailureListener { TrackingController.counters.add("errors.spotFence") }
            p.edit().putLong(LAST_AT, nowMs).putInt(TRIES, p.getInt(TRIES, 0) + 1).apply()
            null
        } catch (e: SecurityException) {
            "noPermission"
        }
    }

    /** The service runs again: the fence has done its job, and the count starts again. */
    fun serviceBack(context: Context) {
        val p = prefs(context)
        if (p.getInt(TRIES, 0) == 0 && p.getLong(LAST_AT, 0L) == 0L) return
        p.edit().clear().apply()
        remove(context)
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
