package dev.moondreams.waybi.tracking

/**
 * Sends the kept points one batch at a time, and never cancels a write that timed out.
 *
 * The database SDK keeps every write in one queue for the whole app, the app's own writes included (a level change, a
 * break, a saved place). Cancelling the queue when an upload took too long also cancelled those, so a person could
 * choose Hidden on a weak signal and keep sharing. Instead, a batch that timed out stays queued in the SDK, and the next
 * run waits on that same write rather than sending a second copy. So at most one batch is ever queued, the batches go
 * in the order they were taken, and the app's writes go when the connection does.
 *
 * Runs are one at a time (SyncWorker's Scheduler), so this holds no lock. [H] is the platform's handle on a write that
 * was sent; [P] is what the run marks uploaded once that write lands.
 */
class BatchUpload<H, P>(private val target: Target<H>, private val timeoutMs: Long = TIMEOUT_MS) {
    /** The platform's database: send a multi-path update, then wait on it. */
    interface Target<H> {
        fun send(updates: Map<String, Any>): H

        /** Waits up to [timeoutMs] for [handle]. A write that can't reach the server yet is [Outcome.TimedOut]. */
        fun await(handle: H, timeoutMs: Long): Outcome
    }

    sealed interface Outcome {
        data object Landed : Outcome
        data object TimedOut : Outcome
        /** The rules refused it: sending it again gets the same answer. */
        data class Refused(val cause: Throwable) : Outcome
    }

    sealed interface Step<out P> {
        /** Nothing was waiting to go up. */
        data object Nothing : Step<kotlin.Nothing>
        /** This batch landed: mark it uploaded. More may be waiting. */
        data class Landed<P>(val batch: P) : Step<P>
        /** Still queued in the SDK; try again later, when the same write is waited on, not sent again. */
        data object StillQueued : Step<kotlin.Nothing>
        data class Refused(val cause: Throwable) : Step<kotlin.Nothing>
    }

    private class Queued<H, P>(val uid: String, val handle: H, val batch: P)

    private var queued: Queued<H, P>? = null

    /** True while a batch that timed out is still queued in the SDK (for the counters and tests). */
    val hasQueuedBatch: Boolean get() = queued != null

    /**
     * One run for [uid]. If a batch from an earlier run is still queued, waits on that one and sends nothing new.
     * Otherwise [nextBatch] gives the updates and what to mark uploaded, or null when nothing is waiting.
     */
    fun run(uid: String, nextBatch: () -> Pair<Map<String, Any>, P>?): Step<P> {
        val earlier = queued
        if (earlier != null && earlier.uid == uid) return finish(earlier)
        // Signed out or into another account since: that write goes, or is refused, under the old account's own path.
        queued = null
        val (updates, batch) = nextBatch() ?: return Step.Nothing
        val sent = Queued(uid, target.send(updates), batch)
        queued = sent
        return finish(sent)
    }

    private fun finish(write: Queued<H, P>): Step<P> {
        val outcome = try {
            target.await(write.handle, timeoutMs)
        } catch (e: Exception) {
            // It failed some other way: it is finished, so the next run sends afresh rather than waiting on it again.
            queued = null
            throw e
        }
        return when (outcome) {
        Outcome.Landed -> {
            queued = null
            Step.Landed(write.batch)
        }
        Outcome.TimedOut -> Step.StillQueued
        is Outcome.Refused -> {
            queued = null
            Step.Refused(outcome.cause)
        }
        }
    }

    companion object {
        const val TIMEOUT_MS = 60_000L
    }
}
