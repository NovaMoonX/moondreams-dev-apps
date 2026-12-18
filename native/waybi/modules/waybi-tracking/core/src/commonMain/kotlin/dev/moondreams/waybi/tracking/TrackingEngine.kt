package dev.moondreams.waybi.tracking

import kotlin.math.max
import kotlin.math.min

/**
 * Waybi's tracking rules: `process(state, event) -> (nextState, commands)`, with no clock,
 * sensor, storage or network of its own (doc v0.4 §7.2). The adapters feed it events and
 * carry out its commands; the fixtures in `fixtures/` pin down its behaviour.
 */
class TrackingEngine(val config: TrackingConfig = TrackingConfig()) {

    fun process(state: State, event: Event): Result {
        val out = mutableListOf<Command>()
        val next = when (event) {
            is Event.Start -> start(state, out)
            is Event.Stop -> stop(state, out)
            is Event.Sample -> sample(state, event, out)
            is Event.ActivityChange -> activity(state, event, out)
            is Event.Tick -> tick(state, event.nowMs, out)
            is Event.Demand -> demand(state, event, out)
            is Event.Connectivity -> {
                if (event.online && state.unsynced > 0 && state.mode != Mode.STOPPED) out += Command.ScheduleSync(SyncUrgency.SOON)
                state
            }
            is Event.Synced -> state.copy(unsynced = 0)
        }
        return Result(reconcile(next, event.nowMs, out), out)
    }

    // ---- events -------------------------------------------------------------------------

    private fun start(state: State, out: MutableList<Command>): State {
        if (state.mode != Mode.STOPPED) return state
        // The phone may have travelled while tracking was off, so the next fix becomes a new anchor.
        return state.copy(mode = Mode.STATIONARY, anchor = null, pending = emptyList(), confirmingSinceMs = null, stillCenter = null, stillSinceMs = null)
    }

    private fun stop(state: State, out: MutableList<Command>): State {
        if (state.mode == Mode.STOPPED) return state
        if (state.unsynced > 0) out += Command.ScheduleSync(SyncUrgency.SOON)
        if (state.demandUntilMs != null) out += Command.ApplyDemandWindow(null)
        return state.copy(
            mode = Mode.STOPPED, pending = emptyList(), confirmingSinceMs = null,
            stillCenter = null, stillSinceMs = null, demandStartedMs = null, demandUntilMs = null,
        )
    }

    private fun sample(state: State, event: Event.Sample, out: MutableList<Command>): State {
        if (state.mode == Mode.STOPPED) {
            out += Command.DiscardSample(DiscardReason.NOT_TRACKING)
            return state
        }
        val p = event.point
        rejection(state, p, event.nowMs)?.let {
            out += Command.DiscardSample(it)
            return state
        }
        var s = state.copy(lastAccepted = p)

        if (s.anchor == null) {
            // First fix since starting: it becomes the anchor and goes up straight away.
            s = s.copy(anchor = p)
            return persist(s, p, PersistReason.START, out)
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
        return s
    }

    private fun stationarySample(s: State, p: Point, out: MutableList<Command>): State {
        val anchor = s.anchor!!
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
            // Back inside: it was drift, or a short step out.
            return s.copy(mode = Mode.STATIONARY, pending = emptyList(), confirmingSinceMs = null)
        }
        val pending = s.pending + p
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
        next = if (center == null || distanceM(center, p) > config.stopRadiusM) {
            next.copy(stillCenter = p, stillSinceMs = p.atMs)
        } else {
            next.copy(stillCenter = if (p.accuracyM < center.accuracyM) p else center)
        }
        return maybeStop(next, p.atMs, out)
    }

    private fun activity(state: State, event: Event.ActivityChange, out: MutableList<Command>): State {
        var s = state.copy(activity = event.activity, activityConfidence = event.confidence)
        if (s.mode == Mode.STOPPED) return s
        val moving = movingActivity(s)
        s = when {
            s.mode == Mode.STATIONARY && moving && s.anchor != null ->
                s.copy(mode = Mode.CONFIRMING, pending = emptyList(), confirmingSinceMs = event.nowMs)
            s.mode == Mode.CONFIRMING && moving && s.pending.isNotEmpty() -> confirm(s, out)
            s.mode == Mode.MOVING -> maybeStop(s, event.nowMs, out)
            else -> s
        }
        return s
    }

