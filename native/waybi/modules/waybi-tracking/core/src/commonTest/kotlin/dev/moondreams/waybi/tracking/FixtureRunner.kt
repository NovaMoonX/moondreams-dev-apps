package dev.moondreams.waybi.tracking

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import kotlinx.serialization.json.longOrNull
import kotlin.math.PI
import kotlin.math.cos

/**
 * Runs one fixture: see fixtures/README.md for the format. Times are seconds from an
 * arbitrary start, places are metres north and east of a fixed origin, and each step's
 * expected commands are matched on the fields the fixture names.
 */
object FixtureRunner {
    private const val ORIGIN_LAT = 40.7128
    private const val ORIGIN_LON = -74.0060
    private const val T0 = 1_766_000_000_000L
    private val json = Json { ignoreUnknownKeys = false }

    fun run(name: String, text: String): List<String> {
        val root = json.parseToJsonElement(text).jsonObject
        strict(name, root, setOf("name", "description", "config", "steps"))
        val config = root["config"]?.let { json.decodeFromJsonElement(TrackingConfig.serializer(), it) } ?: TrackingConfig()
        val engine = TrackingEngine(config)
        var state = State()
        val problems = mutableListOf<String>()
        root.getValue("steps").jsonArray.forEachIndexed { i, el ->
            val step = el.jsonObject
            strict("$name step ${i + 1}", step, setOf("event", "note", "expect"))
            val event = event(step.getValue("event").jsonObject)
            val result = engine.process(state, event)
            state = result.state
            val got = result.commands.map { describe(it) }
            val expect = step["expect"]?.jsonObject ?: JsonObject(emptyMap())
            strict("$name step ${i + 1} expect", expect, setOf("mode", "commands", "absent", "exactly"))
            val where = "$name step ${i + 1} (${step["note"]?.jsonPrimitive?.content ?: step.getValue("event").jsonObject.getValue("type").jsonPrimitive.content})"
            expect["mode"]?.let { if (state.mode.name != it.jsonPrimitive.content) problems += "$where: mode ${state.mode}, expected ${it.jsonPrimitive.content}" }
            // Each actual command satisfies at most one expected entry.
            val unused = got.toMutableList()
            expect["commands"]?.jsonArray?.forEach { want ->
                val w = want.jsonObject
                val hit = unused.indexOfFirst { matches(it, w) }
                if (hit < 0) problems += "$where: missing $w in $got" else unused.removeAt(hit)
            }
            expect["absent"]?.jsonArray?.forEach { item ->
                val w = item as? JsonObject ?: JsonObject(mapOf("type" to item))
                if (got.any { matches(it, w) }) problems += "$where: unexpected $w in $got"
            }
            expect["exactly"]?.jsonArray?.let { list ->
                if (list.size != got.size || list.zip(got).any { (w, g) -> !matches(g, w.jsonObject) }) problems += "$where: expected exactly $list, got $got"
            }
        }
        return problems
    }

    private val eventFields = mapOf(
        "start" to setOf(), "stop" to setOf(), "tick" to setOf(),
        "sample" to setOf("north", "east", "accuracy", "speed", "source", "measuredAt"),
        "activity" to setOf("activity", "confidence", "sure"),
        "demand" to setOf("until"),
        "connectivity" to setOf("online"),
        "synced" to setOf("count"),
        "live" to setOf("mode", "until"),
    )

    private fun strict(where: String, o: JsonObject, allowed: Set<String>) {
        val extra = o.keys - allowed
        require(extra.isEmpty()) { "$where: unknown keys $extra" }
    }

    private fun ms(seconds: JsonElement) = T0 + (seconds.jsonPrimitive.doubleOrNull!! * 1000).toLong()
    private fun sec(ms: Long) = (ms - T0) / 1000.0

