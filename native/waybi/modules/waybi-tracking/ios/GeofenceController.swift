import CoreLocation
import Foundation
import Network
import UIKit
import WaybiTrackingCore

/// Arriving at and leaving places on iOS (#1605), like Android's `GeofenceController`: the core's place watch runs
/// on its own queue, beside tracking. Regions come from Core Location (20 at most per app, so the core picks the
/// nearest 19 and a ring); fixes come from `TrackingController`. Visits are kept on the phone with the account signed
/// in at the time (the newest 200), for the app to read, and each is sent once to `waybi/visits/{uid}/{visitId}`,
/// where the alerts read it (see `VisitUpload` on Android for the record). Regions go while tracking is off.
final class GeofenceController: NSObject, CLLocationManagerDelegate {
  static let shared = GeofenceController()

  private static let limit = 20
  private static let ringId = "waybi.ring"
  private static let stateKey = "waybi.places.state"
  private static let visitsKey = "waybi.places.visits"
  private static let activeKey = "waybi.places.active"
  private static let maxVisits = 200

  private let queue = DispatchQueue(label: "dev.moondreams.waybi.places")
  private let engine = PlacesJson()
  private var wake: DispatchSourceTimer?
  private var placesKnown = false
  // The text last saved, so an event that changed nothing writes nothing (a fix every 2 seconds while Live).
  private var saved: String?

  // Core Location lives on the main thread. A manager of its own, so region events never mix with tracking's.
  private lazy var location: CLLocationManager = {
    let m = CLLocationManager()
    m.delegate = self
    return m
  }()

  private var state: String? {
    get { UserDefaults.standard.string(forKey: Self.stateKey) }
    set { UserDefaults.standard.set(newValue, forKey: Self.stateKey) }
  }

  /// Whether tracking runs, so regions should be up. On the queue.
  private var active: Bool {
    get { UserDefaults.standard.bool(forKey: Self.activeKey) }
    set { UserDefaults.standard.set(newValue, forKey: Self.activeKey) }
  }

  /// Back online: visits that waited for the network go at once, not with the next fix (owner, Dec 22, late alerts).
  private let network = NWPathMonitor()
  /// False until the network monitor first answers (at once, on start), so nothing is handed over before it is known.
  private var online = false
  /// Keeps the app running in the background while visit writes are under way, so iOS doesn't suspend it mid-write.
  private var backgroundTask: UIBackgroundTaskIdentifier = .invalid

  private override init() {
    super.init()
    saved = state
    placesKnown = saved != nil
    network.pathUpdateHandler = { [weak self] path in
      guard let self else { return }
      let nowOnline = path.status == .satisfied
      let cameBack = nowOnline && !self.online
      self.online = nowOnline
      if cameBack { self.sendWaiting() }
    }
    network.start(queue: queue)
  }

  /// Development builds only: a visit as if the core had confirmed it, recorded and sent the usual way.
  func recordTestVisit(placeId: String, kind: String) {
    queue.async {
      // As a real one: kept only for circles that hear about the place right now, so nothing while Hidden.
      let hearing = self.circles((try? self.engine.hearingNow(savedState: self.state, placeId: placeId)) ?? "[]")
      guard !hearing.isEmpty else {
        TrackingController.shared.count("visits.private")
        return
      }
      self.record(["placeId": placeId, "kind": kind, "atMs": NSNumber(value: Self.now()), "reportTo": hearing])
    }
  }

  /// Sends visits still waiting: when the app's Firebase setup finishes in this launch (a region wake included) and
  /// when Waybi comes to the front.
  func sendSoon() {
    queue.async { self.sendWaiting() }
  }

  /// Called during launch when iOS relaunched the app for a location event (a region crossing among them): the
  /// manager and its delegate must exist before launch ends for that event to be delivered.
  func prepareForLocationLaunch() {
    // Launch runs on the main thread, as Core Location wants: create it now, before launch ends.
    _ = location
  }

  // MARK: What the app and tracking call

