# waybi-tracking

Waybi's background tracking, as a local Expo module.

- `core/`: the shared rules, Kotlin Multiplatform ([README](core/README.md)).
- `android/`: the Android side ([#1592](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1592)). It compiles the core's sources in, runs them in a foreground service of type `location`, and carries out the core's commands:
  - **Profiles** map to the fused location provider: low power, balanced and high accuracy at the core's interval. A passive request always runs beside them (at most one fix every 30 seconds) and feeds in fixes other apps paid for, counted as `samples.passive`; copies of the app's own fixes are skipped and counted as `samples.passiveOwn`.
  - **The activity sensor** (when Physical activity is allowed) reports every minute; without it the core works from locations alone, and permission given later is picked up on the next profile change. Stopping always removes its updates, since they outlive the service.
  - **Kept points** go to a SQLite table keyed by measured time (`PointStore`), the source of truth until an upload succeeds. It holds at most 20,000 points, dropping the oldest first (uploaded or not), and uploaded points go after a week. Uploads mark points as they go.
  - **Uploads** ([#1594](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1594)): `SyncWorker` turns the core's asks into one pending WorkManager job (now; soon, 30 s; batched, 5 min; a more urgent ask moves it earlier), which waits for a network, retries with exponential backoff and survives the process dying. Each batch of up to 500 points is one multi-path update: `waybi/points/{uid}/{measured time}` for each point, so a retried batch overwrites instead of duplicating, and the newest as `waybi/live/{uid}` with the phone's mode and freshness. Points are marked uploaded only after the database accepts the batch. Nobody signed in means the points wait (`sync.signedOut`). Counted: `syncAsks.*`, `sync.batches`, `sync.points`, `sync.failed`.
  - **Wakes** are inexact alarms allowed in Doze, so no exact-alarm permission is needed: every time limit is also checked on the next sample.
  - **State** is saved after every event. After a phone restart or an app update `BootReceiver` brings tracking back, and opening the app resumes it too, each through the core's `restore`. After the process is killed the service asks Android to restart it, but Android 12 and later may refuse; then it waits for the next app open, restart or update, and the gap shows in the counters (`errors.serviceMissing`, `errors.serviceStart`, `resumes.*`).
  - **Starting never crashes**: without location permission (and background location, for a resume) the service isn't started and `errors.permission` is counted. Counters are kept in memory and written to their own file at most every 30 seconds.
  - **Nothing calls JavaScript.** The app reads `getStatus()`, `getRecentPoints()` and the counters when it is open, so background JavaScript wakeups from tracking are zero by construction.
- `index.ts`: the app's API (`startTracking`, `stopTracking`, `getTrackingStatus`, `getRecentPoints`, `setTrackingDemand`, `clearTrackingData`). iOS comes in [#1593](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1593); until then `isTrackingAvailable` is false there.

## Permissions (Android)

Fine and coarse location, background location ("Allow all the time"), notifications (Android 13 and later, for the ongoing notification), physical activity (optional) and starting at boot. They're declared in `android/src/main/AndroidManifest.xml`; asking for them is the app's job (the location ask, [#1600](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1600)).
