# Waybi release timings: GitHub's machines against Expo's cloud

Nova's five-release trial (approved Dec 21): each store release is built on GitHub's runners (`eas build --local`), with
Expo's cloud as the backup. This table compares the two. Times are UTC from the run records; "Total" runs from the run
starting (merge or dispatch) to Play reporting the build on internal testing.

| Version | Built on | Run | Total | Queue wait | Build | Play upload | Failures and retries | Android file | GitHub minutes | Expo cloud builds |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0.1.0 | Expo cloud (older single job) | [50855226677](https://github.com/NovaMoonX/moondreams-dev-apps/actions/runs/50855226677) | 30 min 22 s | 7 s | 20 min 53 s (iOS and Android together), after a 5 min 39 s wait for the backend deploy | 1 min 14 s | One failed try first ([50846595780](https://github.com/NovaMoonX/moondreams-dev-apps/actions/runs/50846595780), build step failed after 34 min) | not recorded | about 31 (job time; free on a public repo) | 2 (+2 in the failed try) |
| 0.1.1 | Expo cloud (older single job) | [50875293280](https://github.com/NovaMoonX/moondreams-dev-apps/actions/runs/50875293280) | 1 hr 18 min 32 s | 32 min (waiting for a runner), then 25 min between jobs | 18 min 14 s (both) | 1 min 2 s | none | not recorded | about 22 | 2 |
| 0.1.2 | GitHub runner (Expo cloud as backup) | pending | | | | | | | | |
| 0.1.3 | GitHub runner (Expo cloud as backup) | pending | | | | | | | | |

Also worth watching, per release: whether the build fell back to Expo's cloud and why, the time Play took to show the
build to testers after the upload, and the PR test builds on the same runners (Dec 22: 27 min Android, 31 min iOS).

What the numbers already say: the slow part of 0.1.1 was waiting for a free runner (about an hour with other lanes' checks
queued), not the build. Before a release, cancelling queued checks for paused work keeps that wait short.
