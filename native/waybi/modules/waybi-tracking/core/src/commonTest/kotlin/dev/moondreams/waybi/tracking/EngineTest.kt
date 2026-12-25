package dev.moondreams.waybi.tracking

import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class EngineTest {
    private val engine = TrackingEngine()

    @Test
    fun stoppedIgnoresSamples() {
        val r = engine.process(State(), Event.Sample(1_000, Point(1_000, 40.0, -74.0, 10.0)))
        assertEquals(Mode.STOPPED, r.state.mode)
        assertEquals(listOf<Command>(Command.DiscardSample(DiscardReason.NOT_TRACKING)), r.commands)
    }

    @Test
    fun stateSurvivesASaveAndLoad() {
        var s = engine.process(State(), Event.Start(0)).state
        s = engine.process(s, Event.Sample(1_000, Point(1_000, 40.0, -74.0, 8.0))).state
        val text = Json.encodeToString(State.serializer(), s)
        assertEquals(s, Json.decodeFromString(State.serializer(), text))
    }

    @Test
    fun sameInputSameOutput() {
        val events = listOf(Event.Start(0), Event.Sample(1_000, Point(1_000, 40.0, -74.0, 8.0)), Event.Tick(2_000_000))
        fun run() = events.fold(State() to emptyList<Command>()) { (s, all), e -> engine.process(s, e).let { it.state to all + it.commands } }
        assertEquals(run(), run())
    }

    @Test
    fun restoreSaysTheProfileAndWakeAgain() {
        var s = engine.process(State(), Event.Start(0)).state
        s = engine.process(s, Event.Sample(1_000, Point(1_000, 40.0, -74.0, 8.0))).state
        val r = engine.restore(s, 60_000)
        assertTrue(Command.SetTrackingProfile(Profile.LOW_POWER, 300_000) in r.commands, "${r.commands}")
        assertTrue(Command.ScheduleWake(s.wakeAtMs) in r.commands, "${r.commands}")
        assertTrue(Command.ScheduleSync(SyncUrgency.SOON) in r.commands, "the start point is still waiting: ${r.commands}")
    }

    @Test
    fun codecReadsWhatItWritesAndShrugsOffJunk() {
        var s = engine.process(State(), Event.Start(0)).state
        s = engine.process(s, Event.Sample(1_000, Point(1_000, 40.0, -74.0, 8.0))).state
        assertEquals(s, StateCodec.decode(StateCodec.encode(s)))
        assertEquals(State(), StateCodec.decode("not json"))
        assertEquals(State(), StateCodec.decode(null))
    }

    @Test
    fun distanceIsRight() {
        // One degree of latitude is about 111.2 km.
        val d = distanceM(Point(0, 40.0, -74.0, 0.0), Point(0, 41.0, -74.0, 0.0))
        assertTrue(d in 111_000.0..111_300.0, "got $d")
    }

    @Test
    fun liveWithNoNewFixAsksForOneAMinuteAtBalancedPower() {
        // Live on, sitting still, and then no new fix (indoors, or Android holding location back, Dec 25): after two
        // quiet minutes the core asks for a fix a minute at balanced power, and goes back to low power once one comes.
        var s = engine.process(State(), Event.Start(0)).state
        s = engine.process(s, Event.Sample(1_000, Point(1_000, 40.0, -74.0, 8.0))).state
        s = engine.process(s, Event.Live(2_000, LiveMode.ON, 3_600_000)).state
        var r = engine.process(s, Event.Tick(61_000))
        assertTrue(Command.SetTrackingProfile(Profile.BALANCED, 60_000) !in r.commands, "too soon: ${r.commands}")
        r = engine.process(r.state, Event.Tick(125_000))
        assertTrue(Command.SetTrackingProfile(Profile.BALANCED, 60_000) in r.commands, "${r.commands}")
        r = engine.process(r.state, Event.Sample(130_000, Point(130_000, 40.0, -74.0, 8.0)))
        assertTrue(Command.SetTrackingProfile(Profile.LOW_POWER, 60_000) in r.commands, "back to low power: ${r.commands}")
    }
}
