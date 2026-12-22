package dev.moondreams.waybi.tracking.android

import dev.moondreams.waybi.tracking.Event
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The app's handle on tracking. JavaScript starts and stops it and reads where it stands; it is
 * never called back, so tracking wakes no JavaScript in the background.
 */
class WaybiTrackingModule : Module() {
    private val context get() = appContext.reactContext ?: throw IllegalStateException("The React context is gone")

    override fun definition() = ModuleDefinition {
        Name("WaybiTracking")

        OnCreate {
            appContext.reactContext?.let {
                TrackingController.init(it)
                TrackingController.resumeIfTracking(it)
            }
        }

        AsyncFunction("start") { TrackingController.start(context) }

        AsyncFunction("stop") { TrackingController.stop(context) }

        Function("getStatus") {
            TrackingController.init(context)
            val s = TrackingController.state
            val (kept, waiting) = TrackingController.storedCounts()
            mapOf(
                "mode" to s.mode.name,
                "profile" to s.profile.name,
                "intervalMs" to s.intervalMs.toDouble(),
                "freshness" to s.freshness.name,
                "demandUntilMs" to s.demandUntilMs?.toDouble(),
                "wakeAtMs" to s.wakeAtMs?.toDouble(),
                "lastPoint" to s.lastAccepted?.let {
                    mapOf("atMs" to it.atMs.toDouble(), "lat" to it.lat, "lon" to it.lon, "accuracyM" to it.accuracyM, "source" to it.source.name)
                },
                "keptPoints" to kept.toDouble(),
                "waitingPoints" to waiting.toDouble(),
                "counters" to TrackingController.counters.snapshot().mapValues { it.value.toDouble() },
            )
        }

        Function("getRecentPoints") { limit: Int ->
            TrackingController.init(context)
            TrackingController.recentPoints(limit.coerceIn(1, 500))
        }

        // For the test screen's demand runs until viewers send real demand windows (#1603).
        AsyncFunction("setDemand") { untilMs: Double ->
            TrackingController.init(context)
            TrackingController.send(Event.Demand(TrackingController.now(), untilMs.toLong()))
        }

        // The app's Firebase setup, for uploads that run while its JavaScript isn't running.
        Function("configureUploads") { emulatorHost: String?, emulatorPort: Int?, debugAppCheck: Boolean ->
            TrackingController.init(context)
            TrackingController.saveFirebaseSettings(emulatorHost, emulatorPort, debugAppCheck)
            // Visits recorded while Waybi was closed or offline go now that it's open.
            GeofenceController.sendLaterIfWaiting(context)
        }

        // #1605: the places to watch for arriving and leaving, as JSON from src/places/watchList.ts, and the visits kept.
        Function("setWatchedPlaces") { placesJson: String -> GeofenceController.setPlaces(context, placesJson) }

        // Development builds only (the emulator check that a visit recorded offline goes once back online).
        Function("recordTestVisit") { placeId: String, kind: String ->
            if (context.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE != 0) {
                GeofenceController.recordTestVisit(context, placeId, kind)
            }
        }

        Function("getVisits") { limit: Int ->
            GeofenceController.init(context)
            GeofenceController.visits(limit.coerceIn(1, 200))
        }

        AsyncFunction("clearData") {
            TrackingController.init(context)
            TrackingController.clearData()
        }
    }
}
