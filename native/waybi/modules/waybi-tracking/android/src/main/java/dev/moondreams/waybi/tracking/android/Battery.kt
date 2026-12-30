package dev.moondreams.waybi.tracking.android

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.PowerManager

internal data class BatteryReading(
    val atMs: Long,
    val levelPct: Double,
    /** BatteryManager's charge counter in µAh, where the phone reports one. */
    val chargeUah: Long?,
    val charging: Boolean,
    /** "ac", "usb", "wireless" or "dock" while plugged in. */
    val plugged: String?,
    /** Battery Saver is on (Live slows for it, src/live/liveState.ts). */
    val powerSaver: Boolean = false,
) {
    fun toMap(reason: String? = null): Map<String, Any?> = mapOf(
        "atMs" to atMs.toDouble(),
        "levelPct" to levelPct,
        "chargeUah" to chargeUah?.toDouble(),
        "charging" to charging,
        "plugged" to plugged,
        "powerSaver" to powerSaver,
        "reason" to reason,
    )
}

internal object Battery {
    // The battery's last broadcast is a sticky intent: reading it registers no receiver and wakes nothing.
    fun read(context: Context, nowMs: Long): BatteryReading? = runCatching {
        val sticky = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) ?: return null
        val level = sticky.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = sticky.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
        if (level < 0 || scale <= 0) return null
        val status = sticky.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
        val plugged = when (sticky.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)) {
            BatteryManager.BATTERY_PLUGGED_AC -> "ac"
            BatteryManager.BATTERY_PLUGGED_USB -> "usb"
            BatteryManager.BATTERY_PLUGGED_WIRELESS -> "wireless"
            BatteryManager.BATTERY_PLUGGED_DOCK -> "dock"
            else -> null
        }
        // Some phones answer Int.MIN_VALUE or 0 for a counter they don't keep.
        val counter = context.getSystemService(BatteryManager::class.java)
            ?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER)
            ?.takeIf { it > 0 }
            ?.toLong()
        BatteryReading(
            atMs = nowMs,
            levelPct = level * 100.0 / scale,
            chargeUah = counter,
            charging = plugged != null || status == BatteryManager.BATTERY_STATUS_CHARGING,
            plugged = plugged,
            powerSaver = context.getSystemService(PowerManager::class.java)?.isPowerSaveMode == true,
        )
    }.getOrNull()
}
