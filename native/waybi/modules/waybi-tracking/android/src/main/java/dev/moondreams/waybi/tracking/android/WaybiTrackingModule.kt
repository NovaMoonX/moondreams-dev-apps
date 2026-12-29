package dev.moondreams.waybi.tracking.android

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.location.LocationManager
import android.os.Build
import android.provider.Settings
import androidx.core.view.WindowInsetsCompat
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
    /**
     * For notifications that show without a sound or a pop-up, such as who looked at you (#1771). The server names it
     * (`QUIET_CHANNEL`, functions/src/apps/waybi/waybiPush.ts). Making it again changes nothing the person set.
     */
    private fun makeQuietChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        context.getSystemService(NotificationManager::class.java)
            ?.createNotificationChannel(NotificationChannel(QUIET_CHANNEL, "Quiet notifications", NotificationManager.IMPORTANCE_LOW))
    }

    private val context get() = appContext.reactContext ?: throw IllegalStateException("The React context is gone")

    override fun definition() = ModuleDefinition {
        Name("WaybiTracking")

        OnCreate {
            appContext.reactContext?.let {
                TrackingController.init(it)
                TrackingController.resumeIfTracking(it, opened = true)
                makeQuietChannel(it)
            }
        }

        AsyncFunction("start") { TrackingController.start(context) }

        AsyncFunction("stop") { reason: String? -> TrackingController.stop(context, reason) }

        // The phone-wide Location switch: off, nothing gets a location whatever the app's permission says.
        Function("isLocationEnabled") {
            val manager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
            manager != null && LocationManagerCompat.isLocationEnabled(manager)
        }

        // Android's battery setting for Waybi set to Restricted: the service can be stopped in the background, and Live
        // and the spot stop with it until Waybi opens again.
        Function("isBackgroundRestricted") {
            val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as? android.app.ActivityManager
            android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P && manager?.isBackgroundRestricted == true
        }

        // What Android says sits at the bottom of the screen, in dp, for the tab bar (owner, Dec 24: on her OnePlus 12
        // the Map and Sharing labels were under the three buttons though CI's emulator, at her size, showed them clear).
        // The app's safe-area inset is one of these; the tab bar takes the largest of the ones that mean "something is
        // drawn here", and debug users see them all on Your account. Null before there's a window to read.
        Function("getBottomBars") {
            val activity = appContext.currentActivity ?: return@Function null
            val decor = activity.window?.decorView ?: return@Function null
            val raw = decor.rootWindowInsets ?: return@Function null
            val insets = WindowInsetsCompat.toWindowInsetsCompat(raw, decor)
            val density = activity.resources.displayMetrics.density.toDouble()
            fun dp(px: Int) = px / density
            fun bottom(type: Int) = dp(insets.getInsets(type).bottom)
            val displayPx =
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) activity.windowManager.maximumWindowMetrics.bounds.height()
                else activity.resources.displayMetrics.heightPixels
            mapOf(
                "navigationBars" to bottom(WindowInsetsCompat.Type.navigationBars()),
                "navigationBarsIgnoringVisibility" to
                    dp(insets.getInsetsIgnoringVisibility(WindowInsetsCompat.Type.navigationBars()).bottom),
                "tappableElement" to bottom(WindowInsetsCompat.Type.tappableElement()),
                "mandatorySystemGestures" to bottom(WindowInsetsCompat.Type.mandatorySystemGestures()),
                "systemBars" to bottom(WindowInsetsCompat.Type.systemBars()),
                // 0 three buttons, 1 two buttons, 2 gestures; -1 where the phone doesn't say.
                "navigationMode" to Settings.Secure.getInt(activity.contentResolver, "navigation_mode", -1).toDouble(),
                "windowHeight" to dp(decor.height),
                "displayHeight" to dp(displayPx),
                "density" to density,
                "fontScale" to activity.resources.configuration.fontScale.toDouble(),
            )
        }

        // The last fix alone, for your own dot each second: no count of stored points, which getStatus reads.
        Function("getLastPoint") {
            TrackingController.init(context)
            TrackingController.state.lastAccepted?.let {
                mapOf("atMs" to it.atMs.toDouble(), "lat" to it.lat, "lon" to it.lon, "accuracyM" to it.accuracyM, "source" to it.source.name)
            }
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

        // The server's silent push woke Waybi (src/tracking/quietCheck.ts): the same check as opening it, counted apart
        // so the tracking log tells what brought tracking back.
        AsyncFunction("resumeFromPush") {
            TrackingController.init(context)
            TrackingController.counters.add("wakes.push")
            TrackingController.resumeIfTracking(context, opened = true)
        }

        // The quiet notification when power saving pauses sharing (PowerSaveNotice): the person's setting, and when
        // they share with someone (src/tracking/powerSaveNotice.ts works it out from their circles and shares).
        Function("getPowerSaveNotice") { PowerSaveNotice.isOn(context) }
        Function("setPowerSaveNotice") { on: Boolean -> PowerSaveNotice.setOn(context, on) }
        Function("setDevicePath") { path: String? -> PowerSaveNotice.setDevicePath(context, path) }
        Function("setSharingWindow") { fromMs: Double, untilMs: Double ->
            fun asMs(v: Double) = if (v.isFinite()) v.toLong() else if (v > 0) Long.MAX_VALUE else 0L
            PowerSaveNotice.setWindow(context, asMs(fromMs), asMs(untilMs))
        }

        AsyncFunction("setDemand") { untilMs: Double ->
            TrackingController.init(context)
            TrackingController.send(Event.Demand(TrackingController.now(), untilMs.toLong()))
        }

        // The app's Firebase setup, for uploads that run while its JavaScript isn't running.
        Function("configureUploads") { emulatorHost: String?, emulatorPort: Int?, debugAppCheck: Boolean ->
            TrackingController.init(context)
            TrackingController.saveFirebaseSettings(emulatorHost, emulatorPort, debugAppCheck)
            // The app's Firebase is set up in this process now, so the network nudge may use the database (#1990).
            ConnectionNudge.appConfigured = true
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

        Function("holdUploads") { held: Boolean, uid: String?, picksJson: String? ->
            TrackingController.init(context)
            TrackingController.holdUploads(held, uid, picksJson)
        }

        AsyncFunction("clearData") {
            TrackingController.init(context)
            TrackingController.clearData()
        }
    }

    private companion object {
        const val QUIET_CHANNEL = "waybi-quiet"
    }
}
