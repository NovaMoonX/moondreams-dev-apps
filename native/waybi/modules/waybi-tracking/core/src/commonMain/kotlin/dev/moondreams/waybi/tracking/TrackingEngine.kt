package dev.moondreams.waybi.tracking

import kotlin.math.max
import kotlin.math.min

/** Samples kept while a departure is confirmed: enough to judge a new spot, never unbounded. */
private const val MAX_PENDING = 10

/**
 * Waybi's tracking rules: `process(state, event) -> (nextState, commands)`, with no clock,
 * sensor, storage or network of its own (doc v0.4 §7.2). The adapters feed it events and
 * carry out its commands; the fixtures in `fixtures/` pin down its behaviour.
 */
class TrackingEngine(val config: TrackingConfig = TrackingConfig()) {

    /**
     * For an adapter that has just loaded saved state (after the process died or the phone
     * restarted): the commands that put the platform back where the state says, plus anything
     * that fell due while the process was gone. `process` only reports changes, so it would
     * not say these again.
     */
    fun restore(state: State, nowMs: Long, opened: Boolean = false): Result {
        val r = process(state, Event.Resume(nowMs, opened))
        val again = buildList {
            if (r.commands.none { it is Command.SetTrackingProfile }) add(Command.SetTrackingProfile(r.state.profile, r.state.intervalMs))
            if (r.commands.none { it is Command.ScheduleWake }) add(Command.ScheduleWake(r.state.wakeAtMs))
            if (r.commands.none { it is Command.ApplyDemandWindow } && r.state.demandUntilMs != null) add(Command.ApplyDemandWindow(r.state.demandUntilMs))
            if (r.state.unsynced > 0 && r.commands.none { it is Command.ScheduleSync }) add(Command.ScheduleSync(SyncUrgency.SOON))
        }
        return Result(r.state, again + r.commands)
    }

    fun process(state: State, event: Event): Result {
        val out = mutableListOf<Command>()
        // Time limits are checked first, whatever the event: a sample can land on or after a
        // deadline before the wake for it arrives, and must not carry the deadline away.
        val due = expire(state, event.nowMs, out)
        val next = when (event) {
            is Event.Start -> start(due, out)
            is Event.Stop -> stop(due, event.nowMs, out)
            is Event.Sample -> sample(due, event, out)
            is Event.ActivityChange -> activity(due, event, out)
            is Event.Tick -> due
            is Event.Resume -> afterGap(due, event.nowMs, event.opened, out)
            is Event.Demand -> demand(due, event, out)
            is Event.Connectivity -> {
                // Points kept before a stop still go up when the network comes back.
                if (event.online && due.unsynced > 0) out += Command.ScheduleSync(SyncUrgency.SOON)
                due
            }
            is Event.Synced -> due.copy(unsynced = if (event.count == null) 0 else (due.unsynced - event.count).coerceAtLeast(0))
            is Event.Live -> live(due, event, out)
        }
        return Result(reconcile(next, event.nowMs, out), out)
    }

    // ---- events -------------------------------------------------------------------------

    /** See [Event.Resume]. */
    private fun afterGap(state: State, nowMs: Long, opened: Boolean, out: MutableList<Command>): State {
        if (state.mode == Mode.STOPPED) return state
        // Opening the app asks sooner, and goes by the last spot kept, not the last fix: a phone that moved while held
        // back can be getting fixes at the new place that only wait out a 3-minute confirm window, so nothing new
        // shows (the emulator check: power saving, a 22 km move, then opening, had no new spot for 60 seconds).
        val last = if (opened) state.lastPersisted else state.lastAccepted
        val gap = if (opened) config.stationaryIntervalMs else config.staleAfterMs
        if (last != null && nowMs - last.atMs < gap) return state
        val reset = state.copy(mode = Mode.STATIONARY, anchor = null, pending = emptyList(), confirmingSinceMs = null, stillCenter = null, stillSinceMs = null, provisionalUntilMs = nowMs + config.freshAfterGapMs)
        // Each window with no good fix since waits twice as long as the last; the person opening the app never waits.
        val tried = if (opened) 0 else state.gapWindows
        val wait = min(config.maxGapWindowWaitMs, config.staleAfterMs shl min(tried, 10))
        val lastAt = state.gapWindowAtMs
        if (!opened && tried > 0 && lastAt != null && nowMs - lastAt < wait) return reset
        val counted = reset.copy(gapWindows = tried + 1, gapWindowAtMs = nowMs)
        // Asked for straight away, not through a viewer's allowance: this is the phone's own spot, and it may be hours old.
        val until = nowMs + if (opened) config.freshAfterGapMs else config.gapWindowMs
        if (counted.demandUntilMs != null && counted.demandUntilMs >= until) return counted
        out += Command.ApplyDemandWindow(until)
        return counted.copy(
            demandStartedMs = counted.demandStartedMs ?: nowMs,
            demandUntilMs = until,
            gapWindowUntilMs = if (opened) null else until,
        )
    }

