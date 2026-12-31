package dev.moondreams.waybi.tracking

import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject

/*
 * Arriving at and leaving places (#1605), beside the tracking core and in the same style: `PlaceWatch.process(state,
 * event)` returns the next state and commands, never reads a clock, and its state is saved after every event.
 *
 * The app hands over the places to watch (which places, and which circles hear about each, is the app's choice:
 * `src/places/watchList.ts`). The phone's geofences and its ordinary fixes are both evidence, and neither alone is
 * trusted: a crossing becomes a visit only after it has lasted a while, with a fix to back it, and with nothing newer
 * saying otherwise. Each place's visit is recorded once, dated to when the crossing began.
 */

@Serializable
data class WatchedPlace(
    val id: String,
    val lat: Double,
    val lon: Double,
    val radiusM: Double,
    /** The circles that hear about it; empty for a place kept for the person's own day. */
    val reportTo: List<String> = emptyList(),
) {
    /**
     * The size of the phone's own geofence for this place: never under [PlaceWatch.MIN_FENCE_M], which Android and iOS
     * need to wake the phone reliably. A smaller place (down to 60 m, owner, Dec 27) is woken by this bigger circle,
     * and only fixes inside the place itself ([radiusM]) count as arriving.
     */
    val fenceM: Double get() = maxOf(radiusM, PlaceWatch.MIN_FENCE_M)
}

@Serializable
enum class Presence { INSIDE, OUTSIDE }

@Serializable
enum class VisitKind { ARRIVE, LEAVE }

/**
 * A crossing being confirmed: since when, and what backs it so far. For arriving, [slowSinceMs] is when the phone
 * started moving at walking pace or less inside (null while it moves faster); for leaving, [lastOutM] is how far out
 * the newest fix was and [away] counts fixes that were farther out than the one before.
 */
@Serializable
data class Crossing(
    val kind: VisitKind,
    val sinceMs: Long,
    val fixes: Int = 0,
    val fence: Boolean = false,
    val slowSinceMs: Long? = null,
    /** The phone had already been moving at walking pace for a minute when it slowed inside: it came on foot. */
    val onFoot: Boolean = false,
    val lastOutM: Double? = null,
    val away: Int = 0,
    /**
     * Set once the app's places change while this is under way: the circles that heard about the place until then. A
     * circle that starts hearing halfway isn't told, since the visit is dated to before it could hear. Null: no change.
     */
    val heardBy: List<String>? = null,
)

@Serializable
data class PlaceStatus(
    /** Null until a fix first says which side the phone is on (that first answer records nothing). */
    val presence: Presence? = null,
    /** When the newest evidence for this place was measured; older evidence arriving late is ignored. */
    val lastEvidenceMs: Long? = null,
    val crossing: Crossing? = null,
)

/** The area around the phone inside which no place left off the phone's geofences can start. */
@Serializable
data class Ring(val lat: Double, val lon: Double, val radiusM: Double)

@Serializable
data class PlacesState(
    val places: List<WatchedPlace> = emptyList(),
    val status: Map<String, PlaceStatus> = emptyMap(),
    /** How many geofences the phone allows the app. */
    val limit: Int = PlaceWatch.ANDROID_LIMIT,
    val registered: List<String> = emptyList(),
    val ring: Ring? = null,
    val lastFix: Point? = null,
    val wakeAtMs: Long? = null,
    /** The newest fix as it came, for a speed when a fix carries none. */
    val prevFix: Point? = null,
    /** When a fix last showed driving speed: an arrival straight from driving waits for the car to stay stopped. */
    val lastDriveMs: Long? = null,
    /** Since when every fix with a speed has been at walking pace or less; null after a faster one. */
    val slowRunSinceMs: Long? = null,
)

/** One visit, recorded once. */
@Serializable
data class Visit(val placeId: String, val kind: VisitKind, val atMs: Long, val reportTo: List<String>)

sealed interface PlaceEvent {
    val nowMs: Long

    /** The app's places changed, or the app opened: the whole list, and the phone's geofence limit. */
    data class SetPlaces(override val nowMs: Long, val places: List<WatchedPlace>, val limit: Int) : PlaceEvent

