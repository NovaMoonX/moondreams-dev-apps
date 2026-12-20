# Mobile release (native apps)

Part of the repo conventions (see `CLAUDE.md` "Read before you touch"). These files are the source of truth; nothing else keeps a copy.

How a change in `native/<app>/` reaches phones: versions, store builds, over-the-air (OTA) updates, what people are told, and why the backend must keep working for versions still installed. Ported from the owner's Angelia React Native repo (`apps/mobile/docs/release-process.md`), which runs this model today. The workflows that carry it out are `mobile-pr-builds.yml`, `mobile-release.yml` and `mobile-version-gate.yml`, one matrix entry per app under `native/` that has an `eas.json`; their helpers are `scripts/native/release/` (run with the root's `tsx`), and each app's one-time setup is `npm run release:setup` in its folder (`release:check` reads without changing anything).

## The model

- **A version bump means a release.** Merges to main pool there; they reach people when a PR bumps the app's version (`version` in `native/<app>/app.config.js` and `APP_VERSION` in its `src/constants/version.ts` together). That one merge sends a store build to TestFlight and Play internal testing, then the in-app update prompt and the What's new note. Five PRs can pool before a sixth bumps.
- **A PR that can't wait says so with the `ota` label.** On merge it ships as an over-the-air update under the same version, if its native code is unchanged. No label, no update: nothing is inferred from "the version didn't change".
- **Three outcomes per merge, decided by `mobile-release.yml`:** the version has no `<app>-mobile-v<version>` tag yet → a release; any merge to that app since the last update or release has the `ota` label → an update tagged `<app>-mobile-v<version>-ota.<N>`; otherwise → pooled, nothing published. It reads every merge since the last tag, not only the one that started the run, since a newer run can cancel a pending one.
- **Each app releases on its own.** Tags and workflow runs carry the app id (`waybi-mobile-v1.0.0`, `waybi-mobile-v1.0.0-ota.2`, `waybi-mobile-gate-ios-v1.0.0`), and so do its secrets and variables (`WAYBI_ASC_APP_ID`, `WAYBI_GOOGLE_SERVICES_JSON_B64`, `WAYBI_GOOGLE_SERVICE_INFO_PLIST_B64`; `EXPO_TOKEN`, the `ASC_API_*` key and `FIREBASE_SERVICE_ACCOUNT_MOONDREAMS_DEV_APPS` are shared), so two mobile apps never share a version or a release. A merge that changes `packages/shared` or `packages/native-ui` counts as a merge to every app. The site's `v*` tags and `patch`/`minor` labels are separate and never move for a mobile-only PR (`native/README.md`).

## What can't go over the air

- **An update carries JavaScript and images only.** Native code, a new or upgraded package with native code, an Expo SDK upgrade, anything in the app's `plugins/`, `patches/` or `modules/`, and `app.config.js` changes that reach the native project (plugins, permissions, icon, splash, version) need a store build, and a store build needs a version bump.
- **The fingerprint enforces it.** `runtimeVersion: { policy: 'fingerprint' }` makes each build's runtime version a hash of its native surface, so an update is only served to builds it is compatible with. `fingerprint.config.js` leaves out `eas.json`, `package.json` scripts and `.gitignore` on purpose. An `ota` merge whose fingerprint matches no finished production build fails the run with "needs a version bump" and publishes nothing.
- **An update never changes the version**, and the release run fails when `app.config.js` and `APP_VERSION` disagree.
- **An update carries everything pooled on main for that app**, not only its own PR; the run summary lists what went.

## The backend and installed versions

- **The backend ships first, on every merge, and must work with every version still installed.** Cloud Functions and the Firestore, Storage and Realtime Database rules deploy from the site workflow (a store build or an update waits for that workflow's run on the same commit, and stops if it failed) and reach every phone at once, including phones on last month's build. A change that an older build can't live with (a required new field, a renamed path, a refused write) is either made backward-compatible or held until the release that needs it, and the version gate raised once that release is out.
- **A data shape both platforms use lives in `packages/shared`**, so a rename shows up in the site's typecheck and the app's at once.
- **Old builds are expected to keep reading and writing.** A rules matrix for a path a mobile app uses includes the shape the oldest supported version writes.

## Telling people what changed

- **Every PR adds its bullets to the app's `BETA_UPDATE_NOTES.txt`**: warm, short, what changed for people. An `ota` PR puts its bullets under *Shipped over the air* with the version and update number, so the next version's What's new leaves them out.
- **The PR that bumps the version writes its What's new entry** (`src/constants/whatsNew.ts` in the app): at most five entries, new things first, fixes together in one last entry. The release run stops when the new version has no entry; `showModal: false` keeps a quiet version in the history without opening the modal.
- **What's new shows once per version per account**, combined for someone who skipped versions, and never on a new account's first launch.
- **A change to how something is done gets a tip at the point of use**, dismissed once and gone after a few weeks, rather than only a line in What's new.
- **Updates are not announced.** The modal, the prompt and the notes belong to a version bump.

## Builds, testers and the update prompt

- **A ready PR gets builds; a draft gets them on request.** `mobile-pr-builds.yml` builds the `pr` profile (production settings on its own `pr-builds` channel) when a PR touching the app is opened, reopened or marked ready, and again when the owner adds the `eas-build` label (drafts too; the label removes itself). Pushes alone don't rebuild.
- **The update prompt goes out per platform once that platform can install the build.** It is `appConfig/<app>` (`iosVersion`, `androidVersion`), which anyone may read (the app checks it before sign-in) and no client may write (`npm run check:app-config-rules`). Android right after the Play internal-track submission; iOS once the TestFlight external group (`Family & Friends`, or the app's `<APP>_TESTFLIGHT_GROUP` variable) has the build approved by Beta App Review, or, for an app with no external group, once the build is processed for the team's own testers. The version is written as `x.y.z` only, never with the build number (`1.0.0 (13)` would prompt people already on it).
- **Who checks which platform.** Cloud sessions run Linux: they build the Android app and run it on an emulator. iOS builds run on EAS's macOS machines, and iOS simulator screenshots and flows run on the owner's Mac. A PR says which platforms were checked and which waits for the owner.
- **Labels are made by the owner.** `ota` and `eas-build` exist once in the repo; no workflow creates them.
- **Before an app's setup has run, a merge ships nothing.** With no `EXPO_TOKEN` secret, `mobile-release.yml` notes that releases aren't set up and ends; once it is set, a missing secret fails the run. Every workflow takes `dry_run` by hand, and `mobile-release.yml` also `publish_ota`.

## Rolling back

- **A bad update is replaced, not deleted**: republish the last good commit as the next update number. A bad build is replaced by a new version; the prompt is lowered back to the last good version for the platform that needs it. Backend changes roll back on their own lane, always compatible with both versions.
