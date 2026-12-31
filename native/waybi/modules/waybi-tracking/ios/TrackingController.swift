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

  /// The account signed in now, whose points these are. On the queue.
  private var uid: String?
  private var watchingAccount = false
  private static let lastUidKey = "waybi.tracking.lastUid"

  private lazy var uploader = Uploader(
    queue: queue,
    store: store,
    live: { [unowned self] in
      let profile = self.reply["profile"] as? String
      let mode = (self.reply["mode"] as? String) ?? "STOPPED"
      return Uploader.Live(
        mode: mode,
        freshness: (self.reply["freshness"] as? String) ?? "NO_FIX",
        keepsRunning: profile == "BALANCED" || profile == "HIGH_ACCURACY",
        stopped: mode == "STOPPED" ? self.stoppedReason : nil
      )
    },
    uploaded: { [unowned self] count in
      self.commit(self.call { try self.engine.process(savedState: self.store.state, eventJson: "{\"type\":\"synced\",\"nowMs\":\(Self.now()),\"count\":\(count)}") })
    }
  )

  private lazy var liveUploader = LiveUploader(queue: queue, store: store)

  /// From the app (src/live/liveState.ts): Live on, slowed or off until [untilMs]. Off also clears the record.
  func setLive(mode: String, untilMs: Int64, pausedReason: String?) {
    // Turning Live off removes the record in commit, after any point already queued.
    queue.async { self.liveUploader.pausedReason = mode == "SLOWED" ? pausedReason : nil }
    send(["type": "live", "mode": mode, "untilMs": untilMs])
  }

  private override init() {
    super.init()
    // Before any event can be queued, so no queue is needed here.
    reply = (try? Self.parse(engine.status(savedState: store.state))) ?? [:]
  }

  /// iOS shows its Always prompt once, ever; whether it was asked is kept so it's never asked again unprompted.
  private static let askedAlwaysKey = "waybi.tracking.askedAlways"
  private var askedAlways: Bool {
    get { UserDefaults.standard.bool(forKey: Self.askedAlwaysKey) }
    set { UserDefaults.standard.set(newValue, forKey: Self.askedAlwaysKey) }
  }
  /// The profile the core last asked for, on the main thread, so a permission change can apply it again.
  private var lastProfile = "OFF"

  /// Called during launch when iOS relaunched the app for a location event: the manager and its delegate must
  /// exist before launch ends for that event to be delivered.
  func prepareForLocationLaunch() {
    _ = location
  }

  // MARK: What the app and the app delegate call

  func start() {
    stoppedReason = nil
    send(["type": "start"])
    GeofenceController.shared.resume() // #1605: places are watched while tracking runs
  }

  /// `reason` is why the app stopped tracking (a permission turned off), kept until the next start and sent with
  /// every upload of the latest spot meanwhile, so the upload that follows the stop doesn't wipe it.
  func stop(reason: String?) {
    // Saved before the stop is queued: the upload the stop asks for reads it.
    stoppedReason = reason.flatMap { Self.stoppedReasons.contains($0) ? $0 : nil }
    send(["type": "stop"])
    GeofenceController.shared.pause()
  }

  /// For the place watch (#1605): a counter on tracking's own queue, and one fresh fix to back a region crossing.
  func count(_ name: String, by: Int = 1) {
    queue.async { self.store.count(name, by: Double(by)) }
  }

  func requestFix() {
    DispatchQueue.main.async { self.location.requestLocation() }
  }

  /// The reasons the database rules accept on `waybi/live/{uid}/stopped`; any other would refuse the whole batch.
  static let stoppedReasons: Set<String> = ["location-off", "precise-off", "background-off"]
  private static let stoppedReasonKey = "waybi.tracking.stoppedReason"
  private var stoppedReason: String? {
    get { UserDefaults.standard.string(forKey: Self.stoppedReasonKey).flatMap { Self.stoppedReasons.contains($0) ? $0 : nil } }
    set { UserDefaults.standard.set(newValue, forKey: Self.stoppedReasonKey) }
  }

  /// At launch (also when iOS relaunched the app for a significant change or a visit): carry on if tracking was on.
  /// `opened`: the person opened Waybi, so a fresh spot after a gap is asked for whatever came before.
  func resumeIfTracking(opened: Bool = false) {
    queue.async {
      self.watchAccountIfReady()
      guard (self.reply["mode"] as? String) != "STOPPED" else { return }
      self.store.count(opened ? "resumes.open" : "resumes.launch")
      self.commit(self.call {
        opened
          ? try self.engine.restoreOpened(savedState: self.store.state, nowMs: Self.now())
          : try self.engine.restore(savedState: self.store.state, nowMs: Self.now())
      })
      GeofenceController.shared.resume()
    }
  }

  func send(_ event: [String: Any]) {
    var e = event
    e["nowMs"] = Self.now()
    guard let data = try? JSONSerialization.data(withJSONObject: e), let json = String(data: data, encoding: .utf8) else { return }
    queue.async {
      self.watchAccountIfReady()
      self.commit(self.call { try self.engine.process(savedState: self.store.state, eventJson: json) })
    }
  }

  func lastPoint() -> [String: Any]? {
    queue.sync { reply["lastPoint"] as? [String: Any] }
  }

  func status() -> [String: Any] {
    queue.sync {
      let (kept, waiting) = store.counts()
      return [
        "mode": reply["mode"] ?? "STOPPED",
        "powerSave": ProcessInfo.processInfo.isLowPowerModeEnabled,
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

  /// Holds or lifts uploads while a change that shows a circle less waits (index.ts `holdTrackingUploads`).
  func holdUploads(_ held: Bool) {
    queue.async {
      let was = Uploader.held
      Uploader.held = held
      if was && !held { self.uploader.request(.now) }
    }
  }

  /// Waits until the points and counters are gone, so the test screen's next read shows the fresh start.
  func clearData() {
    queue.sync {
      self.store.clear()
      self.uploader.reset()
      self.commit(self.call { try self.engine.process(savedState: self.store.state, eventJson: "{\"type\":\"synced\",\"nowMs\":\(Self.now())}") })
    }
  }

  /// When In Use first, then Always, as iOS requires. Answers "granted", "foreground-only" or "denied", and never
  /// waits on the Always prompt, which iOS shows once at most (and sometimes later, on its own schedule).
  func requestPermission(_ done: @escaping (String) -> Void) {
    DispatchQueue.main.async {
      switch self.location.authorizationStatus {
      case .authorizedAlways: done("granted")
      case .denied, .restricted: done("denied")
      case .notDetermined:
        // Answered from the authorization callback once the person picks.
        self.permissionWaiters.append(done)
        self.location.requestWhenInUseAuthorization()
      case .authorizedWhenInUse:
        self.askForAlwaysOnce()
        done("foreground-only")
      @unknown default: done("denied")
      }
    }
  }

  private func askForAlwaysOnce() {
    guard !askedAlways else { return }
    askedAlways = true
    location.requestAlwaysAuthorization()
  }

  // MARK: Carrying out the core's commands

  /// One call into the core; a failure is counted and leaves the saved state as it was.
  private func call(_ body: () throws -> String) -> [String: Any] {
    do {
      return Self.parse(try body())
    } catch {
      store.count("errors.core")
      return [:]
    }
  }

  /// Points belong to the account signed in when they were kept. Signing out stops tracking and drops the phone's
  /// points; signing in as someone else drops the last account's; signing in asks for an upload of what waited.
  /// Starts once Firebase is set up, which the app does at launch before tracking resumes. On the queue.
  private func watchAccountIfReady() {
    guard !watchingAccount, FirebaseBridge.isConfigured else { return }
    watchingAccount = true
    uid = FirebaseBridge.currentUid
    // Points kept before Firebase was set up at this launch carry no account; they are this account's.
    if let uid, uid == UserDefaults.standard.string(forKey: Self.lastUidKey) { store.adopt(uid: uid) }
    FirebaseBridge.observeAccount { [weak self] signedIn in
      self?.queue.async { self?.accountChanged(to: signedIn) }
    }
  }

  private func accountChanged(to signedIn: String?) {
    let defaults = UserDefaults.standard
    let before = defaults.string(forKey: Self.lastUidKey)
    uid = signedIn
    if signedIn == before { return }
    defaults.set(signedIn, forKey: Self.lastUidKey)
    if signedIn == nil && (reply["mode"] as? String) != "STOPPED" {
      stoppedReason = nil
      commit(call { try engine.process(savedState: store.state, eventJson: "{\"type\":\"stop\",\"nowMs\":\(Self.now())}") })
    }
    store.keepOnly(uid: signedIn)
    GeofenceController.shared.reset()
    store.count(signedIn == nil ? "account.signedOut" : "account.signedIn")
    // A backoff for the last account says nothing about this one.
    uploader.reset()
    if signedIn != nil { uploader.request(.now) }
  }

  private func commit(_ next: [String: Any]) {
    guard next["state"] is String else { return }
    let before = reply
    reply = next
    store.state = next["state"] as? String
    if (before["profile"] as? String) != (next["profile"] as? String) { store.flush() }
    for c in (next["commands"] as? [[String: Any]]) ?? [] { run(c) }
    // However Live ended (the app, its end time, Stop), its record goes, after any last point sent above. Signed
    // out, uid is already nil and the record can't be removed any more (the app clears Live before signing out).
    let liveBefore = (before["liveMode"] as? String) ?? "OFF"
    if liveBefore != "OFF" && (next["liveMode"] as? String) == "OFF" { liveUploader.clear(uid: uid) }
  }

  private func run(_ c: [String: Any]) {
    switch c["type"] as? String {
    case "profile":
      store.count("profileChanges")
      let profile = (c["profile"] as? String) ?? "OFF"
      DispatchQueue.main.async { self.apply(profile: profile) }
    case "persist":
      if let point = c["point"] as? [String: Any], let reason = c["reason"] as? String {
        store.keep(point: point, reason: reason, uid: uid)
        store.count("kept.\(reason.lowercased())")
      }
    case "sync":
      store.count("syncAsks.\(((c["urgency"] as? String) ?? "").lowercased())")
      if let urgency = Uploader.Urgency(name: c["urgency"] as? String) { uploader.request(urgency) }
    case "freshness": store.count("freshness.\(((c["status"] as? String) ?? "").lowercased())")
    case "wake": scheduleWake(atMs: (c["atMs"] as? NSNumber)?.doubleValue)
    case "demand": store.count(c["untilMs"] is NSNull ? "demand.ended" : "demand.applied")
    case "discard": store.count("discarded.\(((c["reason"] as? String) ?? "").lowercased())")
    case "live":
      let moving = (c["moving"] as? Bool) ?? false
      store.count(moving ? "live.moving" : "live.still")
      let travel = c["travel"] as? String
      if let travel { store.count("live.travel.\(travel)") }
      if let point = c["point"] as? [String: Any] { liveUploader.send(point: point, moving: moving, travel: travel, uid: uid) }
    default: break
    }
  }

  /// iOS has no alarms for apps: this timer fires only while the app runs, which it does in the background while
  /// standard updates run (balanced or high accuracy). While still (low power: significant changes and visits
  /// only) iOS suspends the app, so no wake fires until the next location event; every time limit is checked then.
  private func scheduleWake(atMs: Double?) {
    wake?.cancel()
    wake = nil
    guard let atMs else { return }
    let timer = DispatchSource.makeTimerSource(queue: queue)
    // Wall-clock time, which keeps counting while the phone sleeps.
    timer.schedule(wallDeadline: .now() + max(0, (atMs - Double(Self.now())) / 1000))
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
    lastProfile = profile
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
      let activity = a.automotive ? "DRIVING" : a.cycling ? "CYCLING" : a.running ? "RUNNING" : a.walking ? "WALKING" : a.stationary ? "STILL" : "UNKNOWN"
      let confidence = a.confidence == .high ? 90 : a.confidence == .medium ? 60 : 30
      self.queue.async { self.store.count("activity.updates") }
      // The travel sign on the pin takes medium or high as sure (owner, Dec 23); the trip rules keep the number.
      self.send(["type": "activity", "activity": activity, "confidence": confidence, "sure": a.confidence != .low])
      if confidence >= 90 { GeofenceController.shared.moving(activity) }
    }
  }

  // MARK: CLLocationManagerDelegate

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    for l in locations where l.horizontalAccuracy >= 0 {
      queue.async { self.store.count("samples.requested") }
      let sample = Self.sample(l, source: "FUSED")
      send(sample)
      GeofenceController.shared.fix(sample)
    }
  }

  func locationManager(_ manager: CLLocationManager, didVisit visit: CLVisit) {
    queue.async { self.store.count("samples.visit") }
    // A visit can come with no spot (an invalid coordinate and a negative accuracy): only its fresh fix counts then.
    guard visit.horizontalAccuracy >= 0, CLLocationCoordinate2DIsValid(visit.coordinate) else {
      queue.async { self.store.count("discarded.invalidVisit") }
      manager.requestLocation()
      return
    }
    // A visit arrives minutes late and is often coarse, so the core may set it aside; a fresh fix follows it.
    manager.requestLocation()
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
    if manager.accuracyAuthorization == .reducedAccuracy {
      // Precise Location off: fixes are kilometres wide and the core sets them aside as inaccurate.
      queue.async { self.store.count("errors.reducedAccuracy") }
    }
    let answer = status == .authorizedAlways ? "granted" : status == .authorizedWhenInUse ? "foreground-only" : "denied"
    let waiters = permissionWaiters
    permissionWaiters = []
    // Only while the person is going through the ask: then When In Use is followed by the Always prompt.
    if status == .authorizedWhenInUse && !waiters.isEmpty { askForAlwaysOnce() }
    waiters.forEach { $0(answer) }
    // Granted (or restored in Settings) after the core chose a profile: apply it now.
    if lastProfile != "OFF" { apply(profile: lastProfile) }
  }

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