    private fun start(state: State, out: MutableList<Command>): State {
        if (state.mode != Mode.STOPPED) return state
        // The phone may have travelled while tracking was off, so the next fix becomes a new anchor.
        return state.copy(mode = Mode.STATIONARY, anchor = null, pending = emptyList(), confirmingSinceMs = null, stillCenter = null, stillSinceMs = null)
    }

    private fun stop(state: State, now: Long, out: MutableList<Command>): State {
        if (state.mode == Mode.STOPPED) return state
        if (state.unsynced > 0) out += Command.ScheduleSync(SyncUrgency.SOON)
        val s = if (state.demandUntilMs != null) endDemand(state.copy(demandUntilMs = min(state.demandUntilMs, now)), now, out) else state
        return s.copy(mode = Mode.STOPPED, pending = emptyList(), confirmingSinceMs = null, stillCenter = null, stillSinceMs = null, liveMode = LiveMode.OFF, liveUntilMs = null, liveSent = null, liveSentMs = null)
    }

    private fun live(state: State, event: Event.Live, out: MutableList<Command>): State {
        if (event.mode == LiveMode.OFF || event.untilMs <= event.nowMs) return liveOff(state)
        val s = state.copy(liveMode = event.mode, liveUntilMs = event.untilMs)
        if (event.mode == state.liveMode) return s
        // Turning Live on (or slowing it) sends where the phone is now, so viewers see it at once.
        val last = s.lastAccepted
        if (s.mode == Mode.STOPPED || last == null || s.liveSent?.atMs == last.atMs) return s
        return sendLive(s, last, liveMoving(s, last), event.nowMs, out)
    }

    private fun liveOff(s: State) = s.copy(liveMode = LiveMode.OFF, liveUntilMs = null, liveSent = null, liveSentMs = null)

    private fun reportsSpeed(p: Point) = (p.speedMps ?: 0.0) >= config.minMovingSpeedMps

    /**
     * Moving for Live's pace: a trip the core has confirmed, or a reported speed. A departure still being confirmed
     * counts only with a speed, so a drifted fix while sitting still is never sent as a move.
     */
    private fun liveMoving(s: State, p: Point) = s.mode == Mode.MOVING || reportsSpeed(p)

    private fun liveGapMs(s: State, moving: Boolean) = when {
        s.liveMode == LiveMode.SLOWED -> config.liveSlowedSendMs
        moving -> config.liveMovingSendMs
        else -> config.liveStillSendMs
    }

    /** How they're getting around, when the sensor has been sure of it for [TrackingConfig.travelSureMs]. */
    private fun travel(s: State, nowMs: Long): Travel? {
        val since = s.activitySureSinceMs ?: return null
        if (nowMs - since < config.travelSureMs) return null
        return when (s.activity) {
            Activity.WALKING -> Travel.WALKING
            Activity.RUNNING -> Travel.RUNNING
            Activity.CYCLING -> Travel.CYCLING
            Activity.DRIVING -> Travel.VEHICLE
            Activity.STILL, Activity.UNKNOWN -> null
        }
    }

