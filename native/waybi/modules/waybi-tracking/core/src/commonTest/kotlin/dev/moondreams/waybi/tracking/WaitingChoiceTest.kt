package dev.moondreams.waybi.tracking

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import kotlin.test.Test
import kotlin.test.assertEquals

/** The phone's sender against the same table as the app's (src/data/pendingCases.json, embedded at build). */
class WaitingChoiceTest {
    private val now = 1_798_124_400_000L
    private val min = 60_000L

    private fun at(e: kotlinx.serialization.json.JsonElement?): Long? =
        if (e == null || e is JsonNull) null else now + e.jsonPrimitive.long * min

    @Test
    fun followsTheAppsTable() {
        val cases = Json.parseToJsonElement(embeddedPendingCases).jsonObject.getValue("cases").jsonArray
        assertEquals(true, cases.size >= 10, "expected the table's cases, found ${cases.size}")
        for (c in cases.map { it.jsonObject }) {
            val name = c.getValue("name").jsonPrimitive.content
            val p = c.getValue("pick").jsonObject
            val field = p.getValue("field").jsonPrimitive.content
            val pick = if (field == "level") {
                WaitingChoice("family", field, p.getValue("value").jsonPrimitive.content, p.getValue("was").jsonPrimitive.content, now)
            } else WaitingChoice("family", field, at(p["value"]), at(p["was"]), now)
            val s = c["server"]
            val server = if (s == null || s is JsonNull) null else (s as JsonObject).let {
                WaitingChoice.Member(it.getValue("level").jsonPrimitive.content, at(it["breakUntil"]))
            }
            assertEquals(c.getValue("decide").jsonPrimitive.content.uppercase(), pick.decide(server, now).name, name)
            assertEquals(c.getValue("holds").jsonPrimitive.content.toBoolean(), pick.holdsUploads(now), "$name (holds)")
        }
    }

    @Test
    fun readsWhatTheAppWrites() {
        val text = """[{"cid":"fam","field":"level","value":"nothing","was":"live","atMs":5},""" +
            """{"cid":"fam","field":"breakUntil","value":1798125600000,"was":null,"atMs":6}]"""
        val list = WaitingChoice.listFromJson(text)
        assertEquals(WaitingChoice("fam", "level", "nothing", "live", 5), list[0])
        assertEquals(WaitingChoice("fam", "breakUntil", 1_798_125_600_000L, null, 6), list[1])
        assertEquals(list, WaitingChoice.listFromJson(WaitingChoice.listToJson(list)))
        assertEquals(emptyList(), WaitingChoice.listFromJson(null))
    }
}
