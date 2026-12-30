package dev.moondreams.waybi.tracking.android

import com.google.firebase.database.ServerValue
import org.json.JSONObject

/**
 * One visit as `waybi/visits/{uid}/{visitId}` keeps it, for the alerts (#1606), agreed with the Live lane on Dec 22:
 * the id is `{atMs}-{a|l}-{pid}` (13-digit time first, so ids sort by time), the record is `kind` (`arrived` or `left`),
 * `atMs`, `pid`, `cids` (the circles that could hear about it when the phone recorded it, a hint the alert checks
 * again), `sentAtMs` (the phone's clock as it sends, so the server can tell how far it is off) and `recordedAt`
 * (the server's time). No coordinates: the place is found by its id.
 */
internal data class VisitUpload(val id: String, val path: String, val record: Map<String, Any>) {
    companion object {
        private val PID = Regex("^[A-Za-z0-9_-]{8,64}$")

        /** Null for a visit the rules would refuse whatever happens (a place id that isn't one). */
        fun of(uid: String, visit: JSONObject): VisitUpload? {
            val atMs = visit.optLong("atMs")
            val pid = visit.optString("placeId").substringAfterLast('/')
            if (atMs !in 1_000_000_000_000L..9_999_999_999_999L || !PID.matches(pid)) return null
            val arrived = visit.optString("kind") == "ARRIVE"
            val id = "$atMs-${if (arrived) "a" else "l"}-$pid"
            val reportTo = visit.optJSONArray("reportTo")
            val cids = (0 until (reportTo?.length() ?: 0)).map { reportTo!!.getString(it) }.associateWith { true }
            val record = buildMap<String, Any> {
                put("kind", if (arrived) "arrived" else "left")
                put("atMs", atMs)
                put("pid", pid)
                if (cids.isNotEmpty()) put("cids", cids)
                // The phone's clock as it sends: beside the server's recordedAt, it shows how far this phone's clock is off.
                put("sentAtMs", System.currentTimeMillis())
                put("recordedAt", ServerValue.TIMESTAMP)
            }
            return VisitUpload(id, "waybi/visits/$uid/$id", record)
        }
    }
}
