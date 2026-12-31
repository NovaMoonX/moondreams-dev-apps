package dev.moondreams.waybi.tracking

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import kotlinx.serialization.json.longOrNull

/**
 * A level change or break made with no signal, waiting to reach the server (#1832). The app keeps these
 * (src/data/pendingModel.ts) and hands a copy to the phone's tracking, which sends them itself as soon as there's a
 * signal, even after a restart with Waybi closed. Both follow the same rules, held by one table of cases
 * (src/data/pendingCases.json), so whichever runs first does the same thing and the other then finds nothing to do.
 *
 * [value] and [was] are a level's name (`stream`, `live`, `places`, `nothing`) for `field == "level"`, and a break's
 * end time in ms or null ("I'm back") for `field == "breakUntil"`.
 */
data class WaitingChoice(
    val cid: String,
    val field: String,
    val value: Any?,
    val was: Any?,
    val atMs: Long,
    /** The offline stretch's start and end, as the app keeps them (pendingModel.ts `lessFrom`, `lessTo`). */
    val lessFrom: Long? = null,
    val lessTo: Long? = null,
) {

    /** What the server holds for the person in the circle, or null when they're no longer in it. */
    data class Member(val level: String, val breakUntil: Long?)

    enum class Decision { SEND, DROP }

    private val isLevel get() = field == "level"

    /** Whether this pick shows the circle less than what it had: the phone's uploads wait for it to go first. */
    fun holdsUploads(nowMs: Long) = sharesLess(value, was, nowMs) || lessFrom != null

    /** The same rules as the app's decide(): see pendingModel.ts. */
    fun decide(server: Member?, nowMs: Long): Decision {
        if (server == null) return Decision.DROP
        if (!isLevel && value is Long && value <= nowMs) return Decision.DROP
        val there: Any? = if (isLevel) server.level else server.breakUntil
        if (there == value) return Decision.DROP
        if (!isLevel && value == null && !breakRunning(server.breakUntil, nowMs)) return Decision.DROP
        if (there == was) return Decision.SEND
        return if (sharesLess(value, there, nowMs)) Decision.SEND else Decision.DROP
    }

    private fun sharesLess(a: Any?, b: Any?, nowMs: Long): Boolean =
        if (isLevel) shares(a as String?) < shares(b as String?)
        else breakRunning(a as Long?, nowMs) && !breakRunning(b as Long?, nowMs)

    /** How long ago a stretch began and ended, by this phone's clock: what `waybi/historyPicks` takes. */
    data class Stretch(val fromAgoMs: Long, val toAgoMs: Long?)

    companion object {
        /** The same as the app's stretchFor(): one stretch for every waiting pick in the circle, or null. */
        fun stretchFor(picks: List<WaitingChoice>, cid: String, nowMs: Long): Stretch? {
            var from: Long? = null
            var to: Long? = null
            var open = false
            var any = false
            for (p in picks) {
                val start = p.lessFrom ?: continue
                if (p.cid != cid) continue
                from = if (from == null) start else minOf(from, start)
                val end = p.lessTo ?: (p.value as? Long)?.takeIf { p.field != "level" && it <= nowMs }
                if (end == null) open = true else to = if (to == null) end else maxOf(to, end)
                any = true
            }
            if (!any || from == null) return null
            val fromAgo = maxOf(0L, nowMs - from)
            return Stretch(fromAgo, if (open || to == null) null else minOf(fromAgo, maxOf(0L, nowMs - to)))
        }

        private fun shares(level: String?) = when (level) { "stream" -> 3; "live" -> 2; "places" -> 1; else -> 0 }

        private fun breakRunning(until: Long?, nowMs: Long) = until != null && until > nowMs

        private fun read(field: String, e: kotlinx.serialization.json.JsonElement?): Any? = when {
            e == null || e is JsonNull -> null
            field == "level" -> e.jsonPrimitive.content
            else -> e.jsonPrimitive.longOrNull ?: e.jsonPrimitive.content.toDouble().toLong()
        }

        /** The app's waiting picks, as it writes them: a JSON array of `{cid, field, value, was, atMs}`. */
        fun listFromJson(text: String?): List<WaitingChoice> {
            if (text.isNullOrBlank()) return emptyList()
            return Json.parseToJsonElement(text).jsonArray.map {
                val o = it.jsonObject
                val field = o.getValue("field").jsonPrimitive.content
                WaitingChoice(
                    cid = o.getValue("cid").jsonPrimitive.content,
                    field = field,
                    value = read(field, o["value"]),
                    was = read(field, o["was"]),
                    atMs = o.getValue("atMs").jsonPrimitive.long,
                    lessFrom = o["lessFrom"]?.let { e -> if (e is JsonNull) null else e.jsonPrimitive.longOrNull },
                    lessTo = o["lessTo"]?.let { e -> if (e is JsonNull) null else e.jsonPrimitive.longOrNull },
                )
            }
        }

        fun listToJson(list: List<WaitingChoice>): String = kotlinx.serialization.json.JsonArray(list.map {
            fun el(v: Any?) = when (v) { null -> JsonNull; is Long -> JsonPrimitive(v); else -> JsonPrimitive(v.toString()) }
            JsonObject(mapOf("cid" to JsonPrimitive(it.cid), "field" to JsonPrimitive(it.field), "value" to el(it.value),
                "was" to el(it.was), "atMs" to JsonPrimitive(it.atMs)) +
                listOfNotNull(it.lessFrom?.let { v -> "lessFrom" to JsonPrimitive(v) }, it.lessTo?.let { v -> "lessTo" to JsonPrimitive(v) }))
        }).toString()
    }
}
