package dev.moondreams.waybi.tracking

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

private const val MIN = 60_000L

/** When the spot fence goes up after the service is found missing (#2051). */
class SpotFencePolicyTest {
    private fun run(tries: SpotFencePolicy.Tries, atMin: Long, sharing: Boolean = true, powerSave: Boolean = false) =
        SpotFencePolicy.decide(tries, atMin * MIN, sharing, powerSave)

    @Test
    fun firstCheckPutsItUpThenWaits45Minutes() {
        val a = run(SpotFencePolicy.Tries(), 0)
        assertNull(a.why)
        assertEquals("tooSoon", run(a.tries, 30).why)
        assertNull(run(a.tries, 45).why)
    }

    @Test
    fun notWhileNotSharing() {
        assertEquals("notSharing", run(SpotFencePolicy.Tries(), 0, sharing = false).why)
    }

    // The coordinator's hole (Dec 29): checks during a night of power saving mustn't use up the morning's tries.
    @Test
    fun aNightOfPowerSavingLeavesTheMorningItsTries() {
        var t = SpotFencePolicy.Tries()
        for (m in 0L..600L step 15) {
            val d = run(t, m, powerSave = true)
            assertEquals("powerSave", d.why)
            t = d.tries
        }
        val morning = run(t, 615)
        assertNull(morning.why)
        assertEquals(1, morning.tries.count)
    }

    @Test
    fun triesUsedUpBeforeTheModeStartAgainOnceItEnds() {
        var t = SpotFencePolicy.Tries()
        for (m in listOf(0L, 45L, 90L)) t = run(t, m).tries
        assertEquals(3, t.count)
        t = run(t, 100, powerSave = true).tries
        assertNull(run(t, 101).why)
    }

    @Test
    fun afterThreeTriesASlowRetryEverySixHoursNotNever() {
        var t = SpotFencePolicy.Tries()
        for (m in listOf(0L, 45L, 90L)) t = run(t, m).tries
        assertEquals("slowRetry", run(t, 135).why)
        assertEquals("slowRetry", run(t, 90 + 359).why)
        val slow = run(t, 90 + 360)
        assertNull(slow.why)
        assertEquals("slowRetry", run(slow.tries, 90 + 361).why)
    }
}
