package dev.moondreams.waybi.tracking.android

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.util.Log
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingEvent
import com.google.android.gms.location.GeofenceStatusCodes
import com.google.android.gms.location.GeofencingRequest
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import dev.moondreams.waybi.tracking.PlaceCommand
import dev.moondreams.waybi.tracking.PlaceEvent
import dev.moondreams.waybi.tracking.Activity
import dev.moondreams.waybi.tracking.PlaceWatch
import dev.moondreams.waybi.tracking.PlacesCodec
import dev.moondreams.waybi.tracking.PlacesState
import dev.moondreams.waybi.tracking.Point
import dev.moondreams.waybi.tracking.Visit
import dev.moondreams.waybi.tracking.VisitKind
import com.google.android.gms.tasks.Task
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.ValueEventListener
import com.google.android.gms.tasks.TaskCompletionSource
import com.google.android.gms.tasks.Tasks
import org.json.JSONArray
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/**
 * Arriving at and leaving places on Android (#1605): runs the core's [PlaceWatch] on its own thread, beside tracking.
 * Geofences come from Play services; fixes come from [TrackingController.sample]. Visits are kept on the phone with the
 * account signed in at the time (the newest [MAX_VISITS]), for the app to read, and each is sent once to
 * `waybi/visits/{uid}/{visitId}` ([VisitUpload]), where the alerts read it.
 * Fences go while tracking is off, since a crossing needs fixes to back it.
 */
@SuppressLint("StaticFieldLeak") // Holds the application context only.
internal object GeofenceController {
    private const val TAG = "WaybiPlaces"
    private const val PREFS = "waybi_places"
    private const val STATE = "state"
    private const val VISITS = "visits"
    private const val MAX_VISITS = 200
    private const val RING_ID = "waybi.ring"
    private const val ACTIVE = "active"

    private val thread = Executors.newSingleThreadExecutor { Thread(it, "waybi-places") }
    private lateinit var context: Context

    @Volatile
    var state: PlacesState = PlacesState()
        private set

    // The text last saved, so an event that changed nothing writes nothing (a fix every 2 seconds while Live).
    private var saved: String? = null

    @Synchronized
    fun init(appContext: Context) {
        if (::context.isInitialized) return
        context = appContext.applicationContext
        saved = prefs().getString(STATE, null)
        state = PlacesCodec.decode(saved)
    }

    private fun prefs() = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Between resume (tracking on) and Stop: only then do fixes, readings and crossings count. */
    private fun watching() = prefs().getBoolean(ACTIVE, false)

    // ---- what the app, tracking and the receivers call ------------------------------------------

    /** The places to watch, as JSON from the app (`src/places/watchList.ts`). */
    fun setPlaces(appContext: Context, placesJson: String) {
        init(appContext)
        val places = PlacesCodec.decodePlaces(placesJson)
        send(PlaceEvent.SetPlaces(now(), places, PlaceWatch.ANDROID_LIMIT))
    }

    /** Every fix tracking gets, on tracking's own clock. */
    fun fix(appContext: Context, nowMs: Long, point: Point) {
        init(appContext)
        // Visits that couldn't go yet (offline, or the process ended mid-write) are tried again, once a minute at most.
        if (nowMs - lastSendTry >= 60_000) {
            lastSendTry = nowMs
            thread.execute { sendWaiting() }
        }
        // After Stop nothing more is watched: a late fix (passive, or the answer to a crossing's fix) records no visit.
        if (state.places.isEmpty() || !watching()) return
        // Android dropped every geofence ("not available", after network location was off): put them back now that
        // location works again, rather than wait for tracking to restart.
        if (fencesLost) {
            fencesLost = false
            TrackingController.counters.add("geofence.restored")
            thread.execute {
                val r = PlaceWatch.restore(state, now())
                commit(r.state, r.commands)
            }
        }
        send(PlaceEvent.Fix(nowMs, point))
    }

    /** A confident activity reading, for arrivals by car (#1605): walking after a stop inside counts at once. */
    fun moving(appContext: Context, nowMs: Long, activity: Activity) {
        init(appContext)
        if (state.places.isEmpty() || !watching() || (activity != Activity.WALKING && activity != Activity.DRIVING)) return
        send(PlaceEvent.Moving(nowMs, activity, nowMs))
    }

