import CoreLocation
import CoreMotion
import Foundation
import WaybiTrackingCore

/// Runs the shared core on iOS, like Android's `TrackingController`: every event goes through one queue, the state
/// is saved after each, and each command is carried out here. JavaScript only reads (doc v0.4 §8).
final class TrackingController: NSObject, CLLocationManagerDelegate {
  static let shared = TrackingController()

  private let queue = DispatchQueue(label: "dev.moondreams.waybi.tracking")
  private let engine = JsonEngine()
  let store = TrackingStore()
  private var reply: [String: Any] = [:]
  private var wake: DispatchSourceTimer?

  // Core Location and Core Motion live on the main thread.
  private lazy var location: CLLocationManager = {
    let m = CLLocationManager()
    m.delegate = self
    m.pausesLocationUpdatesAutomatically = false
    m.activityType = .other
    return m
  }()
  private let motion = CMMotionActivityManager()
  private var motionOn = false
  private var permissionWaiters: [(String) -> Void] = []

  private override init() {
    super.init()
    // Before any event can be queued, so no queue is needed here.
    reply = Self.parse(engine.status(savedState: store.state))
  }

  // MARK: What the app and the app delegate call

  func start() {
    send(["type": "start"])
  }

  func stop() {
    send(["type": "stop"])
  }

  /// At launch (also when iOS relaunched the app for a significant change or a visit): carry on if tracking was on.
  func resumeIfTracking() {
    queue.async {
      guard (self.reply["mode"] as? String) != "STOPPED" else { return }
      self.store.count("resumes.launch")
      self.commit(Self.parse(self.engine.restore(savedState: self.store.state, nowMs: Self.now())))
    }
  }

  func send(_ event: [String: Any]) {
    var e = event
    e["nowMs"] = Self.now()
    guard let data = try? JSONSerialization.data(withJSONObject: e), let json = String(data: data, encoding: .utf8) else { return }
    queue.async {
      self.commit(Self.parse(self.engine.process(savedState: self.store.state, eventJson: json)))
    }
  }

  func status() -> [String: Any] {
    queue.sync {
      let (kept, waiting) = store.counts()
      return [
        "mode": reply["mode"] ?? "STOPPED",
        "profile": reply["profile"] ?? "OFF",
        "intervalMs": reply["intervalMs"] ?? 0,
        "freshness": reply["freshness"] ?? "NO_FIX",
        "demandUntilMs": reply["demandUntilMs"] ?? NSNull(),
        "wakeAtMs": reply["wakeAtMs"] ?? NSNull(),
        "lastPoint": reply["lastPoint"] ?? NSNull(),
        "keptPoints": kept,
        "waitingPoints": waiting,
        "counters": store.snapshot(),
      ]
    }
  }

  func recentPoints(limit: Int) -> [[String: Any]] {
    queue.sync { store.recent(limit: limit) }
  }

  func clearData() {
    queue.async {
      self.store.clear()
      self.commit(Self.parse(self.engine.process(savedState: self.store.state, eventJson: "{\"type\":\"synced\",\"nowMs\":\(Self.now())}")))
    }
  }

  /// When In Use first, then Always, as iOS requires. Answers "granted", "foreground-only" or "denied".
  func requestPermission(_ done: @escaping (String) -> Void) {
    DispatchQueue.main.async {
      switch self.location.authorizationStatus {
      case .authorizedAlways: done("granted")
      case .denied, .restricted: done("denied")
      case .notDetermined:
        self.permissionWaiters.append(done)
        self.location.requestWhenInUseAuthorization()
      case .authorizedWhenInUse:
        self.permissionWaiters.append(done)
        self.location.requestAlwaysAuthorization()
      @unknown default: done("denied")
      }
    }
  }

  // MARK: Carrying out the core's commands

  private func commit(_ next: [String: Any]) {
    let before = reply
    reply = next
    store.state = next["state"] as? String
    if (before["profile"] as? String) != (next["profile"] as? String) { store.flush() }
    for c in (next["commands"] as? [[String: Any]]) ?? [] { run(c) }
  }

  private func run(_ c: [String: Any]) {
    switch c["type"] as? String {
    case "profile":
      store.count("profileChanges")
      let profile = (c["profile"] as? String) ?? "OFF"
      DispatchQueue.main.async { self.apply(profile: profile) }
    case "persist":
      if let point = c["point"] as? [String: Any], let reason = c["reason"] as? String {
        store.keep(point: point, reason: reason, uid: nil)
        store.count("kept.\(reason.lowercased())")
      }
    // Uploads on iOS follow Android's SyncWorker in a later change; until then the asks are counted.
    case "sync": store.count("syncAsks.\(((c["urgency"] as? String) ?? "").lowercased())")
    case "freshness": store.count("freshness.\(((c["status"] as? String) ?? "").lowercased())")
    case "wake": scheduleWake(atMs: (c["atMs"] as? NSNumber)?.doubleValue)
    case "demand": store.count(c["untilMs"] is NSNull ? "demand.ended" : "demand.applied")
    case "discard": store.count("discarded.\(((c["reason"] as? String) ?? "").lowercased())")
    default: break
    }
  }