    /**
     * The sign this update carries: what the sensor is sure of now. A vehicle sign also stays while the trip goes on and
     * the sensor says still, isn't sure, or says vehicle again without being sure yet, so a red light or slow traffic
     * doesn't drop it; any other guess (walking after parking) drops it. Kept only while updates keep coming.
     */
    private fun liveTravel(s: State, moving: Boolean, nowMs: Long): Travel? {
        if (!moving) return null
        travel(s, nowMs)?.let { return it }
        val lastAt = s.liveSentMs ?: return null
        val stopped = s.activity in setOf(Activity.STILL, Activity.UNKNOWN, Activity.DRIVING)
        val keeps = s.tripTravel == Travel.VEHICLE && stopped && s.mode == Mode.MOVING
        return if (keeps && nowMs - lastAt <= config.travelKeepMs) Travel.VEHICLE else null
    }

    private fun sendLive(s: State, p: Point, moving: Boolean, nowMs: Long, out: MutableList<Command>): State {
        val shown = liveTravel(s, moving, nowMs)
        out += Command.SendLive(p, moving, shown)
        return s.copy(liveSent = p, liveSentMs = nowMs, tripTravel = shown)
    }

    private fun maybeSendLive(s: State, p: Point, nowMs: Long, out: MutableList<Command>): State {
        if (s.liveMode == LiveMode.OFF || s.mode == Mode.STOPPED) return s
        // A fix taken while a departure is being confirmed may be drift: it waits for the trip, or for a speed.
        if (s.mode == Mode.CONFIRMING && !reportsSpeed(p)) return s
        val moving = liveMoving(s, p)
        val sentAt = s.liveSentMs
        val sent = s.liveSent
        if (sentAt == null || sent == null) return sendLive(s, p, moving, nowMs, out)
        if (sent.atMs == p.atMs) return s
        val farEnough = s.liveMode == LiveMode.ON && moving && distanceM(sent, p) >= config.liveSendDistanceM
        return if (farEnough || nowMs - sentAt >= liveGapMs(s, moving)) sendLive(s, p, moving, nowMs, out) else s
    }

    /** A still phone has no new fix to send, so its last one goes again: viewers see "Still here, checked just now". */
    private fun stillHere(s: State, nowMs: Long, out: MutableList<Command>): State {
        if (s.liveMode == LiveMode.OFF || s.mode != Mode.STATIONARY) return s
        val sentAt = s.liveSentMs ?: return s
        val last = s.lastAccepted ?: return s
        return if (nowMs - sentAt >= liveGapMs(s, false)) sendLive(s, last, false, nowMs, out) else s
    }

    private fun sample(saved: State, event: Event.Sample, out: MutableList<Command>): State {
        var state = saved
        if (state.mode == Mode.STOPPED) {
            out += Command.DiscardSample(DiscardReason.NOT_TRACKING)
            return state
        }
        val p = event.point
        // The phone's clock went back (set by hand, or corrected after being ahead): everything the core remembers is
        // dated in what is now the future, so every new fix would look older than the last and be turned away until
        // the clock caught up. Move those times back by the same amount and carry on.
        state = clockWentBack(state, p, event.nowMs)
        rejection(state, p, event.nowMs)?.let {
            out += Command.DiscardSample(it)
            return state
        }
        var s = state.copy(lastAccepted = p)
        if (p.accuracyM <= config.maxAccuracyM && s.gapWindows != 0) {
            // The window asked for this spot has done its job: end it rather than run GPS for the rest of it.
            if (s.gapWindowUntilMs != null && s.demandUntilMs == s.gapWindowUntilMs) s = endDemand(s.copy(demandUntilMs = event.nowMs), event.nowMs, out)
            s = s.copy(gapWindows = 0, gapWindowAtMs = null, gapWindowUntilMs = null)
        }

        if (s.anchor == null) {
            // First fix since starting: it becomes the anchor and goes up straight away.
            s = s.copy(anchor = p)
            return maybeSendLive(persist(s, p, PersistReason.START, out), p, event.nowMs, out)
        }

        s = when (s.mode) {
            Mode.STATIONARY -> stationarySample(s, p, out)
            Mode.CONFIRMING -> confirmingSample(s, p, out)
            Mode.MOVING -> movingSample(s, p, out)
            Mode.STOPPED -> s
        }
        if (inDemand(s, event.nowMs) && s.mode == Mode.STATIONARY) {
            val last = s.lastPersisted
            if (last == null || last.atMs != p.atMs && (p.atMs - last.atMs >= config.demandPersistGapMs || distanceM(last, p) >= config.demandPersistDistanceM)) {
                s = persist(s, p, PersistReason.DEMAND, out)
            }
        }
        return maybeSendLive(s, p, event.nowMs, out)
    }

