import Foundation
import Network
import UIKit

/// Uploads kept points in batches, as Android's `SyncWorker` does (#1594, #1621, doc v0.4 §9). Each batch is one
/// multi-path update: the points under `waybi/points/{uid}/{measured time}`, so a retried batch overwrites rather
/// than duplicates, and the newest as `waybi/live/{uid}` when it is newer than anything sent before. Only the
/// signed-in account's own points go up, and the phone's copy is marked uploaded only after the database accepted
/// the batch. One upload runs at a time; everything here runs on the tracking queue.
final class Uploader {
  enum Urgency: Int, Comparable {
    case batched = 0, soon, now

    init?(name: String?) {
      switch name {
      case "NOW": self = .now
      case "SOON": self = .soon
      case "BATCHED": self = .batched
      default: return nil
      }
    }

    static func < (a: Urgency, b: Urgency) -> Bool { a.rawValue < b.rawValue }
  }

  struct Live {
    let mode: String
    let freshness: String
    /// True while standard location updates run, so iOS keeps the app running and a delayed upload still fires.
    let keepsRunning: Bool
    /// Why the app stopped tracking, while it is stopped; this upload replaces the whole spot, so it goes up too.
    let stopped: String?
  }

  private static let batchSize = 500
  /// Shorter than the ~30 seconds of background time iOS gives, so a write never outlives it.
  private static let timeout: TimeInterval = 25
  private static let firstRetry: TimeInterval = 30
  private static let longestRetry: TimeInterval = 3600

  private let queue: DispatchQueue
  private let store: TrackingStore
  private let live: () -> Live
  private let uploaded: (Int) -> Void

  private var timer: DispatchSourceTimer?
  private var dueAt: Date?
  private var running = false
  private var afterRun: Urgency?
  /// Above zero while a failed upload waits for its retry; asks wait with it, so backoff isn't reset by every point.
  private var retryDelay: TimeInterval = 0
  private var attempt = 0
  /// The run waiting on a write right now, by its attempt number.
  private var waitingOn: Int?
  /// A batch sent and not yet answered. It stays queued in the SDK after a timeout, never cancelled: the SDK's queue
  /// holds the app's own writes too, such as a level change or a break (#1831). The next run waits on it rather than
  /// sending a copy, so at most one batch is queued and batches land oldest first.
  private var inFlight: (attempt: Int, uid: String, batch: [(at: Int64, row: [String: Any])])?
  private var timeoutTimer: DispatchSourceTimer?
  private var backgroundTask: UIBackgroundTaskIdentifier = .invalid
  /// Android's uploads wait for a network (WorkManager); here a path monitor does that.
  private let network = NWPathMonitor()
  private var online = true
  private var waitingForNetwork = false

  /// Set once the app's JavaScript has set Firebase up in this process (App Check, and the emulator in development);
  /// until then nothing touches the database, so the emulator can still be connected and every write has a token.
  static var firebaseConfigured = false

  private static let heldKey = "waybi.uploadsHeld"
  /// True while a level change or break that shows a circle less hasn't reached the server (the app's
  /// src/data/pendingChoices.ts, #1832): uploads and Live writes wait, so no spot taken after it gets there first.
  static var held: Bool {
    get { UserDefaults.standard.bool(forKey: heldKey) }
    set { UserDefaults.standard.set(newValue, forKey: heldKey) }
  }

  init(queue: DispatchQueue, store: TrackingStore, live: @escaping () -> Live, uploaded: @escaping (Int) -> Void) {
    self.queue = queue
    self.store = store
    self.live = live
    self.uploaded = uploaded
    network.pathUpdateHandler = { [weak self] path in
      guard let self else { return }
      let nowOnline = path.status == .satisfied
      let cameBack = nowOnline && !self.online
      self.online = nowOnline
      guard cameBack, self.waitingForNetwork || self.retryDelay > 0, !self.running else { return }
      // Back online: what waited for the network, or for a retry, goes now.
      self.waitingForNetwork = false
      self.reset()
      self.request(.now)
    }
    network.start(queue: queue)
  }

  /// The core's ask. A waiting upload moves earlier for a more urgent ask; an ask while one runs is kept for after it.
  func request(_ urgency: Urgency) {
    if running {
      afterRun = max(afterRun ?? urgency, urgency)
      return
    }
    if retryDelay > 0 { return }
    let at = Date().addingTimeInterval(delay(of: urgency))
    if let dueAt, dueAt <= at { return }
    schedule(at: at)
  }

