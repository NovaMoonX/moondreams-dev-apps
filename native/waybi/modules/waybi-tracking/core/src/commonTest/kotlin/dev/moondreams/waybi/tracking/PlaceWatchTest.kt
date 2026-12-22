package dev.moondreams.waybi.tracking

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

private const val MIN = 60_000L

/** Arriving and leaving (#1605): edge drift, a drive past, late exits, duplicates, and which places get geofences. */
class PlaceWatchTest {
    private val home = WatchedPlace("own/home", 40.0, -74.0, 150.0, listOf("fam"))

    /** A point [northM] metres north of home, measured at minute [atMin]. */
    private fun at(atMin: Long, northM: Double, accuracyM: Double = 10.0) =
        Point(atMin * MIN, 40.0 + northM / 111_195.0, -74.0, accuracyM)

    private fun run(vararg events: PlaceEvent, start: PlacesState = PlacesState()): Pair<PlacesState, List<PlaceCommand>> =
        events.fold(start to emptyList()) { (s, all), e -> PlaceWatch.process(s, e).let { it.state to all + it.commands } }

    private fun fix(atMin: Long, northM: Double, accuracyM: Double = 10.0, nowMin: Long = atMin) =
        PlaceEvent.Fix(nowMin * MIN, at(atMin, northM, accuracyM))

    private fun visits(commands: List<PlaceCommand>) = commands.filterIsInstance<PlaceCommand.RecordVisit>().map { it.visit }

    private val watching = PlaceEvent.SetPlaces(0, listOf(home), PlaceWatch.ANDROID_LIMIT)

    @Test
    fun theFirstFixOnlySaysWhereThePhoneIs() {
        val (s, commands) = run(watching, fix(1, 0.0), fix(10, 0.0))
        assertEquals(Presence.INSIDE, s.status.getValue(home.id).presence)
        assertEquals(emptyList(), visits(commands), "being home when watching starts is not arriving home")
    }

    @Test
    fun arrivingTakesTwoMinutesAndIsDatedToTheFirstFixInside() {
        val (_, commands) = run(
            watching,
            fix(0, 2_000.0),
            fix(10, 0.0),
            fix(11, 20.0),
            PlaceEvent.Tick(12 * MIN),
        )
        assertEquals(listOf(Visit(home.id, VisitKind.ARRIVE, 10 * MIN, listOf("fam"))), visits(commands))
    }

    @Test
    fun aDrivePastIsNoArrival() {
        val (s, commands) = run(watching, fix(0, 2_000.0), fix(10, 0.0), fix(11, 400.0), PlaceEvent.Tick(15 * MIN))
        assertEquals(emptyList(), visits(commands))
        assertEquals(Presence.OUTSIDE, s.status.getValue(home.id).presence)
        assertNull(s.status.getValue(home.id).crossing)
    }

    @Test
    fun driftAtTheEdgeRecordsNothing() {
        // Inside, then fixes wandering around the edge: near the line says nothing, and one stray fix outside is
        // cancelled by the next one inside.
        val (_, commands) = run(
            watching,
            fix(0, 0.0),
            fix(15, 160.0, accuracyM = 30.0),
            fix(30, 230.0, accuracyM = 20.0),
            fix(31, 100.0),
            fix(45, 180.0, accuracyM = 40.0),
            PlaceEvent.Tick(60 * MIN),
        )
        assertEquals(emptyList(), visits(commands))
    }

    @Test
    fun aGeofenceAloneIsNotEnough() {
        val (_, commands) = run(
            watching,
            fix(0, 2_000.0),
            PlaceEvent.Fence(10 * MIN, home.id, entered = true, atMs = 10 * MIN),
            PlaceEvent.Tick(20 * MIN),
        )
        assertEquals(emptyList(), visits(commands))
    }

    @Test
    fun aGeofenceAndAFixInsideArrive() {
        val (s, commands) = run(
            watching,
            fix(0, 2_000.0),
            PlaceEvent.Fence(10 * MIN, home.id, entered = true, atMs = 10 * MIN),
            fix(11, 30.0),
        )
        assertEquals(12 * MIN, s.wakeAtMs, "the wake confirms it once two minutes have passed")
        val (_, after) = run(PlaceEvent.Tick(12 * MIN), start = s)
        assertEquals(listOf(Visit(home.id, VisitKind.ARRIVE, 10 * MIN, listOf("fam"))), visits(commands + after))
    }