    /** A fix elsewhere, more accurate than the first spot after a gap, while that spot is still provisional. */
    private fun replacesProvisional(s: State, p: Point): Boolean {
        val until = s.provisionalUntilMs ?: return false
        val anchor = s.anchor ?: return false
        // Only a fix somewhere else: one close by is already taken as the better anchor without a new start.
        return s.mode == Mode.STATIONARY && p.atMs <= until && p.accuracyM < anchor.accuracyM && distanceM(anchor, p) > leaveRadius(anchor, p)
    }

    private fun stationarySample(s: State, p: Point, out: MutableList<Command>): State {
        val anchor = s.anchor!!
        if (anchor.accuracyM > config.maxAccuracyM || replacesProvisional(s, p)) {
            // The anchor was a rough first fix: a good one says where the phone really is. Not a departure, so it
            // takes the anchor's place and goes up at once, as a start would.
            return persist(s.copy(anchor = p), p, PersistReason.START, out)
        }
        if (distanceM(anchor, p) > leaveRadius(anchor, p)) {
            val moving = movingActivity(s)
            val next = s.copy(mode = Mode.CONFIRMING, pending = listOf(p), confirmingSinceMs = p.atMs)
            return if (moving) confirm(next, out) else next
        }
        // Still home: keep the better of the two fixes as the anchor, and a heartbeat now and then.
        var next = if (p.accuracyM < anchor.accuracyM) s.copy(anchor = p) else s
        val last = s.lastPersisted
        if (last == null || p.atMs - last.atMs >= config.heartbeatMs) next = persist(next, p, PersistReason.HEARTBEAT, out)
        return next
    }

    private fun confirmingSample(s: State, p: Point, out: MutableList<Command>): State {
        val anchor = s.anchor!!
        val dist = distanceM(anchor, p)
        if (dist <= leaveRadius(anchor, p)) {
            // Back inside: it was drift, or a short step out. While the activity sensor still says moving, the fix is
            // more likely an old one (the phone hands back its last fix when asked) than a return: the window stays
            // open until it runs out, so a sensor that repeats "driving" every few seconds doesn't flip the mode each
            // time (Dec 23 road trip, 42 flips in 5 minutes).
            if (movingActivity(s)) return s
            return s.copy(mode = Mode.STATIONARY, pending = emptyList(), confirmingSinceMs = null)
        }
        val pending = (s.pending + p).takeLast(MAX_PENDING)
        val next = s.copy(pending = pending)
        val first = pending.first()
        val gettingFurther = dist > distanceM(anchor, first) + min(p.accuracyM, first.accuracyM) / 2
        val reportsSpeed = (p.speedMps ?: 0.0) >= config.minMovingSpeedMps
        val enough = pending.size >= config.confirmSamples && (gettingFurther || reportsSpeed)
        return if (enough || movingActivity(s)) confirm(next, out) else next
    }

    private fun movingSample(s: State, p: Point, out: MutableList<Command>): State {
        var next = s
        val last = s.lastPersisted
        if (last == null || distanceM(last, p) >= config.minPersistDistanceM || p.atMs - last.atMs >= config.maxPersistGapMs) {
            next = persist(next, p, PersistReason.MOVING, out)
        }
        val center = next.stillCenter
        // The first fix inside the circle stays its centre, so a stop keeps the time the phone got there.
        if (center == null || distanceM(center, p) > config.stopRadiusM) {
            next = next.copy(stillCenter = p, stillSinceMs = p.atMs, stillCenterKept = next.lastPersisted?.atMs == p.atMs)
        }
        return maybeStop(next, p.atMs, out)
    }