  /// iOS has no alarms for apps: a timer fires while the app runs (it does while it tracks in the background),
  /// and every time limit is also checked on the next sample, so a missed wake costs nothing.
  private func scheduleWake(atMs: Double?) {
    wake?.cancel()
    wake = nil
    guard let atMs else { return }
    let timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(deadline: .now() + max(0, (atMs - Double(Self.now())) / 1000))
    timer.setEventHandler { [weak self] in
      self?.store.count("wakes")
      self?.send(["type": "tick"])
    }
    timer.resume()
    wake = timer
  }

  /// Profiles as Core Location understands them. Significant changes and visits run whenever tracking is on, so
  /// iOS relaunches the app after it was closed; standard updates run only while the core wants more.
  private func apply(profile: String) {
    let m = location
    if profile == "OFF" {
      m.stopUpdatingLocation()
      m.stopMonitoringSignificantLocationChanges()
      m.stopMonitoringVisits()
      if motionOn { motion.stopActivityUpdates(); motionOn = false }
      return
    }
    if m.authorizationStatus == .authorizedAlways || m.authorizationStatus == .authorizedWhenInUse {
      m.allowsBackgroundLocationUpdates = true
      m.showsBackgroundLocationIndicator = true
      m.startMonitoringSignificantLocationChanges()
      m.startMonitoringVisits()
    } else {
      queue.async { self.store.count("errors.permission") }
      return
    }
    startMotion()
    switch profile {
    case "HIGH_ACCURACY":
      m.desiredAccuracy = kCLLocationAccuracyBest
      m.distanceFilter = kCLDistanceFilterNone
      m.startUpdatingLocation()
    case "BALANCED":
      m.desiredAccuracy = kCLLocationAccuracyHundredMeters
      m.distanceFilter = 20
      m.startUpdatingLocation()
    default:
      // Low power and passive: significant changes and visits only.
      m.stopUpdatingLocation()
    }
  }

  private func startMotion() {
    guard !motionOn, CMMotionActivityManager.isActivityAvailable(), CMMotionActivityManager.authorizationStatus() != .denied else { return }
    motionOn = true
    motion.startActivityUpdates(to: OperationQueue()) { [weak self] a in
      guard let self, let a else { return }
      let activity = a.automotive ? "DRIVING" : a.cycling ? "CYCLING" : (a.walking || a.running) ? "WALKING" : a.stationary ? "STILL" : "UNKNOWN"
      let confidence = a.confidence == .high ? 90 : a.confidence == .medium ? 60 : 30
      self.store.count("activity.updates")
      self.send(["type": "activity", "activity": activity, "confidence": confidence])
    }
  }

  // MARK: CLLocationManagerDelegate

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    for l in locations where l.horizontalAccuracy >= 0 {
      queue.async { self.store.count("samples.requested") }
      send(Self.sample(l, source: "FUSED"))
    }
  }

  func locationManager(_ manager: CLLocationManager, didVisit visit: CLVisit) {
    queue.async { self.store.count("samples.visit") }
    let at = visit.departureDate == .distantFuture ? visit.arrivalDate : visit.departureDate
    send([
      "type": "sample", "atMs": Int64(at.timeIntervalSince1970 * 1000),
      "lat": visit.coordinate.latitude, "lon": visit.coordinate.longitude,
      "accuracyM": visit.horizontalAccuracy, "source": "NETWORK",
    ])
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    queue.async { self.store.count("errors.location") }
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    let status = manager.authorizationStatus
    if status == .notDetermined { return }
    let answer = status == .authorizedAlways ? "granted" : status == .authorizedWhenInUse ? "foreground-only" : "denied"
    // After When In Use, ask for Always once; iOS may show that later, so the first answer is returned now.
    if status == .authorizedWhenInUse && !askedAlways {
      askedAlways = true
      manager.requestAlwaysAuthorization()
    }
    let waiters = permissionWaiters
    permissionWaiters = []
    waiters.forEach { $0(answer) }
  }

  private var askedAlways = false

  // MARK: Helpers

  private static func sample(_ l: CLLocation, source: String) -> [String: Any] {
    var e: [String: Any] = [
      "type": "sample",
      "atMs": Int64(l.timestamp.timeIntervalSince1970 * 1000),
      "lat": l.coordinate.latitude,
      "lon": l.coordinate.longitude,
      "accuracyM": l.horizontalAccuracy,
      "source": source,
    ]
    if l.speed >= 0 { e["speedMps"] = l.speed }
    return e
  }

  private static func parse(_ json: String) -> [String: Any] {
    guard let data = json.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return [:] }
    return o
  }

  static func now() -> Int64 { Int64(Date().timeIntervalSince1970 * 1000) }
}
