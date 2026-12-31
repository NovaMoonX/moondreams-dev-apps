package dev.moondreams.waybi.tracking.android

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.ServerValue
import androidx.core.app.NotificationManagerCompat

/**
 * The quiet notification for when power saving may pause sharing (Dec 29; "may", since milder modes don't stop Waybi). Samsung's Maximum power saving closes Waybi,
 * and tracking didn't come back after the mode ended. When power saving turns on while tracking runs, the person is
 * told, with no sound and no buzz, and a tap opens Waybi, which starts tracking again. It goes away when tracking
 * resumes or power saving turns off.
 *
 * Posted only while the person shares with someone (the app hands over when that is, [setWindow]): never when they
 * are Hidden everywhere or on a break everywhere. Never before the app has said, so a phone that never opened this
 * version stays quiet. Their own setting turns it off ([setOn]), kept on this phone only (see the TODO in [setOn]).
 *
 * It uses the server's quiet-phone tag (QUIET_TAG in functions/src/apps/waybi/quietPhones.ts) with id 0, as Firebase
 * posts that one, so the two replace each other in the shade instead of stacking. Nothing here reaches anyone else.
 */
internal object PowerSaveNotice {
    private const val PREFS = "waybi_power_save_notice"
    private const val ON = "on"
    private const val KNOWN = "known"
    private const val FROM = "allowFromMs"
    private const val UNTIL = "allowUntilMs"
    private const val POSTED = "posted"
    const val CHANNEL = "waybi-power-save"
    const val TAG = "waybi-quiet"
    const val ID = 0

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** The person's setting; on unless they turned it off. */
    fun isOn(context: Context) = prefs(context).getBoolean(ON, true)

    /**
     * Follows "Tell me right away" (`waybi/settings/{uid}/stopAlerts`, missing means on), which the app reads and
     * hands over here (usePowerSaveNotice), so the phone can decide while Waybi's screens are closed.
     */
    fun setOn(context: Context, on: Boolean) {
        prefs(context).edit().putBoolean(ON, on).apply()
        if (!on) clear(context)
    }

    /** When the person shares with someone: from [fromMs] until [untilMs]. A start past every end means never. */
    fun setWindow(context: Context, fromMs: Long, untilMs: Long) {
        prefs(context).edit().putBoolean(KNOWN, true).putLong(FROM, fromMs).putLong(UNTIL, untilMs).apply()
        if (!sharingAt(context, System.currentTimeMillis())) clear(context)
    }

    /** Whether the person shares with anyone now, as the app last told the phone (never before it has said). */
    fun sharingNow(context: Context): Boolean = sharingAt(context, System.currentTimeMillis())

    private fun sharingAt(context: Context, nowMs: Long): Boolean {
        val p = prefs(context)
        return p.getBoolean(KNOWN, false) && nowMs >= p.getLong(FROM, Long.MAX_VALUE) && nowMs < p.getLong(UNTIL, 0L)
    }