    private fun activity(state: State, event: Event.ActivityChange, out: MutableList<Command>): State {
        val sure = event.sure ?: (event.confidence >= config.travelConfidence)
        // The time it has been sure runs on while the sensor keeps saying the same thing; any change starts it again.
        val keepsOn = sure && state.activitySureSinceMs != null && state.activity == event.activity
        val sureSince = if (!sure) null else if (keepsOn) state.activitySureSinceMs else event.nowMs
        var s = state.copy(
            activity = event.activity,
            activityConfidence = event.confidence,
            activitySureSinceMs = sureSince,
        )
        if (s.mode == Mode.STOPPED) return s
        val moving = movingActivity(s)
        // Only a change to moving opens a confirm window: the sensor repeats its reading, and a window that ran out
        // with the phone still inside isn't opened again by the same reading.
        val becameMoving = moving && !movingActivity(state)
        s = when {
            s.mode == Mode.STATIONARY && becameMoving && s.anchor != null ->
                s.copy(mode = Mode.CONFIRMING, pending = emptyList(), confirmingSinceMs = event.nowMs)
            s.mode == Mode.CONFIRMING && moving && s.pending.isNotEmpty() -> confirm(s, out)
            s.mode == Mode.MOVING -> maybeStop(s, event.nowMs, out)
            else -> s
        }
        return s
    }

    /**
     * The time limits: the confirm window, the end of a trip and the end of a demand window.
     * A confirm window that ran out with samples agreeing on a new spot moves the anchor there
     * (a short walk missed between low-power samples, with no speed or activity to show it).
     */
    private fun expire(state: State, nowMs: Long, out: MutableList<Command>): State {
        var s = state
        val since = s.confirmingSinceMs
        if (s.mode == Mode.CONFIRMING && since != null && nowMs >= since + config.confirmWindowMs) {
            val newest = s.pending.lastOrNull()
            val agree = newest != null && s.pending.size >= config.confirmSamples && s.pending.all { distanceM(it, newest) <= config.stopRadiusM }
            s = s.copy(mode = Mode.STATIONARY, pending = emptyList(), confirmingSinceMs = null)
            if (agree) {
                val best = state.pending.minBy { it.accuracyM }
                s = persist(s.copy(anchor = best), state.pending.first(), PersistReason.STOP, out, SyncUrgency.SOON)
            }
        }
        if (s.mode == Mode.MOVING) s = maybeStop(s, nowMs, out)
        if (s.demandUntilMs != null && nowMs >= s.demandUntilMs) s = endDemand(s, nowMs, out)
        if (s.liveUntilMs != null && nowMs >= s.liveUntilMs) s = liveOff(s)
        return stillHere(s, nowMs, out)
    }

    private fun demand(state: State, event: Event.Demand, out: MutableList<Command>): State {
        if (state.mode == Mode.STOPPED) return state
        val now = event.nowMs
        if (event.untilMs <= now) {
            // The last viewer left: keep going for the grace period only.
            val until = state.demandUntilMs ?: return state
            val ending = min(until, now + config.demandGraceMs)
            if (ending == until) return state
            out += Command.ApplyDemandWindow(ending)
            return state.copy(demandUntilMs = ending)
        }
        val started = state.demandStartedMs
        if (started == null) {
            val cooldown = state.demandCooldownUntilMs
            if (cooldown != null && now < cooldown) return state
            // Windows close together share one allowance, so leaving and coming back does not reset it.
            val lastEnd = state.demandLastEndMs
            val used = if (lastEnd != null && now - lastEnd < config.demandCooldownMs) state.demandUsedMs else 0L
            val left = config.demandMaxMs - used
            if (left <= 0) return state
            val until = min(event.untilMs + config.demandGraceMs, now + left)
            out += Command.ApplyDemandWindow(until)
            // Whatever the phone already has goes up now, so the viewer sees something.
            if (state.unsynced > 0) out += Command.ScheduleSync(SyncUrgency.NOW)
            return state.copy(demandStartedMs = now, demandUntilMs = until, demandUsedMs = used)
        }
        // Another viewer, or the same one still looking: extend, but never past the allowance.
        val until = min(event.untilMs + config.demandGraceMs, started + config.demandMaxMs - state.demandUsedMs)
        if (until == state.demandUntilMs) return state
        out += Command.ApplyDemandWindow(until)
        return state.copy(demandUntilMs = until)
    }

