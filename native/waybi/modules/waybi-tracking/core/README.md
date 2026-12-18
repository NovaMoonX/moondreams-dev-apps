# Waybi tracking core

The rules that decide how hard Waybi's phone works for a location, shared by Android and iOS ([#1591](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1591), doc v0.4 §7). It is Kotlin Multiplatform: a JVM build that the Android side links, and an XCFramework (`WaybiTrackingCore`) for iOS.

`TrackingEngine.process(state, event)` returns the next state and a list of commands. It never reads a clock, a sensor, storage or the network: every event carries the time, and the adapters in the `waybi-tracking` Expo module do what the commands say ([#1592](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1592) Android, [#1593](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1593) iOS).

- **States:** Stopped, Stationary, Confirming, Moving.
- **Events in:** start, stop, a location sample, an activity change (still, walking, cycling, driving), a wake, a viewer's demand window, connectivity, an upload finished.
- **Commands out:** set the tracking profile (off, passive, low power, balanced, high accuracy) and interval, keep a point, ask for an upload (batched, soon, now), update the phone's own freshness (no fix, fresh, stale), schedule the next wake, apply a demand window, and count an ignored sample.
- **Thresholds** are all in `TrackingConfig`, as starting values for the battery runs ([#1595](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1595)) to tune.
- **State is serializable**, so an adapter saves it and tracking carries on after the process dies or the phone restarts.

## The rules in short

- A sample is ignored when it was measured over 2 minutes ago, is less accurate than 100 m, arrived out of order, or implies a jump faster than 70 m/s beyond both samples' accuracy (the jump check only looks back 10 minutes).
- **Stationary** keeps the best fix as its anchor and one heartbeat point every 15 minutes. A sample outside the circle (100 m, more when accuracy is poor, at most 300 m) starts Confirming.
- **Confirming** needs two samples outside, the later one further out or reporting walking speed, or the activity sensor saying the phone is moving. A sample back inside, or 3 minutes without confirmation, settles back. The samples that proved the departure become the trip's first points.
- **Moving** keeps a point every 25 m or every minute. Three minutes of samples inside a 60 m circle end the trip (one minute when the activity sensor is sure the phone is still), and the stop is kept with the time the phone got there. A gap in samples alone is not a stop; ten minutes of silence ends the trip at the last spot.
- **A demand window** (someone is looking) raises the profile to high accuracy until the backend's end time plus 30 seconds, at most 5 minutes per window; a window that used its whole allowance makes new ones wait 10 minutes. The backend sends the latest end across all viewers.

## Run the tests

Needs a JDK (17 or newer) and Gradle 8.14.

```bash
cd native/waybi/modules/waybi-tracking/core
gradle jvmTest          # every fixture, on the JVM
gradle allTests         # adds the iOS simulator tests, on a Mac
```

`Mobile checks` runs `gradle jvmTest` on every PR that touches `native/`. The behaviour fixtures are in [`fixtures/`](fixtures/README.md).
