import Foundation

/// Writes this person's Live record, `waybi/stream/{uid}`, as Android's `LiveUploader` does: straight from tracking
/// when the core asks (its `live` command), never through the batched upload. TrackingController's commit removes the
/// record whenever the core turns Live off. One write is in flight at a time and
/// only the newest point waits behind it. `travel` (walking, running, cycling, vehicle) goes only when the core is sure
/// of it, for the sign on the pin. Everything runs on the tracking queue.
final class LiveUploader {
  private let queue: DispatchQueue
  private let store: TrackingStore
  private var inFlight = false
  private var waiting: (point: [String: Any], moving: Bool, travel: String?, uid: String)?

  private static let pausedKey = "waybi.live.pausedReason"
  private static let travelSignKey = "waybi.live.travelSign"

  /// The person's own switch for the travel sign (Sharing > How you get around, #1786): off, no `travel` is written.
  static func setTravelSign(_ on: Bool) { UserDefaults.standard.set(on, forKey: travelSignKey) }

  private var travelSignOn: Bool { UserDefaults.standard.object(forKey: Self.travelSignKey) as? Bool ?? true }

  /// Why Live is slowed, as the app said (`battery` or `saver`), or nil while it runs at the Live pace. Saved, so it
  /// outlives the app being closed while the core's restored state is still slowed.
  var pausedReason: String? {
    get { UserDefaults.standard.string(forKey: Self.pausedKey) }
    set { UserDefaults.standard.set(newValue, forKey: Self.pausedKey) }
  }

  init(queue: DispatchQueue, store: TrackingStore) {
    self.queue = queue
    self.store = store
  }

  func send(point: [String: Any], moving: Bool, travel: String?, uid: String?) {
    guard let uid else {
      store.count("live.signedOut")
      return
    }
    if Uploader.held {
      // A change that shows a circle less waits to reach the server first; the next point goes once it has.
      store.count("live.held")
      return
    }
    if inFlight {
      waiting = (point, moving, travel, uid)
      store.count("live.coalesced")
      return
    }
    write(point: point, moving: moving, travel: travel, uid: uid)
  }

  /// Live ended: the record goes, so nothing stale is left for anyone the rules still let in.
  func clear(uid: String?) {
    waiting = nil
    guard let uid else { return }
    let sent = FirebaseBridge.update(["waybi/stream/\(uid)": NSNull()]) { [weak self] error in
      guard error != nil else { return }
      self?.queue.async { self?.store.count("live.clearFailed") }
    }
    if !sent { store.count("live.clearFailed") }
  }

  private func write(point: [String: Any], moving: Bool, travel: String?, uid: String) {
    guard Uploader.firebaseConfigured else {
      store.count("live.notReady")
      return
    }
    var record: [String: Any] = [
      "lat": point["lat"] ?? NSNull(),
      "lon": point["lon"] ?? NSNull(),
      "accuracyM": point["accuracyM"] ?? NSNull(),
      "atMs": point["atMs"] ?? NSNull(),
      "moving": moving,
      "updatedAt": FirebaseBridge.serverTimestamp,
    ]
    if let speed = point["speedMps"], !(speed is NSNull) { record["speedMps"] = speed }
    if let pausedReason { record["paused"] = pausedReason }
    if let travel, travelSignOn { record["travel"] = travel }
    inFlight = true
    let sent = FirebaseBridge.update(["waybi/stream/\(uid)": record]) { [weak self] error in
      self?.queue.async {
        guard let self else { return }
        self.store.count(error == nil ? "live.sent" : "live.refused")
        self.finished()
      }
    }
    if !sent {
      store.count("live.notReady")
      finished()
    }
  }

  private func finished() {
    inFlight = false
    guard let next = waiting else { return }
    waiting = nil
    write(point: next.point, moving: next.moving, travel: next.travel, uid: next.uid)
  }
}