    // ---- helpers ------------------------------------------------------------------------

    /**
     * [state] with its remembered times moved back, if its last fix is dated after now by more than the slack. Only the
     * phone's clock moving back can do that: a fix is dated `now - its age`, so a late or cached fix is old, never
     * ahead. The shift puts the last fix just before [p]. Deadlines set from outside (Live's lease, a viewer's wish) move
     * back too: they were set on the old clock, so left as they are they would run as much longer as the clock went back.
     */
    private fun clockWentBack(state: State, p: Point, nowMs: Long): State {
        val last = state.lastAccepted ?: return state
        if (last.atMs <= nowMs + config.clockBackSlackMs) return state
        val shift = last.atMs - p.atMs + 1
        fun Long.back() = this - shift
        fun Point.back() = copy(atMs = atMs - shift)
        return state.copy(
            anchor = state.anchor?.back(),
            lastAccepted = last.back(),
            lastPersisted = state.lastPersisted?.back(),
            pending = state.pending.map { it.back() },
            confirmingSinceMs = state.confirmingSinceMs?.back(),
            stillCenter = state.stillCenter?.back(),
            stillSinceMs = state.stillSinceMs?.back(),
            demandStartedMs = state.demandStartedMs?.back(),
            demandUntilMs = state.demandUntilMs?.back(),
            gapWindowUntilMs = state.gapWindowUntilMs?.back(),
            gapWindowAtMs = state.gapWindowAtMs?.back(),
            liveUntilMs = state.liveUntilMs?.back(),
            demandLastEndMs = state.demandLastEndMs?.back(),
            demandCooldownUntilMs = state.demandCooldownUntilMs?.back(),
            wakeAtMs = state.wakeAtMs?.back(),
            liveSent = state.liveSent?.back(),
            liveSentMs = state.liveSentMs?.back(),
        )
    }

    private fun rejection(state: State, p: Point, nowMs: Long): DiscardReason? {
        if (nowMs - p.atMs > config.maxSampleAgeMs) return DiscardReason.TOO_OLD
        val limit = if (state.anchor == null && state.mode != Mode.STOPPED) config.roughAccuracyM else config.maxAccuracyM
        if (p.accuracyM > limit) return DiscardReason.INACCURATE
        val last = state.lastAccepted ?: return null
        if (p.atMs <= last.atMs) return DiscardReason.OUT_OF_ORDER
        // After a long gap (a flight, a phone left off) any distance is possible. So it is with no anchor: tracking just
        // started, or a gap let the old place go, and the phone may have moved while nothing was heard (the emulator
        // check: power saving, a 22 km move, then opening Waybi had every fix at the new place turned away as a jump).
        if (state.anchor == null || p.atMs - last.atMs > config.jumpCheckWindowMs || replacesProvisional(state, p)) return null
        val slack = p.accuracyM + last.accuracyM
        val dist = distanceM(last, p) - slack
        val seconds = (p.atMs - last.atMs) / 1000.0
        if (dist > 0 && dist / seconds > config.maxPlausibleSpeedMps) return DiscardReason.IMPLAUSIBLE_JUMP
        return null
    }

    private fun leaveRadius(anchor: Point, p: Point) =
        min(config.maxLeaveRadiusM, max(config.leaveRadiusM, anchor.accuracyM + p.accuracyM))

    private fun movingActivity(s: State) =
        s.activity in setOf(Activity.WALKING, Activity.RUNNING, Activity.CYCLING, Activity.DRIVING) && s.activityConfidence >= config.movingActivityConfidence

    private fun stillActivity(s: State) =
        s.activity == Activity.STILL && s.activityConfidence >= config.stillActivityConfidence

