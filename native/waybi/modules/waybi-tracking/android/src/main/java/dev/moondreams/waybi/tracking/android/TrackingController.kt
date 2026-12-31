package dev.moondreams.waybi.tracking.android

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.os.PowerManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import androidx.core.content.ContextCompat
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.firebase.auth.FirebaseAuth
import dev.moondreams.waybi.tracking.Command
import dev.moondreams.waybi.tracking.Event
import dev.moondreams.waybi.tracking.LiveMode
import dev.moondreams.waybi.tracking.Mode
import dev.moondreams.waybi.tracking.Point
import dev.moondreams.waybi.tracking.Profile
import dev.moondreams.waybi.tracking.Source
import dev.moondreams.waybi.tracking.State
import dev.moondreams.waybi.tracking.StateCodec
import dev.moondreams.waybi.tracking.TrackingEngine
import java.util.concurrent.Executors

/**
 * Runs the shared tracking core on Android: every event goes through one thread, the state is
 * saved after each one, and each command is carried out here. Nothing reaches JavaScript: the
 * app reads the state, the counters and the points when it is open (doc v0.4 §8).
 */
@SuppressLint("StaticFieldLeak") // Holds the application context only.
internal object TrackingController {
    /** Wakes this soon also go on the in-process timer (Live's still-here pace is a minute). */
    private const val TIMER_WAKE_MAX_MS = 15 * 60_000L
    private const val TAG = "WaybiTracking"
    private const val PREFS = "waybi_tracking"
    private const val STATE = "state"
    private const val COUNTERS = "waybi_tracking_counters"
    private const val LAST_UID = "lastUid"
    private const val STOPPED_REASON = "stoppedReason"

    /** The reasons the database rules accept on `waybi/live/{uid}/stopped`; any other would refuse the whole batch. */
    val STOPPED_REASONS = setOf("location-off", "precise-off", "background-off")
    private const val DOWN_SINCE = "serviceDownSinceMs"
    private const val ACTIVITY_INTERVAL_MS = 60_000L
    private const val RETRY_EVERY_MS = 15 * 60_000L
    private const val BATTERY_EVERY_MS = 15 * 60_000L

    private val engine = TrackingEngine()
    private val thread = Executors.newSingleThreadExecutor { Thread(it, "waybi-tracking") }

    private lateinit var context: Context
    private lateinit var store: PointStore
    lateinit var counters: Counters
        private set

    @Volatile
    var state: State = State()
        private set

    @Volatile
    private var service: TrackingService? = null
    // Asked Android to start the service and it hasn't attached yet: a profile chosen meanwhile reaches it in attach().
    @Volatile private var serviceStarting = false
    // Guards the profile, its start time and the profile counters together, so a live read never counts a stretch twice.
    private val profileLock = Any()
    @Volatile private var profileSinceElapsed = SystemClock.elapsedRealtime()
    @Volatile private var lastBatteryLogMs = 0L
    private var lastRetryElapsed = 0L
    // What the fallback asked for in this process, so the frequent activity updates don't ask again (and reset it).
    private var fallbackRequest: Pair<Profile, Long>? = null
    private var fallbackActivity = false

    @Synchronized
    fun init(appContext: Context) {
        if (::context.isInitialized) return
        context = appContext.applicationContext
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        counters = Counters(context.getSharedPreferences(COUNTERS, Context.MODE_PRIVATE))
        store = PointStore(context)
        state = StateCodec.decode(prefs.getString(STATE, null))
        lastBatteryLogMs = runCatching { store.newestBatteryAt() }.getOrNull() ?: 0L
        watchAccount(prefs)
        // The database connects as soon as a working network is back, not after its own growing wait (#1990).
        ConnectionNudge.start(context)
    }

    /** The account signed in now, whose points these are. */
    @Volatile
    var uid: String? = null
        private set

