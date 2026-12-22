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
import com.google.android.gms.location.GeofencingRequest
import com.google.android.gms.location.LocationServices
import dev.moondreams.waybi.tracking.Mode
import dev.moondreams.waybi.tracking.PlaceCommand
import dev.moondreams.waybi.tracking.PlaceEvent
import dev.moondreams.waybi.tracking.PlaceWatch
import dev.moondreams.waybi.tracking.PlacesCodec
import dev.moondreams.waybi.tracking.PlacesState
import dev.moondreams.waybi.tracking.Point
import dev.moondreams.waybi.tracking.Visit
import org.json.JSONArray
import java.util.concurrent.Executors

/**
 * Arriving at and leaving places on Android (#1605): runs the core's [PlaceWatch] on its own thread, beside tracking.
 * Geofences come from Play services; fixes come from [TrackingController.sample]. Visits are kept on the phone with the
 * account signed in at the time (the newest [MAX_VISITS]), for the app to read; sending them on is a later step.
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

    private val thread = Executors.newSingleThreadExecutor { Thread(it, "waybi-places") }
    private lateinit var context: Context

    @Volatile
    var state: PlacesState = PlacesState()
        private set

    @Synchronized
    fun init(appContext: Context) {
        if (::context.isInitialized) return
        context = appContext.applicationContext
        state = PlacesCodec.decode(prefs().getString(STATE, null))
    }

    private fun prefs() = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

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
        if (state.places.isEmpty()) return
        send(PlaceEvent.Fix(nowMs, point))
    }

    /** Tracking started or came back after a restart: put the fences back (Android drops them at a restart). */
    fun resume(appContext: Context) {
        init(appContext)
        thread.execute {
            val r = PlaceWatch.restore(state, now())
            commit(r.state, r.commands)
        }
    }

    /** Tracking stopped: take the fences down and keep what the watch knows. */
    fun pause(appContext: Context) {
        init(appContext)
        thread.execute {
            runCatching { LocationServices.getGeofencingClient(context).removeGeofences(GeofenceReceiver.pendingIntent(context)) }
            scheduleWake(null)
            state = state.copy(registered = emptyList(), ring = null, wakeAtMs = null)
            save()
        }
    }

    fun visits(limit: Int): List<String> {
        val all = JSONArray(prefs().getString(VISITS, "[]"))
        return (maxOf(0, all.length() - limit) until all.length()).map { all.getString(it) }.reversed()
    }

    /** Signing out or as someone else: the last account's visits go, as its points do. */
    fun clearVisits(appContext: Context) {
        init(appContext)
        thread.execute { prefs().edit().remove(VISITS).apply() }
    }

    fun onFence(appContext: Context, intent: Intent) {
        init(appContext)
        val event = GeofencingEvent.fromIntent(intent) ?: return
        if (event.hasError()) {
            TrackingController.counters.add("errors.geofence")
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
        event.triggeringGeofences.orEmpty().forEach { fence ->
            if (fence.requestId == RING_ID) {
                if (!entered) send(PlaceEvent.LeftRing(now))
            } else {
                TrackingController.counters.add(if (entered) "geofence.enter" else "geofence.exit")
                send(PlaceEvent.Fence(now, fence.requestId, entered, atMs))
            }
        }
    }

    fun onWake(appContext: Context) {
        init(appContext)
        send(PlaceEvent.Tick(now()))
    }

    // ---- carrying out the core's commands ---------------------------------------------------------

    private fun send(event: PlaceEvent) {
        thread.execute {
            val r = PlaceWatch.process(state, event)
            commit(r.state, r.commands)
        }
    }

    private fun save() = prefs().edit().putString(STATE, PlacesCodec.encode(state)).apply()

    private fun commit(next: PlacesState, commands: List<PlaceCommand>) {
        state = next
        save()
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
        if (TrackingController.state.mode == Mode.STOPPED || (c.places.isEmpty() && c.ring == null)) return
        val fences = c.places.map { place ->
            Geofence.Builder()
                .setRequestId(place.id)
                .setCircularRegion(place.lat, place.lon, place.radiusM.toFloat())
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
        all.put(org.json.JSONObject(PlacesCodec.encodeVisit(visit)).put("uid", uid).toString())
        val kept = JSONArray()
        (maxOf(0, all.length() - MAX_VISITS) until all.length()).forEach { kept.put(all.getString(it)) }
        prefs().edit().putString(VISITS, kept.toString()).apply()
        TrackingController.counters.add("visits.${visit.kind.name.lowercase()}")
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
        GeofenceController.onFence(context, intent)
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
        GeofenceController.onWake(context)
    }
}
