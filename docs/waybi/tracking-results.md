# Waybi tracking: battery and freshness runs

The tracking prototype's real-phone results ([#1595](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1595), doc v0.4 §14 and §15), compared with Life360 on the same phone on the same day. The phones are the owner's OnePlus 12 and her partner's Galaxy Fold 8, both Android; iPhone results wait for an iPhone.

## How to run one

**Every run starts with Start trip and ends with End trip and Share the run log; never rely on the phone's battery page refreshing.** On Dec 21 the OnePlus battery page showed the same figures for 20 minutes and the start of the trip had no screenshot, so the run couldn't be measured (`/mnt/project-files/waybi/field/2026-12-21-walk-drive.md`). The test screen now keeps its own battery log (the level, the charge counter in mAh and whether it's charging, about every 15 minutes while tracking and at every change of pace) and works out the rates itself.

1. Install Waybi from Play's internal testing link (or build it from the Mac: `cd native/waybi && npm ci && npx expo run:android --device`). Leave both Waybi and Life360 on the phone's default battery setting (Smart mode on a OnePlus): that is what people will have. If a run shows Waybi being stopped (its tracking notification gone, `errors.*` or `resumes.*` climbing), set both to allow background activity and repeat that scenario.
2. Sign in, open **Tracking test** from Home, tap **Clear the test data**, then **Start tracking**. Allow location "all the time", notifications and physical activity. A long run (a day with Life360 off) starts here: **Since the last clear** counts from this moment.
3. For each trip (a walk, a drive, an errand): open **Tracking test** and tap **Start trip** before you set off. When you arrive, open it again and tap **End trip** straight away. The trip's row shows how long it took, the distance, the points kept, the minutes at high accuracy and the battery it used.
4. Leave the screen closed in between: it reads the phone every 2 seconds while it's open, which costs battery of its own.
5. At the end of the run (or the end of the day), open **Tracking test**, tap **Share the run log** and send the file to the chat. It holds the counters, the battery log, every trip and the latest 500 points (their times and accuracies, spots rounded to about 100 m). A screenshot of **Since the last clear** is a backup, not the record.
6. Settings > Battery > App battery usage still gives each app's share against Life360; take that screenshot after the phone has refreshed it (pull down or reopen the page), and note its time.
7. Add a row to the tables here (or send Claude the file and it fills them in).

### Exact steps for Dec 22 (Life360 location off for 24 hours)

1. 9:30 AM: in Life360, turn location sharing off.
2. In Waybi, Home > **Tracking test** > **Clear the test data** > **Clear**. If tracking isn't on, tap **Start tracking**.
3. Check **Since the last clear** reads "Counting for 0 s" and **Battery now** shows a level and mAh. Close the screen.
4. Before every trip, **Tracking test** > **Start trip**; on arrival, **End trip**.
5. Dec 23, 9:30 AM: **Tracking test** > **Share the run log** > send the file to the chat. Then take the battery page screenshots, and turn Life360's location back on.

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
- When the phone's clock goes back by more than a minute, tracking carries on from the next fix (#1841). Points kept before the change keep the times the clock gave them, so a day's history can show the replayed hour twice.
- `discarded.*`: fixes the rules ignored (too old, too inaccurate, out of order, an impossible jump).
- `kept.*`: points kept, by reason (start, heartbeat, moving, stop, demand).
- `profileMs.*`: minutes spent at each effort level. High accuracy should be short and only while someone looks.
- `syncAsks.*`, `sync.batches`, `sync.points`, `sync.failed`, `sync.refused`, `sync.timedOut`, `sync.signedOut`: uploads. A timed-out batch stays queued and the next run waits on it, never sending a copy (#1831); on iOS `sync.lateFailed` counts one refused after its run gave up (on iOS also `sync.notReady`, an upload asked before the app set Firebase up at launch; `sync.suspended`, an upload iOS paused the app during; and `sync.invalid`, points the database would refuse, set aside).
- `wakes`, `activity.updates`, `resumes.*`: how often the phone was woken.
- `errors.*`: anything that went wrong, such as a missing permission or Android refusing to restart the service. `errors.foregroundStart` is Android refusing to let the tracking service run; `foregroundStart.refused.*` says why (the exception's name, and `afterSystemRestart` when Android itself restarted the service after ending the app). `errors.serviceMissing` is the rules changing effort while the service was gone.
- `fallback.started`, `fallback.retries`, `serviceDownMs`: when the service is gone, tracking carries on at the rate Android allows an app in the background (a few fixes an hour) and tries the service again at most every 15 minutes; `serviceDownMs` is how long it was gone, counted once it is back.
- JavaScript wakeups from tracking are zero by design: the app reads these counters only while it's open.
- `profileMs.*` on the screen and in the shared file include the time at the current effort level so far; before Dec 22 they counted only up to the last change.
- `errors.batteryLog`: the battery couldn't be read or written to the log.

## What the battery log and rates mean

- **Battery used** is worked out over the newest stretch on battery power since the last clear: a charge restarts it ("since unplugged"), and it waits for 10 minutes of readings. The level is whole percents, so short runs read best in mAh (the charge counter, where the phone keeps one).
- **Points kept**, **Fixes asked for** and **Free fixes from other apps** are per hour since the last clear.
- Rows are written only when the tracking service already runs (a fix, a wake, the activity sensor), so the log adds no wakeups of its own; a quiet phone can go a little past 15 minutes between rows. The log keeps 7 days and at most 3,000 rows, and **Clear the test data** keeps it (a `clear` row marks the new start).
- iPhone keeps no battery log yet.

## Results

| Date       | Phone      | Scenario                                                   | Battery mode | Hours                   | Waybi battery                                                                                                                                                                      | Life360 battery                                                                 | Fixes (own / passive)                                | Kept                                                 | High accuracy minutes                                | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------- | ---------- | ---------------------------------------------------------- | ------------ | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-21 | OnePlus 12 | Still, overnight (first install)                           | Smart mode   | 5.5                     | Under 1 mAh in the background (Android's 24-hour screen, 5 h 31 min in the background; 72 mAh more in 30 min with the Tracking test screen open)                                   | 12 mAh background over 21 h                                                     | 78 / 60 (29 of them copies of Waybi's own)           | 20 (19 heartbeats, about every 16 min; all uploaded) | 0                                                    | 49 out-of-order discards were passive copies of fixes already seen. One `errors.serviceMissing` was the start race, now counted as `profile.beforeService`. Too short to judge: the owner is running 72 hours or more with errands.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-12-21 | OnePlus 12 | Walk and drive (2 min walk, 6 min drive each way, Walmart) | Smart mode   | 0.3 (10:42 to 11:02 PM) | 2 mAh background over 16 h (0.13 mAh an hour); 83 mAh foreground over 33 min on screen, 3 mAh of it added with 31 s on screen, so the trip's service time is counted as foreground | 15 mAh background over 18.5 h (0.81 mAh an hour); 94 mAh foreground over 51 min | 115 / 36 in the 20 minutes (5 copies of Waybi's own) | 57 moving, 1 stop (home)                             | 0 (the 11.5 minutes are earlier **Look 5 min** taps) | The drive ran on balanced effort, as the rules say for anyone not looked at; fixes came every 5 s, likely because Life360 had GPS on. After parking, a point every minute while walking in (the minute rule) until 3 minutes in one spot ended the trip, dated to the parking time; that stop was not counted as waiting for upload (fixed, fixture 24). 20 out-of-order discards were copies of Waybi's own fixes reaching the passive listener first (fixed). One refused service start and one missing-service change: tracking went quiet until the next app open (now carries on in the background). The battery page did not refresh between 10:41 and 11:02. |
| 2026-12-22 | OnePlus 12 | Life360-off day, before an evening drive (5:33 PM ET screenshots) | Smart mode | about 20 h 21 min (24 h screen) | 0.23% of the battery: 5 mAh foreground (2 min 4 s on screen), under 1 mAh background (20 h 19 min). Test screen: STATIONARY, low power every 300 s, last fix 1 min old within about 100 meters, 280 points kept, 0 waiting; a "still here" point about every 17 min. Counters: discarded.out_of_order 246 (fixes that arrived out of order, dropped, harmless), errors.foregroundStart 1 and errors.serviceMissing 1 (Android refused to restart the service once; #1681 falls back to background location). After-drive screenshots to come. |
| 2026-12-22 | OnePlus 12 | Life360-off day, after the evening drive (6:41 PM ET screenshots) | Smart mode | about 20 h 34 min (24 h screen) | 0.38% of the battery: 7 mAh foreground (2 min 22 s on screen), 3 mAh background (20 h 31 min), so the drive added about 2 mAh foreground and 2 mAh background to the 5:33 PM reading. Test screen: STATIONARY, low power every 300 s, last fix 20 s old within 10 meters (fused), 488 points kept, 0 waiting. Time per effort since the last clear: low power 1,632.8 min, balanced 45.1 min, high accuracy 11.5 min, off 1.2 min. Kept: 315 moving, 128 heartbeat, 42 demand, 10 stops. 189 upload batches for 488 points. errors.foregroundStart and errors.serviceMissing still 1 each (no new ones on the drive). |

## Arrivals and departures

For [#1605](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1605): when the phone noticed a stop at home, against the real time.

| Date       | Phone      | Real arrival                   | Waybi's stop                                 | Delay                                           | Notes                                                                                |
| ---------- | ---------- | ------------------------------ | -------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------ |
| 2026-12-21 | OnePlus 12 | About 10:50 PM, parked at home | Dated 10:50:32 PM, decided about 10:53:35 PM | About 3 min to notice; the stop's time is right | Walking in kept the activity sensor from saying still, so the full 3 minutes applied |

## What the runs decided

Nothing yet. Each run that changes a threshold in `TrackingConfig` or the Kotlin Multiplatform decision (`docs/decisions/2026-12-18-waybi-tracking-core.md`) is noted here.
