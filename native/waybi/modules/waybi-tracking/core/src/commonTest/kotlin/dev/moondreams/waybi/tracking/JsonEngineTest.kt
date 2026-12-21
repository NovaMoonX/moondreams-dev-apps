package dev.moondreams.waybi.tracking

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class JsonEngineTest {
    private val engine = JsonEngine()

    private fun commands(reply: String) = Json.parseToJsonElement(reply).jsonObject.getValue("commands").jsonArray.map { it.jsonObject }
    private fun state(reply: String) = Json.parseToJsonElement(reply).jsonObject.getValue("state").jsonPrimitive.content

    @Test
    fun startThenFirstFixMatchesTheEngine() {
        val started = engine.process(null, """{"type":"start","nowMs":0}""")
        assertTrue(commands(started).any { it["type"]!!.jsonPrimitive.content == "profile" && it["profile"]!!.jsonPrimitive.content == "LOW_POWER" })
        val fixed = engine.process(state(started), """{"type":"sample","nowMs":5000,"atMs":5000,"lat":40.7,"lon":-74.0,"accuracyM":12,"source":"GPS"}""")
        val persist = commands(fixed).single { it["type"]!!.jsonPrimitive.content == "persist" }
        assertEquals("START", persist["reason"]!!.jsonPrimitive.content)
        assertEquals("FRESH", Json.parseToJsonElement(fixed).jsonObject["freshness"]!!.jsonPrimitive.content)
    }

    @Test
    fun statusAndRestoreReadTheSavedState() {
        val started = engine.process(null, """{"type":"start","nowMs":0}""")
        val status = Json.parseToJsonElement(engine.status(state(started))).jsonObject
        assertEquals("STATIONARY", status["mode"]!!.jsonPrimitive.content)
        val restored = commands(engine.restore(state(started), 60_000))
        assertTrue(restored.any { it["type"]!!.jsonPrimitive.content == "profile" }, "$restored")
    }
}