    private fun tick(state: State, nowMs: Long, out: MutableList<Command>): State {
        var s = state
        if (s.mode == Mode.CONFIRMING && s.confirmingSinceMs != null && nowMs >= s.confirmingSinceMs + config.confirmWindowMs) {
            s = s.copy(mode = Mode.STATIONARY, pending = emptyList(), confirmingSinceMs = null)
        }
        if (s.mode == Mode.MOVING) s = maybeStop(s, nowMs, out)
        if (s.demandUntilMs != null && nowMs >= s.demandUntilMs) s = endDemand(s, nowMs, out)
        return s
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
            val until = min(event.untilMs + config.demandGraceMs, now + config.demandMaxMs)
            out += Command.ApplyDemandWindow(until)
            // Whatever the phone already has goes up now, so the viewer sees something.
            if (state.unsynced > 0) out += Command.ScheduleSync(SyncUrgency.NOW)
            return state.copy(demandStartedMs = now, demandUntilMs = until)
        }
        // Another viewer, or the same one still looking: extend, but never past the allowance.
        val until = min(event.untilMs + config.demandGraceMs, started + config.demandMaxMs)
        if (until == state.demandUntilMs) return state
        out += Command.ApplyDemandWindow(until)
        return state.copy(demandUntilMs = until)
    }

    // ---- helpers ------------------------------------------------------------------------

    private fun rejection(state: State, p: Point, nowMs: Long): DiscardReason? {
        if (nowMs - p.atMs > config.maxSampleAgeMs) return DiscardReason.TOO_OLD
        if (p.accuracyM > config.maxAccuracyM) return DiscardReason.INACCURATE
        val last = state.lastAccepted ?: return null
        if (p.atMs <= last.atMs) return DiscardReason.OUT_OF_ORDER
        // After a long gap (a flight, a phone left off) any distance is possible.
        if (p.atMs - last.atMs > config.jumpCheckWindowMs) return null
        val slack = p.accuracyM + last.accuracyM
        val dist = distanceM(last, p) - slack
        val seconds = (p.atMs - last.atMs) / 1000.0
        if (dist > 0 && dist / seconds > config.maxPlausibleSpeedMps) return DiscardReason.IMPLAUSIBLE_JUMP
        return null
    }

    private fun leaveRadius(anchor: Point, p: Point) =
        min(config.maxLeaveRadiusM, max(config.leaveRadiusM, anchor.accuracyM + p.accuracyM))

    private fun movingActivity(s: State) =
        s.activity in setOf(Activity.WALKING, Activity.CYCLING, Activity.DRIVING) && s.activityConfidence >= config.movingActivityConfidence

    private fun stillActivity(s: State) =
        s.activity == Activity.STILL && s.activityConfidence >= config.stillActivityConfidence

    private fun confirm(s: State, out: MutableList<Command>): State {
        var next = s.copy(mode = Mode.MOVING, confirmingSinceMs = null, stillCenter = null, stillSinceMs = null)
        // The samples that proved the departure become the trip's first points.
        for (p in s.pending) next = persist(next, p, PersistReason.MOVING, out)
        val last = s.pending.lastOrNull()
        return next.copy(pending = emptyList(), stillCenter = last, stillSinceMs = last?.atMs)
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
        next = persist(next, spot, PersistReason.STOP, out, SyncUrgency.SOON, force = true)
        return next
    }

    private fun endDemand(s: State, nowMs: Long, out: MutableList<Command>): State {
        val usedAll = s.demandStartedMs != null && nowMs - s.demandStartedMs >= config.demandMaxMs
        out += Command.ApplyDemandWindow(null)
        return s.copy(
            demandStartedMs = null, demandUntilMs = null,
            demandCooldownUntilMs = if (usedAll) nowMs + config.demandCooldownMs else s.demandCooldownUntilMs,
        )
    }

    private fun inDemand(s: State, nowMs: Long) = s.demandUntilMs != null && nowMs < s.demandUntilMs

    private fun persist(
        s: State,
        p: Point,
        reason: PersistReason,
        out: MutableList<Command>,
        urgency: SyncUrgency? = null,
        force: Boolean = false,
    ): State {
        if (!force && s.lastPersisted?.atMs == p.atMs) return s
        out += Command.PersistLocation(p, reason)
        val unsynced = s.unsynced + 1
        val want = when {
            inDemand(s, p.atMs) -> SyncUrgency.NOW
            reason == PersistReason.START -> SyncUrgency.NOW
            urgency != null -> urgency
            unsynced >= config.batchSize -> SyncUrgency.SOON
            unsynced == 1 -> SyncUrgency.BATCHED
            else -> null
        }
        if (want != null) out += Command.ScheduleSync(want)
        return s.copy(lastPersisted = p, unsynced = unsynced)
    }

    /** Works out the profile, the next wake and the freshness, and says so only when they change. */
    private fun reconcile(s: State, nowMs: Long, out: MutableList<Command>): State {
        val (profile, interval) = when {
            s.mode == Mode.STOPPED -> Profile.OFF to 0L
            inDemand(s, nowMs) -> Profile.HIGH_ACCURACY to config.demandIntervalMs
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