    /**
     * Points belong to the account signed in when they were kept. Signing out stops tracking and
     * drops the phone's points; signing in as someone else drops the last account's; signing in
     * asks for an upload of what waited.
     */
    private fun watchAccount(prefs: android.content.SharedPreferences) {
        val auth = runCatching { FirebaseAuth.getInstance() }.getOrNull() ?: return
        uid = auth.currentUser?.uid
        auth.addAuthStateListener { a ->
            val signedIn = a.currentUser?.uid
            thread.execute {
                val before = prefs.getString(LAST_UID, null)
                uid = signedIn
                if (signedIn == before) return@execute
                prefs.edit().putString(LAST_UID, signedIn).apply()
                if (signedIn == null && state.mode != Mode.STOPPED) {
                    saveStoppedReason(null)
                    val r = engine.process(state, Event.Stop(now()))
                    // Signed out, the record can't be removed any more (the app clears Live before signing out).
                    commit(r.state, r.commands, account = null)
                }
                store.keepOnly(signedIn)
                GeofenceController.reset(context)
                SpotFence.remove(context)
                counters.add(if (signedIn == null) "account.signedOut" else "account.signedIn")
                if (signedIn != null) SyncWorker.Scheduler.request(context, dev.moondreams.waybi.tracking.SyncUrgency.NOW)
            }
        }
    }

    // ---- what the app, the service and the receivers call ------------------------------------

    fun start(appContext: Context) {
        init(appContext)
        if (!startService(needBackground = false)) return
        saveStoppedReason(null)
        send(Event.Start(now()))
        GeofenceController.resume(context) // #1605: places are watched while tracking runs
    }

    /**
     * [reason] is why the app stopped tracking (a permission turned off), kept until the next start and sent with
     * every upload of the latest spot meanwhile, so the upload that follows the stop doesn't wipe it.
     */
    fun stop(appContext: Context, reason: String?) {
        init(appContext)
        // Saved before the stop is queued: the upload the stop asks for reads it.
        saveStoppedReason(reason?.takeIf { it in STOPPED_REASONS })
        send(Event.Stop(now()))
        GeofenceController.pause(context)
        SpotFence.remove(context)
    }

    /** Why tracking is stopped, while it is; null once it runs again or when nobody gave a reason. */
    fun stoppedReason(): String? {
        if (state.mode != Mode.STOPPED) return null
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(STOPPED_REASON, null)?.takeIf { it in STOPPED_REASONS }
    }

