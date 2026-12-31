package dev.moondreams.waybi.tracking.android

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import dev.moondreams.waybi.tracking.PersistReason
import dev.moondreams.waybi.tracking.Point
import dev.moondreams.waybi.tracking.SpotTimes

/**
 * The phone's own copy of every kept point, the source of truth until an upload succeeds
 * (doc v0.4 §9.2). Points are keyed by their measured time, so keeping one again updates it.
 * Each point carries the account that was signed in when it was kept, and only goes up under
 * that account.
 */
internal class PointStore(context: Context) : SQLiteOpenHelper(context, "waybi_tracking.db", null, 3) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            "CREATE TABLE points (at INTEGER PRIMARY KEY, lat REAL NOT NULL, lon REAL NOT NULL, accuracy REAL NOT NULL, " +
                "speed REAL, source TEXT NOT NULL, reason TEXT NOT NULL, uploaded INTEGER NOT NULL DEFAULT 0, uid TEXT)",
        )
        createBatteryLog(db)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // Version 1 had no account column; its points belong to nobody known and never go up.
        if (oldVersion < 2) db.execSQL("ALTER TABLE points ADD COLUMN uid TEXT")
        if (oldVersion < 3) createBatteryLog(db)
    }

    private fun createBatteryLog(db: SQLiteDatabase) {
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS battery (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, level REAL NOT NULL, " +
                "charge_uah INTEGER, charging INTEGER NOT NULL, plugged TEXT, reason TEXT NOT NULL, mode TEXT, profile TEXT)",
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS battery_at ON battery (at)")
    }

    // ---- the battery log (test screen and battery runs) ----------------------------------------

    fun logBattery(b: BatteryReading, reason: String, mode: String?, profile: String?) {
        val values = ContentValues().apply {
            put("at", b.atMs)
            put("level", b.levelPct)
            b.chargeUah?.let { put("charge_uah", it) } ?: putNull("charge_uah")
            put("charging", if (b.charging) 1 else 0)
            b.plugged?.let { put("plugged", it) } ?: putNull("plugged")
            put("reason", reason)
            mode?.let { put("mode", it) } ?: putNull("mode")
            profile?.let { put("profile", it) } ?: putNull("profile")
        }
        writableDatabase.insert("battery", null, values)
        if (++batteryRowsSinceTrim >= TRIM_EVERY) {
            batteryRowsSinceTrim = 0
            trimBattery()
        }
    }

    /** Battery log rows at or after [sinceMs], newest first. */
    fun batteryLog(sinceMs: Long, limit: Int): List<Map<String, Any?>> =
        readableDatabase.rawQuery(
            "SELECT at, level, charge_uah, charging, plugged, reason, mode, profile FROM battery WHERE at >= ? ORDER BY at DESC, id DESC LIMIT ?",
            arrayOf(sinceMs.toString(), limit.toString()),
        ).use { c ->
            buildList {
                while (c.moveToNext()) {
                    add(
                        mapOf(
                            "atMs" to c.getLong(0).toDouble(),
                            "levelPct" to c.getDouble(1),
                            "chargeUah" to if (c.isNull(2)) null else c.getLong(2).toDouble(),
                            "charging" to (c.getInt(3) == 1),
                            "plugged" to if (c.isNull(4)) null else c.getString(4),
                            "reason" to c.getString(5),
                            "mode" to if (c.isNull(6)) null else c.getString(6),
                            "profile" to if (c.isNull(7)) null else c.getString(7),
                        ),
                    )
                }
            }
        }

    fun newestBatteryAt(): Long? =
        readableDatabase.rawQuery("SELECT MAX(at) FROM battery", null).use { c ->
            if (c.moveToFirst() && !c.isNull(0)) c.getLong(0) else null
        }

    private var batteryRowsSinceTrim = 0

    /** A week of battery rows, and never more than [MAX_BATTERY_ROWS] (a busy day of state changes). */
    private fun trimBattery() {
        val weekAgo = System.currentTimeMillis() - 7L * 24 * 3600 * 1000
        writableDatabase.delete("battery", "at < ?", arrayOf(weekAgo.toString()))
        writableDatabase.execSQL("DELETE FROM battery WHERE id <= (SELECT id FROM battery ORDER BY id DESC LIMIT 1 OFFSET $MAX_BATTERY_ROWS)")
    }

    fun keep(point: Point, reason: PersistReason, uid: String?) {
        val values = ContentValues().apply {
            put("at", point.atMs)
            uid?.let { put("uid", it) } ?: putNull("uid")
            put("lat", point.lat)
            put("lon", point.lon)
            put("accuracy", point.accuracyM)
            point.speedMps?.let { put("speed", it) } ?: putNull("speed")
            put("source", point.source.name)
            put("reason", reason.name)
            put("uploaded", 0)
        }
        writableDatabase.insertWithOnConflict("points", null, values, SQLiteDatabase.CONFLICT_REPLACE)
        if (++insertsSinceTrim >= TRIM_EVERY) {
            insertsSinceTrim = 0
            trim()
        }
    }

    fun recent(limit: Int): List<Map<String, Any?>> =
        rows("SELECT at, lat, lon, accuracy, speed, source, reason, uploaded FROM points ORDER BY at DESC LIMIT ?", arrayOf(limit.toString()))

    /** Points kept between two times, oldest first. Past [limit], the oldest are left out, never the newest (Dec 31). */
    fun between(fromMs: Long, toMs: Long, limit: Int): List<Map<String, Any?>> =
        rows(
            "SELECT * FROM (SELECT at, lat, lon, accuracy, speed, source, reason, uploaded FROM points " +
                "WHERE at >= ? AND at <= ? ORDER BY at DESC LIMIT ?) ORDER BY at",
            arrayOf(fromMs.toString(), toMs.toString(), limit.toString()),
        )

    /** When points were kept between two times, thinned (SpotTimes): never cut short, however long the drive was. */
    fun times(fromMs: Long, toMs: Long, thinMs: Long): List<Long> =
        readableDatabase.rawQuery(
            "SELECT at FROM points WHERE at >= ? AND at <= ? ORDER BY at",
            arrayOf(fromMs.toString(), toMs.toString()),
        ).use { c ->
            val times = SpotTimes(thinMs)
            while (c.moveToNext()) times.add(c.getLong(0))
            times.done()
        }

    private fun rows(sql: String, args: Array<String>): List<Map<String, Any?>> =
        readableDatabase.rawQuery(sql, args).use { c ->
            buildList {
                while (c.moveToNext()) {
                    add(
                        mapOf(
                            "atMs" to c.getLong(0).toDouble(),
                            "lat" to c.getDouble(1),
                            "lon" to c.getDouble(2),
                            "accuracyM" to c.getDouble(3),
                            "speedMps" to if (c.isNull(4)) null else c.getDouble(4),
                            "source" to c.getString(5),
                            "reason" to c.getString(6),
                            "uploaded" to (c.getInt(7) == 1),
                        ),
                    )
                }
            }
        }

    fun counts(): Pair<Long, Long> =
        readableDatabase.rawQuery("SELECT COUNT(*), COALESCE(SUM(uploaded = 0), 0) FROM points", null).use { c ->
            c.moveToFirst()
            c.getLong(0) to c.getLong(1)
        }

    /** The oldest of [uid]'s points still waiting for an upload, as the upload writes them. */
    fun waiting(uid: String, limit: Int): List<Pair<Long, Map<String, Any>>> =
        readableDatabase.rawQuery(
            "SELECT at, lat, lon, accuracy, speed, source, reason FROM points WHERE uploaded = 0 AND uid = ? ORDER BY at LIMIT ?",
            arrayOf(uid, limit.toString()),
        ).use { c ->
            buildList {
                while (c.moveToNext()) {
                    val row = buildMap<String, Any> {
                        put("lat", c.getDouble(1))
                        put("lon", c.getDouble(2))
                        put("accuracyM", c.getDouble(3))
                        if (!c.isNull(4)) put("speedMps", c.getDouble(4))
                        put("source", c.getString(5))
                        put("reason", c.getString(6))
                    }
                    add(c.getLong(0) to row)
                }
            }
        }

    /**
     * The newest point already uploaded for [uid], so the latest spot never moves back in time. Points dated after
     * [notAfterMs] don't count: they were kept before the phone's clock went back (#1841), and counting them would hold
     * the latest spot still until the clock caught up.
     */
    fun newestUploadedAt(uid: String, notAfterMs: Long): Long? =
        readableDatabase.rawQuery(
            "SELECT MAX(at) FROM points WHERE uploaded = 1 AND uid = ? AND at <= ?",
            arrayOf(uid, notAfterMs.toString()),
        ).use { c ->
            if (c.moveToFirst() && !c.isNull(0)) c.getLong(0) else null
        }

    /**
     * Marks what went up. A point kept again while the upload ran (a trip's first point becoming
     * its stop) has a new reason, so it stays waiting and goes up next time.
     */
    fun markUploaded(sent: List<Pair<Long, String>>) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            for ((t, reason) in sent) db.execSQL("UPDATE points SET uploaded = 1 WHERE at = ? AND reason = ?", arrayOf<Any>(t, reason))
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    /** Drops every point not kept under [uid] (another account's, or nobody's). */
    fun keepOnly(uid: String?) {
        if (uid == null) writableDatabase.delete("points", null, null)
        else writableDatabase.delete("points", "uid IS NULL OR uid != ?", arrayOf(uid))
    }

    fun clear() {
        writableDatabase.delete("points", null, null)
    }

    private var insertsSinceTrim = 0

    /**
     * Uploaded points go after a week. The store never holds more than 20,000 points: past that,
     * the oldest go first, uploaded or not, so a phone that can't upload for weeks keeps its latest.
     */
    private fun trim() {
        val weekAgo = System.currentTimeMillis() - 7L * 24 * 3600 * 1000
        writableDatabase.delete("points", "uploaded = 1 AND at < ?", arrayOf(weekAgo.toString()))
        writableDatabase.execSQL("DELETE FROM points WHERE at <= (SELECT at FROM points ORDER BY at DESC LIMIT 1 OFFSET $MAX_POINTS)")
    }

    private companion object {
        const val TRIM_EVERY = 200
        const val MAX_POINTS = 20_000
        const val MAX_BATTERY_ROWS = 3_000
    }
}
