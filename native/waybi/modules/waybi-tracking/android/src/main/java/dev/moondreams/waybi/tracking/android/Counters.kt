package dev.moondreams.waybi.tracking.android

import android.content.SharedPreferences
import android.os.SystemClock
import org.json.JSONObject

/**
 * What the test screen and the battery runs read (#1595). Kept natively in memory and written
 * to their own file at most every 30 seconds (and on [flush]), so counting costs no disk write per sample.
 */
internal class Counters(private val prefs: SharedPreferences) {
    private val values: MutableMap<String, Long> = load()
    private var savedAtElapsed = 0L

    /**
     * When counting began: the last clear, or the first count on this install. Null on an install that counted before
     * this was kept, until its next clear.
     */
    @Volatile
    var sinceMs: Long? = prefs.getLong(SINCE, 0L).takeIf { it > 0 }
        ?: if (prefs.contains(KEY)) null else System.currentTimeMillis().also { prefs.edit().putLong(SINCE, it).apply() }
        private set

    @Synchronized
    fun add(name: String, by: Long = 1) {
        values[name] = (values[name] ?: 0) + by
        if (SystemClock.elapsedRealtime() - savedAtElapsed >= 30_000) save()
    }

    @Synchronized
    fun flush() = save()

    @Synchronized
    fun snapshot(): Map<String, Long> = values.toMap()

    @Synchronized
    fun clear() {
        values.clear()
        val now = System.currentTimeMillis()
        sinceMs = now
        prefs.edit().putLong(SINCE, now).apply()
        save()
    }

    private fun load(): MutableMap<String, Long> {
        val text = prefs.getString(KEY, null) ?: return mutableMapOf()
        val o = runCatching { JSONObject(text) }.getOrNull() ?: return mutableMapOf()
        return o.keys().asSequence().associateWith { o.optLong(it) }.toMutableMap()
    }

    private fun save() {
        savedAtElapsed = SystemClock.elapsedRealtime()
        prefs.edit().putString(KEY, JSONObject(values as Map<*, *>).toString()).apply()
    }

    private companion object {
        const val KEY = "counters"
        const val SINCE = "countersSince"
    }
}
