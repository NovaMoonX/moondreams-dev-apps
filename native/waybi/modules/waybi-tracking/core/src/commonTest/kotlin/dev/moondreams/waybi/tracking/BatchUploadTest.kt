package dev.moondreams.waybi.tracking

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * The database SDK's write queue, as the tracking service sees it: one queue for the whole app, sent in order once
 * online. `purge()` is what an upload's timeout used to call, which cancelled every queued write.
 */
private class FakeSdk {
    var online = false
    val server = mutableMapOf<String, Any>()
    private val queue = mutableListOf<Pair<Int, Map<String, Any>>>()
    private val landed = mutableSetOf<Int>()
    private var next = 0

    /** Every multi-path update ever queued, in order, for counting copies. */
    val sent = mutableListOf<Map<String, Any>>()

    fun write(updates: Map<String, Any>): Int {
        val id = next++
        queue += id to updates
        sent += updates
        if (online) flush()
        return id
    }

    fun purge() = queue.clear()

    fun connect() {
        online = true
        flush()
    }

    private fun flush() {
        queue.forEach { (id, updates) ->
            server.putAll(updates)
            landed += id
        }
        queue.clear()
    }

    fun hasLanded(id: Int) = id in landed

    val target = object : BatchUpload.Target<Int> {
        override fun send(updates: Map<String, Any>) = write(updates)
        override fun await(handle: Int, timeoutMs: Long) =
            if (hasLanded(handle)) BatchUpload.Outcome.Landed else BatchUpload.Outcome.TimedOut
    }
}

class BatchUploadTest {
    private val level = "waybi/circles/family/members/me/level"
    private fun batch(vararg at: Long) = at.associate { "waybi/points/me/$it" to "point $it" } to at.toList()

    @Test
    fun aLevelChangeWaitingBehindATimedOutUploadStillArrives() {
        val sdk = FakeSdk()
        val upload = BatchUpload<Int, List<Long>>(sdk.target)
        assertEquals(BatchUpload.Step.StillQueued, upload.run("me") { batch(1, 2) })
        // The person chooses Hidden on a weak signal: the app's write queues behind the upload.
        sdk.write(mapOf(level to "nothing"))
        // WorkManager retries while still offline.
        assertEquals(BatchUpload.Step.StillQueued, upload.run("me") { batch(1, 2, 3) })
        sdk.connect()
        assertEquals("nothing", sdk.server[level], "the level change was lost")
        assertEquals(BatchUpload.Step.Landed(listOf(1L, 2L)), upload.run("me") { batch(1, 2, 3) })
    }

    @Test
    fun theOldTimeoutLostTheLevelChange() {
        // What SyncWorker did before: on a timeout, cancel the whole queue. This is the bug the class above prevents.
        val sdk = FakeSdk()
        sdk.write(batch(1, 2).first)
        sdk.write(mapOf(level to "nothing"))
        sdk.purge()
        sdk.connect()
        assertFalse(level in sdk.server)
    }

    @Test
    fun retriesWhileOfflineQueueNoSecondCopy() {
        val sdk = FakeSdk()
        val upload = BatchUpload<Int, List<Long>>(sdk.target)
        repeat(10) { upload.run("me") { batch(1, 2, it.toLong() + 3) } }
        assertEquals(1, sdk.sent.size, "only the first batch was ever queued: ${sdk.sent}")
        assertTrue(upload.hasQueuedBatch)
    }

    @Test
    fun batchesLandOldestFirstAndTheNextWaitsForTheFirst() {
        val sdk = FakeSdk()
        val upload = BatchUpload<Int, List<Long>>(sdk.target)
        upload.run("me") { batch(1, 2) }
        sdk.connect()
        // The waiting batch is marked uploaded first; only the run after sends the newer points.
        assertEquals(BatchUpload.Step.Landed(listOf(1L, 2L)), upload.run("me") { batch(3) })
        assertEquals(BatchUpload.Step.Landed(listOf(3L)), upload.run("me") { batch(3) })
        assertEquals(listOf(setOf("waybi/points/me/1", "waybi/points/me/2"), setOf("waybi/points/me/3")), sdk.sent.map { it.keys })
    }

    @Test
    fun anotherAccountDoesNotWaitOnTheLastOnesWrite() {
        val sdk = FakeSdk()
        val upload = BatchUpload<Int, List<Long>>(sdk.target)
        upload.run("me") { batch(1) }
        sdk.connect()
        assertEquals(BatchUpload.Step.Landed(listOf(9L)), upload.run("someone") { mapOf("waybi/points/someone/9" to "p") to listOf(9L) })
    }

    @Test
    fun aRefusedBatchIsNotHeld() {
        val refusal = IllegalStateException("Permission denied")
        var refuse = true
        val target = object : BatchUpload.Target<Int> {
            override fun send(updates: Map<String, Any>) = 0
            override fun await(handle: Int, timeoutMs: Long) =
                if (refuse) BatchUpload.Outcome.Refused(refusal) else BatchUpload.Outcome.Landed
        }
        val upload = BatchUpload<Int, List<Long>>(target)
        assertEquals(BatchUpload.Step.Refused(refusal), upload.run("me") { batch(1) })
        assertFalse(upload.hasQueuedBatch)
        refuse = false
        assertEquals(BatchUpload.Step.Nothing, upload.run("me") { null })
    }
}
