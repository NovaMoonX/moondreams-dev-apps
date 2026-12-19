package dev.moondreams.waybi.tracking.android

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.util.Log
import androidx.core.content.ContextCompat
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
    private var profileSinceElapsed = SystemClock.elapsedRealtime()

    @Synchronized
    fun init(appContext: Context) {
        if (::context.isInitialized) return
        context = appContext.applicationContext
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        counters = Counters(prefs)
        store = PointStore(context)
        state = StateCodec.decode(prefs.getString(STATE, null))
    }

    // ---- what the app, the service and the receivers call ------------------------------------

    fun start(appContext: Context) {
        init(appContext)
        startService()
        send(Event.Start(now()))
    }

    fun stop(appContext: Context) {
        init(appContext)
        send(Event.Stop(now()))
    }

    /** After the process died, the phone restarted or the app was updated: carry on if tracking was on. */
    fun resumeIfTracking(appContext: Context) {
        init(appContext)
        if (state.mode == Mode.STOPPED) return
        startService()
        thread.execute {
            val r = engine.restore(state, now())
            commit(r.state, r.commands)
        }
    }

    fun send(event: Event) {
        thread.execute {
            val r = engine.process(state, event)
            commit(r.state, r.commands)
        }
    }

    fun attach(s: TrackingService) {
        service = s
        // The service may start after the core chose a profile: give it the current one.
        thread.execute { s.applyProfile(state.profile, state.intervalMs) }
    }

    fun detach(s: TrackingService) {
        if (service === s) service = null
    }

    fun recentPoints(limit: Int) = store.recent(limit)

    fun storedCounts() = store.counts()

    fun clearData() {
        thread.execute {
            store.clear()
            counters.clear()
        }
    }

    // ---- carrying out the core's commands ----------------------------------------------------

    private fun commit(next: State, commands: List<Command>) {
        val before = state
        state = next
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(STATE, StateCodec.encode(next)).apply()
        if (before.profile != next.profile) countProfileTime(before.profile)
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
                    context.stopService(Intent(context, TrackingService::class.java))
                } else {
                    service?.applyProfile(c.profile, c.intervalMs)
                }
            }
            is Command.PersistLocation -> {
                store.keep(c.point, c.reason)
                counters.add("kept.${c.reason.name.lowercase()}")
            }
            // Uploading is #1594; until then the asks are counted, so the battery runs see how often they come.
            is Command.ScheduleSync -> counters.add("syncAsks.${c.urgency.name.lowercase()}")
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

    private fun startService() {
        ContextCompat.startForegroundService(context, Intent(context, TrackingService::class.java))
    }

    fun now() = System.currentTimeMillis()
}