    /** A fix the tracking adapter already has (any source); fixes the core would ignore are fine to send. */
    data class Fix(override val nowMs: Long, val point: Point) : PlaceEvent

    /** A geofence crossing, measured at [atMs] (which can be well before it is delivered). */
    data class Fence(override val nowMs: Long, val placeId: String, val entered: Boolean, val atMs: Long) : PlaceEvent

    /**
     * The phone's activity sensor, when it is sure (adapters send only confident readings): walking after a stop inside
     * means the person got out, so the arrival counts at once; driving counts like a fix at driving speed.
     */
    data class Moving(override val nowMs: Long, val activity: Activity, val atMs: Long) : PlaceEvent

    /** The phone left the [Ring]: time to pick the nearest places again. */
    data class LeftRing(override val nowMs: Long) : PlaceEvent

    /** The wake asked for with [PlaceCommand.ScheduleWake]. */
    data class Tick(override val nowMs: Long) : PlaceEvent

    /** Tracking stopped: fences come down, and crossings under way are dropped (nothing can back them now). */
    data class Pause(override val nowMs: Long) : PlaceEvent
}

sealed interface PlaceCommand {
    /** Register exactly these geofences (replacing the earlier ones), and the ring when some were left out. */
    data class RegisterFences(val places: List<WatchedPlace>, val ring: Ring?) : PlaceCommand

    /** Keep this visit (and send it on); it is never repeated. */
    data class RecordVisit(val visit: Visit) : PlaceCommand

    /** Send a [PlaceEvent.Tick] at [atMs]; null cancels it. */
    data class ScheduleWake(val atMs: Long?) : PlaceCommand
}

data class PlacesResult(val state: PlacesState, val commands: List<PlaceCommand>)

object PlaceWatch {
    const val ANDROID_LIMIT = 100
    const val IOS_LIMIT = 20

    /*
     * No fixed wait (owner, Dec 25: "These should be immediate"). Arriving counts at once on foot: the first fix inside
     * at walking pace or less, with no driving in the minute before. Straight from driving, the car has to stay
     * stopped (no fix faster than walking pace) for [STOP_MS], or [STOP_BIG_MS] in a big place, so a red light or a
     * traffic jam inside the circle isn't an arrival. Leaving counts once two fixes outside show the phone moving
     * away, or the phone's own exit and a fix outside agree. With no speed to go on, the stop waits apply.
     */

    /** Faster than this (about 5.6 mph) is driving or cycling, not walking. */
    const val WALK_MAX_MPS = 2.5

    /** No driving fix in this long before the phone slowed: it came on foot. */
    const val ON_FOOT_MS = 60_000L

    /** How long a car stays stopped inside a place before it counts as arrived. */
    const val STOP_MS = 60_000L

    /** The same in a big place, where a traffic jam inside the circle is likelier. */
    const val STOP_BIG_MS = 3 * 60_000L

    /** From this size up a place is big. */
    const val BIG_PLACE_M = 250.0

    /** Two fixes outside with no clear movement away still count as left after this long. */
    const val LEAVE_HOLD_MS = 2 * 60_000L

    /** A fix farther out than the one before by more than this (and its accuracy) shows the phone moving away. */
    const val AWAY_STEP_M = 10.0

    /** A speed is worked out from two fixes only when they are this close in time. */
    const val SPEED_FROM_FIXES_MIN_MS = 5_000L
    const val SPEED_FROM_FIXES_MAX_MS = 2 * 60_000L

    /** The newest fix is kept again for speeds only after it moved this far or this long. */
    const val PREV_FIX_M = 10.0
    const val PREV_FIX_MS = 30_000L

    /** A crossing nothing has backed up after this long is dropped. */
    const val CROSSING_GIVES_UP_MS = 30 * 60_000L

    /** Past the edge by this much (beyond half the fix's accuracy) before a fix counts as out. */
    const val EXIT_MARGIN_M = 50.0

    /** Fixes less accurate than this say nothing about which side of an edge the phone is on. */
    const val MAX_ACCURACY_M = 100.0

    /** The smallest re-pick ring; phones don't notice a smaller geofence reliably. */
    const val MIN_RING_M = 100.0

    /** The smallest geofence the phone registers; Android advises 100 to 150 m (docs/waybi/algorithm.md). */
    const val MIN_FENCE_M = 100.0

