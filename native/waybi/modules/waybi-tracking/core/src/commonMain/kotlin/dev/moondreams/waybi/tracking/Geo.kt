package dev.moondreams.waybi.tracking

import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

private const val EARTH_RADIUS_M = 6_371_008.8

private fun Double.rad() = this * kotlin.math.PI / 180.0

/** Great-circle distance in metres. */
fun distanceM(a: Point, b: Point): Double {
    val dLat = (b.lat - a.lat).rad()
    val dLon = (b.lon - a.lon).rad()
    val h = sin(dLat / 2).pow(2) + cos(a.lat.rad()) * cos(b.lat.rad()) * sin(dLon / 2).pow(2)
    return 2 * EARTH_RADIUS_M * asin(sqrt(h.coerceIn(0.0, 1.0)))
}
