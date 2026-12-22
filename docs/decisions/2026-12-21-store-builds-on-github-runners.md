# Where the mobile store builds run

## The question

Where do the store builds of the mobile apps (releases and labelled PR builds) run, now that the owner's Expo account, on the Free plan, used up December's cloud builds on Dec 21 (15 Android and 15 iOS a month, shared by every project on the account, Waybi and Angelia today) and builds stopped until Jan 1? She found out only by checking.

## What we considered

- **Stay on Expo's cloud and upgrade the plan.** Nothing in the workflows changes and EAS keeps its build list and fingerprints, but it costs money every month and the allowance still runs out without warning at a higher number.
- **Expo's cloud with a guard alone.** Counting the month's builds and refusing near the limit would have told her, but a busy week still stops every build until the 1st.
- **GitHub's runners with `eas build --local`** (chosen). The repo is public, so GitHub-hosted Linux and macOS runners cost nothing; `eas build --local` runs the same build steps as EAS, signs with the credentials EAS holds, and still takes its numbers from EAS's remote counter. What it loses: the build isn't listed on EAS, so its fingerprint isn't either, and macOS runners are slower and fewer at a time.
- **Plain `expo prebuild` with Gradle and fastlane** (no eas). More control, but signing, numbering and the pre-install hook would all be rebuilt by hand, where `--local` already does them as the cloud does.

## What we chose

- Releases and labelled PR builds run `eas build --local` through `.github/actions/mobile-store-build`: Android on `ubuntu-latest`, iOS on `macos-latest`, then `eas submit --path` to the same Play internal track and TestFlight as before.
- Build numbers stay with EAS's remote counter: eas-cli sets the next number on the server before the build starts, local or cloud, so the two share one sequence.
- A failed runner build may fall back to an Expo cloud build only when `scripts/native/expoBuildBudget.ts` allows it: fewer than 4 left on the platform refuses, 10 used warns, an unreadable count refuses, and the owner is told on the PR or the owner inbox issue.
- The release tag records each build's fingerprint (`fingerprint-<platform>: <hash>`), which `releaseOta.sh --check` reads beside EAS's build list.
- The `ota` label stays the way to ship a code-only change with no build.

## Why

- The owner said yes to runner builds as the standard way, Expo's cloud as a backup, the `ota` label for code-only fixes and an account-wide guard (Dec 21). Her rule that a release reaches her phone only through Play internal testing and TestFlight holds, since every build is still submitted by `eas submit`.
- eas-cli 28.5 resolves the remote build number in the CLI for local builds too (`resolveRemoteBuildNumberAsync` and `resolveRemoteVersionCodeAsync` run in the build's prepare step, before the local or cloud branch), and `eas build --local` copies the repository without gitignored files, which is why the Firebase config files go to the pre-install hook through its variables.
- `eas account:usage <account> --json` gives Expo's own used and limit per platform for the billing period; counting each project's builds (the GraphQL query `eas build:list` sends) covers the case where that figure can't be read. The higher wins because over-counting only keeps a cloud build back, while under-counting could spend the last one.

## How it is held

- `docs/conventions/mobile-release.md` "Builds, testers and the update prompt" and `.claude/rules/native.md` "Store builds run on GitHub's runners".
- `npm run check:expo-build-budget` checks the guard's thresholds and that every app's `eas-project.json` is in `scripts/native/expoProjects.json`.
- `mobile-pr-builds.yml` run by hand with `build_only` builds a branch on the runners with no submit and no cloud backup.

## When to revisit

- A runner build that can't be made to match the cloud's (a native step that needs EAS's image), or macOS queues that hold a release for hours.
- The account moves to a paid plan, or Expo changes what `account:usage` reports or how the Free allowance counts (cancelled builds are counted here, which may be more than Expo counts).
- Angelia's workflows still build on Expo's cloud and are counted by the guard; when they move too, the cloud backup becomes the only cloud use.
