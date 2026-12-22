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

## Tracking

- [ ] **Tracking test, Start tracking:** asks for location all the time, notifications and physical activity; the tracking notification shows.
- [ ] **Clear the test data:** asks first; **Clear** empties the counters and says "Cleared the test data".
- [ ] **Swipe Waybi away, then restart the phone:** tracking comes back on its own.

## Places

- [ ] **Places, then +, then Use where I am now:** your street shows under it; inside a place already saved, Waybi offers it first (**Open** it, or save another here). (Maestro covers the search path, `places.yaml`.)
- [ ] **Search an address:** suggestions come after three letters, with "Search by Geoapify · © OpenStreetMap" under them; tapping one opens the pin with its name filled in.
- [ ] **Drop a pin with no spot yet:** the map starts on the whole country and says to zoom in.
- [ ] **Move the map under the pin, tap each size label, drag the slider:** the circle follows, the map zooms to keep it in view, and Back with changes asks **Keep editing** or **Discard** (the iPhone's edge swipe is off there).
- [ ] **Which circles:** every circle starts off; turning one on says who will see the place; **Save place** shows it under **Yours**.
- [ ] **A place from someone in your circle:** "Added by …", your **People can hear when I'm here** switch flips at once and stays, and only its maker can change it.
- [ ] **Take your place out of a circle:** a toast with **Undo** puts it back.
- [ ] **Your places** (from **Who hears** on the Yours group): each of your places shows the circles that hear about it, or **Only you**; tapping one opens a sheet with a switch per circle, and **Done** closes it.
- [ ] **Take a place out of a circle, then Undo** (on its page or in **Your places**): a second phone in that circle sees the place come back.
- [ ] **Remove a place:** asks first, then it's gone from Places and the screen goes back.
- [ ] **Map tab:** the picked circle's places (yours among them) show as rings with their picture in the middle; switching circles changes which circle's places show; tapping a picture opens the place.
- [ ] **Leave a circle where you added a place (with someone else still in it):** the sheet names your places and asks **Keep them in …** or **Take them with me**; **Leave …** stays off until you pick. Taken places drop off the circle and stay under **Yours**; left ones stay for the others, and anyone there can change them.

## Units and words on every screen

- [ ] **Distances:** miles by default, kilometres when chosen in settings; close by, the smaller unit (feet, or metres in km mode). Minutes read "min", never a bare number or "m" (owner, Dec 22: "Is this 20 minutes or 20 miles? ... Design should've caught this").

## After it's out

- [ ] **Play's internal testing** shows the new version and it updates over the old one, keeping you signed in and the tracking counters.
- [ ] **What's new** in Play matches `BETA_UPDATE_NOTES.txt`.
- [ ] **The Waybi status page** shows the version as out.
