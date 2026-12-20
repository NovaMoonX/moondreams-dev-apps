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
    }
}
