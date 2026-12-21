package dev.moondreams.waybi.tracking

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Long runs through a small simulated adapter: samples arrive every state.intervalMs, and a wake fires `lateMs` after it was asked for. */
class SimulationTest {
    private val engine = TrackingEngine()
    private val lat0 = 40.7128; private val lon0 = -74.0060
    private fun pt(t: Long, north: Double) = Point(t, lat0 + north / 111_320.0, lon0, 10.0)

    private fun simulate(s0: State, fromMs: Long, toMs: Long, lateMs: Long, tickFirstOnTie: Boolean = false, north: (Long) -> Double, extra: Map<Long, Event> = emptyMap(), log: MutableList<Command>? = null): State {
        var s = s0
        var guard = 0
        var nextSample = fromMs
        val extras = extra.toSortedMap().toMutableMap()
        while (nextSample < toMs) {
            check(++guard < 200_000) { "sim loop" }
            val wake = s.wakeAtMs?.plus(lateMs)
            val ex = extras.keys.firstOrNull()
            val t = listOfNotNull(nextSample, wake, ex).minOrNull()!!
            val ev: Event = when (t) {
                ex -> extras.remove(ex)!!
                wake -> if (wake < nextSample || tickFirstOnTie) Event.Tick(wake) else Event.Sample(t, pt(t, north(t)))
                else -> Event.Sample(t, pt(t, north(t)))
            }
            val r = engine.process(s, ev); log?.addAll(r.commands); s = r.state
            if (ev is Event.Sample) nextSample = t + s.intervalMs
        }
        return s
    }

    @Test
    fun aSampleOnTheDeadlineStillEndsTheConfirmWindow() {
        var s = engine.process(State(), Event.Start(0)).state
        s = engine.process(s, Event.Sample(1_000, pt(1_000, 0.0))).state
        // Phone sits 150 m away (no speed, small drift) from 301 s on; wake fires 1 s late.
        s = simulate(s, 301_000, 3_600_000, 1_000, north = { t -> if (t < 300_000) 0.0 else 150.0 + (t / 15_000 % 2) })
        assertEquals(Mode.STATIONARY, s.mode, "still ${s.mode} after an hour, pending=${s.pending.size}, wake=${s.wakeAtMs}")
    }

    @Test
    fun aMoveWithNoSpeedIsStillRecorded() {
        var s = engine.process(State(), Event.Start(0)).state
        s = engine.process(s, Event.Sample(1_000, pt(1_000, 0.0))).state
        val log = mutableListOf<Command>()
        // Exact wakes: the phone moved 150 m between low-power samples with no speed or activity to show it.
        s = simulate(s, 301_000, 4 * 3_600_000, 0, tickFirstOnTie = true, north = { t -> if (t < 300_000) 0.0 else 150.0 }, log = log)
        val kept = log.filterIsInstance<Command.PersistLocation>()
        val profiles = log.filterIsInstance<Command.SetTrackingProfile>().count { it.profile == Profile.BALANCED }
        assertTrue(kept.any { distanceM(it.point, pt(0, 150.0)) < 20 }, "4 h at the new spot: persists=$kept, BALANCED switches=$profiles, anchor north=${(s.anchor!!.lat - lat0) * 111_320}")
    }

    @Test
    fun aMissedWakeStillEndsTheDemandWindow() {
        var s = engine.process(State(), Event.Start(0)).state
        s = engine.process(s, Event.Sample(1_000, pt(1_000, 0.0))).state
        val log = mutableListOf<Command>()
        s = simulate(s, 2_000, 4_000_000, 2_000, north = { 0.0 }, extra = mapOf(1_000_000L to Event.Demand(1_000_000, 1_060_000), 1_091_000L to Event.Sample(1_091_000, pt(1_091_000, 0.0))), log = log)
        val r = engine.process(s, Event.Demand(4_000_000, 4_060_000))
        assertEquals(Profile.HIGH_ACCURACY, r.state.profile, "second viewer: ${r.commands}")
    }

    @Test
    fun leavingAndComingBackSharesOneAllowance() {
        var s = engine.process(State(), Event.Start(0)).state
        s = engine.process(s, Event.Sample(1_000, pt(1_000, 0.0))).state
        var t = 10_000L; var highMs = 0L
        repeat(12) { // a viewer looks 4 minutes, leaves, looks again at once, for an hour
            s = engine.process(s, Event.Demand(t, t + 240_000)).state
            if (s.profile == Profile.HIGH_ACCURACY) highMs += (s.demandUntilMs!! - t)
            t = s.demandUntilMs ?: (t + 270_000)
            s = engine.process(s, Event.Tick(t)).state
        }
        assertTrue(highMs <= (t - 10_000) / 3 + 60_000, "five minutes on, ten off at most: high accuracy for ${highMs / 60_000} of ${(t - 10_000) / 60_000} minutes")
    }
}