    private fun confirm(s: State, out: MutableList<Command>): State {
        var next = s.copy(mode = Mode.MOVING, confirmingSinceMs = null, stillCenter = null, stillSinceMs = null)
        // The samples that proved the departure become the trip's first points.
        for (p in s.pending) next = persist(next, p, PersistReason.MOVING, out)
        val last = s.pending.lastOrNull()
        return next.copy(pending = emptyList(), stillCenter = last, stillSinceMs = last?.atMs, stillCenterKept = last != null)
    }

    private fun dwellNeeded(s: State) = if (stillActivity(s)) config.stillActivityDwellMs else config.stopDwellMs

    private fun maybeStop(s: State, nowMs: Long, out: MutableList<Command>): State {
        val center = s.stillCenter
        val since = s.stillSinceMs
        val last = s.lastAccepted
        // Only time that samples show counts, unless the activity sensor is sure the phone is still:
        // a gap in samples (a tunnel) is not a stop. The silence rule covers a phone that goes quiet.
        val shownUntil = if (stillActivity(s)) nowMs else last?.atMs
        val dwelled = center != null && since != null && shownUntil != null && shownUntil - since >= dwellNeeded(s)
        val silent = last != null && nowMs - last.atMs >= config.movingSilenceMs
        if (!dwelled && !silent) return s
        val spot = if (dwelled) center!! else last!!
        var next = s.copy(mode = Mode.STATIONARY, anchor = spot, stillCenter = null, stillSinceMs = null, pending = emptyList())
        // A stop dated back to a centre that was never kept is a new point, though points kept since are newer.
        next = persist(next, spot, PersistReason.STOP, out, SyncUrgency.SOON, force = true, isNew = dwelled && !s.stillCenterKept)
        return next
    }

    private fun endDemand(s: State, nowMs: Long, out: MutableList<Command>): State {
        val end = s.demandUntilMs ?: nowMs
        val used = s.demandUsedMs + (end - (s.demandStartedMs ?: end)).coerceAtLeast(0)
        out += Command.ApplyDemandWindow(null)
        return s.copy(
            demandStartedMs = null, demandUntilMs = null, demandUsedMs = used, demandLastEndMs = end, gapWindowUntilMs = null,
            demandCooldownUntilMs = if (used >= config.demandMaxMs) end + config.demandCooldownMs else s.demandCooldownUntilMs,
        )
    }

    private fun inDemand(s: State, nowMs: Long) = s.demandUntilMs != null && nowMs < s.demandUntilMs

    /** The window is the one asked after a gap (not a viewer's, nor one that outlasts it) and still in its cheap part. */
    private fun gapCheapPart(s: State, nowMs: Long) =
        s.gapWindowUntilMs != null && s.demandUntilMs == s.gapWindowUntilMs && nowMs < s.gapWindowUntilMs - config.gapGpsMs

    private fun persist(
        s: State,
        p: Point,
        reason: PersistReason,
        out: MutableList<Command>,
        urgency: SyncUrgency? = null,
        force: Boolean = false,
        isNew: Boolean = false,
    ): State {
        val repeat = s.lastPersisted?.atMs == p.atMs || (s.lastPersisted?.atMs ?: Long.MIN_VALUE) > p.atMs
        if (!force && s.lastPersisted?.atMs == p.atMs) return s
        // Points are keyed by their measured time, so keeping one again (a trip's first point
        // becoming its stop) updates it: the waiting count and the latest kept point stay put.
        out += Command.PersistLocation(p, reason)
        val unsynced = if (repeat && !isNew) s.unsynced else s.unsynced + 1
        val want = when {
            inDemand(s, p.atMs) -> SyncUrgency.NOW
            reason == PersistReason.START -> SyncUrgency.NOW
            urgency != null -> urgency
            unsynced >= config.batchSize -> SyncUrgency.SOON
            unsynced == 1 -> SyncUrgency.BATCHED
            else -> null
        }
        if (want != null) out += Command.ScheduleSync(want)
        return s.copy(lastPersisted = if (repeat) s.lastPersisted else p, unsynced = unsynced)
    }

