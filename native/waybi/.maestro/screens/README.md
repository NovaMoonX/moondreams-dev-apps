# Screens, in light (dark on request)

A flow here gets its screen photographed on the CI emulator in light, with the pictures in the
**Phone checks on an Android emulator** comment on the PR. Use it to show a screen for review.

1. Add `native/waybi/.maestro/screens/<screen>.yaml`, named for the screen (`places-tab.yaml`).
2. Start it with `- runFlow: lib/start.yaml` (a fresh install, signed in as the test person, the made-up data
   loaded, on Home), go to the screen, and take a `takeScreenshot` with a short name for each state worth seeing
   (`01-family`, `02-on-a-break`).
3. Push. The PR's run photographs every flow here that the PR adds or changes, with the phone light. Dark pictures
   only when the PR adds a new kind of element or changes dark mode itself (the owner's rule for every app, Dec 22):
   add the `dark-screens` label and push again, and each flow also runs dark, side by side with light.
   To run every flow here, add the `all-screens` label and push again.
   Every flow here also runs by itself when the PR changes the test data or shared steps in `lib/`, or changes
   Waybi's version (a release), since either can break a flow that the PR doesn't touch.

Rules:
- Text selectors are patterns, as in `.maestro/ci`: escape `?`, `(`, `)`, `+` and `*` with a backslash, unquoted or in
  single quotes, and quote `"Yes"` and `"No"`. `scripts/maestroLint.sh` checks this before the build.
- **Made-up data:** `lib/start.yaml` loads `lib/seed.yaml`: two circles (Family and Friends), Kai, Mom on a break
  from Family, Sam, their spots near Brooklyn and a one-to-one share with Sam (`lib/10-people-circles-spots.js`), and
  Kai's Live record (`lib/30-live.js`, which a flow runs again just before a picture of **Live**, with `STEP` to move
  Kai and `PAUSED` to slow or pause it).
  Data your screen needs beyond that goes in a new seed file `lib/NN-what.js`, listed in `lib/seed.yaml`, written in
  the shape the app and the database rules expect. Only made-up names and places; the emulators start empty on every
  run.
- **Theme switch with the screen open:** add `<screen>.after-theme.yaml` beside the flow. The flow is left on its
  screen, the phone switches theme (light to dark, and dark to light), and this file checks what must still be there
  (a map's pins by their names, like `Kai` and `You`, and the screen's key words) without restarting the app, and
  takes its pictures (kept in the run's files, not posted on the PR). Every screen with a map has one (#1653: pins vanished on a theme switch). A failure there is a bug
  people would see, and the PR comment says so.
- Only the `.yaml` files directly in this folder are screens flows; `lib/` holds what they share.
- A failing screens flow fails the check, with a picture of where it stopped.
- To check behaviour on every PR, put the steps in `.maestro/ci/smoke.yaml` instead; this folder is for pictures.

Standard flows to reuse when a PR changes these screens (add the `all-screens` label, or touch the flow):
- `home.yaml`: Home, signed in, with the made-up data.
- `account-button.yaml`: your picture in the corner of every tab, with and without a photo, beside a long circle name.
- `account.yaml`: **Your account**, top (with the fade that says there's more), each section below it, the Distances choice pictured both ways, then **Sign out** and the end of the list with no fade.
- `intro.yaml` and `first-circle.yaml`: every drawing of the intro and the first circle (with `dark-screens` when a
  drawing changes).
- `whats-new.yaml`: the What's new card on the map, closed with ×, the page it opens, and its row on **Your account**.
- `sign-in.yaml`: sign-in before the test person is signed in.
- `rules.yaml`: Waybi's rules after signing in, Sign out, and I agree.
- `returning-in-circle.yaml`: someone already in a circle signs in on a fresh install and lands on the map.
- `person-pictures.yaml`: the same people, with and without a photo, on every screen that shows them.
- `live-dot.yaml`: Kai's Live dot on the map, moving, then slowed with its explainer open, and the slowed pin's badge.
- `map-groups.yaml`: eight people at Home side by side, opened around Home, Home's page and Back, and a crowd of 26.
- `map-moving.yaml`: how fast people go on their pictures, two people in one car, **See everyone**, and a page with a long name.
- `reports.yaml`: **Report a problem** from the map and from **Your account**, the form with its picture in and out, **What’s sent**, **Your reports**, a
  question and a fix.
- `report-person.yaml`: **Report Kai** from their page, **What’s sent**, the thanks once the server has it, **Block Kai too**, and
  the report in **Your reports** with no name.
- `person.yaml`: a person's page over the map: Kai on Live, Mom on a break, Kai at School with the bell solid and the alerts it
  opens, Kai last seen 50 minutes ago.
- `place-from-spot.yaml`: **Add this place** from where Kai is: the alerts on a spot that isn't a place yet, naming it, the last
  step, and Gym on top with its alerts on.
- `block.yaml`, `blocked-by-someone.yaml` and `remove-from-circle.yaml`: blocking Kai and undoing it, how it looks
  when Kai blocks you, and taking Mom out of a circle and being taken out of one.