    /** Why it wasn't posted, or null once it was. Counted by the caller as powerSave.notified or powerSave.skipped.*. */
    fun post(context: Context): String? {
        if (!isOn(context)) return "settingOff"
        val p = prefs(context)
        if (!p.getBoolean(KNOWN, false)) return "notKnown"
        if (!sharingAt(context, System.currentTimeMillis())) return "notSharing"
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return "notificationsOff"
        val manager = context.getSystemService(NotificationManager::class.java) ?: return "noManager"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL) == null) {
            // Low importance: shown in the shade with no sound and no buzz.
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL, "When power saving pauses sharing", NotificationManager.IMPORTANCE_LOW).apply {
                    setSound(null, null)
                    enableVibration(false)
                    setShowBadge(false)
                },
            )
        }
        val open = context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
            PendingIntent.getActivity(context, ID_REQUEST, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.waybi_tracking_notification)
            .setContentTitle("Power saving may pause sharing")
            .setContentText("Once it's off, tap to start sharing again.")
            .setContentIntent(open)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .build()
        return try {
            manager.notify(TAG, ID, notification)
            p.edit().putBoolean(POSTED, true).apply()
            // Tell the server this phone already notified its person, so its next "quiet" one is skipped (Nova's yes, Dec 29).
            setTold(context, TOLD_SET)
            null
        } catch (e: SecurityException) {
            "refused"
        }
    }

    /** Takes it away, only if this phone posted it: the server's own quiet notification shares the tag. */
    fun clear(context: Context) {
        val p = prefs(context)
        if (!p.getBoolean(POSTED, false)) return
        context.getSystemService(NotificationManager::class.java)?.cancel(TAG, ID)
        p.edit().putBoolean(POSTED, false).apply()
    }

    private const val ID_REQUEST = 4121

    // `waybi/devices/{uid}/{install}/powerSaveAt`: this phone already notified its person (Dec 29, Nova's "Yes"). Only
    // the person and our server read it. Written apart from the spots, so a missing rule never holds an upload back, and
    // kept as waiting here until a write lands, so a bad signal is put right by the next try (every upload asks).
    private const val DEVICE_PATH = "devicePath"
    private const val TOLD = "told"
    private const val TOLD_SET = "set"      // to write
    private const val TOLD_SENT = "sent"    // written
    private const val TOLD_CLEAR = "clear"  // to remove: a spot went up with power saving off

    /** Where this phone's device row is (the app knows its install id), or null once signed out. */
    fun setDevicePath(context: Context, path: String?) {
        prefs(context).edit().putString(DEVICE_PATH, path).apply()
        if (path == null) prefs(context).edit().remove(TOLD).apply() else syncTold(context)
    }

    /** A spot reached the server. With power saving off, the mark goes: "deleted with their next spot". */
    fun spotSent(context: Context, saverOn: Boolean) {
        val told = prefs(context).getString(TOLD, null)
        if (!saverOn && (told == TOLD_SET || told == TOLD_SENT)) prefs(context).edit().putString(TOLD, TOLD_CLEAR).apply()
        syncTold(context)
    }

    private fun setTold(context: Context, state: String) {
        prefs(context).edit().putString(TOLD, state).apply()
        syncTold(context)
    }

    /** Sends what waits, if anything. A refusal (no rule yet, or the row is gone) is dropped rather than tried forever. */
    fun syncTold(context: Context) {
        val p = prefs(context)
        val path = p.getString(DEVICE_PATH, null) ?: return
        val told = p.getString(TOLD, null) ?: return
        if (told == TOLD_SENT) return
        val value: Any? = if (told == TOLD_SET) ServerValue.TIMESTAMP else null
        FirebaseSetup.ensure(context)
        FirebaseSetup.database(context).reference.child("$path/powerSaveAt").setValue(value) { error, _ ->
            // Only moves on from the state it sent: a newer change made meanwhile is sent by the next try.
            if (p.getString(TOLD, null) != told) return@setValue
            when {
                error == null -> {
                    if (told == TOLD_SET) p.edit().putString(TOLD, TOLD_SENT).apply() else p.edit().remove(TOLD).apply()
                    TrackingController.counters.add("powerSave.told.$told")
                }
                error.code == DatabaseError.PERMISSION_DENIED -> {
                    p.edit().remove(TOLD).apply()
                    TrackingController.counters.add("powerSave.told.refused")
                }
                else -> TrackingController.counters.add("powerSave.told.failed")
            }
        }
    }
    private const val STOP_CHANNEL = "waybi-stopped"
    private const val STOP_POSTED = "stopPosted"

    /**
     * Location switched off on this phone while sharing (the drawings Nova said yes to, Dec 29): "You're not sharing
     * your location", with sound, once per stop. Same switch, same sharing window and same tag as the quiet one, so
     * only one shows. The tap opens Waybi, which shows its location screen. Why it wasn't posted, or null once it was.
     */
    fun postLocationOff(context: Context): String? {
        if (!isOn(context)) return "settingOff"
        val p = prefs(context)
        if (p.getBoolean(STOP_POSTED, false)) return "alreadyPosted"
        if (!p.getBoolean(KNOWN, false)) return "notKnown"
        if (!sharingAt(context, System.currentTimeMillis())) return "notSharing"
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return "notificationsOff"
        val manager = context.getSystemService(NotificationManager::class.java) ?: return "noManager"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(STOP_CHANNEL) == null) {
            manager.createNotificationChannel(
                NotificationChannel(STOP_CHANNEL, "When you stop sharing your location", NotificationManager.IMPORTANCE_DEFAULT),
            )
        }
        // Opening Waybi with location off brings up its location screen by itself (src/permissions/PermissionWatch.tsx).
        val open = context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
            PendingIntent.getActivity(context, ID_REQUEST + 1, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }
        val notification = NotificationCompat.Builder(context, STOP_CHANNEL)
            .setSmallIcon(R.drawable.waybi_tracking_notification)
            .setContentTitle("You're not sharing your location")
            .setContentText("Location is off on this phone. Tap to turn it back on.")
            .setContentIntent(open)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .build()
        return try {
            manager.notify(TAG, ID, notification)
            p.edit().putBoolean(POSTED, true).putBoolean(STOP_POSTED, true).apply()
            null
        } catch (e: SecurityException) {
            "refused"
        }
    }

    /** Location is back on: takes the notification away and lets the next stop be told again. */
    fun locationBack(context: Context) {
        val p = prefs(context)
        if (!p.getBoolean(STOP_POSTED, false)) return
        p.edit().putBoolean(STOP_POSTED, false).apply()
        clear(context)
    }
}
