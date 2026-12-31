# Waybi lanes

Waybi's MVP is built by four sessions side by side, one per lane (owner, Dec 22: "Yes, split it up", then "Set these up" and "Do all five"). This page says who owns what, which files need a heads-up before anyone changes them, and how a PR gets from a lane onto main. Every lane reads it before touching shared code, and again when it picks up after a break. The owner's decisions, and the questions still open for her, are in [decisions.md](decisions.md).

Every lane weighs its work against [Waybi's principles](principles.md) (intuitive, transparent, trustworthy) and gives each PR the section they ask for; feedback from the owner is logged in [feedback-log.md](feedback-log.md), and the PR that answers it updates its entry.

A lane's thread is its Claude Duet thread, and the coordinator is the channel session that briefs the lanes and talks to the owner.

## The lanes

| Lane | Label | Thread | Issues and PRs |
|---|---|---|---|
| build | `lane:build` | `cmsg_01MBGmdcHP6UxaDpHw43gVv2MD32K5xmEDeNNRSvo8ssG5` | Issues #1595, #1597, #1600, #1601, #1603 (fresher spots while someone looks, after the battery test), #1608 (private beta builds), #1598 (one-to-one sharing and the Sharing tab, PR #1720; from live, Dec 25). PRs #1653 map, #1654 asks, #1655 and #1656 circles, #1657 logos, #1660 delete account, #1661 welcome fix, #1662 intro art, #1666 Gradle, #1669 store labels and Open in maps, #1671 update screen, #1672 battery log, #1681 field fixes, #1649 and #1650 release setup, #1663 web page (built in the web page thread, merged by build) |
| ci | `lane:ci` | `cmsg_01MBGmdcHP6UxaDpHw43gVv2Jb2ws1uiGhs2zphz82pajt` | Issue #1533, PR #1652 |
| places | `lane:places` | `cmsg_01MBGmdcHP6UxaDpHw43gVv2Eg317a9YGLsZ9c6xgUFhtG` | Issue #1604, PR #1685 |
| live | `lane:live` | `cmsg_01MBGmdcHP6UxaDpHw43gVv245E7Md7QqysCvYHdFgSo5U` | Issues #1673 to #1679, #1599 (breaks per circle), #1606 (push and alerts), #1607 (day history); PRs #1680, #1682, #1686, #1689, #1690, #1691, #1693, #1698, #1705, #1708, #1711 |
| reports | `lane:reports` | `cmsg_01MBGmdcHP6UxaDpHw43gVv2CGUqSgaWR3Fr1DCWy2wKay` | **Report a problem**: PRs #1928 shared rules, #1933 server, #1939 the owner's Drive and Sheet, #1956 the app |

#1602 (a person's page with Directions, PRs #1714 and #1722) moved from live to the store pictures lane on Dec 25; live keeps the check-ins it calls (#1711, #1808).

**Before building something the owner asks for, look for it in open PRs first, drafts included** (`gh api -X GET search/issues -f q='repo:NovaMoonX/moondreams-dev-apps is:pr is:open <words>'`), and finish that one rather than starting another. On Dec 25 her store button for the update screen (asked Dec 21) was found finished in draft [#1671](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1671), held by an item for her that never reached her in chat. An item for her is asked in chat when the PR is otherwise ready, never left only on the PR.

A new issue or PR takes its lane's label when it is opened. Never add or remove `eas-build`: that label is the owner's, and it starts a build for her phone.

### build

Feedback fixes, the tracking service and both uploaders, the battery test, releases to Play internal testing and TestFlight, and merging every Waybi PR.

- Tracking module: `native/waybi/modules/waybi-tracking/` (Android `android/src/main/java/dev/moondreams/waybi/tracking/android/`, iOS `ios/`, the rules in `core/` with `core/fixtures/`, and `index.ts`).
- Tracking test and battery log: `native/waybi/src/tracking/`, `native/waybi/src/app/tracking.tsx`, `docs/waybi/tracking-results.md`.
- Map: `native/waybi/src/map/`, `native/waybi/src/app/(tabs)/map.tsx`, `native/waybi/src/data/spots.ts`, `native/waybi/src/data/freshness.ts`, `native/waybi/src/components/PersonRow.tsx` and `FreshnessBadge.tsx`.
- Asks: `native/waybi/src/permissions/`, `native/waybi/src/lib/permissions.ts`, `native/waybi/src/app/location-ask.tsx`, `location-needed.tsx`, `notify-ask.tsx`.
- Circles: `native/waybi/src/data/circles.ts`, `native/waybi/src/circles/`, `native/waybi/src/app/circles/`, `native/waybi/src/app/onboarding/`, `functions/src/apps/waybi/invites.ts` and `inviteCallables.ts`.
- Sign-in, account and intro: `native/waybi/src/auth/`, `native/waybi/src/account/`, `native/waybi/src/app/account.tsx`, `sign-in*.tsx`, `add-phone.tsx`, `welcome.tsx`, `native/waybi/src/onboarding/`.
- Update screen and debug details: `native/waybi/src/versionGate/`, `native/waybi/src/debug/`.
- Releases: `native/waybi/app.config.js`, `eas.json`, `BETA_UPDATE_NOTES.txt`, `src/constants/version.ts`, `src/constants/whatsNew.ts`, `.github/workflows/mobile-release*.yml`, `mobile-pr-builds*.yml`, `mobile-version-gate.yml`, `docs/waybi/release-checklist.md`.

### reports

**Report a problem** in the app, what keeps and answers a report, and the owner's side of it. How it all works: [problem-reports.md](problem-reports.md), updated in the same PR as any change to it.

- App: `native/waybi/src/reports/`, `native/waybi/src/app/report/`, `native/waybi/src/app/reports/`, `native/waybi/modules/waybi-picture/`.
- Server: `functions/src/apps/waybi/problemReports.ts` and the `report*.ts` files beside it; shared rules in `packages/shared/src/reports/`.

### ci

Maestro checks on an Android emulator for every Waybi PR, then making CI gate screen PRs (#1533, #1652).

- `native/waybi/.maestro/` (the runner, `ci/smoke.yaml` and the shared steps), `.github/workflows/mobile-qa.yml`.
- Each lane writes the flow for its own screen in `native/waybi/.maestro/ci/<screen>.yaml`; the ci lane reviews flows and keeps the runner green.
- The required-checks ruleset below, once the checks it adds run on every PR.

### places

Your places and places shared with circles, with address search through Geoapify (#1604 and its PRs).

- `native/waybi/src/places/`, `native/waybi/src/data/places.ts`, `native/waybi/src/app/(tabs)/places.tsx` and the add-a-place screens.
- The `searchWaybiPlaces` callable in `functions/src/apps/waybi/`, and the places checks in `scripts/checks/`.
- Its paths in `database.rules.json` (`waybi/userPlaces`, `waybi/circlePlaces`, `waybi/placeQuiet`), which sit in a shared file.

### live

The Live level, Go Live and Ask to check in (#1673 to #1679).

- The Live record `waybi/stream/{uid}` and Go Live on member records: its rules in `database.rules.json` and its grants in `functions/src/apps/waybi/sharingGrants.ts`, both shared files.
- `docs/decisions/2026-12-22-waybi-live-record.md`, and the Live and Go Live screens as they are added.
- The 2-second pace while moving (#1674) changes the tracking module, so its timing is agreed with the build lane first.

### Block and report

Blocking, removing and reporting someone, and the rules people agree to, built for store review (#1935, #1938). Three PRs in order: #1940 (block, unblock, remove: server and screens), then the rules screen after sign-in, then reporting someone on top of #1933.

- New in `database.rules.json`: who blocked whom (only the blocker reads it) and when each person agreed to the rules; the Live and Live-record reads check blocks.
- Shared files it changes: `database.rules.json`, `sharingSync.ts`, `checkIn.ts`, `checkInCallables.ts`, `visitAlerts.ts`, `waybiDevices.ts`, `accountDeletion.ts`, `invites.ts`, and on the phone `map.tsx`, `PersonPage.tsx`, `PersonRow.tsx`, `circles/[cid].tsx`, `account.tsx`, `_layout.tsx`.
- Once #1940 is on main, #1795 (Look now) and #1911 can't merge without its askDelivery check, so a blocked person's ask never reaches the person who blocked them. Whichever of them lands last adds it.

### No lane yet

These MVP issues have no lane label. The coordinator gives each one a lane when its work starts.

- #1605 Arrival and departure detection

## Shared files

A change to any of these needs a heads-up through the coordinator before the edit, naming the file, the change and the PR, so the lanes that read them hear first. The build lane says when a tracking change can land, since the battery test runs on the owner's phone.

- **Tracking service and uploaders:** `native/waybi/modules/waybi-tracking/android/src/main/java/dev/moondreams/waybi/tracking/android/TrackingService.kt`, `TrackingController.kt`, `SyncWorker.kt`, `PointStore.kt`, `native/waybi/modules/waybi-tracking/ios/TrackingController.swift`, `Uploader.swift`, `native/waybi/modules/waybi-tracking/index.ts`, and the rules in `native/waybi/modules/waybi-tracking/core/`, plus every new file beside them, such as the Live uploaders (#1693), the battery log (#1672) and the arrival detection code (#1605). The native stacks on these files merge in this order, none before the Life360-off day ends on Dec 23, 9:30 AM ET: #1681, #1672, #1690, #1693, then arrival detection. Before each one merges, the build lane runs an Android and iOS compile on GitHub's machines, since CI doesn't compile the native adapters yet.
- **Sharing data model:** `native/waybi/src/data/sharing.ts` on the app; `functions/src/apps/waybi/sharingGrants.ts`, `sharingSync.ts` and `syncSharing.ts` on the server; `database.rules.json`; and their checks, `scripts/checks/rtdbRules.py` (the rules matrix) and `scripts/checks/waybiSharing.ts`.
- **Navigation and routing:** `native/waybi/src/app/_layout.tsx` (the root layout and its signed-in group), `native/waybi/src/app/(tabs)/_layout.tsx`, `native/waybi/src/app/index.tsx`, `native/waybi/src/app/+native-intent.tsx`.
- **Also touched by every lane:** `native/waybi/package.json` and its lock file, `packages/native-ui/`, and `.github/workflows/mobile-checks.yml`. Add to them in small steps and merge main in before you push, so the conflicts stay small.
- Every new per-person node in database.rules.json is added to the deletion job's list in the same PR (the deletion check fails otherwise).

## How the lanes work

- **Small PRs from main.** Branch from `origin/main`, keep each PR to one step, and stack on another lane's PR only when it can't wait. Merge main in often; never rebase or force-push a branch someone else may have.
- **Handing a PR to the build lane.** A lane never merges its own PR. It is handed over when it is marked ready, its checks are green, its review is done (`pr-wrap-up`, with the review agents and screenshots) and its status comment is posted, with its `lane:*` label on. Then the lane tells the coordinator, who passes it to the build lane.
- **Stacked PRs after a squash.** The build lane squash-merges, so the PR stacked on top then shows the merged commits again and often conflicts. Right after it squashes a base, the build lane points the next PR at `main` and tells the coordinator; the lane that owns it merges `origin/main` in (never rebases), resolves the conflicts by keeping main's version of the merged work, and pushes.
- **One merger.** The build lane merges every Waybi PR, one at a time, in the order they were handed over (a stacked PR after the one under it), holding the merge lock (`npm run merge:lock -- take <pr> <holder>`, then `release <pr>`). It updates the [Waybi status](https://claude.ai/artifact/AJ8muze6SxPuShQLP4x7yx) page in the same turn as each merge.
- **A red main comes first.** When a check fails on main, the build lane fixes it or reverts the change before it merges anything else.
- **CI wakes its lane.** Each lane subscribes to its own PRs' activity, so a failed check or a review comment reaches it without anyone passing it on.
- **Each lane keeps a handoff note** at `/mnt/project-files/waybi/lanes/<lane>.md` (`build.md`, `ci.md`, `places.md`, `live.md`): what's done, what's in progress with PR numbers, what's next, and open questions. It is updated at each milestone and before the lane ends a turn, so a fresh session can pick it up.
- **Questions for the owner.** A question that can wait goes on the lane's task and into [decisions.md](decisions.md) under Open questions; read that file first, since the answer may already be there. Only a question that blocks everything a lane could do goes to the coordinator straight away.
- **An answer is recorded with its row.** When the owner agrees to a feature, its row goes on the [agreed list](decisions.md#agreed-features) in the same turn, with its issue or PR and its update. Before a group or a version PR, the build lane reads that list first.
- **Keep moving while waiting.** While something waits on the owner, a lane goes on with whatever can be done in the meantime without real risk, and says what it did (owner, Dec 22: "While something is waiting on me and work is possibly paused, we should also ensure that it continues").
- **The evening release.** If anything merged since the last Play internal-testing release, the build lane cuts one each evening and tells the coordinator what's in it. A fix reaches the owner's phone only this way.

## Required checks on main (the owner's steps)

The integration token can't read or set branch protection, so this is the owner's step. Today, only one check runs on every PR: `version-label`. Waybi's own checks (`waybi`, `waybi-tracking-core` from Mobile checks, `waybi-android` and `waybi-ios` from the native builds, and `waybi-android-flows` from #1652) run only when a PR changes their files. GitHub waits forever for a required check that never starts, so requiring them now would block every web PR. The ci lane's follow-up is to make those workflows start on every PR and skip their job when nothing of theirs changed (a skipped job counts as passed); then add them in step 7.

1. On GitHub, open the repository **NovaMoonX/moondreams-dev-apps** and click **Settings** (top bar).
2. In the left menu, under **Code and automation**, click **Rules**, then **Rulesets**.
3. Click **New ruleset**, then **New branch ruleset**.
4. **Ruleset Name:** `main checks`. **Enforcement status:** **Active**.
5. Leave the **Bypass list** empty. The sessions merge as your GitHub account, so a bypass for admins would let their merges skip the checks too. In an emergency, set this ruleset's **Enforcement status** to **Disabled**, merge, and set it back.
6. Under **Target branches**, click **Add target**, then **Include default branch** (that's `main`).
7. Under **Branch rules**, leave **Restrict deletions** and **Block force pushes** ticked. Tick **Require status checks to pass**. Leave **Require branches to be up to date before merging** unticked (the build lane merges main into each PR itself). Click **Add checks**, type `version-label` and pick the one from **GitHub Actions**. Once the ci lane says they run on every PR, come back and add `waybi`, `waybi-tracking-core` and `waybi-android-flows` the same way.
8. Click **Create** at the bottom.

Tags (releases and the deploy) aren't affected, since the ruleset targets only the `main` branch.
