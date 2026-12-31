package dev.moondreams.waybi.tracking

import kotlinx.serialization.Serializable

/**
 * Every threshold in one place. These are starting values to be tuned by the battery runs
 * (#1595), not settled numbers (doc v0.4 §16).
 */
@Serializable
data class TrackingConfig(
    /** A sample measured longer ago than this is ignored. */
    val maxSampleAgeMs: Long = 120_000,
    /** A sample less accurate than this is ignored. */
    val maxAccuracyM: Double = 100.0,
    /**
     * The first fix after a start or a long gap is kept even this rough (a network fix in a building, or with power
     * saving on), so the map shows roughly where the phone is now rather than a spot hours old. It is kept with its
     * accuracy, so the app can show it as rough, and the next fix within [maxAccuracyM] replaces it.
     */
    val roughAccuracyM: Double = 2_000.0,
    /** When the app opens, or tracking picks up again, after [staleAfterMs] with no fix: high accuracy this long. */
    val freshAfterGapMs: Long = 60_000,
    /**
     * The longest wait between those windows while no good fix comes (they double from [staleAfterMs]: 20, then 40 min).
     * It was 4 hours, so a night with no location (Dec 31: 2:45 to 6:36 AM on a OnePlus 12 at rest) tried only a few
     * times; at 40 min a still phone tries again within the hour.
     */
    val maxGapWindowWaitMs: Long = 40 * 60_000L,
    /**
     * A window after a gap that nobody opened the app for: this long in all, balanced power (Wi-Fi and cell, the
     * cheap way) first and high accuracy (GPS) only for the last [gapGpsMs] if no good fix has come by then. A good
     * fix ends it early. Opening the app keeps [freshAfterGapMs] of high accuracy straight away.
     */
    val gapWindowMs: Long = 120_000,
    val gapGpsMs: Long = 60_000,
    /** A jump implying a faster speed than this, beyond both samples' accuracy, is ignored. */
    val maxPlausibleSpeedMps: Double = 70.0,
    /** The jump check only compares against a fix this recent. */
    val jumpCheckWindowMs: Long = 600_000,
    /**
     * A fix kept earlier that is dated more than this after the current time means the phone's clock went back (#1841).
     * Fixes are dated from their age on the time-since-boot clock, so no fix, however late, is ever dated after now.
     */
    val clockBackSlackMs: Long = 60_000,
    /** How far from the anchor a sample must be to count as leaving it (grows with poor accuracy). */
    val leaveRadiusM: Double = 100.0,
    val maxLeaveRadiusM: Double = 300.0,
    /** Samples outside the radius needed to confirm a departure. */
    val confirmSamples: Int = 2,
    /** How long a departure may take to confirm before the phone settles back. */
    val confirmWindowMs: Long = 180_000,
    /** Below this, a reported speed does not count as moving. */
    val minMovingSpeedMps: Double = 0.8,
    val movingActivityConfidence: Int = 70,
    val stillActivityConfidence: Int = 80,
    /** The travel sign on a pin needs the sensor at least this sure (Android's DetectedActivity confidence)... */
    val travelConfidence: Int = 75,
    /** ...and saying the same thing without a break for this long. */
    val travelSureMs: Long = 30_000,
    /** A trip's travel sign is kept through a stop only while Live updates keep coming at least this often. */
    val travelKeepMs: Long = 120_000,
    /** Staying inside this circle for [stopDwellMs] ends a trip. */
    val stopRadiusM: Double = 60.0,
    val stopDwellMs: Long = 180_000,
    /** Dwell needed when the activity sensor also says the phone is still. */
    val stillActivityDwellMs: Long = 60_000,
    /** No sample at all while moving for this long also ends a trip, at the last spot. */
    val movingSilenceMs: Long = 600_000,
    val minPersistDistanceM: Double = 25.0,
    val maxPersistGapMs: Long = 60_000,
    /** While stationary, one point is kept this often so the last spot never looks abandoned. */
    val heartbeatMs: Long = 900_000,
    val staleAfterMs: Long = 1_200_000,
    /** Points waiting before an upload is asked for sooner than the batch window. */
    val batchSize: Int = 20,
    val stationaryIntervalMs: Long = 300_000,
    val confirmingIntervalMs: Long = 15_000,
    val walkingIntervalMs: Long = 20_000,
    val drivingIntervalMs: Long = 10_000,
    val drivingSpeedMps: Double = 7.0,
    val demandIntervalMs: Long = 5_000,
    /** Extra time after a viewer's wish ends before effort drops back. */
    val demandGraceMs: Long = 30_000,
    /** The most high-accuracy time one demand window can buy. */
    val demandMaxMs: Long = 300_000,
    /** After a window used its whole allowance, new wishes wait this long. */
    val demandCooldownMs: Long = 600_000,
    val demandPersistGapMs: Long = 15_000,
    val demandPersistDistanceM: Double = 5.0,
    /**
     * Live (owner, Dec 21; every second since Dec 23): measure every second while moving at any speed and send each fix.
     * 900 ms, not 1,000, so a fix that lands a little early is still sent rather than skipped until the next one.
     */
    val liveSampleIntervalMs: Long = 1_000,
    val liveMovingSendMs: Long = 900,
    val liveSendDistanceM: Double = 10.0,
    /** Live while still: no GPS, a low-power fix and a "still here" send every minute. */
    val liveStillIntervalMs: Long = 60_000,
    val liveStillSendMs: Long = 60_000,
    /**
     * Live while still with no new fix this long (indoors, or Android holding location back): ask for one fix a minute at
     * balanced power instead of low power, so circles don't watch a spot that only looks live.
     */
    val liveNoFixAfterMs: Long = 120_000,
    /** Live slowed by the battery or Battery Saver: the Live record keeps the On the map pace. */
    val liveSlowedSendMs: Long = 300_000,
)
