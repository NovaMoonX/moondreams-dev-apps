import FirebaseAuth
import FirebaseCore
import FirebaseDatabase
import Foundation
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
  }

  private static let batchSize = 500
  private static let timeout: TimeInterval = 60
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
  private var backgroundTask: UIBackgroundTaskIdentifier = .invalid

  init(queue: DispatchQueue, store: TrackingStore, live: @escaping () -> Live, uploaded: @escaping (Int) -> Void) {
    self.queue = queue
    self.store = store
    self.live = live
    self.uploaded = uploaded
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

  /// After the clear button: forget waiting uploads and backoff.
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
    guard FirebaseApp.app() != nil else {
      // Too early in a background launch: try again shortly.
      store.count("sync.notReady")
      finish(failed: true)
      return
    }
    guard let uid = Auth.auth().currentUser?.uid else {
      // Nobody signed in: the points wait, and signing in asks for an upload.
      store.count("sync.signedOut")
      finish(failed: false)
      return
    }
    let batch = store.waiting(uid: uid, limit: Self.batchSize)
    guard let newest = batch.last else {
      finish(failed: false)
      return
    }
    running = true
    beginBackgroundTime()
    var updates: [String: Any] = [:]
    for (at, row) in batch { updates["waybi/points/\(uid)/\(at)"] = row }
    // Catching up oldest first after days offline: the latest spot only ever moves forward.
    let sentBefore = store.newestUploadedAt(uid: uid)
    if sentBefore == nil || newest.at >= sentBefore! {
      let state = live()
      var spot = newest.row.filter { $0.key != "reason" }
      spot["atMs"] = newest.at
      spot["mode"] = state.mode
      spot["freshness"] = state.freshness
      spot["updatedAt"] = ServerValue.timestamp()
      updates["waybi/live/\(uid)"] = spot
    }
    attempt += 1
    let mine = attempt
    let database = Database.database()
    database.reference().updateChildValues(updates) { [weak self] error, _ in
      self?.queue.async {
        guard let self, self.attempt == mine, self.running else { return }
        self.attempt += 1
        self.done(batch: batch, error: error)
      }
    }
    queue.asyncAfter(deadline: .now() + Self.timeout) { [weak self] in
      guard let self, self.attempt == mine, self.running else { return }
      self.attempt += 1
      // The SDK keeps an unsent write queued and would send it later beside the retry's copy: drop it.
      database.purgeOutstandingWrites()
      self.store.count("sync.timedOut")
      self.finish(failed: true)
    }
  }

  private func done(batch: [(at: Int64, row: [String: Any])], error: Error?) {
    if let error {
      // A write that can't reach the server waits in the SDK instead of failing, so a failed write was refused.
      // Trying again sends the same refusal: counted, and the points stay waiting for the next ask.
      let refused = error.localizedDescription.localizedCaseInsensitiveContains("permission")
      store.count(refused ? "sync.refused" : "sync.failed")
      finish(failed: !refused)
      return
    }
    store.markUploaded(batch.map { ($0.at, ($0.row["reason"] as? String) ?? "") })
    store.count("sync.batches")
    store.count("sync.points", by: Double(batch.count))
    uploaded(batch.count)
    if batch.count == Self.batchSize { afterRun = .now }
    finish(failed: false)
  }

  private func finish(failed: Bool) {
    running = false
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
  private func beginBackgroundTime() {
    DispatchQueue.main.async {
      guard self.backgroundTask == .invalid else { return }
      self.backgroundTask = UIApplication.shared.beginBackgroundTask(withName: "waybi-upload") { [weak self] in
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
