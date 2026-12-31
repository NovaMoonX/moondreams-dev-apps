# Cost efficiency

What the site costs to run on Google Cloud, what drives it, and every change made to bring it down. Add a row to the log for each change, and fill in its result once a full week of billing has passed. An estimate stays marked as one until the bill confirms it.

The monthly budget is $10. The bill is in the Google Cloud console under Billing, Reports, grouped by SKU. This repo is public, so account IDs and links that carry them stay out of this doc.

## Where the money goes

| Charge | Dec 1–29, 2026 | Used | What drives it |
|---|---|---|---|
| Functions CPU | $6.29 | 442,125 CPU-seconds | Cold starts, mostly from scheduled jobs |
| Realtime Database downloads | $2.03 | 2.97 GiB | Probably Waybi's history reading a whole day again on each upload |
| Firestore reads | $1.90 | 4.6 million | The hourly syncs (below) |
| Cloud Scheduler | $1.79 | 30 jobs by Dec 29 | The number of jobs, not how often they run |
| Secret Manager | $0.97 | 21 secrets | The number of stored versions, plus reads |
| Everything else | $0.34 | | Hosting, file storage, function images, Gemini |
| **Total** | **$13.32** | | Nov 2–30 was $7.39 |

### How each one is priced

- **Functions CPU** is "CPU-seconds" on [Firebase's pricing page](https://firebase.google.com/pricing) and "Cloud Run functions CPU" on the bill, since 2nd generation functions run on Cloud Run. The page says 200,000 a month are free; the bill gives Cloud Run's 180,000. After that it is $0.000024 each: 442,125 less 180,000 is $6.29. Time spent starting up is charged like any other.
- **Realtime Database** charges about $1 per GB downloaded, after a free daily amount.
- **Firestore** gives 50,000 free reads a day, then $0.06 per 100,000.
- **Cloud Scheduler** charges $0.10 a month per job after the first three on the billing account, however often a job runs ([pricing](https://cloud.google.com/scheduler/pricing)). A project can hold 5,000 jobs per region ([quotas](https://docs.cloud.google.com/scheduler/quotas)).

## What we found

**Cold starts are most of the function cost.** Over three days, Waypoint's expense wrap-up started cold in 140 of 144 runs, with a median of 8.7 s a run. The reminders job, which runs every minute and stays loaded, takes about 0.2 s. Every function loads the code of all the others: on a Mac the whole entry file loads in about 407 ms, and the wrap-up alone in 138 ms.

**Most scheduled runs find nothing to do.** In the week to Dec 29, all 336 runs of the wrap-up and of the morning push had no trip to check, and Pinch's eat-soon note sent nothing in 336 runs. Runway's rework job had work in 366 of about 10,000.

**Two hourly syncs make over half of the Firestore reads.** Measured by the minute over 24 hours (189,862 reads in all):

| Job | Reads a day | Share |
|---|---|---|
| `syncConnectionsHourly` (app connections, at :58) | about 80,000 | 42% |
| `syncRunwayAccounts` (bank sync, at :05) | about 26,000 | 14% |
| Everything else, open pages included | about 84,000 | 44% |

Google doesn't report reads by function, so these come from matching each hour's peak to the job running in that minute. The connections sync reads about 3,300 documents an hour. All 11 live connections are synced every hour, and each run reads Helm's own copies three times (to compare, to clean up and to count) even when nothing in the source app changed.

## Log

Newest first. "Expected" is an estimate; "Result" is from the bill.

| Date | Change | PR | Expected | Result |
|---|---|---|---|---|
| Planned | One small job checks what is due; heavier jobs run only then | – | About $1–2 a month in Scheduler, plus CPU | – |
| In review | Waybi's history reads only new points | [#2042](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2042) | About $2 a month, and stops it growing with use | – |
| In review | Each function loads only its own code | [#2046](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2046) | Part of $2–3 a month in CPU | – |
| In review | Connections sync leaves Helm's copies alone when the source hasn't changed | [#2047](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2047) | Over half of its 80,000 reads a day, about $0.75–1 a month | – |
| In review | Daily alert when a service's usage jumps | [#2044](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2044) | Catches a spike the next day | – |
| 2026-12-29 | Review rules for repeat reads and new scheduled jobs | [#2043](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2043) | Stops new costs of the same kind | – |

**Target:** $4–6 a month at December's usage.

## Looked at and left alone

- **Function images and builds.** Images take 1.1 GB, about $0.06 a month, and builds stay inside the free minutes.
- **The jobs that run every minute.** They stay loaded, so each run is cheap.
- **Polling outside services** (banks, Google Calendar, Drive). Changes made there don't always reach us, so something has to ask. How often is still open.

## Measuring again

- **Cost:** the billing report above. It is the only exact figure.
- **CPU by function:** Cloud Monitoring, `run.googleapis.com/container/cpu/allocation_time` grouped by `service_name`. It reads higher than the bill (614,322 against 442,125 for Dec 1–29), so use it to compare functions, not to price them.
- **Firestore reads:** `firestore.googleapis.com/document/read_count` in 60-second steps, matched to each job's run times in the logs.
- **Realtime Database:** `firebasedatabase.googleapis.com/network/sent_bytes_count`.
