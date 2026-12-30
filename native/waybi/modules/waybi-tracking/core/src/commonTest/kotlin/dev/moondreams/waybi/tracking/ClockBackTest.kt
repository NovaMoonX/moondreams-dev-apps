package dev.moondreams.waybi.tracking

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The phone's clock going back (#1841): tracking carries on at once instead of waiting for the clock to catch up. */
class ClockBackTest {
    private val engine = TrackingEngine()
    private val hour = 3_600_000L

    private fun fix(atMs: Long, lat: Double = 40.0) = Point(atMs, lat, -74.0, 8.0, speedMps = 0.0)

    private fun tracking(atMs: Long): State {
        var s = engine.process(State(), Event.Start(atMs - 1_000)).state
        s = engine.process(s, Event.Sample(atMs, fix(atMs))).state
        return s
    }

    @Test
    fun aFixAfterTheClockWentBackIsKept() {
        val t = 1_800_000_000_000L
        val s = tracking(t)
        // The clock goes back 2 hours; the next fix is dated by the new clock.
        val back = t - 2 * hour + 10_000
        val r = engine.process(s, Event.Sample(back, fix(back, lat = 40.0001)))
        assertTrue(r.commands.none { it is Command.DiscardSample }, "turned away: ${r.commands}")
        assertEquals(back, r.state.lastAccepted?.atMs)
        // Nothing the core remembers is left dated in what is now the future.
        assertTrue((r.state.anchor?.atMs ?: 0) <= back)
        assertTrue((r.state.lastPersisted?.atMs ?: 0) <= back)
    }

    @Test
    fun liveKeepsGoingAfterTheClockWentBack() {
        val t = 1_800_000_000_000L
        var s = tracking(t)
        s = engine.process(s, Event.Live(t, LiveMode.ON, t + 24 * hour)).state
        s = engine.process(s, Event.Sample(t + 5_000, fix(t + 5_000, lat = 40.0002))).state
        val back = t - 2 * hour
        var sent = 0
        for (i in 1..5) {
            val now = back + i * 10_000L
            val r = engine.process(s, Event.Sample(now, fix(now, lat = 40.0002 + i * 0.0002)))
            s = r.state
            sent += r.commands.count { it is Command.SendLive }
        }
        assertTrue(sent > 0, "no Live sent in the 50 s after the clock went back")
    }

    @Test
    fun liveEndsAsSoonAfterTheClockWentBackAsBefore() {
        // Live's lease was set on the old clock: it ends 10 minutes after it was given, not 2 hours and 10 minutes.
        val t = 1_800_000_000_000L
        var s = tracking(t)
        s = engine.process(s, Event.Live(t, LiveMode.ON, t + 10 * 60_000L)).state
        val back = t - 2 * hour + 10_000
        s = engine.process(s, Event.Sample(back, fix(back, lat = 40.0001))).state
        val left = (s.liveUntilMs ?: 0) - back
        assertTrue(left in 1..10 * 60_000L, "Live has ${left / 60_000} min left after the clock went back")
    }

    @Test
    fun aLateFixIsNotAClockChange() {
        // A fix that waited (dated by its age, so before now) stays out of order, and the state is not moved.
        val t = 1_800_000_000_000L
        val s = tracking(t)
        val now = t + 30_000
        val r = engine.process(s, Event.Sample(now, fix(t - 5_000)))
        assertEquals(listOf<Command>(Command.DiscardSample(DiscardReason.OUT_OF_ORDER)), r.commands)
        assertEquals(s.lastAccepted, r.state.lastAccepted)
    }

    @Test
    fun anOldCachedFixAfterTheClockWentBackIsStillTooOld() {
        val t = 1_800_000_000_000L
        val s = tracking(t)
        val now = t - 2 * hour
        val r = engine.process(s, Event.Sample(now, fix(now - 10 * 60_000)))
        assertEquals(listOf<Command>(Command.DiscardSample(DiscardReason.TOO_OLD)), r.commands)
    }

    @Test
    fun aSmallCorrectionChangesNothing() {
        // The network nudging the clock back a few seconds: within the slack, so the usual rules hold.
        val t = 1_800_000_000_000L
        val s = tracking(t)
        val now = t - 5_000
        val r = engine.process(s, Event.Sample(now, fix(now)))
        assertEquals(listOf<Command>(Command.DiscardSample(DiscardReason.OUT_OF_ORDER)), r.commands)
    }
}
