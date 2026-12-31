import ExpoModulesCore

/// The app's handle on tracking, as on Android: JavaScript starts and stops it and reads where it stands, and is
/// never called back, so tracking wakes no JavaScript in the background.
public final class WaybiTrackingModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WaybiTracking")

    AsyncFunction("start") { TrackingController.shared.start() }

    AsyncFunction("stop") { (reason: String?) in TrackingController.shared.stop(reason: reason) }

    Function("getStatus") { () -> [String: Any] in TrackingController.shared.status() }

    // The last fix alone, for your own dot each second: no count of stored points, which getStatus reads.
    Function("getLastPoint") { () -> [String: Any]? in TrackingController.shared.lastPoint() }

    Function("getRecentPoints") { (limit: Int) -> [[String: Any]] in
      TrackingController.shared.recentPoints(limit: max(1, min(limit, 500)))
    }

    // Waybi came to the front (src/tracking/useResumeOnOpen.ts): a launch alone doesn't cover coming back from the background.
    AsyncFunction("resume") {
      TrackingController.shared.resumeIfTracking(opened: true)
    }

    AsyncFunction("setDemand") { (untilMs: Double) in
      guard untilMs.isFinite else { return }
      TrackingController.shared.send(["type": "demand", "untilMs": Int64(untilMs)])
    }

    AsyncFunction("setLive") { (mode: String, untilMs: Double, pausedReason: String?) in
      guard ["OFF", "ON", "SLOWED"].contains(mode), untilMs.isFinite else { return }
      TrackingController.shared.setLive(mode: mode, untilMs: Int64(untilMs), pausedReason: pausedReason)
    }

    // The travel sign on this person's pin: their own switch, so an off sends no `travel` at all (#1786).
    Function("setTravelSign") { (on: Bool) in LiveUploader.setTravelSign(on) }

    AsyncFunction("clearData") { TrackingController.shared.clearData() }

    // On iOS the app's JavaScript and the uploads share one Firebase setup in the same process: React Native
    // Firebase sets App Check and the emulator on the shared instances. The app calls this once that setup is done
    // (src/lib/firebase/appCheck.ts), and uploads wait for it, so nothing touches the database before.
    Function("configureUploads") { (_: String?, _: Int?, _: Bool) in
      Uploader.firebaseConfigured = true
      // A region wake can record a visit before the app's Firebase setup is done; it goes now.
      GeofenceController.shared.sendSoon()
    }
    OnAppEntersForeground { GeofenceController.shared.sendSoon() }

    // #1605: the places to watch for arriving and leaving, as JSON from src/places/watchList.ts, and the visits kept.
    Function("setWatchedPlaces") { (placesJson: String) in GeofenceController.shared.setPlaces(json: placesJson) }

    // Development builds only (the emulator check that a visit recorded offline goes once back online).
    Function("recordTestVisit") { (placeId: String, kind: String) in
      #if DEBUG
      GeofenceController.shared.recordTestVisit(placeId: placeId, kind: kind)
      #endif
    }
    Function("getVisits") { (limit: Int) -> [String] in
      GeofenceController.shared.visits(limit: max(1, min(limit, 200)))
    }
    // iOS uploads nothing until Waybi opens, so the app sends the waiting picks itself; only the hold is kept here.
    Function("holdUploads") { (held: Bool, _: String?, _: String?) in TrackingController.shared.holdUploads(held) }

    AsyncFunction("requestPermission") { (promise: Promise) in
      TrackingController.shared.requestPermission { promise.resolve($0) }
    }

    AsyncFunction("getPermissions") { () -> [String: Any] in Permissions.current() }.runOnQueue(.main)

    AsyncFunction("getNotificationPermission") { (promise: Promise) in
      Permissions.notifications { promise.resolve($0) }
    }

    AsyncFunction("requestNotificationPermission") { (promise: Promise) in
      Permissions.requestNotifications { promise.resolve($0) }
    }
  }
}

/// Resumes tracking at launch, including when iOS relaunches the app in the background for a location event.
public final class WaybiTrackingAppDelegate: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    if launchOptions?[.location] != nil {
      TrackingController.shared.prepareForLocationLaunch()
      GeofenceController.shared.prepareForLocationLaunch()
    }
    TrackingController.shared.resumeIfTracking()
    return true
  }
}
