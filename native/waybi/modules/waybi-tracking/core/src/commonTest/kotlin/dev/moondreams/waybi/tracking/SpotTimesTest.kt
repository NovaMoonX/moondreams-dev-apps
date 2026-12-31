package dev.moondreams.waybi.tracking

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

private const val MIN = 60_000L

/** Made-up times. Nova, Dec 31: "You're sharing again" on every opening, though the phone had kept its spots. */
class SpotTimesTest {
    private fun thin(times: List<Long>) = SpotTimes(10 * MIN).run {
        times.forEach(::add)
        done()
    }

    @Test
    fun aLongDriveKeepsItsNewestSpots() {
        // 30,000 spots, one a second, then a still phone every 15 minutes: more than the 20,000 the app read before,
        // oldest first, so the newest were missing and looked like a stop.
        val drive = List(30_000) { it * 1_000L }
        val still = List(20) { drive.last() + (it + 1) * 15 * MIN }
        val times = thin(drive + still)
        assertEquals(still.last(), times.last())
        assertTrue(times.size < 100)
        assertTrue(times.zipWithNext().all { (a, b) -> b - a <= 20 * MIN })
    }

    @Test
    fun bothEndsOfAStopAreExact() {
        val before = List(500) { it * 1_000L }
        val after = List(500) { before.last() + 200 * MIN + it * 1_000L }
        assertTrue((before.last() to after.first()) in thin(before + after).zipWithNext())
    }

    @Test
    fun noneAndOne() {
        assertEquals(emptyList(), thin(emptyList()))
        assertEquals(listOf(5L), thin(listOf(5L)))
    }
}
