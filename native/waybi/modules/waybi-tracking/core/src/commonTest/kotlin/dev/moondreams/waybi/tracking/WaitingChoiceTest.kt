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

    @Test
    fun keepsAndSendsTheOfflineStretch() {
        // Hidden then back to Live while offline: the app hands over a dropped-looking pick that still holds uploads.
        val back = WaitingChoice("family", "level", "live", "live", now - 10 * min, lessFrom = now - 60 * min, lessTo = now - 10 * min)
        assertEquals(WaitingChoice.Decision.DROP, back.decide(WaitingChoice.Member("live", null), now))
        assertEquals(true, back.holdsUploads(now))
        assertEquals(WaitingChoice.Stretch(60 * min, 10 * min), WaitingChoice.stretchFor(listOf(back), "family", now))
        // Still Hidden when sent: open-ended. A break that ended by itself ends it at its end time.
        val open = WaitingChoice("family", "level", "nothing", "live", now - 20 * min, lessFrom = now - 60 * min)
        assertEquals(WaitingChoice.Stretch(60 * min, null), WaitingChoice.stretchFor(listOf(open), "family", now))
        val ended = WaitingChoice("family", "breakUntil", now - 30 * min, null, now - 90 * min, lessFrom = now - 90 * min)
        assertEquals(WaitingChoice.Stretch(90 * min, 30 * min), WaitingChoice.stretchFor(listOf(ended), "family", now))
        assertEquals(null, WaitingChoice.stretchFor(listOf(open), "friends", now))
        // The phone rewrites the app's list after a send: the stretch must survive the round trip.
        val again = WaitingChoice.listFromJson(WaitingChoice.listToJson(listOf(back, ended)))
        assertEquals(listOf(back, ended), again)
    }
}
