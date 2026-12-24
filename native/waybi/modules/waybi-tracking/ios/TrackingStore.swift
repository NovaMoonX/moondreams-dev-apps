import Foundation
import SQLite3

/// The phone's own copy of every kept point (SQLite, keyed by measured time, like Android's `PointStore`),
/// the saved core state, and the counters the test screen reads. Used from the controller's queue only.
final class TrackingStore {
  private var db: OpaquePointer?
  private let defaults = UserDefaults.standard
  private var counters: [String: Double]
  private var countersSavedAt = Date.distantPast

  private static let stateKey = "waybi.tracking.state"
  private static let countersKey = "waybi.tracking.counters"
  private static let maxPoints = 20_000

  init() {
    counters = (defaults.dictionary(forKey: Self.countersKey) as? [String: Double]) ?? [:]
    let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    let path = dir.appendingPathComponent("waybi_tracking.sqlite").path
    if sqlite3_open(path, &db) == SQLITE_OK {
      exec("""
        CREATE TABLE IF NOT EXISTS points (at INTEGER PRIMARY KEY, lat REAL NOT NULL, lon REAL NOT NULL,
        accuracy REAL NOT NULL, speed REAL, source TEXT NOT NULL, reason TEXT NOT NULL,
        uploaded INTEGER NOT NULL DEFAULT 0, uid TEXT)
        """)
    }
  }

  // MARK: State

  var state: String? {
    get { defaults.string(forKey: Self.stateKey) }
    set { defaults.set(newValue, forKey: Self.stateKey) }
  }

  // MARK: Counters

  func count(_ name: String, by: Double = 1) {
    counters[name, default: 0] += by
    if Date().timeIntervalSince(countersSavedAt) >= 30 { flush() }
  }

  func flush() {
    countersSavedAt = Date()
    defaults.set(counters, forKey: Self.countersKey)
  }

  func snapshot() -> [String: Double] { counters }

  // MARK: Points

  func keep(point: [String: Any], reason: String, uid: String?) {
    let sql = "INSERT OR REPLACE INTO points (at, lat, lon, accuracy, speed, source, reason, uploaded, uid) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)"
    var stmt: OpaquePointer?
    guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { return }
    defer { sqlite3_finalize(stmt) }
    sqlite3_bind_int64(stmt, 1, (point["atMs"] as? NSNumber)?.int64Value ?? 0)
    sqlite3_bind_double(stmt, 2, (point["lat"] as? NSNumber)?.doubleValue ?? 0)
    sqlite3_bind_double(stmt, 3, (point["lon"] as? NSNumber)?.doubleValue ?? 0)
    sqlite3_bind_double(stmt, 4, (point["accuracyM"] as? NSNumber)?.doubleValue ?? 0)
    if let speed = point["speedMps"] as? NSNumber { sqlite3_bind_double(stmt, 5, speed.doubleValue) } else { sqlite3_bind_null(stmt, 5) }
    bindText(stmt, 6, (point["source"] as? String) ?? "FUSED")
    bindText(stmt, 7, reason)
    if let uid { bindText(stmt, 8, uid) } else { sqlite3_bind_null(stmt, 8) }
    sqlite3_step(stmt)
    keptSinceTrim += 1
    if keptSinceTrim >= 200 {
      keptSinceTrim = 0
      trim()
    }
  }

  /// Uploaded points go after a week, and the store never holds more than 20,000 points: past that the oldest go
  /// first, uploaded or not, so a phone that can't upload for weeks keeps its latest (as on Android).
  private func trim() {
    let weekAgo = Int64(Date().timeIntervalSince1970 * 1000) - 7 * 24 * 3600 * 1000
    exec("DELETE FROM points WHERE uploaded = 1 AND at < \(weekAgo)")
    exec("DELETE FROM points WHERE at <= (SELECT at FROM points ORDER BY at DESC LIMIT 1 OFFSET \(Self.maxPoints))")
  }

  /// The oldest points waiting to go up for [uid], as the database stores them (the reason included, for marking).
  func waiting(uid: String, limit: Int) -> [(at: Int64, row: [String: Any])] {
    var rows: [(at: Int64, row: [String: Any])] = []
    var stmt: OpaquePointer?
    let sql = "SELECT at, lat, lon, accuracy, speed, source, reason FROM points WHERE uploaded = 0 AND uid = ? ORDER BY at LIMIT ?"
    guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { return rows }
    defer { sqlite3_finalize(stmt) }
    bindText(stmt, 1, uid)
    sqlite3_bind_int(stmt, 2, Int32(limit))
    while sqlite3_step(stmt) == SQLITE_ROW {
      var row: [String: Any] = [
        "lat": sqlite3_column_double(stmt, 1),
        "lon": sqlite3_column_double(stmt, 2),
        "accuracyM": sqlite3_column_double(stmt, 3),
        "source": String(cString: sqlite3_column_text(stmt, 5)),
        "reason": String(cString: sqlite3_column_text(stmt, 6)),
      ]
      if sqlite3_column_type(stmt, 4) != SQLITE_NULL { row["speedMps"] = sqlite3_column_double(stmt, 4) }
      rows.append((sqlite3_column_int64(stmt, 0), row))
    }
    return rows
  }

