# How Waybi's location algorithm works

The one plain-words account of how Waybi decides when the phone looks for a location, what it keeps and sends, how it notices arriving and leaving, and how a day becomes stops and trips: the rules, the decision points behind them, and every tuning since the start (owner, Dec 22: "ensure the repo is maintaining a doc for how our algorithm works, decision points, improvements over time, etc").

**Kept current in the same PR.** Any PR that changes tracking, detection, sending or Live updates this page in that PR (`lanes.md` "How the lanes work", `.claude/rules/waybi.md`; `scripts/native/checkWaybiAlgorithmDoc.sh` in `Mobile checks` fails a PR that touches those files and not this one). When an open PR below merges, its line loses the "open" mark in that PR's own last update, or in the merge's follow-up.

**Marks:** **merged** is on `main`; **#1234 (open)** is built in that PR and not on `main` yet; **decided** is the owner's choice with nothing built yet. Numbers are `TrackingConfig` defaults (`native/waybi/modules/waybi-tracking/core/src/commonMain/kotlin/dev/moondreams/waybi/tracking/TrackingConfig.kt`), starting values for the battery runs to tune.

## The shape of it

1. **The shared core decides; the phones obey.** `TrackingEngine.process(state, event)` in `modules/waybi-tracking/core/` (Kotlin Multiplatform, [decision record](../decisions/2026-12-18-waybi-tracking-core.md)) takes an event (a fix, the activity sensor, a wake, someone looking, the network) and returns commands (how hard to look, keep this point, upload, wake me at). It reads no clock, sensor or network itself, so the same rules run on Android and iOS and the JSON fixtures in `core/fixtures/` replay them exactly. The Android and iOS adapters carry the commands out and never decide when to track. **Merged** (#1609, #1611, #1617).
2. **Kept points** are the phone's history: stored on the phone first, uploaded in batches to `waybi/points/{uid}`, with the newest also written to `waybi/live/{uid}` (the spot circles see). **Merged** (#1613, #1622).
3. **Live** writes a separate, faster record, `waybi/stream/{uid}`, for people on the Live level. **#1690, #1693, #1686 (open).**
4. **Place watching** turns geofences and fixes into arrivals and departures (visits), which are sent once to `waybi/visits/{uid}` and turned into alerts on the server. **#1701, #1697, #1707, #1708 (open).**
5. **Day history** turns a day's kept points into stops, trips and stretches that aren't known, worked out on the server in the person's own time zone and kept 30 days. **#1691, #1698 (open)**; points removed at 30 days **merged** (#1689).

## When the phone takes a fix

### The four modes, and how hard each one looks (merged)

| Mode                       | What it means                                                                                 | Effort (profile) | A fix about every |
| -------------------------- | --------------------------------------------------------------------------------------------- | ---------------- | ----------------- |
| Stopped                    | Tracking is off                                                                               | Off              | never             |
| Stationary                 | At one spot (the anchor)                                                                      | Low power        | 5 min             |
| Confirming                 | A fix landed outside the spot; checking it's a real departure                                 | Balanced         | 15 s              |
| Moving, walking or cycling | On a trip                                                                                     | Balanced         | 20 s              |
| Moving, driving            | Driving activity at 70% confidence or more, or the last fix at 7 m/s (about 16 mph) or faster | Balanced         | 10 s              |
| Someone looking (any mode) | A viewer's demand window is open                                                              | High accuracy    | 5 s               |

- **Android** maps the profiles to the fused location provider's priorities. **iOS** keeps significant changes and visits on whenever tracking runs (so iOS relaunches the app after it was closed), adds standard updates at 100 m accuracy for balanced and best accuracy while someone looks; low power is significant changes and visits alone.
- **Passive fixes (Android):** a passive request always runs beside the profile (at most one fix every 30 s), so fixes other apps paid for (navigation, Life360) come in free (`samples.passive`). Waybi's own fixes also arrive there as copies; #1681 (open) holds each passive fix 1.5 s so the own copy counts first, instead of the copy being thrown away as out of order.
- **The activity sensor** (Android's activity recognition, iOS Core Motion), when Physical activity is allowed, reports about every minute. Without it the core works from locations alone.
- **Wakes:** Android uses inexact alarms allowed in Doze (no exact-alarm permission); iOS uses a timer that only fires while the app is running. Because wakes can be late, every time limit is also checked on the next fix.

### Which fixes are ignored (merged)

A fix measured more than 2 minutes ago, less accurate than 100 m, older than the last one accepted, or implying a jump faster than 70 m/s (about 157 mph) beyond both fixes' accuracy (compared only with a fix from the last 10 minutes). Each is counted (`discarded.*`). #1681 (open) times every Android fix by its age on the phone's elapsed-time clock, never the fix's own timestamp, so GPS and network time can't put two fixes out of order, and caps a fix handed over after a profile change at a minute old.

### Leaving a spot (merged)

- **Stationary** keeps the most accurate fix as its anchor. A fix outside the leave circle starts **Confirming**. The circle is 100 m, larger when the fix is poor, at most 300 m.
- **Confirming** turns into a trip on two fixes outside the circle where the later one is further out or reports walking speed (0.8 m/s or more), or as soon as the activity sensor says walking, cycling or driving with 70% confidence or more. A fix back inside settles back to Stationary.
- **If 3 minutes pass** without that proof, fixes that agree on one new spot (within 60 m) move the anchor there and keep the move, since a short walk can fall between low-power fixes; otherwise the phone settles back.
- The fixes that proved the departure become the trip's first points.

### Ending a trip (merged)

- **Three minutes inside one 60 m circle** end the trip; **one minute** when the activity sensor says still with 80% confidence or more.
- The stop is dated to when the phone got there (the first fix inside that circle), not when it noticed. Points are keyed by their measured time, so a trip point kept again as the stop updates it rather than adding one.
- A gap in fixes alone is not a stop. **Ten minutes with no fix at all** while moving ends the trip at the last spot.
- Field check (Dec 21 drive home): stop noticed about 3 minutes after parking and dated to the parking time, as designed ([tracking-results.md](tracking-results.md) "Arrivals and departures").

### Which points are kept (merged)

| Reason    | When                                                                                |
| --------- | ----------------------------------------------------------------------------------- |
| Start     | The first good fix after tracking starts                                            |
| Heartbeat | One point every 15 minutes while stationary, so the last spot never looks abandoned |
| Moving    | Every 25 m or every minute on a trip, whichever comes first                         |
| Stop      | The arrival point, dated back to when the phone got there                           |
| Demand    | While someone looks: every 5 m or every 15 s                                        |

**Freshness** on the phone's own status: fresh after a good fix, stale 20 minutes after the last one, no fix before the first.

### Someone looking: the demand window (merged)

When a viewer looks (today **Look 5 min** on the test screen; later the map), the backend sends the latest end time across all viewers. The phone goes to high accuracy until that time plus 30 seconds. Windows less than 10 minutes apart share one 5-minute allowance, so leaving and coming back doesn't buy more; once it is used up, new windows wait 10 minutes. Fresher spots while someone looks are #1603, after the battery test.

### Restarts (merged)

The core's state is saved after every event. After the app is killed, the phone restarts or the app updates, the adapter loads it and calls `restore`, which says the profile, wake and demand window again and handles any time limit that passed meanwhile. Android's `BootReceiver` brings tracking back after a restart or update; opening the app resumes it too. On Android 12 and later the system may refuse to restart the tracking service; #1681 (open) then keeps tracking going through a pending-intent location request at Android's background rate and retries the service at most every 15 minutes (`fallback.*`, `serviceDownMs`).

## Live (#1690, #1693, #1686, open)

For people on the **Live** level, or a running **Go Live** or one-to-one share. History keeps following the rules above unchanged; Live is a second, faster stream.

- **When Live runs** (`readLiveState`, `native/waybi/src/live/`, #1686): while any circle is on Live with no break, a Go Live is running with a circle that isn't on Nothing or a break, or a one-to-one share is running. `nextLiveChangeAtMs` says when to look again (the next break, Go Live or share that ends).
- **The app renews Live with an end time** (the core's `live` event: on, slowed or off, until a time). The core turns Live off by itself when that time passes, and on Stop, so a share that ended while the app was closed, or a restart, never leaves Live running (#1690). The app's hookup that renews it comes after #1686 and #1672.
- **On, while moving at any speed:** high accuracy, a fix every second, and a Live write every 2 seconds, or sooner after 10 m. "Moving" means a confirmed trip or a reported speed, never the activity guess alone, so a runner gets the same pace as a driver. A drifted fix while sitting still is never sent and buys no extra GPS.
- **On, while still:** a low-power fix and a "still here" write every minute (on a wake if no new fix came). A still fix that reports walking speed makes the phone look every 15 seconds, so walking out of a café reaches the Live pace quickly.
- **Slowed:** at 20% battery or lower, or in Battery Saver (Low Power Mode on iPhone), Live drops to the usual effort with a Live write every 5 minutes, the reason beside it, so nobody watching is cut off. It comes back above 25%, so a phone sitting at 20% doesn't flip every minute. People see it labelled **slowed**, with a tap that explains what it means (owner, Dec 22). Turning Live on or slowing it sends the last spot at once.
- **Writes** (#1693): `LiveUploader` on each phone writes straight to `waybi/stream/{uid}`, outside the batched upload: one write in flight, only the newest point waiting behind it, so a weak signal never builds a queue of old spots; `updatedAt` is the server's time. Live off removes the record.

## Uploads and batching (merged)

The core asks for an upload with an urgency; the adapter runs one upload at a time.

| What happened                                                                                             | Urgency | Goes within |
| --------------------------------------------------------------------------------------------------------- | ------- | ----------- |
| The first point waiting                                                                                   | Batched | 5 min       |
| 20 points waiting, a stop kept, tracking stopped, the network came back, or a restore with points waiting | Soon    | 30 s        |
| Tracking started, or someone is looking                                                                   | Now     | at once     |

- **Android:** `SyncWorker`, a WorkManager job; a more urgent ask moves a waiting upload earlier, an ask while one runs waits for it, failures back off exponentially and need a network. **iOS:** `Uploader`, its own timers (30 s doubling to an hour) and a network monitor; while still, iOS suspends the app between location events, so uploads go at once in the background time each event gives (a write gets 25 s).
- **Each batch** is up to 500 points in one multi-path update: `waybi/points/{uid}/{measured time}` per point (a retried batch overwrites, never duplicates) and the newest as `waybi/live/{uid}` with mode and freshness, only when newer than anything sent before. Points are marked uploaded only after the database accepts; a rules refusal is counted and not retried.
- **On the phone** points are kept in SQLite keyed by measured time, at most 20,000 (oldest dropped first), uploaded ones removed after a week. Each point belongs to the account signed in when it was kept; signing out stops tracking and drops the phone's points.
- #1681 (open): a stop dated back to a spot that was never kept now counts as waiting for upload, so a network drop right then can't leave it unsent (fixture `24-park-and-walk-in`).

## Arriving at and leaving places (#1701, #1697, open)

- **Which places** (`placesToWatch`, `native/waybi/src/places/watchList.ts`, #1697): your own places, each reported to the circles that hear you there (Live or On the map, no break, **People can hear when I'm here** on); your own places no circle hears, for your own day; and other people's places in circles that hear you. A place shows once however many circles hold it.
- **Per platform** (#1701): Android registers every place as a geofence (up to 100). iPhone allows 20, so it registers the nearest 19 plus a ring around you, and picks again when you leave the ring. Both register with no initial trigger.
- **A geofence alone never counts.** A crossing needs a fix to back it (two fixes, or a fix and the geofence; a fix counts only when it's better than 100 m, and an exit needs it 50 m past the edge) and has to last 2 minutes coming in or 3 going out. A fix on the side you were already on cancels it, which covers drift at the edge and driving past. Every tracking fix is passed to the place watch as evidence, and a crossing asks for one fresh fix.
- **Dating:** a visit is dated to when the crossing began. A late exit is dated to the fix behind it, and ignored if a newer fix shows you were still there. A repeated geofence records nothing. Being inside a place when watching starts isn't an arrival.
- **Timing** (`PlaceWatch` constants, 22 cases in `PlaceWatchTest.kt`): evidence is refreshed every 60 s; a fresh fix is asked for after 25 m of movement or 5 minutes; a crossing with no fix behind it is dropped after 30 minutes; the smallest ring is 100 m.
- **When the geofences go up:** at tracking start, at resume, after a phone restart and when the app opens. Stopping tracking takes them down and drops any crossing under way.
- The rules are `PlaceWatch` in the core, beside the tracking engine with its own saved state; visits are kept on the phone with the signed-in account (newest 200). Regions are up only while tracking runs.

## Visits and alerts (#1707, #1708, open)

- **Sending** (#1707): each visit goes once, as its own write, to `waybi/visits/{uid}/{atMs}-{a|l}-{pid}` (kind, time, place, the circles that could hear it as a hint, the phone's clock as it sends, the server's time). The rules take a visit once, so a refusal counts as sent.
- **When a visit is sent** (#1707, Dec 22, from the owner's question on late alerts): right when it's recorded, and the moment the connection comes back. On Android an expedited WorkManager job that needs a connection does it, even after the app's process has ended, retrying with backoff from 30 s; on iPhone a network path monitor. It's also tried when Waybi opens, after a phone restart or app update (Android's boot receiver), on iPhone when Firebase finishes starting in a region wake, and with each fix (once a minute at most). Before this, a visit waited for the next fix, which can be 16 minutes or more when the person is still.
- **A visit can still be late** when the phone is off or its battery is dead, the app was force-stopped (Android) or swiped away (iPhone, where region wakes may still relaunch it), or a battery saver holds background jobs. The emulator flow `.maestro/ci/visits-offline.yaml` records an arrival in airplane mode and expects it on the server within a minute of coming back online.
- **Who hears** (#1708), checked when the alert is sent, for every circle the person is in: the place is still the circle's, the person still shares at least **Arrive & leave**, no break covered the visit or is running now, the place isn't quiet, and the viewer turned on that alert for that person and place. Each viewer reads the place by their own circle's name for it.
- **How late a visit is** comes from the phone's own send time plus the time since the server wrote it, so a phone clock that's off either way doesn't matter.
- **The late-alert rule (decided Dec 22):** a visit under 30 minutes late alerts as it is ("Kai arrived at Home"); from 30 minutes to 3 hours late it alerts with the time it happened; older than 3 hours, or superseded by a newer visit at the same place, it sends nothing. #1708 today has only the 30-minute cutoff (`LATE_AFTER_MS`); the time line and the 3-hour and superseded cases are still to build there. Which cases make a visit late at all is the owner's open question (Dec 22), with the live lane.
- Messages expire after 30 minutes and collapse per person and place.

## The Live label on the map (#1677, open)

The **Live** label is only for people sharing Live with you; everyone else shows how old their spot is (owner, Dec 21). It means updates are still arriving: under 15 seconds old while they're moving, under 90 seconds while they're still (agreed Dec 22). A still Live sharer reads "Still here, checked 40 s ago".

## Day history (#1691, #1698, open; 30-day removal merged)

- **The day rule** (`readDay`, `native/waybi/src/history/`, #1691) reads points the way the core keeps them: a trip ends at the arrival (moving points inside the 60 m stop circle just after belong to the stop); a stop under 3 minutes between two trips (a red light) joins them; a stop with no trip before it (a short walk noticed late), or tracking starting somewhere else, starts a new stop; a 10-minute shop visit is its own stop.
- **Never guessed:** more than 30 minutes with no points is "not known", never "still at home". **Here now** only while points are recent; a trip is ongoing only while points keep coming. A day opens where midnight found the person, from the point just before midnight if it's recent.
- **Trip summaries:** minutes, miles, and walked or drove from the average speed, so a walk never reads "Drove". Distances follow the units rule (miles, km in settings, smaller units when close; never a bare "m").
- **On the server** (#1698): after every upload, the day is worked out in the person's own time zone (written by the app at sign-in and when Waybi comes back to the front in another zone) and kept at `waybi/history/{uid}/days/{YYYY-MM-DD}`; a new zone works every kept day out again. Days older than 30 are removed. The server's copy of the rule is checked against the app's (`check:waybi-history`).
- **Who sees a day (decided Dec 22):** everyone in your circles except those you share Nothing with, with breaks respected, and a switch to turn day history off for a person or a circle. Not built yet: #1698 lets only the owner read for now.
- **Kept points are removed 30 days old** (`pruneWaybiPoints`, daily at 04:50 UTC, within a day of turning 30), **merged** (#1689). Visits join the same cleanup (live lane, after #1707).

## Known limits

- **Battery savers:** OnePlus Smart mode and other makers' savers can stop Waybi in the background. The runs use the default setting on purpose, since that is what people will have; a run showing Waybi stopped (notification gone, `errors.*` or `resumes.*` climbing) is repeated with background activity allowed.
- **Force-stop (Android):** Android cancels a force-stopped app's alarms, location requests and geofences, and may hold back its broadcasts until it's opened again; tracking resumes on the next open.
- **The service refused (Android 12+):** after the system ends the app, Android may refuse to restart a foreground service. Today tracking is silent until the next open, restart or update; #1681 (open) adds the background-rate fallback.
- **Doze (Android):** wakes are inexact, so a time limit can run late; each is also checked on the next fix. Whether Live's one-minute "still here" survives Doze is unchecked (#1693 needs a phone).
- **iPhone suspension:** while still, iOS suspends the app until the next location event (significant change or visit), so timers don't fire and every limit is checked on that event; visits from iOS arrive late and coarse, so each is followed by a fresh fix. iPhone runs wait for an iPhone (simulator only so far).
- **Geofence limits:** 100 on Android, 20 on iPhone (19 places plus the ring).
- **No JavaScript in the background:** tracking never wakes the app's JavaScript; the app reads the counters only while it's open.

## Decision points

Each links its entry in [decisions.md](decisions.md); the reasons and alternatives for the big one are in the [tracking core record](../decisions/2026-12-18-waybi-tracking-core.md).

| Decision                                                                             | What it settles                                                                                                                                             | Entry                                         |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| One shared core in Kotlin Multiplatform, falling back to two native cores if painful | Rules written once, fixtures in JSON                                                                                                                        | [Dec 18](decisions.md#dec-18)                 |
| 30 days of history                                                                   | Point removal (#1689) and day history's window                                                                                                              | [Dec 18](decisions.md#dec-18)                 |
| Life360 on for the 24-hour baseline, then off for a day                              | How the battery comparison runs; tracking PRs wait until Dec 23, about 10:40 AM ET (moved from 9:30 AM, since Life360 was restricted at 10:37 AM on Dec 22) | [Dec 21](decisions.md#dec-21)                 |
| Live's pace: every 2 s while moving, slowed at 20% battery or Battery Saver          | The Live rules in #1690 and #1686                                                                                                                           | [Dec 21](decisions.md#dec-21)                 |
| Live's "slowed" label, explained on a tap                                            | What viewers and sharers read                                                                                                                               | [Dec 22](decisions.md#dec-22)                 |
| The Live label window: under 15 s moving, under 90 s still                           | When the map says **Live** (#1677)                                                                                                                          | [Dec 22](decisions.md#dec-22)                 |
| The late-alert rule                                                                  | Which late visits alert, and how (#1708)                                                                                                                    | [Dec 22](decisions.md#dec-22)                 |
| Who sees a day's history                                                             | The reader rule and filter after #1698                                                                                                                      | [Dec 22](decisions.md#dec-22)                 |
| Units: miles, km in settings, smaller units when close                               | Trip and distance labels                                                                                                                                    | [Dec 22](decisions.md#dec-22)                 |
| Coming back from slowed above 25%                                                    | The margin in #1686; proposed by the live lane, not yet confirmed by the owner                                                                              | [Open questions](decisions.md#open-questions) |
| Which cases make a visit late                                                        | What the late-alert rule has to account for                                                                                                                 | [Open questions](decisions.md#open-questions) |

## Changes over time

Newest first. Each tuning says what changed, why, and the numbers behind it. A battery or field run that changes a threshold adds its line here and its row in [tracking-results.md](tracking-results.md).

### Dec 22

- **Kept points removed at 30 days** (#1689, merged 7:43 AM): before, every uploaded point was kept forever; the MVP says 30 days.
- **Decided:** the late-alert rule (under 30 min as is; 30 min to 3 h with the time; older or superseded none), who sees day history, the Live label window, "slowed", units. Not built yet; see the sections above.
- **Visits go the moment the connection returns** (#1707, open), instead of with the next fix, which can be 16 minutes or more when the person is still.
- **Life360-off day under way** (Dec 22, about 10:40 AM to Dec 23, about 10:40 AM ET): Waybi alone on the OnePlus 12 for 24 hours, against Dec 21's baseline with Life360 on. The start moved from 9:30 AM because Life360's background use was restricted at 10:37 AM, so the end moved with it. **In progress.** At 11:01 AM the phone's battery page read Life360 3.53% (84 mAh in the foreground, 12 mAh in the background) and Waybi 0.45% (10 mAh foreground, 2 mAh background). Waybi's foreground figure fell from 83 mAh the evening before to 10 mAh, most likely because the phone's battery stats reset after the overnight charge; that's a guess until the end-of-day screenshots. To keep the two days comparable, no tracking change merges before it ends: #1681, #1672, #1690, #1693, then #1701 and #1707, in that order.
- **Open PRs from the Dec 21 field runs and the Live and history work:** #1681 field fixes, #1672 the test screen's own battery log, trips and run log (the phone's battery page didn't refresh for 20 minutes on Dec 21), #1690 and #1693 Live, #1686 when Live runs, #1701 and #1697 arrival detection, #1707 visit sending, #1708 alerts, #1691 and #1698 day history.

### Dec 21

- **Walk and drive** (OnePlus 12, Smart mode, 10:42 to 11:02 PM, Life360 on): Waybi used **0.13 mAh an hour in the background** (2 mAh over 16 h) against **Life360's 0.81 mAh an hour** (15 mAh over 18.5 h). 115 own fixes and 36 passive in the 20 minutes; 57 moving points and one stop at home, noticed about 3 minutes after parking and dated to the parking time. The drive ran on balanced effort as designed (no one was looking); fixes came every 5 s, likely because Life360 had GPS on. What it showed, all fixed in #1681 (open): a stop dated back to an unkept spot wasn't counted as waiting for upload (fixture `24-park-and-walk-in`); 179 to 199 out-of-order discards were Waybi's own fixes reaching the passive listener first; Android refused the tracking service once and tracking went silent until the app opened.
- **First overnight run** (first install, 5.5 h still): under 1 mAh in the background against Life360's 12 mAh over 21 h; 20 points kept, 19 of them heartbeats about every 16 minutes, all uploaded; 49 out-of-order discards were passive copies of Waybi's own fixes. The start race (the core picking a profile before the service was up) was counted as an error; since #1644 (merged) it's `profile.beforeService`.
- **Life360 stays on for the 24-hour baseline**, then its location is off for a day (owner).

### Dec 20

- **The phones carry the core out** (all merged): Android background tracking with the app closed (#1611), batched uploads to `waybi/points` and `waybi/live` (#1613), the Tracking test screen and battery run plan (#1616), iOS tracking in the simulator (#1617) and iOS uploads and the account (#1622).

### Dec 18

- **The tracking core** (#1609, merged) with the Stationary, Confirming and Moving rules and every threshold in this page's tables as starting values, 23 fixtures. Kotlin Multiplatform chosen over two native cores (#1591): about 600 lines, a clean build and all tests in seconds on the JVM.