    private enum class Side { IN, OUT }

    /** Fixes on the side the phone is already on refresh what is known at most this often, so a still phone saves rarely. */
    const val REFRESH_EVIDENCE_MS = 60_000L

    /** The phone's own spot for picking places is kept again only after it moved this far or this long. */
    const val REFIX_M = 25.0
    const val REFIX_MS = 5 * 60_000L

    fun process(state: PlacesState, event: PlaceEvent): PlacesResult = process(state, event, forcePick = false)

    private fun process(state: PlacesState, event: PlaceEvent, forcePick: Boolean): PlacesResult {
        val now = event.nowMs
        val commands = mutableListOf<PlaceCommand>()
        if (event is PlaceEvent.Pause) {
            val paused = state.copy(
                status = state.status.mapValues { it.value.copy(crossing = null) },
                registered = emptyList(),
                ring = null,
                wakeAtMs = null,
            )
            return PlacesResult(paused, listOfNotNull(if (state.wakeAtMs != null) PlaceCommand.ScheduleWake(null) else null))
        }
        // A crossing that was already due when this evidence was measured counts first, so a phone iOS kept asleep
        // past the wake doesn't lose a visit to the next fix.
        val evidenceAt = when (event) {
            is PlaceEvent.Fix -> event.point.atMs
            is PlaceEvent.Fence -> event.atMs
            else -> null
        }
        val confirmedFirst = evidenceAt?.let { confirm(state, it, commands) } ?: state
        var s = when (event) {
            is PlaceEvent.SetPlaces -> {
                val ids = event.places.map { it.id }.toSet()
                val heard = state.places.associate { it.id to it.reportTo }
                val status = state.status.filterKeys { it in ids }.mapValues { (id, st) ->
                    val c = st.crossing
                    if (c == null || c.heardBy != null) st else st.copy(crossing = c.copy(heardBy = heard[id].orEmpty()))
                }
                state.copy(places = event.places, limit = event.limit.coerceAtLeast(1), status = status)
            }
            is PlaceEvent.Fix -> fix(confirmedFirst, event.point)
            is PlaceEvent.Fence -> fence(confirmedFirst, event)
            is PlaceEvent.Moving -> moving(confirmedFirst, event)
            is PlaceEvent.LeftRing, is PlaceEvent.Tick, is PlaceEvent.Pause -> state
        }
        s = confirm(s, now, commands)
        s = pick(state, s, force = forcePick || event is PlaceEvent.SetPlaces || event is PlaceEvent.LeftRing, commands)
        val wake = nextWake(s)
        if (wake != s.wakeAtMs) {
            commands += PlaceCommand.ScheduleWake(wake)
            s = s.copy(wakeAtMs = wake)
        }
        return PlacesResult(s, commands)
    }

    /** After a restart (the phone restarted, or the app was updated): register the fences again and ask for the wake again. */
    /**
     * Who may hear about a kept visit now, as it is about to be sent: the circles it was recorded for that still hear
     * about its place. Empty when the person has since gone Hidden, set Nothing, started a break, turned the place's
     * switch off or no longer watches the place; such a visit is never sent. A circle added since isn't told.
     */
    fun audienceNow(state: PlacesState, placeId: String, reportTo: List<String>): List<String> {
        val now = state.places.firstOrNull { it.id == placeId }?.reportTo?.toSet() ?: return emptyList()
        return reportTo.filter { it in now }.distinct().sorted()
    }

    /** The circles that hear about a watched place right now (empty if none, or it isn't watched): for a test visit. */
    fun hearingNow(state: PlacesState, placeId: String): List<String> =
        state.places.firstOrNull { it.id == placeId }?.reportTo?.distinct()?.sorted() ?: emptyList()

    fun restore(state: PlacesState, nowMs: Long): PlacesResult {
        if (state.places.isEmpty()) return process(state.copy(wakeAtMs = null), PlaceEvent.Tick(nowMs))
        // Picked again from scratch, so the fences go up even when the same ones were up before the restart.
        return process(state.copy(registered = emptyList(), ring = null, wakeAtMs = null), PlaceEvent.Tick(nowMs), forcePick = true)
    }