  /// The newest point already uploaded for [uid], so the latest spot never moves back in time. Points dated after
  /// `notAfter` don't count: they were kept before the phone's clock went back (#1841), and counting them would hold
  /// the latest spot still until the clock caught up.
  func newestUploadedAt(uid: String, notAfter: Int64) -> Int64? {
    var stmt: OpaquePointer?
    guard sqlite3_prepare_v2(db, "SELECT MAX(at) FROM points WHERE uploaded = 1 AND uid = ? AND at <= ?", -1, &stmt, nil) == SQLITE_OK else { return nil }
    defer { sqlite3_finalize(stmt) }
    bindText(stmt, 1, uid)
    sqlite3_bind_int64(stmt, 2, notAfter)
    guard sqlite3_step(stmt) == SQLITE_ROW, sqlite3_column_type(stmt, 0) != SQLITE_NULL else { return nil }
    return sqlite3_column_int64(stmt, 0)
  }

  /// Marks what went up. A point kept again while the upload ran (a trip's first point becoming its stop) has a
  /// new reason, so it stays waiting and goes up next time.
  func markUploaded(_ sent: [(at: Int64, reason: String)]) {
    exec("BEGIN")
    var stmt: OpaquePointer?
    if sqlite3_prepare_v2(db, "UPDATE points SET uploaded = 1 WHERE at = ? AND reason = ?", -1, &stmt, nil) == SQLITE_OK {
      for (at, reason) in sent {
        sqlite3_reset(stmt)
        sqlite3_bind_int64(stmt, 1, at)
        bindText(stmt, 2, reason)
        sqlite3_step(stmt)
      }
      sqlite3_finalize(stmt)
    }
    exec("COMMIT")
  }

  /// Gives points kept with no account (before Firebase was set up at launch) to [uid].
  func adopt(uid: String) {
    var stmt: OpaquePointer?
    guard sqlite3_prepare_v2(db, "UPDATE points SET uid = ? WHERE uid IS NULL", -1, &stmt, nil) == SQLITE_OK else { return }
    defer { sqlite3_finalize(stmt) }
    bindText(stmt, 1, uid)
    sqlite3_step(stmt)
  }

  /// Drops every point not kept under [uid] (another account's, or nobody's).
  func keepOnly(uid: String?) {
    guard let uid else {
      exec("DELETE FROM points")
      return
    }
    var stmt: OpaquePointer?
    guard sqlite3_prepare_v2(db, "DELETE FROM points WHERE uid IS NULL OR uid != ?", -1, &stmt, nil) == SQLITE_OK else { return }
    defer { sqlite3_finalize(stmt) }
    bindText(stmt, 1, uid)
    sqlite3_step(stmt)
  }

  private var keptSinceTrim = 0

  func recent(limit: Int) -> [[String: Any]] {
    var rows: [[String: Any]] = []
    var stmt: OpaquePointer?
    let sql = "SELECT at, lat, lon, accuracy, speed, source, reason, uploaded FROM points ORDER BY at DESC LIMIT ?"
    guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { return rows }
    defer { sqlite3_finalize(stmt) }
    sqlite3_bind_int(stmt, 1, Int32(limit))
    while sqlite3_step(stmt) == SQLITE_ROW {
      rows.append([
        "atMs": Double(sqlite3_column_int64(stmt, 0)),
        "lat": sqlite3_column_double(stmt, 1),
        "lon": sqlite3_column_double(stmt, 2),
        "accuracyM": sqlite3_column_double(stmt, 3),
        "speedMps": sqlite3_column_type(stmt, 4) == SQLITE_NULL ? NSNull() : sqlite3_column_double(stmt, 4) as Any,
        "source": String(cString: sqlite3_column_text(stmt, 5)),
        "reason": String(cString: sqlite3_column_text(stmt, 6)),
        "uploaded": sqlite3_column_int(stmt, 7) == 1,
      ])
    }
    return rows
  }

  func counts() -> (kept: Double, waiting: Double) {
    var stmt: OpaquePointer?
    guard sqlite3_prepare_v2(db, "SELECT COUNT(*), COALESCE(SUM(uploaded = 0), 0) FROM points", -1, &stmt, nil) == SQLITE_OK else { return (0, 0) }
    defer { sqlite3_finalize(stmt) }
    guard sqlite3_step(stmt) == SQLITE_ROW else { return (0, 0) }
    return (Double(sqlite3_column_int64(stmt, 0)), Double(sqlite3_column_int64(stmt, 1)))
  }

  func clear() {
    exec("DELETE FROM points")
    counters = [:]
    flush()
  }

  private func exec(_ sql: String) {
    sqlite3_exec(db, sql, nil, nil, nil)
  }

  private func bindText(_ stmt: OpaquePointer?, _ index: Int32, _ text: String) {
    // SQLITE_TRANSIENT: SQLite copies the string.
    sqlite3_bind_text(stmt, index, text, -1, unsafeBitCast(-1, to: sqlite3_destructor_type.self))
  }
}
