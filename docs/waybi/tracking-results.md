# Waybi tracking: battery and freshness runs

The tracking prototype's real-phone results ([#1595](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1595), doc v0.4 §14 and §15), compared with Life360 on the same phone on the same day. The phones are the owner's OnePlus 12 and her partner's Galaxy Fold 8, both Android; iPhone results wait for an iPhone.

## How to run one

1. Install Waybi from Play's internal testing link (or build it from the Mac: `cd native/waybi && npm ci && npx expo run:android --device`). Leave both Waybi and Life360 on the phone's default battery setting (Smart mode on a OnePlus): that is what people will have. If a run shows Waybi being stopped (its tracking notification gone, `errors.*` or `resumes.*` climbing), set both to allow background activity and repeat that scenario.
2. Sign in, open **Tracking test** from Home, tap **Clear the test data**, then **Start tracking**. Allow location "all the time", notifications and physical activity.
3. Note the battery level, the time and whether Life360 is running.
4. Do the scenario below, then open **Tracking test** again and copy the counters. Settings > Battery > App battery usage gives each app's share.
5. Add a row to the tables here (or tell Claude the numbers and it fills them in).

## Scenarios

| Scenario                | What to do                                                 |
| ----------------------- | ---------------------------------------------------------- |
| Still, 8 hours          | Phone on a table at home overnight, screen off             |
| Commute                 | A 30 to 60 minute drive, no navigation app                 |
| Commute with navigation | The same drive with Google Maps navigating (passive fixes) |
| Walk                    | A 20 to 40 minute walk                                     |
| Someone looking         | Still at home; tap **Look 5 min** three times over an hour |
| Poor network            | Airplane mode for 30 minutes while moving, then back on    |
| Killed and restarted    | Swipe Waybi away while tracking; then restart the phone    |

## What the counters mean

- `samples.requested` and `samples.passive`: fixes from Waybi's own requests, and free ones other apps paid for. `samples.passiveOwn` are copies of Waybi's own fixes, not free; a passive fix waits 1.5 s so Waybi's own copy of it always counts first. `samples.repeated` is a fix Waybi's own request handed over twice, and `samples.passiveLate` a free fix that a newer one overtook while it waited. `samples.fallback`: fixes that came while the tracking service was gone (below).
- Every fix is timed on the phone's own clock (its age on the elapsed-time clock), never the fix's own time, so GPS time and network time can't put two fixes out of order.
- `discarded.*`: fixes the rules ignored (too old, too inaccurate, out of order, an impossible jump).
- `kept.*`: points kept, by reason (start, heartbeat, moving, stop, demand).
- `profileMs.*`: minutes spent at each effort level. High accuracy should be short and only while someone looks.
- `syncAsks.*`, `sync.batches`, `sync.points`, `sync.failed`, `sync.refused`, `sync.timedOut`, `sync.signedOut`: uploads (on iOS also `sync.notReady`, an upload asked before the app set Firebase up at launch; `sync.suspended`, an upload iOS paused the app during; and `sync.invalid`, points the database would refuse, set aside).
- `wakes`, `activity.updates`, `resumes.*`: how often the phone was woken.
- `errors.*`: anything that went wrong, such as a missing permission or Android refusing to restart the service. `errors.foregroundStart` is Android refusing to let the tracking service run; `foregroundStart.refused.*` says why (the exception's name, and `afterSystemRestart` when Android itself restarted the service after ending the app). `errors.serviceMissing` is the rules changing effort while the service was gone.
- `fallback.started`, `fallback.retries`, `serviceDownMs`: when the service is gone, tracking carries on at the rate Android allows an app in the background (a few fixes an hour) and tries the service again at most every 15 minutes; `serviceDownMs` is how long it was gone, counted once it is back.
- JavaScript wakeups from tracking are zero by design: the app reads these counters only while it's open.

## Results

| Date       | Phone      | Scenario                                                   | Battery mode | Hours                   | Waybi battery                                                                                                                                                                      | Life360 battery                                                                 | Fixes (own / passive)                                | Kept                                                 | High accuracy minutes                                | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------- | ---------- | ---------------------------------------------------------- | ------------ | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-21 | OnePlus 12 | Still, overnight (first install)                           | Smart mode   | 5.5                     | Under 1 mAh in the background (Android's 24-hour screen, 5 h 31 min in the background; 72 mAh more in 30 min with the Tracking test screen open)                                   | 12 mAh background over 21 h                                                     | 78 / 60 (29 of them copies of Waybi's own)           | 20 (19 heartbeats, about every 16 min; all uploaded) | 0                                                    | 49 out-of-order discards were passive copies of fixes already seen. One `errors.serviceMissing` was the start race, now counted as `profile.beforeService`. Too short to judge: the owner is running 72 hours or more with errands.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-12-21 | OnePlus 12 | Walk and drive (2 min walk, 6 min drive each way, Walmart) | Smart mode   | 0.3 (10:42 to 11:02 PM) | 2 mAh background over 16 h (0.13 mAh an hour); 83 mAh foreground over 33 min on screen, 3 mAh of it added with 31 s on screen, so the trip's service time is counted as foreground | 15 mAh background over 18.5 h (0.81 mAh an hour); 94 mAh foreground over 51 min | 115 / 36 in the 20 minutes (5 copies of Waybi's own) | 57 moving, 1 stop (home)                             | 0 (the 11.5 minutes are earlier **Look 5 min** taps) | The drive ran on balanced effort, as the rules say for anyone not looked at; fixes came every 5 s, likely because Life360 had GPS on. After parking, a point every minute while walking in (the minute rule) until 3 minutes in one spot ended the trip, dated to the parking time; that stop was not counted as waiting for upload (fixed, fixture 24). 20 out-of-order discards were copies of Waybi's own fixes reaching the passive listener first (fixed). One refused service start and one missing-service change: tracking went quiet until the next app open (now carries on in the background). The battery page did not refresh between 10:41 and 11:02. |

## Arrivals and departures

For [#1605](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1605): when the phone noticed a stop at home, against the real time.

| Date       | Phone      | Real arrival                   | Waybi's stop                                 | Delay                                           | Notes                                                                                |
| ---------- | ---------- | ------------------------------ | -------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------ |
| 2026-12-21 | OnePlus 12 | About 10:50 PM, parked at home | Dated 10:50:32 PM, decided about 10:53:35 PM | About 3 min to notice; the stop's time is right | Walking in kept the activity sensor from saying still, so the full 3 minutes applied |

## What the runs decided

Nothing yet. Each run that changes a threshold in `TrackingConfig` or the Kotlin Multiplatform decision (`docs/decisions/2026-12-18-waybi-tracking-core.md`) is noted here.