    private fun side(place: WatchedPlace, p: Point): Side? {
        if (p.accuracyM > MAX_ACCURACY_M) return null
        val d = distanceM(p, Point(0, place.lat, place.lon, 0.0))
        return when {
            d + p.accuracyM / 2 <= place.radiusM -> Side.IN
            d - p.accuracyM / 2 >= place.radiusM + EXIT_MARGIN_M -> Side.OUT
            else -> null // too close to the edge to say
        }
    }

    /** The fix's own speed, or one worked out from the fix before it when they are close in time; null when unknown. */
    private fun speedOf(prev: Point?, p: Point): Double? {
        p.speedMps?.let { return it }
        if (prev == null) return null
        val dt = p.atMs - prev.atMs
        if (dt < SPEED_FROM_FIXES_MIN_MS || dt > SPEED_FROM_FIXES_MAX_MS) return null
        return distanceM(prev, p) / (dt / 1000.0)
    }

    private fun fix(state: PlacesState, p: Point): PlacesState {
        if (p.accuracyM > MAX_ACCURACY_M) return state
        val prev = state.prevFix
        val speed = if (prev != null && p.atMs <= prev.atMs) null else speedOf(prev, p)
        val fast = speed != null && speed > WALK_MAX_MPS
        val lastDrive = if (fast) maxOf(p.atMs, state.lastDriveMs ?: 0) else state.lastDriveMs
        val slowRun = when {
            fast -> null
            speed != null -> state.slowRunSinceMs ?: p.atMs
            else -> state.slowRunSinceMs
        }
        // On foot: never seen driving, or seen at walking pace for a minute since.
        val onFoot = lastDrive == null || (slowRun != null && slowRun <= p.atMs - ON_FOOT_MS)
        val status = state.places.associate { place ->
            val st = state.status[place.id] ?: PlaceStatus()
            val side = side(place, p)
            place.id to if (side == null) st else evidence(st, side, p.atMs, fromFence = false, move = Move(speed, distanceM(p, Point(0, place.lat, place.lon, 0.0)), p.accuracyM, onFoot))
        }
        val keepPrev = prev == null || p.atMs - prev.atMs >= PREV_FIX_MS || (p.atMs > prev.atMs && distanceM(prev, p) >= PREV_FIX_M)
        val last = state.lastFix
        val newest = when {
            last == null -> p
            last.atMs >= p.atMs -> last
            distanceM(last, p) < REFIX_M && p.atMs - last.atMs < REFIX_MS -> last
            else -> p
        }
        return state.copy(
            status = status,
            lastFix = newest,
            prevFix = if (keepPrev) p else prev,
            lastDriveMs = lastDrive,
            slowRunSinceMs = slowRun,
        )
    }

    private fun moving(state: PlacesState, e: PlaceEvent.Moving): PlacesState = when (e.activity) {
        Activity.WALKING -> state.copy(status = state.status.mapValues { (_, st) ->
            val c = st.crossing
            if (c != null && c.kind == VisitKind.ARRIVE && c.slowSinceMs != null && e.atMs >= c.slowSinceMs) {
                st.copy(crossing = c.copy(onFoot = true))
            } else st
        })
        Activity.DRIVING -> state.copy(lastDriveMs = maxOf(e.atMs, state.lastDriveMs ?: 0), slowRunSinceMs = null)
        else -> state
    }

    /** What a fix says about moving: its speed (null when unknown), how far it is from the place's centre, and how sure. */
    private data class Move(val speedMps: Double?, val fromCentreM: Double, val accuracyM: Double, val onFoot: Boolean)

    private fun fence(state: PlacesState, e: PlaceEvent.Fence): PlacesState {
        if (state.places.none { it.id == e.placeId }) return state
        val st = state.status[e.placeId] ?: PlaceStatus()
        val side = if (e.entered) Side.IN else Side.OUT
        return state.copy(status = state.status + (e.placeId to evidence(st, side, e.atMs, fromFence = true)))
    }