    @Test
    fun aLateExitIsDatedToWhenThePhoneLeft() {
        // Home since minute 0; the exit, measured at minute 30, is delivered at minute 50 with a fix far away.
        val (_, commands) = run(
            watching,
            fix(0, 0.0),
            PlaceEvent.Fence(50 * MIN, home.id, entered = false, atMs = 30 * MIN),
            fix(50, 5_000.0),
        )
        assertEquals(listOf(Visit(home.id, VisitKind.LEAVE, 30 * MIN, listOf("fam"))), visits(commands))
    }

    @Test
    fun aLateExitOlderThanAFixInsideIsIgnored() {
        val (s, commands) = run(
            watching,
            fix(0, 0.0),
            fix(40, 10.0),
            PlaceEvent.Fence(50 * MIN, home.id, entered = false, atMs = 30 * MIN),
            PlaceEvent.Tick(60 * MIN),
        )
        assertEquals(emptyList(), visits(commands))
        assertEquals(Presence.INSIDE, s.status.getValue(home.id).presence)
    }

    @Test
    fun aRepeatedGeofenceRecordsOnce() {
        val (_, commands) = run(
            watching,
            fix(0, 2_000.0),
            PlaceEvent.Fence(10 * MIN, home.id, entered = true, atMs = 10 * MIN),
            fix(11, 0.0),
            PlaceEvent.Tick(12 * MIN),
            PlaceEvent.Fence(13 * MIN, home.id, entered = true, atMs = 13 * MIN),
            fix(14, 0.0),
            PlaceEvent.Tick(20 * MIN),
        )
        assertEquals(1, visits(commands).size)
    }

    @Test
    fun leavingTakesThreeMinutes() {
        val (_, commands) = run(watching, fix(0, 0.0), fix(10, 400.0), fix(11, 700.0), PlaceEvent.Tick(12 * MIN))
        assertEquals(emptyList(), visits(commands), "two minutes out isn't left yet")
        val (_, later) = run(watching, fix(0, 0.0), fix(10, 400.0), fix(11, 700.0), PlaceEvent.Tick(13 * MIN))
        assertEquals(listOf(Visit(home.id, VisitKind.LEAVE, 10 * MIN, listOf("fam"))), visits(later))
    }

    @Test
    fun inaccurateFixesSayNothing() {
        val (s, commands) = run(watching, fix(0, 0.0), fix(10, 400.0, accuracyM = 500.0), fix(11, 700.0, accuracyM = 300.0), PlaceEvent.Tick(20 * MIN))
        assertEquals(emptyList(), visits(commands))
        assertNull(s.status.getValue(home.id).crossing)
    }

    @Test
    fun anUnbackedCrossingIsDroppedAfterHalfAnHour() {
        val (s, _) = run(watching, fix(0, 0.0), fix(10, 400.0), PlaceEvent.Tick(41 * MIN))
        assertNull(s.status.getValue(home.id).crossing)
        assertNull(s.wakeAtMs)
    }

    @Test
    fun aRemovedPlaceIsForgotten() {
        val (s, _) = run(watching, fix(0, 0.0), PlaceEvent.SetPlaces(MIN, emptyList(), PlaceWatch.ANDROID_LIMIT))
        assertTrue(s.status.isEmpty())
    }

    @Test
    fun aVisitDueWhileThePhoneSleptIsKeptWhenTheNextFixSaysOtherwise() {
        // Backed arrival at minute 10, no wake (iOS kept the app asleep), then a fix far away at minute 40.
        val (s, commands) = run(watching, fix(0, 2_000.0), fix(10, 0.0), fix(11, 20.0), fix(40, 2_000.0))
        assertEquals(listOf(Visit(home.id, VisitKind.ARRIVE, 10 * MIN, listOf("fam"))), visits(commands))
        assertEquals(VisitKind.LEAVE, s.status.getValue(home.id).crossing?.kind, "and leaving starts at minute 40")
    }

    @Test
    fun aGeofenceBeforeTheFirstFixStillArrives() {
        val (_, commands) = run(
            watching,
            PlaceEvent.Fence(10 * MIN, home.id, entered = true, atMs = 10 * MIN),
            fix(11, 0.0),
            PlaceEvent.Tick(12 * MIN),
        )
        assertEquals(listOf(Visit(home.id, VisitKind.ARRIVE, 10 * MIN, listOf("fam"))), visits(commands))
    }

