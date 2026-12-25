package dev.moondreams.waybi.tracking.android

import android.content.Context
import android.location.LocationManager
import androidx.core.location.LocationManagerCompat
import dev.moondreams.waybi.tracking.Event
import dev.moondreams.waybi.tracking.LiveMode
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
                TrackingController.resumeIfTracking(it, opened = true)
            }
        }

        AsyncFunction("start") { TrackingController.start(context) }

        AsyncFunction("stop") { reason: String? -> TrackingController.stop(context, reason) }

        // The phone-wide Location switch: off, nothing gets a location whatever the app's permission says.
        Function("isLocationEnabled") {
            val manager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
            manager != null && LocationManagerCompat.isLocationEnabled(manager)
        }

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
                "counters" to TrackingController.liveCounters().mapValues { it.value.toDouble() },
                "countersSinceMs" to TrackingController.counters.sinceMs?.toDouble(),
                "battery" to TrackingController.battery()?.toMap(),
                "serviceRunning" to TrackingController.isServiceRunning(),
                "powerSave" to TrackingController.powerSave(),
                "locationAccess" to when {
                    TrackingController.hasLocationPermission(context, needBackground = true) -> "always"
                    TrackingController.hasLocationPermission(context, needBackground = false) -> "while-using"
                    else -> "off"
                },
            )
        }

        Function("getRecentPoints") { limit: Int ->
            TrackingController.init(context)
            TrackingController.recentPoints(limit.coerceIn(1, 500))
        }

        // Live from the app's own rule (src/live/liveState.ts): OFF, ON or SLOWED until `untilMs`, renewed while it holds.
        AsyncFunction("setLive") { mode: String, untilMs: Double, pausedReason: String? ->
            TrackingController.init(context)
            val live = LiveMode.entries.firstOrNull { it.name == mode } ?: return@AsyncFunction
            if (!untilMs.isFinite()) return@AsyncFunction
            LiveUploader.setPausedReason(context, if (live == LiveMode.SLOWED) pausedReason else null)
            // Turning Live off removes the record in TrackingController.commit, after any point already queued.
            TrackingController.send(Event.Live(TrackingController.now(), live, untilMs.toLong()))
        }

        Function("getPointsBetween") { fromMs: Double, toMs: Double, limit: Int ->
            TrackingController.init(context)
            TrackingController.pointsBetween(fromMs.toLong(), toMs.toLong(), limit.coerceIn(1, 20_000))
        }

        // The test screen's battery log, newest first.
        Function("getBatteryLog") { sinceMs: Double, limit: Int ->
            TrackingController.init(context)
            TrackingController.batteryLog(sinceMs.toLong(), limit.coerceIn(1, 5_000))
        }

        // A trip's start or end on the test screen: logs the battery and answers the reading.
        AsyncFunction("markBattery") { reason: String ->
            TrackingController.init(context)
            TrackingController.markBattery(reason.take(32))
        }

        // For the test screen's demand runs until viewers send real demand windows (#1603).
        // Waybi came to the front (src/tracking/useResumeOnOpen.ts): the service may be gone with the process kept.
        AsyncFunction("resume") {
            TrackingController.counters.add("resumes.open")
            TrackingController.resumeIfTracking(context, opened = true)
        }

        AsyncFunction("setDemand") { untilMs: Double ->
            TrackingController.init(context)
            TrackingController.send(Event.Demand(TrackingController.now(), untilMs.toLong()))
        }

        // The app's Firebase setup, for uploads that run while its JavaScript isn't running.
        Function("configureUploads") { emulatorHost: String?, emulatorPort: Int?, debugAppCheck: Boolean ->
            TrackingController.init(context)
            TrackingController.saveFirebaseSettings(emulatorHost, emulatorPort, debugAppCheck)
        }

        Function("holdUploads") { held: Boolean, uid: String?, picksJson: String? ->
            TrackingController.init(context)
            TrackingController.holdUploads(held, uid, picksJson)
        }

        AsyncFunction("clearData") {
            TrackingController.init(context)
            TrackingController.clearData()
        }
    }
}