    /** Works out the profile, the next wake and the freshness, and says so only when they change. */
    private fun reconcile(s: State, nowMs: Long, out: MutableList<Command>): State {
        val (profile, interval) = when {
            s.mode == Mode.STOPPED -> Profile.OFF to 0L
            // Live's 1 s high accuracy only on a confirmed trip, or a departure that reports a speed; drift doesn't buy it.
            s.liveMode == LiveMode.ON && (s.mode == Mode.MOVING || s.mode == Mode.CONFIRMING && s.lastAccepted?.let { reportsSpeed(it) } == true) ->
                Profile.HIGH_ACCURACY to config.liveSampleIntervalMs
            // A window after a gap tries the cheap way first, and GPS only for its last part (TrackingConfig.gapWindowMs).
            inDemand(s, nowMs) && gapCheapPart(s, nowMs) -> Profile.BALANCED to config.demandIntervalMs
            inDemand(s, nowMs) -> Profile.HIGH_ACCURACY to config.demandIntervalMs
            // Still but reporting a speed: look sooner, so walking out of a cafe reaches the Live pace quickly.
            s.liveMode == LiveMode.ON && s.mode == Mode.STATIONARY && s.lastAccepted?.let { reportsSpeed(it) } == true ->
                Profile.BALANCED to config.confirmingIntervalMs
            // Live, still, and no new fix for a while: one fix a minute at balanced power until one comes.
            s.liveMode == LiveMode.ON && s.mode == Mode.STATIONARY && s.lastAccepted?.let { nowMs - it.atMs >= config.liveNoFixAfterMs } == true ->
                Profile.BALANCED to config.liveStillIntervalMs
            s.liveMode == LiveMode.ON && s.mode == Mode.STATIONARY -> Profile.LOW_POWER to config.liveStillIntervalMs
            s.mode == Mode.STATIONARY -> Profile.LOW_POWER to config.stationaryIntervalMs
            s.mode == Mode.CONFIRMING -> Profile.BALANCED to config.confirmingIntervalMs
            else -> {
                val driving = s.activity == Activity.DRIVING && s.activityConfidence >= config.movingActivityConfidence ||
                    (s.lastAccepted?.speedMps ?: 0.0) >= config.drivingSpeedMps
                Profile.BALANCED to if (driving) config.drivingIntervalMs else config.walkingIntervalMs
            }
        }
        var next = s
        if (profile != s.profile || interval != s.intervalMs) {
            out += Command.SetTrackingProfile(profile, interval)
            next = next.copy(profile = profile, intervalMs = interval)
        }

        val last = next.lastAccepted
        val fresh = when {
            last == null -> Freshness.NO_FIX
            nowMs - last.atMs >= config.staleAfterMs -> Freshness.STALE
            else -> Freshness.FRESH
        }
        if (fresh != next.freshness) {
            out += Command.UpdateFreshnessStatus(fresh)
            next = next.copy(freshness = fresh)
        }
        val deadlines = buildList {
            if (next.mode == Mode.STOPPED) return@buildList
            if (next.mode == Mode.CONFIRMING) next.confirmingSinceMs?.let { add(it + config.confirmWindowMs) }
            if (next.mode == Mode.MOVING) {
                if (stillActivity(next)) next.stillSinceMs?.let { add(it + dwellNeeded(next)) }
                next.lastAccepted?.let { add(it.atMs + config.movingSilenceMs) }
            }
            next.demandUntilMs?.let { add(it) }
            if (gapCheapPart(next, nowMs)) next.gapWindowUntilMs?.let { add(it - config.gapGpsMs) }
            if (next.liveMode != LiveMode.OFF && next.mode == Mode.STATIONARY) next.liveSentMs?.let { add(it + liveGapMs(next, false)) }
            next.liveUntilMs?.let { add(it) }
            if (next.freshness != Freshness.STALE) next.lastAccepted?.let { add(it.atMs + config.staleAfterMs) }
        }.filter { it > nowMs }
        val wake = deadlines.minOrNull()
        if (wake != next.wakeAtMs) {
            out += Command.ScheduleWake(wake)
            next = next.copy(wakeAtMs = wake)
        }

        return next
    }
}
