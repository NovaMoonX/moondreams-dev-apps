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
    private fun at(atMin: Long, northM: Double, accuracyM: Double = 10.0, speed: Double? = null) =
        Point(atMin * MIN, 40.0 + northM / 111_195.0, -74.0, accuracyM, speed)

    /** A fix [atS] seconds in, [northM] metres north of home, at [speed] m/s. */
    private fun fixS(atS: Long, northM: Double, speed: Double?, place: WatchedPlace = home, accuracyM: Double = 10.0) =
        PlaceEvent.Fix(atS * 1000, Point(atS * 1000, place.lat + northM / 111_195.0, place.lon, accuracyM, speed))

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
    fun arrivingOnFootCountsOnceThePhoneIsSeenSlowInsideAndIsDatedToTheFirstFixInside() {
        val (_, commands) = run(
            watching,
            fix(0, 2_000.0),
            fix(10, 0.0),
            fix(11, 20.0),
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
        // No speed to go on (one fix after the geofence): the minute's stop wait from the geofence, already passed.
        assertEquals(listOf(Visit(home.id, VisitKind.ARRIVE, 10 * MIN, listOf("fam"))), visits(commands))
        assertNull(s.wakeAtMs)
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
    fun leavingCountsOnceTwoFixesOutsideShowThePhoneMovingAway() {
        val (_, one) = run(watching, fix(0, 0.0), fix(10, 400.0))
        assertEquals(emptyList(), visits(one), "one fix outside isn't left yet")
        val (_, two) = run(watching, fix(0, 0.0), fix(10, 400.0), fix(11, 700.0))
        assertEquals(listOf(Visit(home.id, VisitKind.LEAVE, 10 * MIN, listOf("fam"))), visits(two))
    }

    @Test
    fun locationJumpsWhileStillAtHomeAreNotLeaving() {
        // A still phone at home, then two stray fixes out on the street at about the same distance, then home again.
        val (_, commands) = run(
            watching,
            fixS(0, 0.0, 0.0),
            fixS(600, 260.0, null, accuracyM = 40.0),
            fixS(630, 255.0, null, accuracyM = 45.0),
            fixS(660, 10.0, 0.0),
            PlaceEvent.Tick(20 * MIN),
        )
        assertEquals(emptyList(), visits(commands))
    }

    private val park = WatchedPlace("own/park", 40.0, -74.0, 400.0, listOf("fam"))
    private val watchingPark = PlaceEvent.SetPlaces(0, listOf(park), PlaceWatch.ANDROID_LIMIT)

    @Test
    fun walkingInArrivesAtOnce() {
        val (_, commands) = run(watching, fixS(0, 500.0, 1.4), fixS(240, 300.0, 1.4), fixS(330, 120.0, 1.3))
        assertEquals(listOf(Visit(home.id, VisitKind.ARRIVE, 330_000, listOf("fam"))), visits(commands))
    }

    @Test
    fun drivingPastIsNoArrival() {
        val (_, commands) = run(watching, fixS(0, -800.0, 13.0), fixS(60, -100.0, 13.0), fixS(70, 30.0, 13.0), fixS(80, 160.0, 13.0), fixS(120, 700.0, 13.0), PlaceEvent.Tick(30 * MIN))
        assertEquals(emptyList(), visits(commands))
    }

    @Test
    fun aRedLightInsideIsNoArrival() {
        val (_, commands) = run(
            watching,
            fixS(0, -800.0, 13.0),
            fixS(50, -20.0, 6.0),
            fixS(60, 0.0, 0.0),
            fixS(100, 0.0, 0.0), // 40 s at the light
            fixS(110, 60.0, 8.0),
            fixS(150, 600.0, 14.0),
            PlaceEvent.Tick(30 * MIN),
        )
        assertEquals(emptyList(), visits(commands))
    }

    @Test
    fun parkingCountsOnceTheCarHasStoppedAMinute() {
        val (s, early) = run(watching, fixS(0, -800.0, 13.0), fixS(55, -30.0, 5.0), fixS(60, 0.0, 0.0), fixS(90, 2.0, 0.0))
        assertEquals(emptyList(), visits(early), "half a minute stopped could still be a light")
        assertEquals(120_000L, s.wakeAtMs)
        val (_, later) = run(PlaceEvent.Tick(120_000), start = s)
        assertEquals(listOf(Visit(home.id, VisitKind.ARRIVE, 55_000, listOf("fam"))), visits(later))
    }

    @Test
    fun gettingOutAndWalkingCountsAtOnce() {
        // Parked at 60 s; the activity sensor says walking at 85 s: arrived then, not a minute after parking.
        val (_, commands) = run(
            watching,
            fixS(0, -800.0, 13.0),
            fixS(55, -30.0, 5.0),
            fixS(60, 0.0, 0.0),
            PlaceEvent.Moving(85_000, Activity.WALKING, 85_000),
        )
        assertEquals(listOf(Visit(home.id, VisitKind.ARRIVE, 55_000, listOf("fam"))), visits(commands))
        // Walking that the sensor saw before the car stopped says nothing about getting out.
        val (_, early) = run(watching, fixS(0, -800.0, 13.0), PlaceEvent.Moving(30_000, Activity.WALKING, 30_000), fixS(55, -30.0, 5.0), fixS(60, 0.0, 0.0))
        assertEquals(emptyList(), visits(early))
    }

    @Test
    fun aShortDropOffIsNoArrival() {
        val (_, commands) = run(watching, fixS(0, -800.0, 13.0), fixS(55, -20.0, 4.0), fixS(60, 0.0, 0.0), fixS(85, 0.0, 0.0), fixS(95, 50.0, 6.0), fixS(130, 600.0, 13.0), PlaceEvent.Tick(30 * MIN))
        assertEquals(emptyList(), visits(commands))
    }

    @Test
    fun parkingAtTheEdgeAndWalkingInArrives() {
        // Parked just outside the circle at 60 s and walked in: inside at 150 s, a minute and a half on foot by then.
        val (_, commands) = run(watching, fixS(0, -900.0, 13.0), fixS(60, -170.0, 0.0), fixS(150, -100.0, 1.3))
        assertEquals(listOf(Visit(home.id, VisitKind.ARRIVE, 150_000, listOf("fam"))), visits(commands))
        // Straight in within the minute: the car's stop wait applies, from the first slow fix inside.
        val (s, _) = run(watching, fixS(0, -900.0, 13.0), fixS(60, -170.0, 0.0), fixS(90, -120.0, 1.3))
        assertEquals(150_000L, s.wakeAtMs)
    }

    @Test
    fun aTrafficJamInABigPlaceIsNoArrivalButParkingThereIs() {
        val jam = run(
            watchingPark,
            fixS(0, -1_500.0, 12.0),
            fixS(90, -350.0, 1.0),
            fixS(130, -330.0, 0.0),
            fixS(170, -300.0, 1.5),
            fixS(210, -290.0, 0.0), // two minutes creeping and stopping inside
            fixS(250, -200.0, 9.0),
            fixS(300, 600.0, 13.0),
            PlaceEvent.Tick(30 * MIN),
        )
        assertEquals(emptyList(), visits(jam.second))
        val (s, _) = run(watchingPark, fixS(0, -1_500.0, 12.0), fixS(90, -350.0, 0.5), fixS(150, -345.0, 0.0))
        assertEquals((90 + 180) * 1000L, s.wakeAtMs, "three minutes stopped in a big place")
        val (_, parked) = run(PlaceEvent.Tick(270_000), start = s)
        assertEquals(1, visits(parked).size)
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

    @Test
    fun nothingIsRecordedWhileNoCircleHearsAboutThePlaceAndNoVisitComesLater() {
        // Hidden, Nothing, a break everywhere, or the place's switch off: the app watches it with nobody to tell.
        val quiet = home.copy(reportTo = emptyList())
        val (s, commands) = run(
            PlaceEvent.SetPlaces(0, listOf(quiet), PlaceWatch.ANDROID_LIMIT),
            fix(0, 2_000.0),
            fix(10, 0.0),
            fix(11, 20.0),
        )
        assertEquals(emptyList(), visits(commands), "an arrival nobody may hear about is not kept")
        assertEquals(Presence.INSIDE, s.status.getValue(home.id).presence)
        // The break ends while they're still home: that is not a new arrival.
        val (_, after) = run(watching, fix(20, 10.0), fix(21, 15.0), start = s)
        assertEquals(emptyList(), visits(after), "the end of a break doesn't send an arrival from during it")
    }

    @Test
    fun turningArrivalsOnHalfwayThroughAnArrivalTellsNobodyAboutIt() {
        // Their car stops at home with arrivals off; they say yes 20 seconds later, before the stop has lasted a minute.
        val off = PlaceEvent.SetPlaces(0, listOf(home.copy(reportTo = emptyList())), PlaceWatch.ANDROID_LIMIT)
        val on = PlaceEvent.SetPlaces(620_000, listOf(home), PlaceWatch.ANDROID_LIMIT)
        val (s, commands) = run(off, fixS(300, 5_000.0, 12.0), fixS(590, 400.0, 12.0), fixS(600, 20.0, 0.0), on, fixS(670, 20.0, 0.0))
        assertEquals(emptyList(), visits(commands), "an arrival from before the yes")
        assertEquals(Presence.INSIDE, s.status.getValue(home.id).presence)
        // Leaving afterwards is after the yes, so Family hears.
        val (_, after) = run(fixS(3_600, 400.0, 12.0), fixS(3_630, 900.0, 12.0), start = s)
        assertEquals(listOf(VisitKind.LEAVE to listOf("fam")), visits(after).map { it.kind to it.reportTo })
    }

    @Test
    fun turningArrivalsOnHalfwayThroughLeavingTellsNobodyAboutIt() {
        val off = PlaceEvent.SetPlaces(0, listOf(home.copy(reportTo = emptyList())), PlaceWatch.ANDROID_LIMIT)
        val on = PlaceEvent.SetPlaces(620_000, listOf(home), PlaceWatch.ANDROID_LIMIT)
        val (_, commands) = run(off, fixS(0, 0.0, 0.0), fixS(600, 300.0, 1.0), on, fixS(660, 400.0, 1.0))
        assertEquals(emptyList(), visits(commands))
    }

    @Test
    fun aPlaceListHandedOverAgainHalfwayStillTellsTheCirclesThatHeardAllAlong() {
        val again = PlaceEvent.SetPlaces(620_000, listOf(home.copy(reportTo = listOf("fam", "friends"))), PlaceWatch.ANDROID_LIMIT)
        val (_, commands) = run(watching, fixS(300, 5_000.0, 12.0), fixS(590, 400.0, 12.0), fixS(600, 20.0, 0.0), again, fixS(670, 20.0, 0.0))
        assertEquals(listOf(Visit(home.id, VisitKind.ARRIVE, 600_000, listOf("fam"))), visits(commands))
    }

    @Test
    fun aVisitSentAfterHiddenAndBackGoesOnlyToCirclesThatHeardBothThenAndNow() {
        // Kept while Family heard; then Hidden for a while; then sharing again, now with Friends too. When it finally
        // goes, it is judged by the narrower of the two: who heard when it happened and who hears now.
        val back = PlaceWatch.process(
            PlacesState(),
            PlaceEvent.SetPlaces(9, listOf(home.copy(reportTo = listOf("fam", "friends"))), PlaceWatch.ANDROID_LIMIT),
        ).state
        assertEquals(listOf("fam"), PlaceWatch.audienceNow(back, home.id, listOf("fam")))
        // Back, but only to Friends: Family, which heard then, has stopped hearing, so nobody is told.
        val friendsOnly = PlaceWatch.process(
            PlacesState(),
            PlaceEvent.SetPlaces(10, listOf(home.copy(reportTo = listOf("friends"))), PlaceWatch.ANDROID_LIMIT),
        ).state
        assertEquals(emptyList(), PlaceWatch.audienceNow(friendsOnly, home.id, listOf("fam")))
    }

    @Test
    fun aKeptVisitGoesOnlyToCirclesThatStillHearWhenItIsSent() {
        val two = home.copy(reportTo = listOf("fam", "friends"))
        val state = PlaceWatch.process(PlacesState(), PlaceEvent.SetPlaces(0, listOf(two), PlaceWatch.ANDROID_LIMIT)).state
        assertEquals(listOf("fam", "friends"), PlaceWatch.audienceNow(state, home.id, listOf("friends", "fam")))
        // A break from Family started after the arrival, before it was sent.
        val noFam = PlaceWatch.process(state, PlaceEvent.SetPlaces(1, listOf(home.copy(reportTo = listOf("friends"))), PlaceWatch.ANDROID_LIMIT)).state
        assertEquals(listOf("friends"), PlaceWatch.audienceNow(noFam, home.id, listOf("fam", "friends")))
        // Gone Hidden before it was sent: nobody, so it isn't sent at all.
        val hidden = PlaceWatch.process(state, PlaceEvent.SetPlaces(2, listOf(home.copy(reportTo = emptyList())), PlaceWatch.ANDROID_LIMIT)).state
        assertEquals(emptyList(), PlaceWatch.audienceNow(hidden, home.id, listOf("fam", "friends")))
        // A circle that started hearing since isn't told about an arrival from before.
        val joined = PlaceWatch.process(state, PlaceEvent.SetPlaces(3, listOf(home.copy(reportTo = listOf("fam", "work"))), PlaceWatch.ANDROID_LIMIT)).state
        assertEquals(listOf("fam"), PlaceWatch.audienceNow(joined, home.id, listOf("fam")))
        // No longer watched at all (left the circle, deleted the place): nobody.
        val gone = PlaceWatch.process(state, PlaceEvent.SetPlaces(4, emptyList(), PlaceWatch.ANDROID_LIMIT)).state
        assertEquals(emptyList(), PlaceWatch.audienceNow(gone, home.id, listOf("fam")))
        assertEquals(listOf("fam", "friends"), PlaceWatch.hearingNow(state, home.id))
        assertEquals(emptyList(), PlaceWatch.hearingNow(gone, home.id))
    }

    @Test
    fun theJsonDoorAnswersWhoMayHearForIphones() {
        val state = PlaceWatch.process(PlacesState(), PlaceEvent.SetPlaces(0, listOf(home), PlaceWatch.ANDROID_LIMIT)).state
        val saved = PlacesCodec.encode(state)
        assertEquals("[\"fam\"]", PlacesJson().audienceNow(saved, home.id, "[\"fam\",\"friends\"]"))
        assertEquals("[]", PlacesJson().audienceNow(saved, "own/elsewhere", "[\"fam\"]"))
        assertEquals("[\"fam\"]", PlacesJson().hearingNow(saved, home.id))
    }

    // A small place (owner, Dec 27: 200 ft, 60 m, is the smallest): the phone's geofence stays 100 m, and only fixes
    // inside the place itself count.
    private val smallHome = WatchedPlace("own/small", 40.0, -74.0, 60.0, listOf("fam"))
    private val watchingSmall = PlaceEvent.SetPlaces(0, listOf(smallHome), PlaceWatch.ANDROID_LIMIT)

    @Test
    fun aSmallPlaceGetsA100MetreGeofence() {
        val (_, commands) = run(watchingSmall)
        val fences = commands.filterIsInstance<PlaceCommand.RegisterFences>().last()
        assertEquals(100.0, fences.places.single().fenceM)
        assertEquals(60.0, fences.places.single().radiusM)
        assertEquals(150.0, home.fenceM, "a place 100 m or bigger keeps its own size")
    }

    @Test
    fun aSmallPlaceArrivesWithAnIndoorFixNearTheMiddle() {
        // Walked in: a 40 m indoor fix 25 m from the pin is inside 60 m (25 + 20 <= 60).
        val (_, commands) = run(
            watchingSmall,
            fixS(0, 500.0, 1.4, smallHome),
            fixS(240, 200.0, 1.4, smallHome),
            PlaceEvent.Fence(300_000, smallHome.id, entered = true, atMs = 300_000),
            fixS(330, 25.0, 1.2, smallHome, accuracyM = 40.0),
        )
        assertEquals(listOf(Visit(smallHome.id, VisitKind.ARRIVE, 300_000, listOf("fam"))), visits(commands))
    }

    @Test
    fun theHouseNextDoorIsNoArrivalAtASmallPlace() {
        // Inside the 100 m geofence, but stopped 85 m away: the geofence fires, the fixes never come inside 60 m.
        val (s, commands) = run(
            watchingSmall,
            fixS(0, 800.0, 13.0, smallHome),
            PlaceEvent.Fence(60_000, smallHome.id, entered = true, atMs = 60_000),
            fixS(70, 85.0, 0.0, smallHome, accuracyM = 15.0),
            fixS(200, 85.0, 0.0, smallHome, accuracyM = 15.0),
            PlaceEvent.Tick(40 * MIN),
        )
        assertEquals(emptyList(), visits(commands))
        assertTrue(s.status.getValue(smallHome.id).presence != Presence.INSIDE)
    }

    @Test
    fun theJsonDoorTellsIosTheGeofenceSize() {
        val reply = PlacesJson().process(
            null,
            """{"type": "places", "nowMs": 1, "limit": 20, "places": [{"id": "own/small", "lat": 40.0, "lon": -74.0, "radiusM": 60.0, "reportTo": []}]}""",
        )
        assertTrue("\"fenceM\":100.0" in reply, reply)
    }
}