    /** Tracking started or came back after a restart: put the fences back (Android drops them at a restart). */
    fun resume(appContext: Context) {
        init(appContext)
        thread.execute {
            prefs().edit().putBoolean(ACTIVE, true).apply()
            val r = PlaceWatch.restore(state, now())
            commit(r.state, r.commands)
            sendWaiting()
        }
        sendLaterIfWaiting(appContext)
    }

    /** Development builds only: a visit as if the core had confirmed it, recorded and sent the usual way. */
    fun recordTestVisit(appContext: Context, placeId: String, kind: String) {
        init(appContext)
        thread.execute {
            // As a real one: kept only for circles that hear about the place right now, so nothing while Hidden.
            val hearing = PlaceWatch.hearingNow(state, placeId)
            // Said in the log, as the counters reach the phone's storage only every 30 seconds (the emulator check
            // reads this line when a test arrival doesn't show).
            // Counts and yes-or-no only: never a place's name or position, nor an account.
            Log.i(TAG, "test visit: ${state.places.size} places watched, test place watched " +
                "${state.places.any { it.id == placeId }}, heard by ${hearing.size} circles, " +
                "signed in ${TrackingController.uid != null}")
            if (hearing.isEmpty()) TrackingController.counters.add("visits.private")
            else record(Visit(placeId, VisitKind.valueOf(kind), now(), hearing))
        }
    }

    /** At a restart or when Waybi opens: a job sends visits still waiting once there's a connection. */
    fun sendLaterIfWaiting(appContext: Context) {
        init(appContext)
        val all = JSONArray(prefs().getString(VISITS, "[]"))
        val waiting = (0 until all.length()).any { !org.json.JSONObject(all.getString(it)).optBoolean("sent", true) }
        if (waiting) VisitSendWorker.enqueue(appContext)
    }

    /** Tracking stopped: take the fences down; crossings under way are dropped, since nothing can back them now. */
    fun pause(appContext: Context) {
        init(appContext)
        thread.execute { pauseHere() }
    }

    /** Signed out, or in as someone else: the last account's places, crossings and visits all go. */
    fun reset(appContext: Context) {
        init(appContext)
        thread.execute {
            pauseHere()
            commit(PlacesState(), emptyList())
            prefs().edit().remove(VISITS).apply()
        }
    }

    private fun pauseHere() {
        prefs().edit().putBoolean(ACTIVE, false).apply()
        runCatching { LocationServices.getGeofencingClient(context).removeGeofences(GeofenceReceiver.pendingIntent(context)) }
        val r = PlaceWatch.process(state, PlaceEvent.Pause(now()))
        commit(r.state, r.commands)
    }

    fun visits(limit: Int): List<String> {
        val all = JSONArray(prefs().getString(VISITS, "[]"))
        return (maxOf(0, all.length() - limit) until all.length()).map { all.getString(it) }.reversed()
    }

    /** [done] runs once the crossing is handled, so the receiver keeps the process alive until then. */
    fun onFence(appContext: Context, intent: Intent, done: () -> Unit) {
        init(appContext)
        val event = GeofencingEvent.fromIntent(intent)
        if (event == null || event.hasError()) {
            if (event != null) TrackingController.counters.add("errors.geofence")
            // Android removes all of an app's geofences when it sends this (its geofencing guide): they go back up
            // with the next fix (see fix).
            if (event?.errorCode == GeofenceStatusCodes.GEOFENCE_NOT_AVAILABLE) fencesLost = true
            done()
            return
        }
        // A crossing that Android delivers after Stop is dropped, as the fences are removed then.
        if (!watching()) {
            done()
            return
        }
        val now = now()
        // The fix behind the crossing dates it, on the same clock as every event (see TrackingController.sample).
        val loc = event.triggeringLocation
        val atMs = loc?.let {
            val ageMs = (SystemClock.elapsedRealtimeNanos() - it.elapsedRealtimeNanos) / 1_000_000
            if (it.elapsedRealtimeNanos > 0 && ageMs >= 0) now - ageMs else it.time
        } ?: now
        val entered = event.geofenceTransition == Geofence.GEOFENCE_TRANSITION_ENTER
        var crossedAPlace = false
        event.triggeringGeofences.orEmpty().forEach { fence ->
            if (fence.requestId == RING_ID) {
                if (!entered) send(PlaceEvent.LeftRing(now))
            } else {
                crossedAPlace = true
                TrackingController.counters.add(if (entered) "geofence.enter" else "geofence.exit")
                send(PlaceEvent.Fence(now, fence.requestId, entered, atMs))
            }
        }
        // A crossing is backed by a fix, never by the geofence alone: ask for one now rather than wait for tracking's.
        if (crossedAPlace) requestFix()
        thread.execute { done() }
    }

