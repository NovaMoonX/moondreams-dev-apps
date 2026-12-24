package dev.moondreams.waybi.tracking

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Dec 24: a phone still at one spot had tracking end with power saving on, and opening the app 17 hours later at home
 * brought back no new spot for minutes: the old spot stayed the anchor, the pace stayed 5 minutes on low power, and
 * the rough network fixes it got were thrown away. Made-up places, not anyone's real ones.
 */
class ResumeTest {
    private val engine = TrackingEngine()
    private val hour = 3_600_000L
    private val awayLat = 40.0
    private val homeLat = 40.2 // about 22 km north

    private fun stillAway(): State {
        var s = engine.process(State(), Event.Start(0)).state
        s = engine.process(s, Event.Sample(1_000, Point(1_000, awayLat, -74.0, 30.0))).state
        assertEquals(Mode.STATIONARY, s.mode)
        return s
    }

    private fun kept(r: Result) = r.commands.filterIsInstance<Command.PersistLocation>()

    @Test
    fun openingAfterAGapAsksForAFreshSpotAndLetsTheOldOneGo() {
        val s = stillAway()
        val now = 17 * hour
        val r = engine.restore(s, now)
        assertNull(r.state.anchor, "the old spot is let go")
        assertEquals(Command.ApplyDemandWindow(now + 60_000), r.commands.filterIsInstance<Command.ApplyDemandWindow>().first())
        assertTrue(Command.SetTrackingProfile(Profile.HIGH_ACCURACY, 5_000) in r.commands, "${r.commands}")

        // The first fix, even a rough one, is kept at once where the phone is now.
        val rough = engine.process(r.state, Event.Sample(now + 4_000, Point(now + 4_000, homeLat, -74.0, 900.0)))
        assertEquals(listOf(PersistReason.START), kept(rough).map { it.reason })
        assertEquals(homeLat, kept(rough).single().point.lat)
        assertEquals(900.0, kept(rough).single().point.accuracyM, "kept with its accuracy, so it shows as rough")

        // A good fix then takes its place, as a start and not a departure.
        val good = engine.process(rough.state, Event.Sample(now + 9_000, Point(now + 9_000, homeLat + 0.004, -74.0, 15.0)))
        assertEquals(Mode.STATIONARY, good.state.mode)
        assertEquals(15.0, good.state.anchor!!.accuracyM)
        assertTrue(kept(good).any { it.reason == PersistReason.START && it.point.accuracyM == 15.0 }, "${kept(good)}")
        assertTrue(kept(good).none { it.reason == PersistReason.MOVING || it.reason == PersistReason.STOP })
    }

    @Test
    fun aRoughFixIsStillThrownAwayOnceThereIsAGoodAnchor() {
        val s = stillAway()
        val r = engine.process(s, Event.Sample(60_000, Point(60_000, awayLat, -74.0, 900.0)))
        assertEquals(listOf<Command>(Command.DiscardSample(DiscardReason.INACCURATE)), r.commands.filterIsInstance<Command.DiscardSample>())
    }

    @Test
    fun openingSoonAfterAFixChangesNothing() {
        val s = stillAway()
        val r = engine.restore(s, 10 * 60_000)
        assertEquals(s.anchor, r.state.anchor)
        assertTrue(r.commands.none { it is Command.ApplyDemandWindow })
    }

    @Test
    fun stoppedStaysStopped() {
        val s = engine.process(stillAway(), Event.Stop(2_000)).state
        val r = engine.restore(s, 17 * hour)
        assertEquals(Mode.STOPPED, r.state.mode)
        assertTrue(r.commands.none { it is Command.ApplyDemandWindow })
    }
}