    private fun saveStoppedReason(reason: String?) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(STOPPED_REASON, reason).apply()
    }

    /**
     * After the phone restarted or the app was updated (BootReceiver), or when the app opens:
     * carry on if tracking was on. Android may refuse the start (no background location, or the
     * app not allowed to start a service just then); that is counted, and the next chance retries.
     */
    fun resumeIfTracking(appContext: Context, opened: Boolean = false) {
        init(appContext)
        // Visits recorded before a restart, or before the process was swiped away, go as soon as there's a connection.
        GeofenceController.sendLaterIfWaiting(context)
        if (state.mode == Mode.STOPPED) return
        // Geofences need no service: after a restart they go back up even if Android refuses the service just then.
        GeofenceController.resume(context)
        // A refused start still restores: with no service the profile it sets goes to the fallback request, so the
        // fresh spot after a gap is still asked for.
        // A service Android left running but out of the foreground is asked back in; with no service, one is started.
        val running = service
        if (running == null) startService(needBackground = true) else running.ensureForeground()
        restoreState(opened)
        // Opened (a tap on the notification is one), woken by the server, or power saving is over: sharing is back.
        if (opened || !powerSave()) PowerSaveNotice.clear(context)
    }

    /** The system restarted the service itself: the state picks up, without starting it again. */
    fun restoreState(opened: Boolean = false) {
        thread.execute {
            val r = engine.restore(state, now(), opened)
            commit(r.state, r.commands)
        }
    }

    fun isServiceRunning() = service != null

    /** One line per step of getting tracking back after a gap (#2051), for the power saving check to read in order. */
    fun timeline(step: String) = Log.i("WaybiTimeline", step)

    /**
     * The 15-minute check found the service missing (#2051): put the spot fence up around the last spot, so its event
     * can start the service. Counted as spotFence.asked or spotFence.skipped.<why>.
     */
    fun spotFenceCheck(appContext: Context) {
        init(appContext)
        if (state.mode == Mode.STOPPED || service != null) return
        val at = state.lastPersisted ?: state.lastAccepted ?: run { counters.add("spotFence.skipped.noSpot"); return }
        val why = SpotFence.putIfDue(context, at.lat, at.lon, PowerSaveNotice.sharingNow(context), powerSave(), now())
        counters.add(if (why == null) "spotFence.asked" else "spotFence.skipped.$why")
    }

    /** The spot fence fired: Android allows a service start from a geofence event, so start it and pick tracking up. */
    fun resumeFromSpotFence(appContext: Context) {
        init(appContext)
        if (state.mode == Mode.STOPPED) return
        if (service != null) {
            counters.add("spotFence.serviceAlready")
            return
        }
        val started = startService(needBackground = true)
        timeline(if (started) "service start asked from the spot fence" else "service start from the spot fence refused")
        counters.add(if (started) "spotFence.serviceStarted" else "spotFence.serviceRefused")
        restoreState()
    }

    fun powerSave(): Boolean = context.getSystemService(android.os.PowerManager::class.java)?.isPowerSaveMode == true

    /**
     * Power saving turned on or off while the service runs (TrackingService listens). Counted for the tracking log;
     * when it ends, tracking is checked and resumed, since power saving may have held the location request back.
     */
    fun powerSaveChanged(on: Boolean) {
        counters.add(if (on) "powerSave.on" else "powerSave.off")
        thread.execute { logBattery(if (on) "saverOn" else "saverOff") }
        if (!on) {
            PowerSaveNotice.clear(context)
            resumeIfTracking(context)
            return
        }
        // Power saving may close Waybi next (Samsung's Maximum power saving does, Dec 29): one last spot if the phone
        // gives one, and a quiet notification so the person can start sharing again with a tap.
        if (state.mode == Mode.STOPPED) return
        service?.lastSpot()
        val skipped = PowerSaveNotice.post(context)
        counters.add(if (skipped == null) "powerSave.notified" else "powerSave.skipped.$skipped")
        counters.flush()
    }

    fun send(event: Event) {
        thread.execute {
            val r = engine.process(state, event)
            traceEvent(event, r)
            commit(r.state, r.commands)
        }
    }

    /**
     * Development builds only (the phone checks' build): one line per event with the mode, Live, the next wake and the
     * commands, so a failed Live check shows where Live stopped (#2022's run of Dec 30: one Live send, then none for 3
     * minutes, unexplained). Release builds log nothing here: no places in a release's log.
     */
    private fun traceEvent(event: Event, r: dev.moondreams.waybi.tracking.Result) {
        if (!debuggable()) return
        val what = when (event) {
            is Event.Sample -> "Sample(acc=${event.point.accuracyM} at=${event.point.atMs} speed=${event.point.speedMps} ${event.point.source})"
            else -> event::class.simpleName ?: "event"
        }
        Log.i(TAG, "trace event=$what mode=${state.mode}->${r.state.mode} live=${r.state.liveMode} liveSentMs=${r.state.liveSentMs} wakeAt=${r.state.wakeAtMs} cmds=${r.commands.joinToString { it::class.simpleName ?: "?" }}")
    }

    fun debuggable(): Boolean = ::context.isInitialized && (context.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0

    fun attach(s: TrackingService) {
        service = s
        counters.add("service.started")
        timeline("service running")
        SpotFence.serviceBack(context)
        serviceStarting = false
        thread.execute {
            endFallback()
            // The service may start after the core chose a profile: give it the current one.
            s.applyProfile(state.profile, state.intervalMs)
        }
    }

    /** The service couldn't go into the foreground and stopped: no start is under way any more. */
    fun startFailed() {
        serviceStarting = false
        thread.execute { if (state.mode != Mode.STOPPED && service == null) keepGoingWithoutService() }
    }

    fun detach(s: TrackingService) {
        if (service !== s) return
        service = null
        counters.add("service.stopped")
        timeline("service gone")
        // Gone while tracking (not stopped by the core): carry on without it rather than go quiet.
        thread.execute { if (state.mode != Mode.STOPPED && service == null && !serviceStarting) keepGoingWithoutService() }
    }

    /**
     * A wake, an activity update or a fallback fix with the service gone: make sure tracking goes on at the rate Android
     * allows an app in the background, and now and then try the service again, since some of these moments allow it.
     */
    fun checkService() {
        thread.execute { if (state.mode != Mode.STOPPED && service == null && !serviceStarting) keepGoingWithoutService() }
    }

    /** A location from the service or the fallback, timed on the same clock as every event. */
    fun sample(location: Location, passive: Boolean, fallback: Boolean = false) {
        counters.add(
            when {
                fallback -> "samples.fallback"
                passive -> "samples.passive"
                else -> "samples.requested"
            },
        )
        val source = when {
            passive -> Source.PASSIVE
            location.provider == "gps" -> Source.GPS
            location.provider == "network" -> Source.NETWORK
            else -> Source.FUSED
        }
        val now = now()
        // Location.time comes from the fix's own clock (satellite time for GPS), which can disagree with the phone's by
        // seconds; the age since the fix on the elapsed-time clock puts every fix and every event on one clock.
        val ageMs = (SystemClock.elapsedRealtimeNanos() - location.elapsedRealtimeNanos) / 1_000_000
        val atMs = if (location.elapsedRealtimeNanos > 0 && ageMs >= 0) now - ageMs else location.time
        val point = Point(
            atMs = atMs,
            lat = location.latitude,
            lon = location.longitude,
            accuracyM = if (location.hasAccuracy()) location.accuracy.toDouble() else 9_999.0,
            speedMps = if (location.hasSpeed()) location.speed.toDouble() else null,
            source = source,
        )
        send(Event.Sample(now, point))
        GeofenceController.fix(context, now, point)
    }

    /** Fixes from the fallback request: dropped once the service is back, since it has its own. */
    fun fallbackFixes(locations: List<Location>) {
        if (service != null) return
        if (state.mode == Mode.STOPPED) {
            // A request left over from before tracking stopped (the process died before it was removed): remove it.
            thread.execute { endFallback() }
            return
        }
        locations.forEach { sample(it, passive = false, fallback = true) }
        checkService()
    }

    fun recentPoints(limit: Int) = store.recent(limit)

    fun pointsBetween(fromMs: Long, toMs: Long, limit: Int) = store.between(fromMs, toMs, limit)

    /** See PointStore.times. */
    fun spotTimes(fromMs: Long, toMs: Long, thinMs: Long) = store.times(fromMs, toMs, thinMs)

    fun waitingPoints(uid: String, limit: Int) = store.waiting(uid, limit)

    /** See PointStore.newestUploadedAt: a minute of slack, the core's clockBackSlackMs. */
    fun newestUploadedAt(uid: String) = store.newestUploadedAt(uid, now() + 60_000)

    /** The database accepted these points: mark them and tell the core how many went up. */
    fun uploaded(sent: List<Pair<Long, String>>) {
        store.markUploaded(sent)
        send(Event.Synced(now(), sent.size))
    }

    /** What the app's JavaScript set up for Firebase, for uploads that run while it isn't running. */
    fun firebaseSettings() = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun saveFirebaseSettings(emulatorHost: String?, emulatorPort: Int?, debugAppCheck: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(FirebaseSetup.EMULATOR_HOST, emulatorHost)
            .putInt(FirebaseSetup.EMULATOR_PORT, emulatorPort ?: 0)
            .putBoolean(FirebaseSetup.DEBUG_APP_CHECK, debugAppCheck)
            .apply()
    }

    private const val UPLOADS_HELD = "uploadsHeld"
    private const val WAITING_UID = "waitingChoicesUid"
    private const val WAITING_PICKS = "waitingChoices"

    /**
     * True while a level change or break that shows a circle less hasn't reached the server (the app's
     * src/data/pendingChoices.ts, #1832): uploads and Live writes wait, so no spot taken after it gets there first.
     */
    fun uploadsHeld() = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(UPLOADS_HELD, false)

    /**
     * [picksJson] is the app's copy of the waiting changes for [uid]: SyncWorker sends them itself as soon as there's
     * a signal (sendWaitingChoices), even after a restart with Waybi closed, and lifts the hold once none holds.
     */
    fun holdUploads(held: Boolean, uid: String? = null, picksJson: String? = null, ask: Boolean = true) {
        val was = uploadsHeld()
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putBoolean(UPLOADS_HELD, held)
            .putString(WAITING_UID, uid.takeIf { picksJson != null })
            .putString(WAITING_PICKS, picksJson)
            .apply()
        // Lifted: what waited goes now. Held with picks: try sending them now; WorkManager waits for a signal.
        // SyncWorker passes ask = false: it goes on with its own run.
        if (ask && ((was && !held) || (held && picksJson != null))) {
            SyncWorker.Scheduler.request(context, dev.moondreams.waybi.tracking.SyncUrgency.NOW)
        }
    }

    /** The waiting changes the app handed over, if they're for [uid]. */
    fun waitingChoices(uid: String): List<dev.moondreams.waybi.tracking.WaitingChoice> {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (prefs.getString(WAITING_UID, null) != uid) return emptyList()
        return try {
            dev.moondreams.waybi.tracking.WaitingChoice.listFromJson(prefs.getString(WAITING_PICKS, null))
        } catch (e: Exception) {
            emptyList()
        }
    }

    fun storedCounts() = store.counts()

    /** The counters, with the time spent at the current effort level so far, so a reading mid-trip is complete. */
    fun liveCounters(): Map<String, Long> = synchronized(profileLock) {
        val values = counters.snapshot().toMutableMap()
        val current = "profileMs.${state.profile.name.lowercase()}"
        values[current] = (values[current] ?: 0) + (SystemClock.elapsedRealtime() - profileSinceElapsed).coerceAtLeast(0)
        values
    }

    fun battery() = Battery.read(context, now())

    fun batteryLog(sinceMs: Long, limit: Int) = store.batteryLog(sinceMs, limit)

    /** Logs the battery now for [reason] (a trip's start or end) and answers the reading, or null if the phone gave none. */
    fun markBattery(reason: String): Map<String, Any?>? =
        thread.submit<Map<String, Any?>?> { logBattery(reason)?.toMap(reason) }.get()

    /**
     * Waits until the points and counters are gone, so the test screen's next read shows the fresh start. The battery
     * log and the test screen's trips stay: a "clear" row marks where the new run starts.
     */
    fun clearData() {
        thread.submit {
            store.clear()
            synchronized(profileLock) {
                counters.clear()
                profileSinceElapsed = SystemClock.elapsedRealtime()
            }
            // The core's count of points waiting for upload goes back to zero with them.
            val r = engine.process(state, Event.Synced(now()))
            commit(r.state, r.commands)
            logBattery("clear")
            Unit
        }.get()
    }

    /** The reasons a sample was turned away in the gap window now running, each logged once per window. */
    private val gapTurnedAway = mutableSetOf<String>()

    /**
     * Rows in the battery log for each fresh-spot window asked after a gap with Waybi closed (TrackingEngine.afterGap):
     * when it was asked, each reason a sample was turned away in it (once per window), and how it ended, a good fix
     * or nothing. Each row keeps the battery reading, the mode and the profile, and adds `:saver` while power saving is
     * on. No coordinates. The battery log is capped (PointStore.trimBattery) and only leaves the phone in the run log a
     * debug user exports (Dec 31: a night with no spots from 2:45 to 6:36 AM, and nothing in the log to say why).
     */
    private fun logGapWindow(before: State, next: State, commands: List<Command>) {
        val started = next.gapWindowUntilMs != null && next.gapWindowUntilMs != before.gapWindowUntilMs
        if (started) {
            gapTurnedAway.clear()
            logGap("gap.asked")
        }
        val running = before.gapWindowUntilMs != null || started
        if (!running) return
        for (c in commands) {
            if (c is Command.DiscardSample && gapTurnedAway.add(c.reason.name)) logGap("gap.turnedAway.${c.reason.name.lowercase()}")
        }
        if (before.gapWindowUntilMs != null && next.gapWindowUntilMs == null) {
            logGap(if (next.gapWindows == 0) "gap.fix" else "gap.nothing")
        }
    }

    private fun logGap(reason: String) {
        val saver = runCatching { context.getSystemService(PowerManager::class.java)?.isPowerSaveMode == true }.getOrDefault(false)
        logBattery(if (saver) "$reason:saver" else reason)
    }

    /** Called on the controller's thread. Never throws: the log is for the test screen only. */
    private fun logBattery(reason: String): BatteryReading? = try {
        Battery.read(context, now())?.also {
            store.logBattery(it, reason, state.mode.name, state.profile.name)
            lastBatteryLogMs = it.atMs
        }
    } catch (e: Exception) {
        Log.w(TAG, "battery log failed", e)
        counters.add("errors.batteryLog")
        null
    }

    // ---- carrying out the core's commands ----------------------------------------------------

    private fun commit(next: State, commands: List<Command>, account: String? = uid) {
        val before = state
        synchronized(profileLock) {
            state = next
            if (before.profile != next.profile) countProfileTime(before.profile)
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(STATE, StateCodec.encode(next)).apply()
        if (before.profile != next.profile) counters.flush()
        // Piggybacks on events the service already gets (samples, wakes, the activity sensor): no wakeup of its own.
        when {
            before.mode != next.mode -> logBattery("mode")
            before.profile != next.profile -> logBattery("profile")
            next.mode != Mode.STOPPED && now() - lastBatteryLogMs >= BATTERY_EVERY_MS -> logBattery("interval")
        }
        logGapWindow(before, next, commands)
        for (c in commands) {
            try {
                run(c)
            } catch (e: Exception) {
                Log.w(TAG, "command failed: $c", e)
                counters.add("errors.command")
            }
        }
        // However Live ended (the app, its end time, Stop), its record goes, after any last point sent above.
        if (before.liveMode != LiveMode.OFF && next.liveMode == LiveMode.OFF) LiveUploader.clear(context, account)
    }

    private fun run(c: Command) {
        when (c) {
            is Command.SetTrackingProfile -> {
                counters.add("profileChanges")
                if (c.profile == Profile.OFF) {
                    runCatching { TrackingWatchdog.cancel(context) }
                    service?.applyProfile(Profile.OFF, 0)
                    // Activity updates go through Play services and outlive the service: always remove them.
                    runCatching { ActivityRecognition.getClient(context).removeActivityUpdates(ActivityReceiver.pendingIntent(context)) }
                    endFallback()
                    context.stopService(Intent(context, TrackingService::class.java))
                } else {
                    runCatching { TrackingWatchdog.keep(context) }
                    val s = service
                    // Just after Start the service is still coming up, and attach() hands it the current profile: not an
                    // error. With no start under way it means the service is gone (killed, and Android refused a restart).
                    when {
                        s != null -> s.applyProfile(c.profile, c.intervalMs)
                        serviceStarting -> counters.add("profile.beforeService")
                        else -> {
                            counters.add("errors.serviceMissing")
                            keepGoingWithoutService(c.profile, c.intervalMs)
                        }
                    }
                }
            }
            is Command.PersistLocation -> {
                store.keep(c.point, c.reason, uid)
                counters.add("kept.${c.reason.name.lowercase()}")
            }
            is Command.ScheduleSync -> {
                counters.add("syncAsks.${c.urgency.name.lowercase()}")
                SyncWorker.Scheduler.request(context, c.urgency)
            }
            is Command.UpdateFreshnessStatus -> counters.add("freshness.${c.status.name.lowercase()}")
            is Command.ScheduleWake -> scheduleWake(c.atMs)
            is Command.ApplyDemandWindow -> counters.add(if (c.expiresAtMs == null) "demand.ended" else "demand.applied")
            is Command.DiscardSample -> counters.add("discarded.${c.reason.name.lowercase()}")
            is Command.SendLive -> {
                counters.add("live.${if (c.moving) "moving" else "still"}")
                c.travel?.let { counters.add("live.travel.${it.name.lowercase()}") }
                LiveUploader.send(context, LiveUploader.Update(c.point, c.moving, c.travel), uid)
                LiveCheck.maybeRenew(context, uid, state.liveMode, state.liveUntilMs, now())
            }
        }
    }

    /**
     * Runs on the tracking thread. Without the foreground service Android still delivers locations to a pending intent,
     * a few times an hour in the background, so the core's profile goes there until the service is back; the time it
     * took counts as serviceDownMs.
     */
    private fun keepGoingWithoutService(profile: Profile = state.profile, intervalMs: Long = state.intervalMs) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (!prefs.contains(DOWN_SINCE)) {
            prefs.edit().putLong(DOWN_SINCE, now()).apply()
            counters.add("fallback.started")
        }
        if (profile != Profile.OFF && profile != Profile.PASSIVE && fallbackRequest != profile to intervalMs) {
            fallbackRequest = profile to intervalMs
            val priority = if (profile == Profile.LOW_POWER) Priority.PRIORITY_LOW_POWER else Priority.PRIORITY_BALANCED_POWER_ACCURACY
            val interval = intervalMs.coerceAtLeast(60_000)
            // A cached fix older than the core accepts would only be turned away as too old.
            val request = LocationRequest.Builder(priority, interval).setMaxUpdateAgeMillis(60_000).build()
            try {
                // Asked again with the same pending intent, this replaces the earlier fallback request.
                LocationServices.getFusedLocationProviderClient(context).requestLocationUpdates(request, LocationReceiver.pendingIntent(context))
                    .addOnFailureListener {
                        thread.execute { fallbackRequest = null }
                        counters.add("errors.fallbackLocation")
                    }
            } catch (e: SecurityException) {
                fallbackRequest = null
                counters.add("errors.permission")
            }
        }
        if (!fallbackActivity && activityAllowed()) {
            fallbackActivity = true
            runCatching {
                ActivityRecognition.getClient(context).requestActivityUpdates(ACTIVITY_INTERVAL_MS, ActivityReceiver.pendingIntent(context))
                    .addOnFailureListener {
                        thread.execute { fallbackActivity = false }
                        counters.add("errors.activity")
                    }
            }.onFailure {
                fallbackActivity = false
                counters.add("errors.activity")
            }
        }
        val nowElapsed = SystemClock.elapsedRealtime()
        if (lastRetryElapsed == 0L || nowElapsed - lastRetryElapsed >= RETRY_EVERY_MS) {
            lastRetryElapsed = nowElapsed
            counters.add("fallback.retries")
            startService(needBackground = true)
        }
    }

    private fun endFallback() {
        fallbackRequest = null
        fallbackActivity = false
        runCatching { LocationServices.getFusedLocationProviderClient(context).removeLocationUpdates(LocationReceiver.pendingIntent(context)) }
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (!prefs.contains(DOWN_SINCE)) return
        counters.add("serviceDownMs", (now() - prefs.getLong(DOWN_SINCE, now())).coerceAtLeast(0))
        prefs.edit().remove(DOWN_SINCE).apply()
        lastRetryElapsed = 0L
    }

    private fun activityAllowed(): Boolean {
        val permission = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) Manifest.permission.ACTIVITY_RECOGNITION else "com.google.android.gms.permission.ACTIVITY_RECOGNITION"
        return ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
    }

    private fun countProfileTime(previous: Profile) {
        val nowElapsed = SystemClock.elapsedRealtime()
        counters.add("profileMs.${previous.name.lowercase()}", nowElapsed - profileSinceElapsed)
        profileSinceElapsed = nowElapsed
    }

    /**
     * The same wake on a timer in the app's own process, as long as it runs (the foreground service keeps it running).
     * Android may hold back an inexact alarm for many minutes: on CI's emulator (Dec 25) no alarm wake came in 12 minutes
     * with Waybi closed, so with no new fix nothing woke the core, and Live's "still here" stopped once its 10-minute
     * demand window ended. The timer covers the near wakes; the alarm stays for when the process is gone.
     */
    private val timer = Handler(Looper.getMainLooper())
    private val timerTick = Runnable {
        counters.add("wakes.timer")
        if (debuggable()) Log.i(TAG, "trace timer wake fired now=${now()}")
        send(Event.Tick(now()))
    }

    private fun scheduleWake(atMs: Long?) {
        if (debuggable()) Log.i(TAG, "trace wake planned at=$atMs in=${atMs?.let { it - now() }}")
        timer.removeCallbacks(timerTick)
        if (atMs != null) {
            val inMs = atMs - now()
            if (inMs <= TIMER_WAKE_MAX_MS) timer.postDelayed(timerTick, inMs.coerceAtLeast(0))
        }
        val alarms = context.getSystemService(AlarmManager::class.java) ?: return
        val intent = PendingIntent.getBroadcast(
            context, 0, Intent(context, WakeReceiver::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        if (atMs == null) {
            alarms.cancel(intent)
            return
        }
        // Inexact but allowed in Doze, and needs no exact-alarm permission: every time limit is also
        // checked on the next sample, so a late wake costs nothing.
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, intent)
    }

    /** Starts the foreground service if the permissions allow it. Never throws: a refusal is counted. */
    private fun startService(needBackground: Boolean): Boolean {
        if (!hasLocationPermission(context, needBackground)) {
            counters.add("errors.permission")
            return false
        }
        // Set before the call: attach() can run on the main thread before startForegroundService returns here, and a
        // flag set afterwards would then stay on and hide a later missing service (review of #1644).
        serviceStarting = true
        return try {
            ContextCompat.startForegroundService(context, Intent(context, TrackingService::class.java))
            true
        } catch (e: Exception) {
            serviceStarting = false
            // Android 12 and later refuse a foreground service started from the background.
            Log.w(TAG, "could not start the tracking service", e)
            counters.add("errors.serviceStart")
            false
        }
    }

    fun hasLocationPermission(context: Context, needBackground: Boolean): Boolean {
        fun granted(p: String) = ContextCompat.checkSelfPermission(context, p) == PackageManager.PERMISSION_GRANTED
        val location = granted(Manifest.permission.ACCESS_FINE_LOCATION) || granted(Manifest.permission.ACCESS_COARSE_LOCATION)
        val background = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || granted(Manifest.permission.ACCESS_BACKGROUND_LOCATION)
        return location && (!needBackground || background)
    }

    fun now() = System.currentTimeMillis()
}
