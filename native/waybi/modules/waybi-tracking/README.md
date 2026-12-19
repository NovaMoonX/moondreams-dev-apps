# waybi-tracking

Waybi's background tracking, as a local Expo module.

- `core/`: the shared rules, Kotlin Multiplatform ([README](core/README.md)).
- `android/`: the Android side ([#1592](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1592)). It compiles the core's sources in, runs them in a foreground service of type `location`, and carries out the core's commands:
  - **Profiles** map to the fused location provider: low power, balanced and high accuracy at the core's interval. A passive request always runs beside them and feeds in fixes other apps paid for, counted as `samples.passive`.
  - **The activity sensor** (when Physical activity is allowed) reports every minute; without it the core works from locations alone.
  - **Kept points** go to a SQLite table keyed by measured time (`PointStore`), the source of truth until an upload succeeds. Uploads come in [#1594](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1594); until then each ask is counted (`syncAsks.*`).
  - **Wakes** are inexact alarms allowed in Doze, so no exact-alarm permission is needed: every time limit is also checked on the next sample.
  - **State** is saved after every event. After the process dies the service is restarted by the system, after a phone restart or an app update `BootReceiver` brings it back, and opening the app also resumes it, each through the core's `restore`.
  - **Nothing calls JavaScript.** The app reads `getStatus()`, `getRecentPoints()` and the counters when it is open, so background JavaScript wakeups from tracking are zero by construction.
- `index.ts`: the app's API (`startTracking`, `stopTracking`, `getTrackingStatus`, `getRecentPoints`, `setTrackingDemand`, `clearTrackingData`). iOS comes in [#1593](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1593); until then `isTrackingAvailable` is false there.

## Permissions (Android)

Fine and coarse location, background location ("Allow all the time"), notifications (Android 13 and later, for the ongoing notification), physical activity (optional) and starting at boot. They're declared in `android/src/main/AndroidManifest.xml`; asking for them is the app's job (the location ask, [#1600](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1600)).