    fun onWake(appContext: Context, done: () -> Unit) {
        init(appContext)
        send(PlaceEvent.Tick(now()))
        thread.execute { done() }
    }

    private fun requestFix() {
        try {
            LocationServices.getFusedLocationProviderClient(context)
                .getCurrentLocation(Priority.PRIORITY_BALANCED_POWER_ACCURACY, null)
                .addOnSuccessListener { location -> if (location != null) TrackingController.sample(location, passive = false) }
                .addOnFailureListener { TrackingController.counters.add("errors.geofenceFix") }
        } catch (e: SecurityException) {
            TrackingController.counters.add("errors.permission")
        }
    }

    // ---- carrying out the core's commands ---------------------------------------------------------

    private fun send(event: PlaceEvent) {
        thread.execute {
            val r = PlaceWatch.process(state, event)
            commit(r.state, r.commands)
        }
    }

    private fun commit(next: PlacesState, commands: List<PlaceCommand>) {
        state = next
        val text = PlacesCodec.encode(next)
        if (text != saved) {
            saved = text
            prefs().edit().putString(STATE, text).apply()
        }
        for (c in commands) {
            try {
                run(c)
            } catch (e: Exception) {
                Log.w(TAG, "place command failed: $c", e)
                TrackingController.counters.add("errors.placeCommand")
            }
        }
    }

    private fun run(c: PlaceCommand) {
        when (c) {
            is PlaceCommand.RegisterFences -> register(c)
            is PlaceCommand.RecordVisit -> record(c.visit)
            is PlaceCommand.ScheduleWake -> scheduleWake(c.atMs)
        }
    }

    private fun register(c: PlaceCommand.RegisterFences) {
        val client = LocationServices.getGeofencingClient(context)
        val intent = GeofenceReceiver.pendingIntent(context)
        client.removeGeofences(intent)
        if (!prefs().getBoolean(ACTIVE, false) || (c.places.isEmpty() && c.ring == null)) return
        val fences = c.places.map { place ->
            Geofence.Builder()
                .setRequestId(place.id)
                .setCircularRegion(place.lat, place.lon, place.fenceM.toFloat())
                .setTransitionTypes(Geofence.GEOFENCE_TRANSITION_ENTER or Geofence.GEOFENCE_TRANSITION_EXIT)
                .setExpirationDuration(Geofence.NEVER_EXPIRE)
                // A minute late is fine: a crossing is confirmed over minutes, with fixes.
                .setNotificationResponsiveness(60_000)
                .build()
        } + listOfNotNull(
            c.ring?.let { ring ->
                Geofence.Builder()
                    .setRequestId(RING_ID)
                    .setCircularRegion(ring.lat, ring.lon, ring.radiusM.toFloat())
                    .setTransitionTypes(Geofence.GEOFENCE_TRANSITION_EXIT)
                    .setExpirationDuration(Geofence.NEVER_EXPIRE)
                    .build()
            },
        )
        // No initial trigger: being inside a place when the fences go up is not arriving (the first fix says where).
        val request = GeofencingRequest.Builder().setInitialTrigger(0).addGeofences(fences).build()
        try {
            client.addGeofences(request, intent)
                .addOnSuccessListener { TrackingController.counters.add("geofence.registered", fences.size.toLong()) }
                .addOnFailureListener { TrackingController.counters.add("errors.geofenceRegister") }
        } catch (e: SecurityException) {
            TrackingController.counters.add("errors.permission")
        }
    }

