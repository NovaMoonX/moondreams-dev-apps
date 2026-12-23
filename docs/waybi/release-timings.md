# Waybi release timings: GitHub's machines against Expo's cloud

Nova's five-release trial (approved Dec 21): each store release is built on GitHub's runners (`eas build --local`), with
Expo's cloud as the backup. This table compares the two. Times are UTC from the run records; "Total" runs from the run
starting (merge or dispatch) to Play reporting the build on internal testing.

| Version | Built on | Run | Total | Queue wait | Build | Play upload | Failures and retries | Android file | GitHub minutes | Expo cloud builds |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0.1.0 | Expo cloud (older single job) | [50855226677](https://github.com/NovaMoonX/moondreams-dev-apps/actions/runs/50855226677) | 30 min 22 s | 7 s | 20 min 53 s (iOS and Android together), after a 5 min 39 s wait for the backend deploy | 1 min 14 s | One failed try first ([50846595780](https://github.com/NovaMoonX/moondreams-dev-apps/actions/runs/50846595780), build step failed after 34 min) | not recorded | about 31 (job time; free on a public repo) | 2 (+2 in the failed try) |
| 0.1.1 | Expo cloud (older single job) | [50875293280](https://github.com/NovaMoonX/moondreams-dev-apps/actions/runs/50875293280) | 1 hr 18 min 32 s | 32 min (waiting for a runner), then 25 min between jobs | 18 min 14 s (both) | 1 min 2 s | none | not recorded | about 22 | 2 |
| 0.1.2 | GitHub runner (Expo cloud backup refused: 16 of 15 monthly Android cloud builds used) | [51180092711](https://github.com/NovaMoonX/moondreams-dev-apps/actions/runs/51180092711) | 47 min (merge 21:56, on Play internal testing 22:43) | 3 min for the first runner; the Android job then started right away | Android 34 min 4 s (versionCode 14); iOS never got a Mac runner and was stopped after 15 min | 1 min 15 s | First Android try failed in 22 s on a Gradle plugin download; re-run by hand at 22:06 (two automatic retries now added) | not in the log | about 40 (Android job 2 min + 36 min, plus small jobs; free on a public repo) | 0 |
| 0.1.3 | GitHub runner (no Expo credits left) | [51201099265](https://github.com/NovaMoonX/moondreams-dev-apps/actions/runs/51201099265) | 51 min (merge 23:46, on Play internal testing 00:37) | 13 min waiting for the backend deploy of the merge (rules and functions), then none | Android 35 min (versionCode 15); iOS again got no Mac runner in 15 min and was stopped | 1 min 24 s | none | not in the log | about 40 | 0 |

Also worth watching, per release: whether the build fell back to Expo's cloud and why, the time Play took to show the
build to testers after the upload, and the PR test builds on the same runners (Dec 22: 27 min Android, 31 min iOS).

What the numbers already say: GitHub's Android build took longer than Expo's (34 min against 18 to 21), but it costs no Expo credits, which ran out this month. GitHub's Mac runners were the weak spot on Dec 22: none was free for over 15 minutes, so iPhone builds may need Expo's cloud or a local Mac build until that changes. Also: the slow part of 0.1.1 was waiting for a free runner (about an hour with other lanes' checks
queued), not the build. Before a release, cancelling queued checks for paused work keeps that wait short.
