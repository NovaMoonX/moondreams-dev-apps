package dev.moondreams.waybi.tracking

/**
 * When the spot fence (android SpotFence, #2051) may go up, each time the 15-minute check finds the tracking service
 * missing. Tries made while power saving is on would only be spent (the mode holds back the event and the start as it
 * holds back the server's one high-priority push), so none is made then, and the count starts fresh once the mode has
 * gone off: the morning always has its tries. After [MAX_TRIES] that didn't bring the service back, a slow retry, every
 * [SLOW_EVERY_MS], so a phone refused for another reason isn't given up on but doesn't do it all day.
 */
object SpotFencePolicy {
    const val EVERY_MS = 45 * 60_000L
    const val MAX_TRIES = 3
    const val SLOW_EVERY_MS = 6 * 60 * 60_000L

    data class Tries(val count: Int = 0, val lastAtMs: Long? = null, val sawPowerSave: Boolean = false)

    /** [why] is null when the fence goes up now, else the reason it doesn't (counted as spotFence.skipped.<why>). */
    data class Decision(val why: String?, val tries: Tries)

    fun decide(tries: Tries, nowMs: Long, sharing: Boolean, powerSave: Boolean): Decision {
        if (powerSave) return Decision("powerSave", tries.copy(sawPowerSave = true))
        // The mode was on at an earlier check and is off now: a fresh start for the morning.
        val t = if (tries.sawPowerSave) Tries() else tries
        if (!sharing) return Decision("notSharing", t)
        val wait = if (t.count >= MAX_TRIES) SLOW_EVERY_MS else EVERY_MS
        if (t.lastAtMs != null && nowMs - t.lastAtMs < wait) return Decision(if (t.count >= MAX_TRIES) "slowRetry" else "tooSoon", t)
        return Decision(null, t.copy(count = t.count + 1, lastAtMs = nowMs))
    }
}