  /// After the clear button or an account change: forget waiting uploads and backoff.
  func reset() {
    timer?.cancel()
    timer = nil
    dueAt = nil
    afterRun = nil
    retryDelay = 0
  }

  private func delay(of urgency: Urgency) -> TimeInterval {
    // While still, iOS suspends the app between location events and no timer fires, so upload now, in the
    // background time iOS gives each event, rather than wait for a wake that may be hours away.
    guard live().keepsRunning else { return 0 }
    switch urgency {
    case .now: return 0
    case .soon: return 30
    case .batched: return 300
    }
  }

  private func schedule(at: Date) {
    timer?.cancel()
    dueAt = at
    let t = DispatchSource.makeTimerSource(queue: queue)
    t.schedule(wallDeadline: .now() + max(0, at.timeIntervalSinceNow))
    t.setEventHandler { [weak self] in
      guard let self else { return }
      self.timer?.cancel()
      self.timer = nil
      self.dueAt = nil
      self.run()
    }
    t.resume()
    timer = t
  }

  private func run() {
    guard Self.firebaseConfigured, FirebaseBridge.isConfigured else {
      // Too early in a background launch: try again shortly.
      store.count("sync.notReady")
      finish(failed: true)
      return
    }
    guard let uid = FirebaseBridge.currentUid else {
      // Nobody signed in: the points wait, and signing in asks for an upload.
      store.count("sync.signedOut")
      finish(failed: false)
      return
    }
    guard !Self.held else {
      // Lifting the hold asks for an upload (TrackingController.holdUploads).
      store.count("sync.held")
      finish(failed: false)
      return
    }
    guard online else {
      // Uploads go when the network comes back.
      waitingForNetwork = true
      finish(failed: false)
      return
    }
    if let held = inFlight {
      if held.uid == uid {
        // Still queued from an earlier run: wait on that write again, and send nothing new.
        running = true
        wait(on: held.attempt)
        return
      }
      // Another account since: that write lands, or is refused, under the old account's own path.
      inFlight = nil
    }
    let fetched = store.waiting(uid: uid, limit: Self.batchSize)
    // A point the database rules would refuse would block every batch after it: those are set aside.
    let batch = fetched.filter { Self.valid($0.row) }
    if batch.count < fetched.count {
      let bad = fetched.filter { !Self.valid($0.row) }
      store.markUploaded(bad.map { ($0.at, ($0.row["reason"] as? String) ?? "") })
      store.count("sync.invalid", by: Double(bad.count))
    }
    guard let newest = batch.last else {
      if !fetched.isEmpty { afterRun = .now }
      finish(failed: false)
      return
    }
    running = true
    var updates: [String: Any] = [:]
    for (at, row) in batch { updates["waybi/points/\(uid)/\(at)"] = row }
    // How far off this phone's clock is, for day history (functions/src/apps/waybi/phoneClock.ts, #1842).
    updates["waybi/clock/\(uid)/\(newest.at)"] = [
      "fromMs": batch.first?.at ?? newest.at,
      "sentAtMs": Int64(Date().timeIntervalSince1970 * 1000),
      "updatedAt": FirebaseBridge.serverTimestamp,
    ]
    // Catching up oldest first after days offline: the latest spot only ever moves forward.
    // A minute of slack, the core's clockBackSlackMs: points dated later were kept before the clock went back.
    let sentBefore = store.newestUploadedAt(uid: uid, notAfter: Int64(Date().timeIntervalSince1970 * 1000) + 60_000)
    if sentBefore == nil || newest.at >= sentBefore! {
      let state = live()
      var spot = newest.row.filter { $0.key != "reason" }
      spot["atMs"] = newest.at
      spot["mode"] = state.mode
      spot["freshness"] = state.freshness
      // A still iPhone sends again only once it moves (significant changes and visits), so it can rightly be quiet
      // for hours: viewers read this and don't call its spot Last seen too soon (src/data/freshness.ts).
      if state.mode == "STATIONARY" { spot["stillQuiet"] = true }
      spot["updatedAt"] = FirebaseBridge.serverTimestamp
      if let stopped = state.stopped { spot["stopped"] = stopped }
      updates["waybi/live/\(uid)"] = spot
    }
    attempt += 1
    let mine = attempt
    let sent = FirebaseBridge.update(updates) { [weak self] error in
      self?.queue.async { self?.answered(mine, error: error) }
    }
    guard sent else {
      store.count("sync.notReady")
      finish(failed: true)
      return
    }
    inFlight = (mine, uid, batch)
    wait(on: mine)
  }