  /// The places to watch, as JSON from the app (`src/places/watchList.ts`).
  func setPlaces(json: String) {
    queue.async {
      self.placesKnown = true
      self.process("{\"type\":\"places\",\"nowMs\":\(Self.now()),\"limit\":\(Self.limit),\"places\":\(json)}")
    }
  }

  /// Every fix tracking gets, as the dictionary it sends its own core.
  func fix(_ sample: [String: Any]) {
    guard let atMs = sample["atMs"], let lat = sample["lat"], let lon = sample["lon"], let accuracy = sample["accuracyM"] else { return }
    queue.async {
      // Visits that couldn't go yet (Firebase not set up at launch, or offline) are tried again, once a minute at most.
      if Self.now() - self.lastSendTry >= 60_000 {
        self.lastSendTry = Self.now()
        self.sendWaiting()
      }
      // After Stop nothing more is watched: a late fix records no visit.
      guard self.placesKnown, self.active else { return }
      let speed = (sample["speedMps"] as? Double).map { ",\"speedMps\":\($0)" } ?? ""
      self.process("{\"type\":\"fix\",\"nowMs\":\(Self.now()),\"atMs\":\(atMs),\"lat\":\(lat),\"lon\":\(lon),\"accuracyM\":\(accuracy)\(speed)}")
    }
  }

  /// A confident activity reading (walking or driving), for arrivals by car (#1605).
  func moving(_ activity: String) {
    // Running is on foot too, as walking is (#1786 made it its own activity).
    guard activity == "WALKING" || activity == "RUNNING" || activity == "DRIVING" else { return }
    queue.async {
      guard self.placesKnown, self.active else { return }
      let now = Self.now()
      self.process("{\"type\":\"moving\",\"nowMs\":\(now),\"activity\":\"\(activity)\",\"atMs\":\(now)}")
    }
  }

  /// Tracking started or resumed at launch: put the regions back and ask for the wake again.
  func resume() {
    queue.async {
      self.active = true
      self.sendWaiting()
      guard self.placesKnown else { return }
      self.commit { try self.engine.restore(savedState: self.state, nowMs: Self.now()) }
    }
  }

  /// Tracking stopped: take the regions down; crossings under way are dropped, since nothing can back them now.
  func pause() {
    queue.async { self.pauseHere() }
  }

  /// Signed out, or in as someone else: the last account's places, crossings and visits all go.
  func reset() {
    queue.async {
      self.pauseHere()
      self.state = nil
      self.saved = nil
      self.placesKnown = false
      UserDefaults.standard.removeObject(forKey: Self.visitsKey)
    }
  }

  private func pauseHere() {
    active = false
    DispatchQueue.main.async { self.stopAll() }
    process("{\"type\":\"pause\",\"nowMs\":\(Self.now())}")
  }

  func visits(limit: Int) -> [String] {
    queue.sync {
      let all = UserDefaults.standard.stringArray(forKey: Self.visitsKey) ?? []
      return Array(all.suffix(limit).reversed())
    }
  }

  // MARK: Region events

