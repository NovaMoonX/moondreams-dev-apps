package dev.moondreams.waybi.tracking

import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

class FixtureTest {
    @Test
    fun everyFixturePasses() {
        assertTrue(embeddedFixtures.size >= 12, "expected at least 12 fixtures, found ${embeddedFixtures.size}")
        val problems = embeddedFixtures.flatMap { (name, text) -> FixtureRunner.run(name, text) }
        if (problems.isNotEmpty()) fail(problems.joinToString("\n"))
    }
}
