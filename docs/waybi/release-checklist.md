# Waybi release check list

Tap through this before a Waybi release merges, on an Android emulator (the Maestro flows in CI, or the owner's Mac session), and again on the owner's phone once the build is in Play's internal testing (`.claude/rules/waybi.md` "How Waybi is checked"). Note anything that fails in the release PR, or as a new issue once it's out.

Each line names what to do and what should happen. A line that the Maestro flows already cover says so, and the run's screenshots stand in for tapping it by hand on the emulator; on the phone, tap every line.

## Getting in

- [ ] **Fresh install:** the welcome from Pip shows, then the four pages. **Skip** and **I already have an account** both reach sign-in.
- [ ] **Sign in with Google:** lands on Home. Light and dark both look right.
- [ ] **Signed up on an iPhone? Continue with Apple** (Android): opens Apple, or says Apple "isn't ready yet" while its Firebase setup is open.
- [ ] **Reopen the app:** it opens signed in, past the intro.

## Questions and sheets

- [ ] **Your account, then Sign out:** the question opens. **Cancel**, a drag down, Back and a tap outside each close it and leave you signed in.
- [ ] **Sign out again:** it opens a second time, and **Sign out** signs you out.
- [ ] **Two questions in a row** (**See the components**, in development builds only, so on the emulator): the second opens after the first is closed by dragging it down.

## Your account

- [ ] **Ways to sign in:** each way you use shows, with **Add** only beside the ones you don't.
- [ ] **Add a phone number:** the code box shows within a few seconds of **Text me a code**; once added, the row shows the number and the reminder card is gone, without restarting the app.

## The map

- [ ] **Zoom in to a street** (light, then dark): shop, cafe and landmark names show small and grey from street level, never at city level, and people's pins stay on top of them.
- [ ] **Open in maps** beside a person whose spot shows: the sheet says how old the spot is; **Open in maps** opens the phone's own map app with a pin labelled "Waybi spot" and a time, never the person's name.

## Tracking

- [ ] **Tracking test, Start tracking:** asks for location all the time, notifications and physical activity; the tracking notification shows.
- [ ] **Clear the test data:** asks first; **Clear** empties the counters and says "Cleared the test data".
- [ ] **Swipe Waybi away, then restart the phone:** tracking comes back on its own.

## After it's out

- [ ] **Play's internal testing** shows the new version and it updates over the old one, keeping you signed in and the tracking counters.
- [ ] **What's new** in Play matches `BETA_UPDATE_NOTES.txt`.
- [ ] **The Waybi status page** shows the version as out.