    /** One piece of evidence about one place. Evidence older than what is already known changes nothing. */
    private fun evidence(st: PlaceStatus, side: Side, atMs: Long, fromFence: Boolean, move: Move? = null): PlaceStatus {
        if (st.lastEvidenceMs != null && atMs < st.lastEvidenceMs) return st
        val seen = st.copy(lastEvidenceMs = atMs)
        val matches = (side == Side.IN && st.presence == Presence.INSIDE) || (side == Side.OUT && st.presence == Presence.OUTSIDE)
        if (matches) {
            // Still on the side it was on: nothing new to keep, unless a crossing ends (drift or a drive past) or it's
            // been a minute.
            val recent = st.lastEvidenceMs != null && atMs - st.lastEvidenceMs < REFRESH_EVIDENCE_MS
            return if (st.crossing == null && recent) st else seen.copy(crossing = null)
        }
        val kind = if (side == Side.IN) VisitKind.ARRIVE else VisitKind.LEAVE
        val fenced = st.crossing?.takeIf { it.fence && it.kind == kind }
        if (st.presence == null && !fromFence && fenced == null) {
            // The first fix only says where the phone is; being at home when tracking starts is not arriving home.
            return seen.copy(presence = if (side == Side.IN) Presence.INSIDE else Presence.OUTSIDE, crossing = null)
        }
        val c = st.crossing?.takeIf { it.kind == kind } ?: Crossing(kind, atMs)
        if (fromFence || move == null) return seen.copy(crossing = c.copy(fence = c.fence || fromFence))
        val moved = when (kind) {
            VisitKind.ARRIVE -> when {
                move.speedMps == null -> c
                move.speedMps > WALK_MAX_MPS -> c.copy(slowSinceMs = null)
                c.slowSinceMs != null -> c
                else -> c.copy(slowSinceMs = atMs, onFoot = move.onFoot)
            }
            VisitKind.LEAVE -> {
                val step = c.lastOutM?.let { move.fromCentreM - it }
                val away = if (step != null && step > maxOf(AWAY_STEP_M, move.accuracyM)) c.away + 1 else c.away
                c.copy(lastOutM = move.fromCentreM, away = away)
            }
        }
        return seen.copy(crossing = moved.copy(fixes = moved.fixes + 1))
    }

    private fun stopFor(place: WatchedPlace) = if (place.radiusM >= BIG_PLACE_M) STOP_BIG_MS else STOP_MS

    /** When a crossing counts as a visit, or null while nothing backs it enough yet. */
    private fun dueAt(c: Crossing, place: WatchedPlace, lastDriveMs: Long?): Long? = when (c.kind) {
        VisitKind.ARRIVE -> {
            val slow = c.slowSinceMs
            when {
                slow != null && c.onFoot -> slow
                slow != null -> slow + stopFor(place)
                // No speed to go on (a geofence and one fix, or fixes far apart): the stop wait from the first sign.
                backed(c) && (lastDriveMs == null || lastDriveMs < c.sinceMs) -> c.sinceMs + stopFor(place)
                else -> null
            }
        }
        VisitKind.LEAVE -> when {
            (c.fence && c.fixes >= 1) || (c.fixes >= 2 && c.away >= 1) -> c.sinceMs
            c.fixes >= 2 -> c.sinceMs + LEAVE_HOLD_MS
            else -> null
        }
    }

    /** A fix and something else (another fix or the geofence) both back it. */
    private fun backed(c: Crossing) = c.fixes >= 2 || (c.fixes >= 1 && c.fence)

    private fun confirm(state: PlacesState, now: Long, commands: MutableList<PlaceCommand>): PlacesState {
        val status = state.status.mapValues { (id, st) ->
            val c = st.crossing ?: return@mapValues st
            val place = state.places.first { it.id == id }
            val due = dueAt(c, place, state.lastDriveMs)
            when {
                due != null && now >= due -> {
                    // Nothing is kept or sent while no circle hears about this place (Hidden, Nothing, a break, or
                    // "People can hear when I'm here" off): the presence still moves on, so no visit comes later.
                    // Nor to a circle that started hearing while the crossing was under way (arrivals just turned on).
                    val hear = c.heardBy?.let { then -> place.reportTo.filter { it in then } } ?: place.reportTo
                    if (hear.isNotEmpty()) commands += PlaceCommand.RecordVisit(Visit(id, c.kind, c.sinceMs, hear))
                    st.copy(presence = if (c.kind == VisitKind.ARRIVE) Presence.INSIDE else Presence.OUTSIDE, crossing = null)
                }
                now >= c.sinceMs + CROSSING_GIVES_UP_MS -> st.copy(crossing = null)
                else -> st
            }
        }
        return state.copy(status = status)
    }

