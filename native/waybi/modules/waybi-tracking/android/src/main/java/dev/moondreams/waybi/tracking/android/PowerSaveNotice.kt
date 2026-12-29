package dev.moondreams.waybi.tracking.android

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/**
 * The quiet notification for when power saving pauses sharing (Dec 29). Samsung's Maximum power saving closes Waybi,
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
     * TODO(rule): Nova asked for this to sit beside "When my location stops updating" (`waybi/settings/{uid}`), but
     * those rules refuse any field they don't list, so it would need a database rule (`powerSaveAlerts`, a boolean).
     * Until that rule is added it is kept on this phone, and a second phone has its own.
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
            .setContentTitle("Power saving paused sharing")
            .setContentText("Tap to start sharing again.")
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
            // TODO(rule): tell the server this phone already told its person (`waybi/devices/{uid}/{install}/powerSaveAt`,
            // read by functions/src/apps/waybi/nudgeQuietPhones.ts), so its next "quiet" notification is skipped. Not
            // written yet: the device row's rules refuse fields they don't list, and the rule change waits on Nova.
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
}