  func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
    crossed(region, entered: true)
  }

  func locationManager(_ manager: CLLocationManager, didExitRegion region: CLRegion) {
    crossed(region, entered: false)
  }

  func locationManager(_ manager: CLLocationManager, monitoringDidFailFor region: CLRegion?, withError error: Error) {
    TrackingController.shared.count("errors.geofenceRegister")
  }

  private func crossed(_ region: CLRegion, entered: Bool) {
    let id = region.identifier
    let now = Self.now()
    queue.async {
      // A crossing delivered after Stop is dropped, as the regions are removed then.
      guard self.active else { return }
      if id == Self.ringId {
        if !entered { self.process("{\"type\":\"leftRing\",\"nowMs\":\(now)}") }
        return
      }
      TrackingController.shared.count(entered ? "geofence.enter" : "geofence.exit")
      guard let data = try? JSONSerialization.data(withJSONObject: [
        "type": "fence", "nowMs": now, "placeId": id, "entered": entered, "atMs": now,
      ]), let json = String(data: data, encoding: .utf8) else { return }
      self.process(json)
      // A place crossing is backed by a fix, never by the region alone: ask for one (not for the ring, as on Android).
      DispatchQueue.main.async { TrackingController.shared.requestFix() }
    }
  }

  // MARK: Carrying out the core's commands (on the queue)

  private func process(_ eventJson: String) {
    commit { try self.engine.process(savedState: self.state, eventJson: eventJson) }
  }

  private func commit(_ body: () throws -> String) {
    guard let text = try? body(), let data = text.data(using: .utf8),
          let reply = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let next = reply["state"] as? String else {
      TrackingController.shared.count("errors.placeCore")
      return
    }
    if next != saved {
      saved = next
      state = next
    }
    for c in (reply["commands"] as? [[String: Any]]) ?? [] { run(c) }
  }

  private func run(_ c: [String: Any]) {
    switch c["type"] as? String {
    case "fences":
      let places = (c["places"] as? [[String: Any]]) ?? []
      let ring = c["ring"] as? [String: Any]
      let on = active
      DispatchQueue.main.async { self.register(places: places, ring: ring, on: on) }
    case "visit":
      if let visit = c["visit"] as? [String: Any] { record(visit) }
    case "wake":
      scheduleWake(atMs: (c["atMs"] as? NSNumber)?.doubleValue)
    default: break
    }
  }

  private func stopAll() {
    for region in location.monitoredRegions { location.stopMonitoring(for: region) }
  }

  /// On the main thread: replaces every region with these.
  private func register(places: [[String: Any]], ring: [String: Any]?, on: Bool) {
    stopAll()
    guard on, CLLocationManager.isMonitoringAvailable(for: CLCircularRegion.self) else { return }
    guard location.authorizationStatus == .authorizedAlways else {
      TrackingController.shared.count("errors.permission")
      return
    }
    func region(_ o: [String: Any], id: String, exitOnly: Bool) -> CLCircularRegion? {
      // A place's own geofence is never under 100 m ("fenceM" from the core, PlaceWatch.MIN_FENCE_M); fixes decide arriving.
      guard let lat = o["lat"] as? Double, let lon = o["lon"] as? Double,
            let radius = (o["fenceM"] as? Double) ?? (o["radiusM"] as? Double) else { return nil }
      let r = CLCircularRegion(
        center: CLLocationCoordinate2D(latitude: lat, longitude: lon),
        radius: min(radius, location.maximumRegionMonitoringDistance),
        identifier: id
      )
      r.notifyOnEntry = !exitOnly
      r.notifyOnExit = true
      return r
    }
    let regions = places.compactMap { p in (p["id"] as? String).flatMap { region(p, id: $0, exitOnly: false) } }
      + [ring.flatMap { region($0, id: Self.ringId, exitOnly: true) }].compactMap { $0 }
    // iOS doesn't say a region was entered when it goes up with the phone already inside: as wanted, since the
    // first fix says where the phone is.
    regions.forEach { location.startMonitoring(for: $0) }
    TrackingController.shared.count("geofence.registered", by: regions.count)
  }

  private func record(_ visit: [String: Any]) {
    guard let uid = FirebaseBridge.currentUid else {
      TrackingController.shared.count("visits.signedOut")
      return
    }
    var v = visit
    v["uid"] = uid
    v["sent"] = false
    guard let data = try? JSONSerialization.data(withJSONObject: v), let text = String(data: data, encoding: .utf8) else { return }
    var all = UserDefaults.standard.stringArray(forKey: Self.visitsKey) ?? []
    all.append(text)
    UserDefaults.standard.set(Array(all.suffix(Self.maxVisits)), forKey: Self.visitsKey)
    TrackingController.shared.count("visits.\(((visit["kind"] as? String) ?? "").lowercased())")
    sendWaiting()
  }

  /// Visit ids whose write is under way, so a second ask doesn't send the same visit beside it. On the queue.
  private var sending = Set<String>()
  private var lastSendTry: Int64 = 0

  /// Sends each visit kept for the signed-in account that hasn't gone yet, one write each. The rules take a visit
  /// once, so a refusal counts as sent. Waits until the app's Firebase setup is done, as uploads do. On the queue.
  ///
  /// A write is handed to the database only once the server has answered a read of that visit, so the phone is online
  /// at that moment and who still hears is decided then. Handed over offline, the SDK would hold the write and send it
  /// on reconnecting, even to circles that stopped hearing in the meantime (as Android's emulator check showed on
  /// Dec 28, #1974). The read also finds a visit already there.
  private func sendWaiting() {
    guard Uploader.firebaseConfigured, FirebaseBridge.isConfigured, let uid = FirebaseBridge.currentUid else { return }
    // Only with a network: offline, the read below can be answered from the phone's own copy and the write queued, which
    // then goes once back online even if the person has gone Hidden, started a break or turned the place off meanwhile
    // (visits-offline.yaml, Dec 28). The network coming back sends what waited (init), deciding who hears then.
    guard online else {
      TrackingController.shared.count("visits.waitingOnline")
      return
    }
    let all = UserDefaults.standard.stringArray(forKey: Self.visitsKey) ?? []
    for text in all {
      guard let data = text.data(using: .utf8),
            let v = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
            (v["uid"] as? String) == uid, (v["sent"] as? Bool) == false else { continue }
      guard let upload = audienceUpload(uid: uid, visit: v, text: text) else { continue }
      guard !sending.contains(upload.id) else { continue }
      sending.insert(upload.id)
      holdBackgroundTime()
      let asked = FirebaseBridge.read(upload.path) { [weak self] exists, error in
        self?.queue.async {
          guard let self else { return }
          guard error == nil, let exists else {
            // Offline, or the server didn't answer: nothing handed over, tried again later.
            TrackingController.shared.count("visits.waitingOnline")
            self.doneSending(upload.id)
            return
          }
          if exists {
            TrackingController.shared.count("visits.alreadyThere")
            self.markSent(text)
            self.doneSending(upload.id)
            return
          }
          // Who hears is decided now, online, not when the visit was first tried.
          guard let now = self.audienceUpload(uid: uid, visit: v, text: text) else {
            self.doneSending(upload.id)
            return
          }
          let sent = FirebaseBridge.update([now.path: now.record]) { [weak self] error in
            self?.queue.async {
              guard let self else { return }
              let refused = error.map { $0.code == 1 || $0.localizedDescription.localizedCaseInsensitiveContains("permission") } ?? false
              if error == nil || refused {
                TrackingController.shared.count(error == nil ? "visits.sent" : "visits.refused")
                self.markSent(text)
              } else {
                TrackingController.shared.count("visits.sendFailed")
              }
              self.doneSending(upload.id)
            }
          }
          if !sent { self.doneSending(upload.id) }
        }
      }
      if !asked { doneSending(upload.id) }
    }
  }

  /// The upload for a waiting visit, to only the circles that still hear about the place now: someone who went Hidden,
  /// started a break or turned the place's switch off after arriving sends nothing, and such a visit never goes (it is
  /// marked done, and nil comes back). Nil too for a visit the database could never take. On the queue.
  private func audienceUpload(uid: String, visit v: [String: Any], text: String) -> (id: String, path: String, record: [String: Any])? {
    let recordedFor = (v["reportTo"] as? [String]) ?? []
    let asked = (try? JSONSerialization.data(withJSONObject: recordedFor)).flatMap { String(data: $0, encoding: .utf8) } ?? "[]"
    let audience = circles((try? engine.audienceNow(savedState: state, placeId: (v["placeId"] as? String) ?? "", reportToJson: asked)) ?? "[]")
    guard !audience.isEmpty else {
      TrackingController.shared.count("visits.private")
      markSent(text)
      return nil
    }
    var toSend = v
    toSend["reportTo"] = audience
    guard let upload = Self.upload(uid: uid, visit: toSend, timestamp: FirebaseBridge.serverTimestamp) else {
      markSent(text)
      return nil
    }
    return (upload.id, upload.path, upload.record)
  }

  private func doneSending(_ id: String) {
    sending.remove(id)
    if sending.isEmpty { releaseBackgroundTime() }
  }

  private func holdBackgroundTime() {
    DispatchQueue.main.async {
      guard self.backgroundTask == .invalid else { return }
      self.backgroundTask = UIApplication.shared.beginBackgroundTask(withName: "waybi-visits") { [weak self] in
        self?.endBackgroundTimeOnMain()
      }
    }
  }

  private func releaseBackgroundTime() {
    DispatchQueue.main.async { self.endBackgroundTimeOnMain() }
  }

  private func endBackgroundTimeOnMain() {
    guard backgroundTask != .invalid else { return }
    UIApplication.shared.endBackgroundTask(backgroundTask)
    backgroundTask = .invalid
  }

  /// A JSON array of circle ids from the core, as Swift strings; empty if it can't be read.
  private func circles(_ json: String) -> [String] {
    guard let data = json.data(using: .utf8), let list = try? JSONSerialization.jsonObject(with: data) as? [String] else { return [] }
    return list
  }

  private func markSent(_ text: String) {
    var all = UserDefaults.standard.stringArray(forKey: Self.visitsKey) ?? []
    guard let i = all.firstIndex(of: text), let data = text.data(using: .utf8),
          var v = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
    v["sent"] = true
    guard let next = try? JSONSerialization.data(withJSONObject: v), let nextText = String(data: next, encoding: .utf8) else { return }
    all[i] = nextText
    UserDefaults.standard.set(all, forKey: Self.visitsKey)
  }

  /// `waybi/visits/{uid}/{atMs}-{a|l}-{pid}`: `kind`, `atMs`, `pid`, `cids` (a hint the alert checks again) and the
  /// server's `recordedAt`. Nil for a visit the rules would refuse whatever happens.
  static func upload(uid: String, visit: [String: Any], timestamp: Any) -> (id: String, path: String, record: [String: Any])? {
    guard let atMs = (visit["atMs"] as? NSNumber)?.int64Value, (1_000_000_000_000...9_999_999_999_999).contains(atMs),
          let placeId = visit["placeId"] as? String else { return nil }
    let pid = String(placeId.split(separator: "/").last ?? "")
    guard pid.range(of: "^[A-Za-z0-9_-]{8,64}$", options: .regularExpression) != nil else { return nil }
    let arrived = (visit["kind"] as? String) == "ARRIVE"
    let id = "\(atMs)-\(arrived ? "a" : "l")-\(pid)"
    // sentAtMs is the phone's clock as it sends: beside the server's recordedAt, it shows how far this clock is off.
    var record: [String: Any] = [
      "kind": arrived ? "arrived" : "left", "atMs": atMs, "pid": pid, "sentAtMs": TrackingController.now(), "recordedAt": timestamp,
    ]
    let cids = (visit["reportTo"] as? [String]) ?? []
    if !cids.isEmpty { record["cids"] = Dictionary(cids.map { ($0, true) }, uniquingKeysWith: { first, _ in first }) }
    return (id, "waybi/visits/\(uid)/\(id)", record)
  }

  /// Fires only while the app runs, as tracking's own wake; every fix also confirms what is due.
  private func scheduleWake(atMs: Double?) {
    wake?.cancel()
    wake = nil
    guard let atMs else { return }
    let timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(wallDeadline: .now() + max(0, (atMs - Double(Self.now())) / 1000))
    timer.setEventHandler { [weak self] in self?.process("{\"type\":\"tick\",\"nowMs\":\(Self.now())}") }
    timer.resume()
    wake = timer
  }

  private static func now() -> Int64 { TrackingController.now() }
}
