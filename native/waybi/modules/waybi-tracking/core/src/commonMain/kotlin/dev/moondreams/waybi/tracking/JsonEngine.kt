package dev.moondreams.waybi.tracking

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/**
 * The core behind a text-only door, for adapters that see Kotlin through a generated header
 * (iOS): an event goes in as JSON with the saved state, and the next state and the commands
 * come back as JSON. Swift then handles only strings and dictionaries, never Kotlin's types.
 *
 * Event: `{"type": "sample", "nowMs": 1, "atMs": 1, "lat": 0.0, "lon": 0.0, "accuracyM": 10.0,
 * "speedMps": 1.2, "source": "GPS"}`; other types `start`, `stop`, `tick`, `activity` (`activity`, `sure` optional,
 * `confidence`), `demand` (`untilMs`), `connectivity` (`online`), `synced` (`count`, optional), `live` (`mode`: OFF, ON, SLOWED; `untilMs`, renewed by the app while it holds).
 *
 * Reply: `{"state": "<saved state>", "mode": "MOVING", "profile": "BALANCED", "intervalMs": 10000,
 * "freshness": "FRESH", "demandUntilMs": null, "wakeAtMs": 1, "liveMode": "OFF", "lastPoint": {...} | null,
 * "commands": [{"type": "profile", "profile": "BALANCED", "intervalMs": 10000}, {"type": "persist",
 * "reason": "MOVING", "point": {...}}, {"type": "sync", "urgency": "SOON"}, {"type": "freshness",
 * "status": "FRESH"}, {"type": "wake", "atMs": 1 | null}, {"type": "demand", "untilMs": 1 | null},
 * {"type": "discard", "reason": "TOO_OLD"}, {"type": "live", "moving": true, "point": {...},
 * "travel": "walking" (only when sure)}]}`.
 */
class JsonEngine {
    private val engine = TrackingEngine()

    // @Throws lets Swift catch a bad input as an error instead of the process ending.
    @Throws(Throwable::class)
    fun process(savedState: String?, eventJson: String): String {
        val r = engine.process(StateCodec.decode(savedState), event(Json.parseToJsonElement(eventJson).jsonObject))
        return reply(r).toString()
    }

    @Throws(Throwable::class)
    fun restore(savedState: String?, nowMs: Long): String = reply(engine.restore(StateCodec.decode(savedState), nowMs)).toString()

    /** [restore] when the person opened the app: a fresh spot after a gap is asked for whatever came before. */
    @Throws(Throwable::class)
    fun restoreOpened(savedState: String?, nowMs: Long): String = reply(engine.restore(StateCodec.decode(savedState), nowMs, opened = true)).toString()

    /** Where tracking stands, without an event: what the app's status call reads. */
    @Throws(Throwable::class)
    fun status(savedState: String?): String = reply(Result(StateCodec.decode(savedState), emptyList())).toString()

    private fun event(o: JsonObject): Event {
        val now = o.getValue("nowMs").jsonPrimitive.long
        return when (val type = o.getValue("type").jsonPrimitive.content) {
            "start" -> Event.Start(now)
            "stop" -> Event.Stop(now)
            "tick" -> Event.Tick(now)
            "resume" -> Event.Resume(now, (o["opened"] as? JsonPrimitive)?.content == "true")
            "sample" -> Event.Sample(
                now,
                Point(
                    atMs = o.getValue("atMs").jsonPrimitive.long,
                    lat = o.getValue("lat").jsonPrimitive.doubleOrNull!!,
                    lon = o.getValue("lon").jsonPrimitive.doubleOrNull!!,
                    accuracyM = o.getValue("accuracyM").jsonPrimitive.doubleOrNull!!,
                    speedMps = (o["speedMps"] as? JsonPrimitive)?.doubleOrNull,
                    source = o["source"]?.jsonPrimitive?.content?.let { Source.valueOf(it) } ?: Source.FUSED,
                ),
            )
            "activity" -> Event.ActivityChange(
                now,
                Activity.valueOf(o.getValue("activity").jsonPrimitive.content),
                o.getValue("confidence").jsonPrimitive.int,
                o["sure"]?.jsonPrimitive?.booleanOrNull,
            )
            "demand" -> Event.Demand(now, o.getValue("untilMs").jsonPrimitive.long)
            "connectivity" -> Event.Connectivity(now, o.getValue("online").jsonPrimitive.content == "true")
            "synced" -> Event.Synced(now, (o["count"] as? JsonPrimitive)?.intOrNull)
            "live" -> Event.Live(now, LiveMode.valueOf(o.getValue("mode").jsonPrimitive.content), o.getValue("untilMs").jsonPrimitive.long)
            else -> error("unknown event type $type")
        }
    }

    private fun point(p: Point): JsonObject = buildJsonObject {
        put("atMs", p.atMs)
        put("lat", p.lat)
        put("lon", p.lon)
        put("accuracyM", p.accuracyM)
        put("speedMps", p.speedMps)
        put("source", p.source.name)
    }

    private fun nullable(v: Long?): JsonElement = v?.let { JsonPrimitive(it) } ?: JsonNull

    private fun command(c: Command): JsonObject = buildJsonObject {
        when (c) {
            is Command.SetTrackingProfile -> { put("type", "profile"); put("profile", c.profile.name); put("intervalMs", c.intervalMs) }
            is Command.PersistLocation -> { put("type", "persist"); put("reason", c.reason.name); put("point", point(c.point)) }
            is Command.ScheduleSync -> { put("type", "sync"); put("urgency", c.urgency.name) }
            is Command.UpdateFreshnessStatus -> { put("type", "freshness"); put("status", c.status.name) }
            is Command.ScheduleWake -> { put("type", "wake"); put("atMs", nullable(c.atMs)) }
            is Command.ApplyDemandWindow -> { put("type", "demand"); put("untilMs", nullable(c.expiresAtMs)) }
            is Command.DiscardSample -> { put("type", "discard"); put("reason", c.reason.name) }
            is Command.SendLive -> {
                put("type", "live"); put("moving", c.moving); put("point", point(c.point))
                c.travel?.let { put("travel", it.name.lowercase()) }
            }
        }
    }

    private fun reply(r: Result): JsonObject = buildJsonObject {
        val s = r.state
        put("state", StateCodec.encode(s))
        put("mode", s.mode.name)
        put("profile", s.profile.name)
        put("intervalMs", s.intervalMs)
        put("freshness", s.freshness.name)
        put("demandUntilMs", nullable(s.demandUntilMs))
        put("wakeAtMs", nullable(s.wakeAtMs))
        put("liveMode", s.liveMode.name)
        put("lastPoint", s.lastAccepted?.let { point(it) } ?: JsonNull)
        put("commands", buildJsonArray { r.commands.forEach { add(command(it)) } })
    }
}
