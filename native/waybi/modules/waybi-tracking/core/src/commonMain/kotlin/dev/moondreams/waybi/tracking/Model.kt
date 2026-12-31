package dev.moondreams.waybi.tracking

import kotlinx.serialization.Serializable

/** Where the phone thinks it is in its day. STOPPED means tracking is off. */
@Serializable
enum class Mode { STOPPED, STATIONARY, CONFIRMING, MOVING }

/**
 * How hard the platform should work for a location, as a wish rather than an API call.
 * Android maps these to Fused Location priorities; iOS to Core Location accuracy and its
 * significant-change and visit services. PASSIVE never asks for a fix of its own.
 */
@Serializable
enum class Profile { OFF, PASSIVE, LOW_POWER, BALANCED, HIGH_ACCURACY }

@Serializable
enum class Activity { STILL, WALKING, CYCLING, DRIVING, UNKNOWN }

@Serializable
enum class Source { GPS, NETWORK, FUSED, PASSIVE }

@Serializable
enum class SyncUrgency { BATCHED, SOON, NOW }

/** How fresh this phone's own last spot is, for the status the app and viewers see. */
@Serializable
enum class Freshness { NO_FIX, FRESH, STALE }

/**
 * Whether anyone should see this phone Live, as the app works it out (circles on Live, Go Live, one-to-one shares,
 * breaks, Nothing, the battery): OFF, ON at the Live pace, or SLOWED to the On the map pace while still sending the
 * Live record, since some viewers read only that record.
 */
@Serializable
enum class LiveMode { OFF, ON, SLOWED }

@Serializable
enum class PersistReason { START, HEARTBEAT, MOVING, STOP, DEMAND }

@Serializable
enum class DiscardReason { TOO_OLD, INACCURATE, OUT_OF_ORDER, IMPLAUSIBLE_JUMP, NOT_TRACKING }

/** One location sample after the adapter normalized it. Times are Unix milliseconds. */
@Serializable
data class Point(
    val atMs: Long,
    val lat: Double,
    val lon: Double,
    val accuracyM: Double,
    val speedMps: Double? = null,
    val source: Source = Source.FUSED,
)

/** Everything that can happen to the core. Each event carries the clock, so the core never reads one. */
sealed interface Event {
    val nowMs: Long

    data class Start(override val nowMs: Long) : Event
    data class Stop(override val nowMs: Long) : Event
    data class Sample(override val nowMs: Long, val point: Point) : Event
    data class ActivityChange(override val nowMs: Long, val activity: Activity, val confidence: Int) : Event

    /** The wake the core asked for with [Command.ScheduleWake] (or any later time). */
    data class Tick(override val nowMs: Long) : Event

    /**
     * The app opened, or tracking picked up after the process died (a restart, power saving, Android ending it).
     * After [TrackingConfig.staleAfterMs] with no fix the phone may be somewhere else entirely: the old spot is let go
     * and a short high-accuracy window gets a fresh one (Dec 24, a phone left 17 hours on its last spot).
     */
    data class Resume(override val nowMs: Long, val opened: Boolean = false) : Event

    /** A viewer wants a fresher spot until [untilMs]; a time in the past ends the wish. */
    data class Demand(override val nowMs: Long, val untilMs: Long) : Event
    data class Connectivity(override val nowMs: Long, val online: Boolean) : Event

    /**
     * The app's answer to whether this phone should be sending Live, good until [untilMs]: the app renews it while it
     * holds, and the core turns Live off by itself when it runs out, so a share that ended while the app was closed,
     * or a restart, never leaves Live running.
     */
    data class Live(override val nowMs: Long, val mode: LiveMode, val untilMs: Long) : Event

    /** The adapter uploaded [count] points (null: every point kept so far). */
    data class Synced(override val nowMs: Long, val count: Int? = null) : Event
}

/** What the core wants done. Adapters carry these out with the platform's own tools. */
sealed interface Command {
    data class SetTrackingProfile(val profile: Profile, val intervalMs: Long) : Command
    data class PersistLocation(val point: Point, val reason: PersistReason) : Command
    data class ScheduleSync(val urgency: SyncUrgency) : Command
    data class UpdateFreshnessStatus(val status: Freshness) : Command

    /** Send a [Event.Tick] at [atMs]; null cancels the wake. Replaces any earlier wake. */
    data class ScheduleWake(val atMs: Long?) : Command

    /** A demand window started, moved or ended (null): the adapter may report it to the app. */
    data class ApplyDemandWindow(val expiresAtMs: Long?) : Command

    /**
     * Write [point] to this person's Live record now, straight from the service rather than in a batch; [moving] says
     * whether the phone is on the move, for the viewer's "Still here" line.
     */
    data class SendLive(val point: Point, val moving: Boolean) : Command

    /** A sample was ignored, for the test screen's counters. */
    data class DiscardSample(val reason: DiscardReason) : Command
}

/** The core's whole memory. Adapters save it so tracking picks up where it was after the process dies. */
@Serializable
data class State(
    val mode: Mode = Mode.STOPPED,
    val anchor: Point? = null,
    val lastAccepted: Point? = null,
    val lastPersisted: Point? = null,
    val pending: List<Point> = emptyList(),
    val confirmingSinceMs: Long? = null,
    val stillCenter: Point? = null,
    val stillSinceMs: Long? = null,
    /**
     * Whether [stillCenter] was itself kept as a point, so a stop dated to it adds one waiting point or updates one.
     * True when missing, so a state saved by an older build counts as before.
     */
    val stillCenterKept: Boolean = true,
    val activity: Activity = Activity.UNKNOWN,
    val activityConfidence: Int = 0,
    val demandStartedMs: Long? = null,
    val demandUntilMs: Long? = null,
    val demandCooldownUntilMs: Long? = null,
    /** High-accuracy time already used by windows close together, and when the last one ended. */
    val demandUsedMs: Long = 0,
    val demandLastEndMs: Long? = null,
    val profile: Profile = Profile.OFF,
    val intervalMs: Long = 0,
    val wakeAtMs: Long? = null,
    val freshness: Freshness = Freshness.NO_FIX,
    val unsynced: Int = 0,
    val liveMode: LiveMode = LiveMode.OFF,
    val liveUntilMs: Long? = null,
    /** The last point sent to the Live record, and when (the event's clock), while Live is on or slowed. */
    val liveSent: Point? = null,
    val liveSentMs: Long? = null,
    /**
     * Fresh-spot windows asked for after a gap (Event.Resume) with no good fix since, and when the last one was. Each
     * one waits twice as long as the one before, so a phone deep inside a building doesn't use high accuracy every
     * 20 minutes all day; a good fix, or the person opening the app, starts over.
     */
    val gapWindows: Int = 0,
    val gapWindowAtMs: Long? = null,
    /** When the window asked after a gap nobody opened the app for ends (TrackingConfig.gapWindowMs); null otherwise. */
    val gapWindowUntilMs: Long? = null,
    /**
     * Until when the first spot after a gap is only provisional: a more accurate fix before then takes its place, with
     * no jump test against it, since that first fix can be a network guess from where the phone used to be (the
     * emulator check, Dec 24: a 100 m fix at the old place after opening Waybi, then every real fix turned away).
     */
    val provisionalUntilMs: Long? = null,
)

data class Result(val state: State, val commands: List<Command>)
