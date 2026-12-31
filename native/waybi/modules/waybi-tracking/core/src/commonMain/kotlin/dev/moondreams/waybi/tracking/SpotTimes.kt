package dev.moondreams.waybi.tracking

/**
 * When this phone kept its spots, thinned for "did sharing stop?" (src/sharingGap/gapModel.ts): a drive keeps one every
 * second, and only long holes matter. At most one time for each [thinMs], but always both ends of every longer hole and the
 * very last one, so no hole is missed or made up. Times come in oldest first.
 */
class SpotTimes(private val thinMs: Long) {
    private val kept = mutableListOf<Long>()
    private var last: Long? = null

    fun add(atMs: Long) {
        val before = last
        last = atMs
        if (before != null && atMs - before >= thinMs) {
            if (kept.last() != before) kept += before
            kept += atMs
        } else if (kept.isEmpty() || atMs - kept.last() >= thinMs) {
            kept += atMs
        }
    }

    fun done(): List<Long> {
        val end = last
        return if (end == null || kept.last() == end) kept.toList() else kept + end
    }
}