    private fun point(o: JsonObject, at: JsonElement): Point {
        val north = o["north"]?.jsonPrimitive?.doubleOrNull ?: 0.0
        val east = o["east"]?.jsonPrimitive?.doubleOrNull ?: 0.0
        val lat = ORIGIN_LAT + north / 111_320.0
        val lon = ORIGIN_LON + east / (111_320.0 * cos(ORIGIN_LAT * PI / 180))
        return Point(
            atMs = ms(o["measuredAt"] ?: at),
            lat = lat, lon = lon,
            accuracyM = o["accuracy"]?.jsonPrimitive?.doubleOrNull ?: 10.0,
            speedMps = o["speed"]?.jsonPrimitive?.doubleOrNull,
            source = o["source"]?.let { Source.valueOf(it.jsonPrimitive.content.uppercase()) } ?: Source.FUSED,
        )
    }

    private fun event(o: JsonObject): Event {
        val at = o.getValue("at")
        val now = ms(at)
        val type0 = o.getValue("type").jsonPrimitive.content
        strict("event $type0", o, setOf("type", "at") + (eventFields[type0] ?: error("unknown event type $type0")))
        return when (val type = o.getValue("type").jsonPrimitive.content) {
            "start" -> Event.Start(now)
            "stop" -> Event.Stop(now)
            "sample" -> Event.Sample(now, point(o, at))
            "activity" -> Event.ActivityChange(
                now,
                Activity.valueOf(o.getValue("activity").jsonPrimitive.content.uppercase()),
                o["confidence"]?.jsonPrimitive?.int ?: 90,
                o["sure"]?.jsonPrimitive?.booleanOrNull,
            )
            "tick" -> Event.Tick(now)
            "demand" -> Event.Demand(now, ms(o.getValue("until")))
            "connectivity" -> Event.Connectivity(now, o.getValue("online").jsonPrimitive.booleanOrNull!!)
            "synced" -> Event.Synced(now, o["count"]?.jsonPrimitive?.int)
            "live" -> Event.Live(now, LiveMode.valueOf(o.getValue("mode").jsonPrimitive.content.uppercase()), o["until"]?.let { ms(it) } ?: Long.MAX_VALUE)
            else -> error("unknown event type $type")
        }
    }

    private fun obj(vararg pairs: Pair<String, Any?>) = JsonObject(pairs.associate { (k, v) ->
        k to when (v) {
            null -> JsonNull
            is String -> JsonPrimitive(v)
            is Number -> JsonPrimitive(v)
            else -> JsonPrimitive(v.toString())
        }
    })

    fun describe(c: Command): JsonObject = when (c) {
        is Command.SetTrackingProfile -> obj("type" to "profile", "profile" to c.profile.name, "interval" to c.intervalMs / 1000.0)
        is Command.PersistLocation -> obj("type" to "persist", "reason" to c.reason.name, "at" to sec(c.point.atMs))
        is Command.ScheduleSync -> obj("type" to "sync", "urgency" to c.urgency.name)
        is Command.UpdateFreshnessStatus -> obj("type" to "freshness", "status" to c.status.name)
        is Command.ScheduleWake -> obj("type" to "wake", "at" to c.atMs?.let { sec(it) })
        is Command.ApplyDemandWindow -> obj("type" to "demand", "until" to c.expiresAtMs?.let { sec(it) })
        is Command.DiscardSample -> obj("type" to "discard", "reason" to c.reason.name)
        is Command.SendLive -> obj("type" to "live", "at" to sec(c.point.atMs), "moving" to c.moving, "travel" to c.travel?.name)
    }

    private fun matches(got: JsonObject, want: JsonObject): Boolean = want.all { (k, v) ->
        val g = got[k] ?: return@all false
        when {
            v is JsonNull || g is JsonNull -> v is JsonNull && g is JsonNull
            v.jsonPrimitive.doubleOrNull != null && g.jsonPrimitive.doubleOrNull != null -> v.jsonPrimitive.doubleOrNull == g.jsonPrimitive.doubleOrNull
            else -> v.jsonPrimitive.content.equals(g.jsonPrimitive.content, ignoreCase = true)
        }
    }
}