    private fun nextWake(s: PlacesState): Long? = s.status.mapNotNull { (id, st) ->
        val c = st.crossing ?: return@mapNotNull null
        val place = s.places.firstOrNull { it.id == id } ?: return@mapNotNull null
        dueAt(c, place, s.lastDriveMs) ?: (c.sinceMs + CROSSING_GIVES_UP_MS)
    }.minOrNull()

    private fun edge(place: WatchedPlace, from: Point) =
        (distanceM(from, Point(0, place.lat, place.lon, 0.0)) - place.radiusM).coerceAtLeast(0.0)

    /**
     * Which places get the phone's geofences: all when they fit; otherwise the nearest `limit - 1` and a ring reaching
     * no further than the nearest left-out place's edge. Picks again when the list changes, the phone leaves the ring,
     * or the first fix arrives while some were left out.
     */
    private fun pick(before: PlacesState, s: PlacesState, force: Boolean, commands: MutableList<PlaceCommand>): PlacesState {
        val firstFixWhileCrowded = before.lastFix == null && s.lastFix != null && s.places.size > s.limit
        val outsideRing = s.ring != null && s.lastFix != null &&
            distanceM(s.lastFix, Point(0, s.ring.lat, s.ring.lon, 0.0)) > s.ring.radiusM
        if (!force && !firstFixWhileCrowded && !outsideRing) return s
        val (ids, ring) = choose(s)
        if (ids == s.registered && ring == s.ring) return s
        val next = s.copy(registered = ids, ring = ring)
        commands += register(next)
        return next
    }

    private fun choose(s: PlacesState): Pair<List<String>, Ring?> {
        val from = s.lastFix
        if (s.places.size <= s.limit) return s.places.map { it.id } to null
        if (from == null) return s.places.take(s.limit).map { it.id } to null
        val byEdge = s.places.map { it to edge(it, from) }.sortedWith(compareBy({ it.second }, { it.first.id }))
        val kept = byEdge.take(s.limit - 1).map { it.first.id }
        val firstLeft = byEdge[s.limit - 1].second
        return kept to Ring(from.lat, from.lon, maxOf(MIN_RING_M, firstLeft))
    }

    private fun register(s: PlacesState) = PlaceCommand.RegisterFences(s.places.filter { it.id in s.registered }, s.ring)
}

/** How adapters save the place watch between events. A state that no longer reads starts fresh. */
object PlacesCodec {
    private val json = Json { ignoreUnknownKeys = true }

    fun encode(state: PlacesState): String = json.encodeToString(PlacesState.serializer(), state)

    fun decode(text: String?): PlacesState =
        text?.let { runCatching { json.decodeFromString(PlacesState.serializer(), it) }.getOrNull() } ?: PlacesState()

    fun encodePlaces(places: List<WatchedPlace>): String =
        json.encodeToString(ListSerializer(WatchedPlace.serializer()), places)

    fun decodePlaces(text: String): List<WatchedPlace> =
        json.decodeFromString(ListSerializer(WatchedPlace.serializer()), text)

    fun encodeVisit(visit: Visit): String = json.encodeToString(Visit.serializer(), visit)
}

/**
 * The place watch behind a text-only door, for iOS (as [JsonEngine] is for tracking).
 *
 * Event: `{"type": "places", "nowMs": 1, "limit": 20, "places": [{"id": "own/p1", "lat": 0.0, "lon": 0.0,
 * "radiusM": 150.0, "reportTo": ["c1"]}]}`, `{"type": "fix", "nowMs": 1, "atMs": 1, "lat": 0.0, "lon": 0.0,
 * "accuracyM": 10.0}`, `{"type": "fence", "nowMs": 1, "placeId": "own/p1", "entered": true, "atMs": 1}`,
 * `{"type": "leftRing", "nowMs": 1}`, `{"type": "tick", "nowMs": 1}`, `{"type": "pause", "nowMs": 1}`.
 *
 * Reply: `{"state": "<saved state>", "commands": [{"type": "fences", "places": [... each with "fenceM"], "ring": {"lat": 0.0, "lon": 0.0,
 * "radiusM": 900.0} | null}, {"type": "visit", "visit": {"placeId": "own/p1", "kind": "ARRIVE", "atMs": 1,
 * "reportTo": ["c1"]}}, {"type": "wake", "atMs": 1 | null}]}`.
 */
