package dev.moondreams.waybi.tracking.android

import android.content.Context
import com.google.firebase.database.DataSnapshot
import dev.moondreams.waybi.tracking.Event
import dev.moondreams.waybi.tracking.LiveMode

/**
 * Keeps Live from a circle going with Waybi closed (owner, Dec 23: Live stopped about 10 min after Android paused the
 * app, so her partner saw her "20 minutes ago" while she was on Live). While Live runs, about once an hour, the service
 * reads the person's own level, break and Go Live per circle, which the server mirrors to `waybi/liveWanted/{uid}`
 * (functions/src/apps/waybi/liveWanted.ts), and renews Live for another LEASE_MS on a yes, up to the next break or Go
 * Live end. A no leaves Live as the app set it: a one-to-one share or a Look still runs to its own end. If the read
 * keeps failing (no signal for a day), the lease runs out and Live stops, as before.
 */
object LiveCheck {
    const val CHECK_EVERY_MS = 60 * 60 * 1000L
    const val LEASE_MS = 24 * 60 * 60 * 1000L

    // Test builds on the test database only (FirebaseSetup.usesEmulator, the app's src/live/liveLease.ts): a lease of a
    // few minutes, checked every minute, so the phone checks see several renewals with Waybi closed and no clock jump.
    // `npm run live-lease:check` fails if these are used anywhere a release build could reach them.
    private const val TEST_CHECK_EVERY_MS = 60 * 1000L
    private const val TEST_LEASE_MS = 5 * 60 * 1000L

    @Volatile private var lastAskMs = 0L

    /** Called on each Live send (at least once a minute while Live runs). */
    fun maybeRenew(context: Context, uid: String?, mode: LiveMode, untilMs: Long?, nowMs: Long) {
        if (uid == null || mode == LiveMode.OFF || untilMs == null) return
        val test = FirebaseSetup.usesEmulator(context)
        val checkEvery = if (test) TEST_CHECK_EVERY_MS else CHECK_EVERY_MS
        val lease = if (test) TEST_LEASE_MS else LEASE_MS
        if (nowMs - lastAskMs < checkEvery) return
        // Renewing early is cheap, but there's nothing to gain while the lease has most of a day left.
        if (untilMs - nowMs > lease - checkEvery) return
        lastAskMs = nowMs
        TrackingController.counters.add("liveCheck.asked")
        FirebaseSetup.database(context).reference.child("waybi/liveWanted/$uid").get()
            .addOnSuccessListener { snapshot ->
                val now = TrackingController.now()
                val (wanted, changesAtMs) = wantedNow(snapshot, now)
                if (!wanted) {
                    TrackingController.counters.add("liveCheck.notWanted")
                    return@addOnSuccessListener
                }
                TrackingController.counters.add("liveCheck.renewed")
                val until = minOf(now + lease, changesAtMs ?: Long.MAX_VALUE)
                // Only if Live is still on, under the same account: the app may have changed it meanwhile.
                val state = TrackingController.state
                if (state.liveMode != LiveMode.OFF && TrackingController.uid == uid && until > (state.liveUntilMs ?: 0)) {
                    TrackingController.send(Event.Live(now, renewedMode(context, state.liveMode, now), until))
                }
            }
            .addOnFailureListener { TrackingController.counters.add("liveCheck.failed") }
    }

    /**
     * Live as renewed with Waybi closed: slowed at LOW_BATTERY_PCT or in Battery Saver, as the app's own rule
     * (src/live/liveState.ts) does while open. It never speeds back up here; the app does that once it's open.
     */
    private fun renewedMode(context: Context, mode: LiveMode, nowMs: Long): LiveMode {
        if (mode != LiveMode.ON) return mode
        val battery = Battery.read(context, nowMs) ?: return mode
        return if (battery.powerSaver || battery.levelPct <= LOW_BATTERY_PCT) LiveMode.SLOWED else mode
    }

    /** src/live/liveState.ts LOW_BATTERY_PCT. */
    private const val LOW_BATTERY_PCT = 20.0

    /** The same rule as the server's `liveWantedNow`, checked by `npm run check:waybi-live-wanted`. */
    private fun wantedNow(snapshot: DataSnapshot, nowMs: Long): Pair<Boolean, Long?> {
        var wanted = false
        var changesAt: Long? = null
        for (circle in snapshot.children) {
            val level = circle.child("level").getValue(String::class.java)
            val breakUntil = (circle.child("breakUntil").value as? Number)?.toLong()
            val goLiveUntil = (circle.child("goLiveUntil").value as? Number)?.toLong()
            val onBreak = breakUntil != null && breakUntil > nowMs
            if (onBreak) changesAt = minOf(changesAt ?: breakUntil!!, breakUntil!!)
            if (goLiveUntil != null && goLiveUntil > nowMs) changesAt = minOf(changesAt ?: goLiveUntil, goLiveUntil)
            if (level == "nothing" || onBreak) continue
            if (level == "stream" || (goLiveUntil != null && goLiveUntil > nowMs)) wanted = true
        }
        return wanted to changesAt
    }
}