    private fun record(visit: Visit) {
        val uid = TrackingController.uid ?: run {
            TrackingController.counters.add("visits.signedOut")
            return
        }
        val all = JSONArray(prefs().getString(VISITS, "[]"))
        all.put(org.json.JSONObject(PlacesCodec.encodeVisit(visit)).put("uid", uid).put("sent", false).toString())
        val kept = JSONArray()
        (maxOf(0, all.length() - MAX_VISITS) until all.length()).forEach { kept.put(all.getString(it)) }
        prefs().edit().putString(VISITS, kept.toString()).apply()
        TrackingController.counters.add("visits.${visit.kind.name.lowercase()}")
        sendWaiting()
        // Backed by a job that waits for a connection, so an arrival recorded offline goes the moment the phone is back
        // online, even if Waybi's process has ended by then (not only with the next fix, which can be 16 minutes away).
        VisitSendWorker.enqueue(context)
    }

    // Visit writes under way in this process, by visit id, so a second ask waits on the same write instead of sending it again.
    private val sending = mutableMapOf<String, Task<Boolean>>()

    @Volatile private var lastSendTry = 0L
    @Volatile private var fencesLost = false

    /**
     * Sends each visit kept for the signed-in account that hasn't gone yet, one write each. The rules take a visit
     * once: a refusal means it is already there (or never can be), so it counts as sent either way. On the thread.
     * Returns one task per visit still waiting, true once it is sent or refused (marked sent by then).
     *
     * A write is handed to the database only once the server has answered a read of that visit, so the phone is
     * online at that moment and who still hears is decided then. Handed over offline, the SDK would hold the write and
     * send it on reconnecting, even to circles that stopped hearing in the meantime (Hidden, a break, a place's switch
     * off): the emulator check showed exactly that on Dec 28 (#1974). The read also finds a visit already there.
     */
    /** The database connection as the SDK reports it (`.info/connected`), watched once a run from the first send. */
    @Volatile private var connected = false
    @Volatile private var watchingConnection = false
    private fun watchConnection(root: com.google.firebase.database.DatabaseReference) {
        if (watchingConnection) return
        watchingConnection = true
        root.child(".info/connected").addValueEventListener(object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                val now = snapshot.getValue(Boolean::class.java) == true
                val cameBack = now && !connected
                connected = now
                // Back online: send what waited, deciding who hears now.
                if (cameBack) thread.execute { sendWaiting() }
            }
            override fun onCancelled(error: DatabaseError) = Unit
        })
    }

    private fun sendWaiting(): List<Task<Boolean>> {
        val uid = TrackingController.uid ?: return emptyList()
        val all = JSONArray(prefs().getString(VISITS, "[]"))
        val waiting = (0 until all.length()).map { org.json.JSONObject(all.getString(it)) }
            .filter { it.optString("uid") == uid && !it.optBoolean("sent", true) }
        if (waiting.isEmpty()) return emptyList()
        val root = FirebaseSetup.database(context).reference
        // Only while the database is connected: offline, the read below can be answered from the phone's own copy and
        // the write queued in the SDK, which then goes once back online even if the person has gone Hidden, started a
        // break or turned the place off meanwhile (visits-offline.yaml, Dec 28). Online, who hears is decided first.
        watchConnection(root)
        if (!connected) {
            TrackingController.counters.add("visits.waitingOnline")
            return emptyList()
        }
        return waiting.mapNotNull { v ->
            val upload = audienceUpload(uid, v) ?: return@mapNotNull null
            sending[upload.id]?.let { return@mapNotNull it }
            val done = TaskCompletionSource<Boolean>()
            sending[upload.id] = done.task
            fun finish(ok: Boolean) {
                sending.remove(upload.id)
                done.setResult(ok)
            }
            root.child(upload.path).get().addOnCompleteListener { read ->
                thread.execute {
                    if (!read.isSuccessful) {
                        // Offline, or the server didn't answer: nothing handed over, tried again later.
                        TrackingController.counters.add("visits.waitingOnline")
                        finish(false)
                        return@execute
                    }
                    if (read.result?.exists() == true) {
                        TrackingController.counters.add("visits.alreadyThere")
                        markSent(v.getLong("atMs"), v.getString("placeId"), v.getString("kind"))
                        finish(true)
                        return@execute
                    }
                    // Who hears is decided now, online, not when the visit was first tried.
                    val now = audienceUpload(uid, v) ?: run {
                        finish(true)
                        return@execute
                    }
                    root.child(now.path).setValue(now.record).addOnCompleteListener { task ->
                        thread.execute {
                            val refused = task.exception?.let {
                                it is com.google.firebase.database.DatabaseException ||
                                    it.message?.contains("Permission denied", ignoreCase = true) == true
                            } ?: false
                            if (task.isSuccessful || refused) {
                                TrackingController.counters.add(if (task.isSuccessful) "visits.sent" else "visits.refused")
                                markSent(v.getLong("atMs"), v.getString("placeId"), v.getString("kind"))
                                finish(true)
                            } else {
                                TrackingController.counters.add("visits.sendFailed")
                                finish(false)
                            }
                        }
                    }
                }
            }
            done.task
        }
    }

    /**
     * The upload for a waiting visit, to only the circles that still hear about the place now: someone who went Hidden,
     * started a break or turned the place's switch off after arriving sends nothing, and such a visit never goes (it is
     * marked done, and null comes back). Null too for a visit the database could never take. On the thread.
     */
    private fun audienceUpload(uid: String, v: org.json.JSONObject): VisitUpload? {
        val recordedFor = v.optJSONArray("reportTo").let { a -> (0 until (a?.length() ?: 0)).map { a!!.getString(it) } }
        val audience = PlaceWatch.audienceNow(state, v.optString("placeId"), recordedFor)
        if (audience.isEmpty()) {
            TrackingController.counters.add("visits.private")
            markSent(v.getLong("atMs"), v.getString("placeId"), v.getString("kind"))
            return null
        }
        val toSend = org.json.JSONObject(v.toString()).put("reportTo", JSONArray(audience))
        return VisitUpload.of(uid, toSend) ?: run {
            markSent(v.getLong("atMs"), v.getString("placeId"), v.getString("kind"))
            null
        }
    }

    /**
     * For [VisitSendWorker]: sends every waiting visit and waits for the writes. True when all went (or were refused,
     * which means already there); false to try again later.
     */
    fun sendWaitingAndWait(appContext: Context): Boolean {
        init(appContext)
        // The job runs once the phone has a network; the database connects a moment later. Wait for it, and if it
        // doesn't come, ask to run again rather than report the visits sent.
        watchConnection(FirebaseSetup.database(context).reference)
        val until = SystemClock.elapsedRealtime() + 15_000
        while (!connected && SystemClock.elapsedRealtime() < until) Thread.sleep(250)
        if (!connected) return false
        val tasks = thread.submit<List<Task<Boolean>>> { sendWaiting() }.get(10, TimeUnit.SECONDS)
        if (tasks.isEmpty()) return true
        return try {
            Tasks.await(Tasks.whenAllComplete(tasks), 45, TimeUnit.SECONDS)
            tasks.all { it.isSuccessful && it.result == true }
        } catch (e: TimeoutException) {
            // Still queued in the SDK: it goes when it can, and the retry checks again.
            TrackingController.counters.add("visits.sendTimedOut")
            false
        }
    }

    private fun markSent(atMs: Long, placeId: String, kind: String) {
        val all = JSONArray(prefs().getString(VISITS, "[]"))
        val next = JSONArray()
        (0 until all.length()).forEach { i ->
            val v = org.json.JSONObject(all.getString(i))
            if (v.optLong("atMs") == atMs && v.optString("placeId") == placeId && v.optString("kind") == kind) v.put("sent", true)
            next.put(v.toString())
        }
        prefs().edit().putString(VISITS, next.toString()).apply()
    }

    private fun scheduleWake(atMs: Long?) {
        val alarms = context.getSystemService(AlarmManager::class.java) ?: return
        val intent = PendingIntent.getBroadcast(
            context, 10, Intent(context, GeofenceWakeReceiver::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        if (atMs == null) {
            alarms.cancel(intent)
            return
        }
        // Inexact, as tracking's own wake: every fix also confirms what is due.
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, intent)
    }

    private fun now() = TrackingController.now()
}

/** A geofence crossing from Play services. */
class GeofenceReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        TrackingController.init(context)
        // Without the service, the process may otherwise end before the crossing is handled.
        val pending = goAsync()
        GeofenceController.onFence(context, intent) { pending.finish() }
    }

    companion object {
        fun pendingIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(
            context, 11, Intent(context, GeofenceReceiver::class.java),
            // Mutable: Play services adds the crossing to the intent.
            PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }
}

/** The place watch's own wake, to confirm a crossing once it has lasted long enough. */
class GeofenceWakeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        TrackingController.init(context)
        val pending = goAsync()
        GeofenceController.onWake(context) { pending.finish() }
    }
}
