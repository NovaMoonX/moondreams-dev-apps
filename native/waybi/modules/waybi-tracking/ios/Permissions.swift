import CoreLocation
import CoreMotion
import UserNotifications

/// What the app reads before it asks, and after, to know what is granted: location, whether it is precise, motion
/// and notifications. Reading never shows a prompt.
enum Permissions {
  /// On the main thread: a location manager belongs there.
  static func current() -> [String: Any] {
    let manager = CLLocationManager()
    let location: String
    switch manager.authorizationStatus {
    case .authorizedAlways: location = "always"
    case .authorizedWhenInUse: location = "whenInUse"
    case .notDetermined: location = "notDetermined"
    default: location = "denied"
    }
    return [
      "location": location,
      "precise": manager.accuracyAuthorization == .fullAccuracy,
      "motion": motion(),
    ]
  }

  private static func motion() -> String {
    guard CMMotionActivityManager.isActivityAvailable() else { return "unavailable" }
    switch CMMotionActivityManager.authorizationStatus() {
    case .authorized: return "authorized"
    case .notDetermined: return "notDetermined"
    default: return "denied"
    }
  }

  static func notifications(_ done: @escaping (String) -> Void) {
    UNUserNotificationCenter.current().getNotificationSettings { settings in
      switch settings.authorizationStatus {
      case .authorized, .provisional, .ephemeral: done("authorized")
      case .notDetermined: done("notDetermined")
      default: done("denied")
      }
    }
  }

  static func requestNotifications(_ done: @escaping (String) -> Void) {
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in
      notifications(done)
    }
  }
}
