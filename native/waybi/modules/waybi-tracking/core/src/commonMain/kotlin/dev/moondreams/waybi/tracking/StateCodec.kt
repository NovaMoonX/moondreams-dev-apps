package dev.moondreams.waybi.tracking

import kotlinx.serialization.json.Json

/** How adapters save the core's state between events and across restarts. */
object StateCodec {
    private val json = Json { ignoreUnknownKeys = true }

    fun encode(state: State): String = json.encodeToString(State.serializer(), state)

    /** A saved state from an older build that no longer reads starts tracking fresh rather than crashing. */
    fun decode(text: String?): State = text?.let { runCatching { json.decodeFromString(State.serializer(), it) }.getOrNull() } ?: State()
}
