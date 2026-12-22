package dev.moondreams.waybi.tracking.android

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import android.util.Log
import androidx.core.content.ContextCompat
import com.google.android.gms.location.ActivityRecognition
import com.google.firebase.auth.FirebaseAuth
import dev.moondreams.waybi.tracking.Command
import dev.moondreams.waybi.tracking.Event
import dev.moondreams.waybi.tracking.Mode
import dev.moondreams.waybi.tracking.Profile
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
    private const val TAG = "WaybiTracking"
    private const val PREFS = "waybi_tracking"
    private const val STATE = "state"
    private const val COUNTERS = "waybi_tracking_counters"
    private const val LAST_UID = "lastUid"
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
                    val r = engine.process(state, Event.Stop(now()))
                    commit(r.state, r.commands)
                }
                store.keepOnly(signedIn)
                counters.add(if (signedIn == null) "account.signedOut" else "account.signedIn")
                if (signedIn != null) SyncWorker.Scheduler.request(context, dev.moondreams.waybi.tracking.SyncUrgency.NOW)
            }
        }
    }

    // ---- what the app, the service and the receivers call ------------------------------------

    fun start(appContext: Context) {
        init(appContext)
        if (!startService(needBackground = false)) return
        send(Event.Start(now()))
    }

    fun stop(appContext: Context) {
        init(appContext)
        send(Event.Stop(now()))
    }

    /**
     * After the phone restarted or the app was updated (BootReceiver), or when the app opens:
     * carry on if tracking was on. Android may refuse the start (no background location, or the
     * app not allowed to start a service just then); that is counted, and the next chance retries.
     */
    fun resumeIfTracking(appContext: Context) {
        init(appContext)
        if (state.mode == Mode.STOPPED) return
        if (service == null && !startService(needBackground = true)) return
        restoreState()
    }

    /** The system restarted the service itself: the state picks up, without starting it again. */
    fun restoreState() {
        thread.execute {
            val r = engine.restore(state, now())
            commit(r.state, r.commands)
        }
    }

    fun isServiceRunning() = service != null

    fun send(event: Event) {
        thread.execute {
            val r = engine.process(state, event)
            commit(r.state, r.commands)
        }
    }

    fun attach(s: TrackingService) {
        service = s
        serviceStarting = false
        // The service may start after the core chose a profile: give it the current one.
        thread.execute { s.applyProfile(state.profile, state.intervalMs) }
    }

    /** The service couldn't go into the foreground and stopped: no start is under way any more. */
    fun startFailed() {
        serviceStarting = false
    }

    fun detach(s: TrackingService) {
        if (service === s) service = null
    }

    fun recentPoints(limit: Int) = store.recent(limit)

    fun pointsBetween(fromMs: Long, toMs: Long, limit: Int) = store.between(fromMs, toMs, limit)

    fun waitingPoints(uid: String, limit: Int) = store.waiting(uid, limit)

    fun newestUploadedAt(uid: String) = store.newestUploadedAt(uid)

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

    private fun commit(next: State, commands: List<Command>) {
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
        for (c in commands) {
            try {
                run(c)
            } catch (e: Exception) {
                Log.w(TAG, "command failed: $c", e)
                counters.add("errors.command")
            }
        }
    }

    private fun run(c: Command) {
        when (c) {
            is Command.SetTrackingProfile -> {
                counters.add("profileChanges")
                if (c.profile == Profile.OFF) {
                    service?.applyProfile(Profile.OFF, 0)
                    // Activity updates go through Play services and outlive the service: always remove them.
                    runCatching { ActivityRecognition.getClient(context).removeActivityUpdates(ActivityReceiver.pendingIntent(context)) }
                    context.stopService(Intent(context, TrackingService::class.java))
                } else {
                    val s = service
                    // Just after Start the service is still coming up, and attach() hands it the current profile: not an
                    // error. With no start under way it means the service is gone (killed, and Android refused a restart).
                    when {
                        s != null -> s.applyProfile(c.profile, c.intervalMs)
                        serviceStarting -> counters.add("profile.beforeService")
                        else -> counters.add("errors.serviceMissing")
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
        }
    }

    private fun countProfileTime(previous: Profile) {
        val nowElapsed = SystemClock.elapsedRealtime()
        counters.add("profileMs.${previous.name.lowercase()}", nowElapsed - profileSinceElapsed)
        profileSinceElapsed = nowElapsed
    }

    private fun scheduleWake(atMs: Long?) {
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
