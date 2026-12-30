package dev.moondreams.waybi.tracking

/**
 * What one try at sending a visit by web request comes to (the apps' VisitRest), kept apart from the requests so it
 * runs on a fixed script in tests. The database's web address answers 401 or 403 for three things: the rules said no,
 * the sign-in token has expired or is broken, or App Check refused. Only the first may count as done, so a refusal
 * gets one more try with fresh tokens, and then the visit is read back: only "it's there" or a refusal with tokens
 * that work (the read went through and found nothing) ends it. Anything else waits on the phone for the next try.
 */
object VisitSend {
    enum class Outcome {
        /** Written now. */
        SENT,
        /** There already: an earlier try landed and its answer was lost. Same key, so saved and told once. */
        ALREADY_THERE,
        /** The rules refuse it with working tokens: it never can go, so it stops being tried. */
        REFUSED,
        /** No signal, no answer, or tokens that don't work: kept on the phone and tried again later. */
        WAITING,
    }

    enum class Read { THERE, ABSENT, FAILED }

    /**
     * [put] writes the visit and returns the HTTP status, or null when no answer came; `fresh` asks for new sign-in and
     * App Check tokens first. [read] reads the visit back with the fresh tokens.
     */
    fun run(put: (fresh: Boolean) -> Int?, read: () -> Read): Outcome {
        val first = put(false) ?: return Outcome.WAITING
        if (first in 200..299) return Outcome.SENT
        if (!refusedOrNotSignedIn(first)) return Outcome.WAITING
        val second = put(true) ?: return Outcome.WAITING
        if (second in 200..299) return Outcome.SENT
        if (!refusedOrNotSignedIn(second)) return Outcome.WAITING
        return when (read()) {
            Read.THERE -> Outcome.ALREADY_THERE
            Read.ABSENT -> Outcome.REFUSED
            Read.FAILED -> Outcome.WAITING
        }
    }

    private fun refusedOrNotSignedIn(code: Int) = code == 401 || code == 403
}
