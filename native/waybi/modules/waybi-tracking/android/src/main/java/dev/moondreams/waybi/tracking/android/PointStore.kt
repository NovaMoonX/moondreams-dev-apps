package dev.moondreams.waybi.tracking.android

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import dev.moondreams.waybi.tracking.PersistReason
import dev.moondreams.waybi.tracking.Point

/**
 * The phone's own copy of every kept point, the source of truth until an upload succeeds
 * (doc v0.4 §9.2). Points are keyed by their measured time, so keeping one again updates it.
 */
internal class PointStore(context: Context) : SQLiteOpenHelper(context, "waybi_tracking.db", null, 1) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            "CREATE TABLE points (at INTEGER PRIMARY KEY, lat REAL NOT NULL, lon REAL NOT NULL, accuracy REAL NOT NULL, " +
                "speed REAL, source TEXT NOT NULL, reason TEXT NOT NULL, uploaded INTEGER NOT NULL DEFAULT 0)",
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

    fun keep(point: Point, reason: PersistReason) {
        val values = ContentValues().apply {
            put("at", point.atMs)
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
        readableDatabase.rawQuery("SELECT at, lat, lon, accuracy, speed, source, reason, uploaded FROM points ORDER BY at DESC LIMIT ?", arrayOf(limit.toString())).use { c ->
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

    /** The oldest points still waiting for an upload, as the upload writes them. */
    fun waiting(limit: Int): List<Pair<Long, Map<String, Any>>> =
        readableDatabase.rawQuery("SELECT at, lat, lon, accuracy, speed, source, reason FROM points WHERE uploaded = 0 ORDER BY at LIMIT ?", arrayOf(limit.toString())).use { c ->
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

    fun markUploaded(times: List<Long>) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            for (t in times) db.execSQL("UPDATE points SET uploaded = 1 WHERE at = ?", arrayOf(t))
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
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
    }
}