class PlacesJson {
    private val json = Json { ignoreUnknownKeys = true }

    @Throws(Throwable::class)
    fun process(savedState: String?, eventJson: String): String =
        reply(PlaceWatch.process(PlacesCodec.decode(savedState), event(eventJson)))

    @Throws(Throwable::class)
    fun restore(savedState: String?, nowMs: Long): String = reply(PlaceWatch.restore(PlacesCodec.decode(savedState), nowMs))

    /** [PlaceWatch.audienceNow], with `reportTo` and the answer as JSON arrays of circle ids. */
    @Throws(Throwable::class)
    fun audienceNow(savedState: String?, placeId: String, reportToJson: String): String =
        json.encodeToString(
            ListSerializer(String.serializer()),
            PlaceWatch.audienceNow(PlacesCodec.decode(savedState), placeId, json.decodeFromString(ListSerializer(String.serializer()), reportToJson)),
        )

    /** [PlaceWatch.hearingNow], as a JSON array of circle ids. */
    @Throws(Throwable::class)
    fun hearingNow(savedState: String?, placeId: String): String =
        json.encodeToString(ListSerializer(String.serializer()), PlaceWatch.hearingNow(PlacesCodec.decode(savedState), placeId))

    private fun event(text: String): PlaceEvent {
        val o = json.parseToJsonElement(text) as JsonObject
        fun str(k: String) = (o.getValue(k) as JsonPrimitive).content
        fun long(k: String) = str(k).toDouble().toLong()
        fun dbl(k: String) = str(k).toDouble()
        val now = long("nowMs")
        return when (val type = str("type")) {
            "places" -> PlaceEvent.SetPlaces(
                now,
                json.decodeFromJsonElement(ListSerializer(WatchedPlace.serializer()), o.getValue("places")),
                str("limit").toDouble().toInt(),
            )
            "fix" -> PlaceEvent.Fix(
                now,
                Point(long("atMs"), dbl("lat"), dbl("lon"), dbl("accuracyM"), o["speedMps"]?.let { (it as? JsonPrimitive)?.content?.toDoubleOrNull()?.takeIf { s -> s >= 0 } }),
            )
            "moving" -> PlaceEvent.Moving(now, Activity.valueOf(str("activity")), long("atMs"))
            "fence" -> PlaceEvent.Fence(now, str("placeId"), str("entered") == "true", long("atMs"))
            "leftRing" -> PlaceEvent.LeftRing(now)
            "tick" -> PlaceEvent.Tick(now)
            "pause" -> PlaceEvent.Pause(now)
            else -> error("unknown place event type $type")
        }
    }

    private fun reply(r: PlacesResult): String {
        val commands = r.commands.map { c ->
            when (c) {
                is PlaceCommand.RegisterFences -> buildJsonObject {
                    put("type", JsonPrimitive("fences"))
                    // Each place with the geofence size to register ("fenceM"), which iOS reads.
                    put("places", JsonArray(c.places.map { place ->
                        val o = json.encodeToJsonElement(WatchedPlace.serializer(), place) as JsonObject
                        JsonObject(o + ("fenceM" to JsonPrimitive(place.fenceM)))
                    }))
                    put("ring", c.ring?.let { json.encodeToJsonElement(Ring.serializer(), it) } ?: JsonNull)
                }
                is PlaceCommand.RecordVisit -> buildJsonObject {
                    put("type", JsonPrimitive("visit"))
                    put("visit", json.encodeToJsonElement(Visit.serializer(), c.visit))
                }
                is PlaceCommand.ScheduleWake -> buildJsonObject {
                    put("type", JsonPrimitive("wake"))
                    put("atMs", c.atMs?.let { JsonPrimitive(it) } ?: JsonNull)
                }
            }
        }
        return buildJsonObject {
            put("state", JsonPrimitive(PlacesCodec.encode(r.state)))
            put("commands", JsonArray(commands))
        }.toString()
    }
}
