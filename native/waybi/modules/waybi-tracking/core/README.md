# Waybi tracking core

The rules that decide how hard Waybi's phone works for a location, shared by Android and iOS ([#1591](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1591), doc v0.4 §7). It is Kotlin Multiplatform: the Android side compiles these sources straight into the `waybi-tracking` module, and iOS gets an XCFramework (`WaybiTrackingCore`).

`TrackingEngine.process(state, event)` returns the next state and a list of commands. It never reads a clock, a sensor, storage or the network: every event carries the time, and the adapters in the `waybi-tracking` Expo module do what the commands say ([#1592](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1592) Android, [#1593](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1593) iOS).

- **States:** Stopped, Stationary, Confirming, Moving.
- **Events in:** start, stop, a location sample, an activity change (still, walking, cycling, driving), a wake, a viewer's demand window, connectivity, an upload finished.
- **Commands out:** set the tracking profile (off, passive, low power, balanced, high accuracy) and interval, keep a point, ask for an upload (batched, soon, now), update the phone's own freshness (no fix, fresh, stale), schedule the next wake, apply a demand window, and count an ignored sample.
- **Thresholds** are all in `TrackingConfig`, as starting values for the battery runs ([#1595](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1595)) to tune.
- **State is serializable** (`StateCodec`), so an adapter saves it after every event. After the process dies or the phone restarts, the adapter loads it and calls `restore(state, now)`, which says the profile, wake and demand window again and handles any time limit that passed meanwhile (`process` only reports changes).
- **A JSON door** (`JsonEngine`): an event and the saved state in as text, the next state and the commands out as text, for adapters that would otherwise handle Kotlin's generated types (iOS).
- **Time limits are checked on every event**, not only on the wake: a sample that lands on or after a deadline ends it first.

## Arriving and leaving places

`PlaceWatch.process(state, event)` ([#1605](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1605)) works the same way, with its own state (`PlacesCodec`) and a JSON door for iOS (`PlacesJson`).

- **Events in:** the places to watch with the phone's geofence limit, a fix, a geofence crossing (dated to its own fix), leaving the re-pick ring, a wake.
- **Commands out:** register these geofences (and a ring), record a visit, schedule a wake.
- **A fix** is in when its distance plus half its accuracy is inside the place, out when its distance less half its accuracy is 50 m past the edge, and says nothing in between or when less accurate than 100 m. The first fix only says where the phone is.
- **A crossing** starts with a fix or a geofence on the other side, and is cancelled by any newer evidence on the side the phone was on (drift, a drive past). There is no fixed wait (owner, Dec 25). Arriving counts at the first fix inside at walking pace or less when the phone was already on foot (walking for a minute, or never seen driving); straight from driving, the car has to stay stopped (no fix faster than walking pace) for a minute, or three minutes in a place 250 m or bigger, so a red light or a traffic jam inside the circle isn't an arrival. With no speed to go on (a geofence and one fix), the same stop wait runs from the first sign. Leaving counts once two fixes outside show the phone moving away, or the geofence's exit and a fix outside agree; two fixes outside that don't move away count after 2 minutes. A speed comes from the fix, or from two fixes 5 seconds to 2 minutes apart. One that nothing backs is dropped after 30 minutes. A visit is dated to when the crossing began and recorded once; evidence measured before what is already known is ignored, so a late exit can't undo a newer fix.
- **Geofences:** each is the place's size but at least 100 m (`WatchedPlace.fenceM`, `MIN_FENCE_M`); a smaller place (only from older app versions, down to 60 m; the smallest is now 150 m, 500 ft) arrives and leaves only by fixes against its own size, so a geofence firing next door records nothing. Every place when they fit; otherwise the nearest `limit − 1` by distance to their edge, and a ring around the phone no wider than the nearest left-out place's edge (at least 100 m, so in a dense cluster a left-out place can be closer than the ring; the phone picks again once it leaves the ring). A crossing already due when new evidence was measured counts before that evidence, so a phone asleep past its wake keeps the visit. Pausing drops crossings; a restore picks the fences from scratch. The tests are in `PlaceWatchTest.kt`.

## The rules in short

- A sample is ignored when it was measured over 2 minutes ago, is less accurate than 100 m (2 km for the first fix after a start or a long gap, see below), arrived out of order, or implies a jump faster than 70 m/s beyond both samples' accuracy (the jump check only looks back 10 minutes, and is skipped for the first fix after a start or a long gap, since the phone may have moved while nothing was heard). For the minute after a gap the first spot is provisional: a more accurate fix somewhere else replaces it, with no jump test, since that first fix can be a network guess from where the phone used to be.
- If the phone's clock goes back by more than a minute (#1841), the last fix kept is dated after now, which no fix can be, since a fix is dated by its age on the time-since-boot clock. The core then moves everything it remembers back by the same amount and keeps the new fix, so tracking and Live carry on at once instead of turning every fix away as out of order until the clock caught up. The uploads do the same for the latest spot: points dated after now don't count when deciding whether the spot may move.
- **Stationary** keeps the best fix as its anchor and one heartbeat point every 15 minutes. A sample outside the circle (100 m, more when accuracy is poor, at most 300 m) starts Confirming.
- **Confirming** needs two samples outside, the later one further out or reporting walking speed, or the activity sensor saying the phone is moving. A sample back inside settles back, unless the activity sensor still says moving: then the window stays open, since the phone often hands back an older fix when asked. Only a change to moving opens a window, not the same reading repeated. When the 3 minutes run out, samples that agree on one new spot (within 60 m) move the anchor there and keep the move, since a short walk can fall between low-power samples; otherwise it settles back. The samples that proved a departure become the trip's first points.
- **Moving** keeps a point every 25 m or every minute. Three minutes of samples inside a 60 m circle end the trip (one minute when the activity sensor is sure the phone is still), and the stop is kept with the time the phone got there (the first fix inside that circle). Points are keyed by their measured time, so a trip point kept again as the stop updates it. A gap in samples alone is not a stop; ten minutes of silence ends the trip at the last spot.
- **After a long gap** (no fix for 20 minutes, or 5 when the person opens the app) when the app opens or tracking picks up again (`restore`, the `resume` event): the old anchor is let go, since the phone may be far away by now, and 1 minute of high accuracy gets a fresh spot. That first fix is kept at once even if it is rough (up to 2 km, kept with its accuracy so the app can show it as rough), and the next fix within 100 m takes its place as a new start, never as a departure. Day history leaves rough points out. Dec 24: power saving ended tracking on a phone for 17 hours, and after the app opened it still took 3 minutes for a new spot, because the slow still-phone pace and the 100 m limit stayed in place.
- **A demand window** (someone is looking) raises the profile to high accuracy until the backend's end time plus 30 seconds. Windows less than 10 minutes apart share one 5-minute allowance, so leaving and coming back does not reset it; once it is used up, new windows wait 10 minutes. The backend sends the latest end across all viewers.

## Run the tests

Needs a JDK (17 or newer) and Gradle 8.14.

```bash
cd native/waybi/modules/waybi-tracking/core
gradle jvmTest          # every fixture, on the JVM
gradle allTests         # adds the iOS simulator tests, on a Mac
```

`Mobile checks` runs `gradle jvmTest` on every PR that touches `native/`. The behaviour fixtures are in [`fixtures/`](fixtures/README.md).
