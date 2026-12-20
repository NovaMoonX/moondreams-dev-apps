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
      exec("DELETE FROM points WHERE at <= (SELECT at FROM points ORDER BY at DESC LIMIT 1 OFFSET \(Self.maxPoints))")
    }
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