  /// Waits for attempt [mine]'s answer, up to the timeout, in background time iOS gives.
  private func wait(on mine: Int) {
    waitingOn = mine
    beginBackgroundTime(for: mine)
    // Wall-clock, so time asleep counts.
    let t = DispatchSource.makeTimerSource(queue: queue)
    t.schedule(wallDeadline: .now() + Self.timeout)
    t.setEventHandler { [weak self] in self?.abandon(mine, counter: "sync.timedOut") }
    t.resume()
    timeoutTimer = t
  }

  /// Stops waiting on attempt [mine] if this run still is. The write stays queued in the SDK and the next run waits on
  /// it; cancelling it would also cancel the app's own writes queued beside it.
  private func abandon(_ mine: Int, counter: String) {
    guard waitingOn == mine, running else { return }
    waitingOn = nil
    store.count(counter)
    finish(failed: true)
  }

  /// The database answered attempt [mine], during its run or after the run stopped waiting.
  private func answered(_ mine: Int, error: NSError?) {
    guard let held = inFlight, held.attempt == mine else { return }
    inFlight = nil
    if running, waitingOn == mine {
      waitingOn = nil
      done(batch: held.batch, error: error)
      return
    }
    // It landed after its run gave up (the connection came back): mark it now, and send what's next.
    guard error == nil else {
      store.count("sync.lateFailed")
      return
    }
    marked(held.batch)
    reset()
    request(.now)
  }

  /// The checks the database rules make on a point (`waybi.points` in database.rules.json).
  private static func valid(_ row: [String: Any]) -> Bool {
    guard let lat = row["lat"] as? Double, let lon = row["lon"] as? Double, let accuracy = row["accuracyM"] as? Double,
          let reason = row["reason"] as? String, let source = row["source"] as? String else { return false }
    if let speed = row["speedMps"] as? Double, !(speed >= 0) { return false }
    return lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 && accuracy >= 0 && reason.count <= 16 && source.count <= 16
  }

  private func done(batch: [(at: Int64, row: [String: Any])], error: NSError?) {
    if let error {
      // A write that can't reach the server waits in the SDK instead of failing, so a failed write was refused.
      // Trying again sends the same refusal: counted, and the points stay waiting for the next ask.
      let e = error
      let refused = e.code == 1 || e.localizedDescription.localizedCaseInsensitiveContains("permission")
      store.count(refused ? "sync.refused" : "sync.failed")
      finish(failed: !refused)
      return
    }
    marked(batch)
    // More may be waiting: a full batch, or points kept while an earlier batch was still queued.
    afterRun = .now
    finish(failed: false)
  }

  private func marked(_ batch: [(at: Int64, row: [String: Any])]) {
    store.markUploaded(batch.map { ($0.at, ($0.row["reason"] as? String) ?? "") })
    store.count("sync.batches")
    store.count("sync.points", by: Double(batch.count))
    uploaded(batch.count)
  }

  private func finish(failed: Bool) {
    running = false
    timeoutTimer?.cancel()
    timeoutTimer = nil
    endBackgroundTime()
    if failed {
      retryDelay = retryDelay == 0 ? Self.firstRetry : min(retryDelay * 2, Self.longestRetry)
      afterRun = nil
      let wait = retryDelay
      let t = DispatchSource.makeTimerSource(queue: queue)
      t.schedule(wallDeadline: .now() + wait)
      t.setEventHandler { [weak self] in
        guard let self else { return }
        self.timer?.cancel()
        self.timer = nil
        self.run()
      }
      timer?.cancel()
      t.resume()
      timer = t
      return
    }
    retryDelay = 0
    if let again = afterRun {
      afterRun = nil
      request(again)
    }
  }

  /// Asks iOS for time to finish the upload if the app goes to the background meanwhile.
  private func beginBackgroundTime(for mine: Int) {
    DispatchQueue.main.async {
      guard self.backgroundTask == .invalid else { return }
      self.backgroundTask = UIApplication.shared.beginBackgroundTask(withName: "waybi-upload") { [weak self] in
        // iOS is about to suspend the app: give up on this upload now rather than leave it running while asleep.
        self?.queue.async { self?.abandon(mine, counter: "sync.suspended") }
        self?.endBackgroundTimeOnMain()
      }
    }
  }

  private func endBackgroundTime() {
    DispatchQueue.main.async { self.endBackgroundTimeOnMain() }
  }

  private func endBackgroundTimeOnMain() {
    guard backgroundTask != .invalid else { return }
    UIApplication.shared.endBackgroundTask(backgroundTask)
    backgroundTask = .invalid
  }
}
