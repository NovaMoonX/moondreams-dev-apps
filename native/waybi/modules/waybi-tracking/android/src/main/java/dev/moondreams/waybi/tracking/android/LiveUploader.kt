package dev.moondreams.waybi.tracking.android

import android.content.Context
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.database.ServerValue
import dev.moondreams.waybi.tracking.Point

/**
 * Writes this person's Live record, `waybi/stream/{uid}`, straight from the tracking service when the core asks
 * (`Command.SendLive`), never through the batched upload. One write is in flight at a time and only the newest point
 * waits behind it, so a weak signal never builds a queue of old spots. The pause reason (low battery, Battery Saver)
 * comes from the app with the Live mode and goes beside the spot, so viewers always see why Live is slower.
 */
object LiveUploader {
    private var inFlight = false
    private var waiting: Pair<Point, Boolean>? = null

    /** Why Live is slowed, as the app said (`battery` or `saver`), or null while it runs at the Live pace. */
    @Volatile var pausedReason: String? = null

    @Synchronized
    fun send(context: Context, point: Point, moving: Boolean) {
        if (inFlight) {
            waiting = point to moving
            TrackingController.counters.add("live.coalesced")
            return
        }
        inFlight = true
        write(context, point, moving)
    }

    /** Live ended: the record goes, so nothing stale is left for anyone the rules still let in. */
    fun clear(context: Context) {
        synchronized(this) { waiting = null }
        FirebaseSetup.ensure(context)
        val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return
        FirebaseDatabase.getInstance().reference.child("waybi/stream/$uid").removeValue()
            .addOnFailureListener { TrackingController.counters.add("live.clearFailed") }
    }

    private fun write(context: Context, point: Point, moving: Boolean) {
        FirebaseSetup.ensure(context)
        val uid = FirebaseAuth.getInstance().currentUser?.uid
        if (uid == null) {
            TrackingController.counters.add("live.signedOut")
            finished(context)
            return
        }
        val record = buildMap<String, Any> {
            put("lat", point.lat)
            put("lon", point.lon)
            put("accuracyM", point.accuracyM)
            put("atMs", point.atMs)
            point.speedMps?.let { put("speedMps", it) }
            put("moving", moving)
            pausedReason?.let { put("paused", it) }
            put("updatedAt", ServerValue.TIMESTAMP)
        }
        FirebaseDatabase.getInstance().reference.child("waybi/stream/$uid").setValue(record)
            .addOnSuccessListener { TrackingController.counters.add("live.sent") }
            .addOnFailureListener { TrackingController.counters.add("live.refused") }
            .addOnCompleteListener { finished(context) }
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
