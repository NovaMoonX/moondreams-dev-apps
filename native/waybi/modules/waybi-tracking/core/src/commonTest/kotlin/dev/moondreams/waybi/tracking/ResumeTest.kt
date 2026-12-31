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
        val r = engine.restore(s, now, opened = true)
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

    @Test
    fun fewerFreshSpotWindowsWhileOnlyRoughFixesCome() {
        var s = stillAway()
        val minute = 60_000L
        var t = 17 * hour
        val windows = mutableListOf<Long>()
        // The 15-minute check runs all day, and every fix inside the building is rough.
        repeat(24 * 4) {
            val r = engine.restore(s, t)
            if (r.commands.any { it is Command.ApplyDemandWindow && it.expiresAtMs != null }) windows += t
            s = engine.process(r.state, Event.Sample(t + 5_000, Point(t + 5_000, homeLat, -74.0, 900.0))).state
            s = engine.process(s, Event.Tick(t + 2 * minute)).state
            t += 15 * minute
        }
        val gaps = windows.zipWithNext { a, b -> (b - a) / minute }
        // 20, then at most 40 min, read on the 15-minute check (Dec 31: up to 4 hours apart left a still night untried).
        // Each rough fix here is a new spot too, so the next window also waits for that spot to be 20 min old: an hour.
        assertTrue(windows.size <= 24 + 2, "windows at ${windows.map { (it - 17 * hour) / minute }}")
        assertTrue(gaps.zipWithNext().all { (a, b) -> b >= a }, "waits grow: $gaps")
        assertTrue(gaps.all { it <= 60 }, "never more than an hour apart: $gaps")

        // Opening the app asks again at once.
        assertTrue(engine.restore(s, t, opened = true).commands.any { it is Command.ApplyDemandWindow && it.expiresAtMs != null })
        // A good fix starts over.
        val good = engine.process(s, Event.Sample(t + 1_000, Point(t + 1_000, homeLat, -74.0, 20.0))).state
        assertEquals(0, good.gapWindows)
    }

    @Test
    fun openingTheAppAsksSoonerThanACheckWithWaybiClosed() {
        val s = stillAway()
        // 7 minutes after the last fix, as in the emulator check: power saving, a move, then Waybi opened.
        val t = 7 * 60_000L
        assertTrue(engine.restore(s, t).commands.none { it is Command.ApplyDemandWindow }, "the 15-minute check waits for 20 min")
        val opened = engine.restore(s, t, opened = true)
        assertNull(opened.state.anchor)
        assertTrue(opened.commands.any { it is Command.ApplyDemandWindow && it.expiresAtMs != null })
        val fix = engine.process(opened.state, Event.Sample(t + 3_000, Point(t + 3_000, homeLat, -74.0, 10.0)))
        assertEquals(listOf(PersistReason.START), kept(fix).map { it.reason })
    }

    @Test
    fun openingAfterAMoveThatWaitsInAConfirmWindowKeepsTheNewSpotAtOnce() {
        var s = stillAway()
        // Fixes at the new place 22 km away arrive and only open a confirm window: nothing kept there yet.
        val t = 8 * 60_000L
        s = engine.process(s, Event.Sample(t, Point(t, homeLat, -74.0, 10.0))).state
        assertEquals(Mode.CONFIRMING, s.mode)
        val opened = engine.restore(s, t + 30_000, opened = true)
        val fix = engine.process(opened.state, Event.Sample(t + 33_000, Point(t + 33_000, homeLat, -74.0, 10.0)))
        assertEquals(listOf(PersistReason.START), kept(fix).map { it.reason })
    }

    @Test
    fun openingAfterAGapKeepsAFarSpotThatWouldLookLikeAJumpFromTheLastFix() {
        var s = stillAway()
        val t = s.lastAccepted!!.atMs + 2 * 60_000L
        // 22 km two minutes after the last fix: too fast to be real while the old place is the anchor...
        val far = engine.process(s, Event.Sample(t, Point(t, homeLat, -74.0, 5.0)))
        assertEquals(listOf(DiscardReason.IMPLAUSIBLE_JUMP), far.commands.filterIsInstance<Command.DiscardSample>().map { it.reason })
        // ...but once opening Waybi has let the old place go, the next fix there is kept at once.
        s = engine.restore(s, s.lastPersisted!!.atMs + 5 * 60_000L, opened = true).state
        val at = s.lastAccepted!!.atMs + 5 * 60_000L + 3_000 // 22 km in about 5 min: faster than the 70 m/s jump test allows
        val fix = engine.process(s, Event.Sample(at, Point(at, homeLat, -74.0, 5.0)))
        assertEquals(listOf(PersistReason.START), kept(fix).map { it.reason })
    }

    @Test
    fun aNetworkGuessFromTheOldPlaceAfterOpeningGivesWayToTheRealSpot() {
        var s = stillAway()
        val opened = s.lastPersisted!!.atMs + 10 * 60_000L
        s = engine.restore(s, opened, opened = true).state
        // The first answer is a 100 m guess at the old place (the emulator, Dec 24): kept for now...
        val guessAt = opened + 1_000
        s = engine.process(s, Event.Sample(guessAt, Point(guessAt, awayLat, -74.0, 100.0))).state
        // ...and the real fix 22 km away a few seconds later takes its place, not turned away as a jump.
        val realAt = opened + 5_000
        val real = engine.process(s, Event.Sample(realAt, Point(realAt, homeLat, -74.0, 5.0)))
        assertEquals(listOf(PersistReason.START), kept(real).map { it.reason })
        assertEquals(homeLat, real.state.anchor!!.lat)
        // Once the fresh-spot minute is over, the jump test is back.
        val lateAt = opened + 2 * 60_000L
        val late = engine.process(real.state, Event.Sample(lateAt, Point(lateAt, awayLat, -74.0, 3.0)))
        assertEquals(listOf(DiscardReason.IMPLAUSIBLE_JUMP), late.commands.filterIsInstance<Command.DiscardSample>().map { it.reason })
    }

    @Test
    fun aWindowWithWaybiClosedTriesTheCheapWayBeforeGps() {
        val s = stillAway()
        val t = 2 * hour
        val r = engine.restore(s, t)
        assertEquals(Command.ApplyDemandWindow(t + 120_000), r.commands.filterIsInstance<Command.ApplyDemandWindow>().first())
        assertEquals(Profile.BALANCED, r.state.profile, "Wi-Fi and cell first: ${r.commands}")
        assertTrue(r.commands.any { it == Command.ScheduleWake(t + 60_000) }, "wakes to switch to GPS: ${r.commands}")

        // Nothing came in the first minute: GPS for the last one.
        val gps = engine.process(r.state, Event.Tick(t + 60_000))
        assertEquals(Profile.HIGH_ACCURACY, gps.state.profile)

        // Nothing at all: the window ends, back to low power.
        val done = engine.process(gps.state, Event.Tick(t + 120_000))
        assertEquals(Profile.LOW_POWER, done.state.profile)
        assertNull(done.state.demandUntilMs)
        assertNull(done.state.gapWindowUntilMs)
    }

    @Test
    fun aGoodFixInTheCheapPartEndsTheWindowWithNoGps() {
        val s = stillAway()
        val t = 2 * hour
        val r = engine.restore(s, t)
        val fix = engine.process(r.state, Event.Sample(t + 10_000, Point(t + 10_000, awayLat, -74.0, 25.0)))
        assertTrue(Command.ApplyDemandWindow(null) in fix.commands, "${fix.commands}")
        assertEquals(Profile.LOW_POWER, fix.state.profile)
        assertEquals(0, fix.state.gapWindows)
        assertNull(fix.state.gapWindowUntilMs)
    }

    @Test
    fun aViewersLongerWindowIsNeverCutToTheCheapWay() {
        val s = stillAway()
        val t = 2 * hour
        val r = engine.restore(s, t)
        val asked = engine.process(r.state, Event.Demand(t + 5_000, t + 10 * 60_000))
        assertEquals(Profile.HIGH_ACCURACY, asked.state.profile, "a viewer's look gets high accuracy at once")
    }

    @Test
    fun aWholeNightWithNoLocationCostsAboutTenMinutesOfGps() {
        // Before: windows at 20, 40, 80, 160, then 240 min apart, 60 s of GPS each: 5 in 8 hours. Now at most 40 min
        // apart, each a minute of Wi-Fi and cell and a minute of GPS: about 12 in 8 hours.
        var s = stillAway()
        val minute = 60_000L
        var t = 1_000L + 21 * minute
        var gpsMs = 0L
        var cheapMs = 0L
        val end = t + 8 * hour
        while (t < end) {
            val r = engine.restore(s, t)
            s = r.state
            var step = t
            while (s.demandUntilMs != null) {
                val next = step + 30_000
                if (s.profile == Profile.HIGH_ACCURACY) gpsMs += 30_000 else if (s.profile == Profile.BALANCED) cheapMs += 30_000
                s = engine.process(s, Event.Tick(next)).state
                step = next
            }
            t += 15 * minute
        }
        assertTrue(gpsMs <= 13 * minute, "GPS ${gpsMs / minute} min")
        assertTrue(cheapMs <= 13 * minute, "Wi-Fi and cell ${cheapMs / minute} min")
    }
}
