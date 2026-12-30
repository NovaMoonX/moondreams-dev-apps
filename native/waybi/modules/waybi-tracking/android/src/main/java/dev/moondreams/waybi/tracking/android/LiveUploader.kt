package dev.moondreams.waybi.tracking.android

import android.content.Context
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.ServerValue
import dev.moondreams.waybi.tracking.Point
import dev.moondreams.waybi.tracking.Travel

/**
 * Writes this person's Live record, `waybi/stream/{uid}`, straight from the tracking service when the core asks
 * (`Command.SendLive`), never through the batched upload. One write is in flight at a time and only the newest point
 * waits behind it, so a weak signal never builds a queue of old spots. Each point keeps the account it was taken
 * under, so it never lands in another account's record. The pause reason (low battery, Battery Saver) comes from the
 * app with the Live mode, is saved so it outlives the process, and goes beside the spot, so viewers always see why
 * Live is slower. `travel` (walking, running, cycling, vehicle) goes only when the core is sure of it, for the sign on
 * the pin (`travelSign`, src/live/liveDot.ts). The record is removed by `TrackingController.commit` whenever the core
 * turns Live off.
 */
object LiveUploader {
    private const val PREFS = "waybi.live"
    private const val PAUSED = "pausedReason"
    private const val TRAVEL_SIGN = "travelSign"

    /** One Live update as the core asked for it. */
    data class Update(val point: Point, val moving: Boolean, val travel: Travel?)

    private var inFlight = false
    private var waiting: Pair<Update, String>? = null

    /** Why Live is slowed, as the app said (`battery` or `saver`), or null while it runs at the Live pace. */
    fun setPausedReason(context: Context, reason: String?) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(PAUSED, reason).apply()
    }

    /**
     * The person's own switch for the travel sign (Sharing > How you get around, #1786). Off, the record never carries
     * `travel`, so nobody sees a sign. On until they turn it off.
     */
    fun setTravelSign(context: Context, on: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(TRAVEL_SIGN, on).apply()
    }

    private fun travelSignOn(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(TRAVEL_SIGN, true)

    private fun pausedReason(context: Context): String? =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(PAUSED, null)

    @Synchronized
    fun send(context: Context, update: Update, uid: String?) {
        if (uid == null) {
            TrackingController.counters.add("live.signedOut")
            return
        }
        if (TrackingController.debuggable()) android.util.Log.i("WaybiTracking", "trace live send asked at=${update.point.atMs} moving=${update.moving} inFlight=$inFlight held=${TrackingController.uploadsHeld()}")
        if (TrackingController.uploadsHeld()) {
            // A change that shows a circle less waits to reach the server first; the next point goes once it has.
            TrackingController.counters.add("live.held")
            return
        }
        if (inFlight) {
            waiting = update to uid
            TrackingController.counters.add("live.coalesced")
            return
        }
        inFlight = true
        write(context, update, uid)
    }

    /** Live ended: the record goes, so nothing stale is left for anyone the rules still let in. */
    @Synchronized
    fun clear(context: Context, uid: String?) {
        waiting = null
        if (uid == null) return
        try {
            FirebaseSetup.database(context).reference.child("waybi/stream/$uid").removeValue()
                .addOnFailureListener { TrackingController.counters.add("live.clearFailed") }
        } catch (e: Exception) {
            TrackingController.counters.add("live.clearFailed")
        }
    }

    private fun write(context: Context, update: Update, uid: String) {
        val point = update.point
        try {
            val record = buildMap<String, Any> {
                put("lat", point.lat)
                put("lon", point.lon)
                put("accuracyM", point.accuracyM)
                put("atMs", point.atMs)
                point.speedMps?.let { put("speedMps", it) }
                put("moving", update.moving)
                if (travelSignOn(context)) update.travel?.let { put("travel", it.name.lowercase()) }
                pausedReason(context)?.let { put("paused", it) }
                put("updatedAt", ServerValue.TIMESTAMP)
            }
            FirebaseSetup.database(context).reference.child("waybi/stream/$uid").setValue(record) { error, _ ->
                if (TrackingController.debuggable()) android.util.Log.i("WaybiTracking", "trace live write done at=${point.atMs} error=${error?.code}")
                TrackingController.counters.add(
                    when (error?.code) {
                        null -> "live.sent"
                        // An upload timing out purges the SDK's queue, this write included.
                        DatabaseError.WRITE_CANCELED -> "live.cancelled"
                        else -> "live.refused"
                    },
                )
                finished(context)
            }
        } catch (e: Exception) {
            TrackingController.counters.add("live.refused")
            finished(context)
        }
    }

    @Synchronized
    private fun finished(context: Context) {
        val next = waiting
        waiting = null
        if (next == null) {
            inFlight = false
            return
        }
        write(context, next.first, next.second)
    }
}
