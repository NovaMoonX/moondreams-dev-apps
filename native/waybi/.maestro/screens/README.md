# Screens in light and dark

A flow here gets its screen photographed on the CI emulator in light and dark, with the pictures side by side in the
**Phone checks on an Android emulator** comment on the PR. Use it to show a screen for review.

1. Add `native/waybi/.maestro/screens/<screen>.yaml`, named for the screen (`places-tab.yaml`).
2. Start it with `- runFlow: ../ci/signed-in.yaml` (a fresh install, signed in as the test person, on Home), go to the
   screen, and take a `takeScreenshot` with a short name for each state worth seeing (`01-empty`, `02-one-place`).
3. Push. The PR's run photographs every flow here that the PR adds or changes, once with the phone light and once dark.
   To run every flow here, add the `all-screens` label and push again.

Rules:
- Text selectors are patterns, as in `.maestro/ci`: escape `?`, `(`, `)`, `+` and `*` with a backslash, unquoted or in
  single quotes, and quote `"Yes"` and `"No"`. `scripts/maestroLint.sh` checks this before the build.
- Data the screen needs comes from the flow's own taps (make the circle, add the place) or a dev screen; the emulators
  start empty on every run.
- A failing screens flow fails the check, with a picture of where it stopped.
- To check behaviour on every PR, put the steps in `.maestro/ci/smoke.yaml` instead; this folder is for pictures.