    @Test
    fun aStillPhoneChangesNothingBetweenMinutes() {
        val (s, _) = run(watching, fix(0, 0.0), fix(1, 5.0))
        val (same, _) = run(PlaceEvent.Fix(MIN + 2_000, Point(MIN + 2_000, 40.0, -74.0, 10.0)), start = s)
        assertEquals(s, same, "a fix seconds later at the same spot saves nothing new")
    }

    @Test
    fun pausingDropsCrossingsAndResumingPutsTheFencesBack() {
        val (s, _) = run(watching, fix(0, 0.0), fix(10, 400.0))
        val paused = PlaceWatch.process(s, PlaceEvent.Pause(11 * MIN))
        assertNull(paused.state.status.getValue(home.id).crossing)
        assertTrue(paused.state.registered.isEmpty())
        assertEquals(listOf<PlaceCommand>(PlaceCommand.ScheduleWake(null)), paused.commands)
        val resumed = PlaceWatch.restore(paused.state, 60 * MIN)
        assertEquals(listOf(home), resumed.commands.filterIsInstance<PlaceCommand.RegisterFences>().single().places)
        assertEquals(emptyList(), visits(resumed.commands))
    }

    private val ladder = (0 until 40).map { i ->
        // One place every 1.1 km north, listed far to near.
        WatchedPlace("p${(39 - i).toString().padStart(2, '0')}", 40.0 + (39 - i) * 0.01, -74.0, 150.0)
    }

    @Test
    fun everyPlaceFitsAndroid() {
        val (s, commands) = run(PlaceEvent.SetPlaces(0, ladder, PlaceWatch.ANDROID_LIMIT))
        val fences = commands.filterIsInstance<PlaceCommand.RegisterFences>().single()
        assertEquals(40, fences.places.size)
        assertNull(fences.ring)
        assertNull(s.ring)
    }

    @Test
    fun anIphoneGetsTheNearestNineteenAndARing() {
        val (s, commands) = run(
            PlaceEvent.SetPlaces(0, ladder, PlaceWatch.IOS_LIMIT),
            PlaceEvent.Fix(MIN, Point(MIN, 40.0, -74.0, 10.0)),
        )
        val last = commands.filterIsInstance<PlaceCommand.RegisterFences>().last()
        assertEquals((0 until 19).map { "p${it.toString().padStart(2, '0')}" }, last.places.map { it.id }.sorted())
        val ring = assertNotNull(last.ring)
        assertTrue(ring.radiusM in 20_800.0..21_000.0, "p19 is about 21 km away less its size: ${ring.radiusM}")
        assertEquals(s.ring, ring)
    }

    @Test
    fun leavingTheRingPicksAgain() {
        val (s, _) = run(
            PlaceEvent.SetPlaces(0, ladder, PlaceWatch.IOS_LIMIT),
            PlaceEvent.Fix(MIN, Point(MIN, 40.0, -74.0, 10.0)),
            PlaceEvent.Fix(60 * MIN, Point(60 * MIN, 40.39, -74.0, 10.0)),
        )
        // About 43 km north: the ring is left on this fix, and the nearest now centre on p39.
        assertTrue("p39" in s.registered, "${s.registered}")
        assertTrue("p00" !in s.registered, "${s.registered}")
    }

    @Test
    fun restoreRegistersTheFencesAgain() {
        val (s, _) = run(watching, fix(0, 0.0))
        val r = PlaceWatch.restore(s, 5 * MIN)
        assertEquals(listOf(home), r.commands.filterIsInstance<PlaceCommand.RegisterFences>().single().places)
    }

    @Test
    fun stateAndTheJsonDoorRoundTrip() {
        val (s, _) = run(watching, fix(0, 2_000.0), fix(10, 0.0))
        assertEquals(s, PlacesCodec.decode(PlacesCodec.encode(s)))
        assertEquals(PlacesState(), PlacesCodec.decode("not json"))
        val door = PlacesJson()
        val reply = door.process(
            PlacesCodec.encode(s),
            """{"type":"fix","nowMs":${12 * MIN},"atMs":${11 * MIN},"lat":40.0,"lon":-74.0,"accuracyM":10.0}""",
        )
        assertTrue("\"ARRIVE\"" in reply, reply)
        assertTrue("\"reportTo\":[\"fam\"]" in reply, reply)
    }
}
