# Waybi release check list

Tap through this before a Waybi release merges, on an Android emulator (the Maestro flows in CI, or the owner's Mac session), and again on the owner's phone once the build is in Play's internal testing (`.claude/rules/waybi.md` "How Waybi is checked"). Note anything that fails in the release PR, or as a new issue once it's out.

The release PR (the one that bumps the version) carries the `all-screens` label before its last push, so CI runs every screens flow and not only the ones the PR changes. Without it a release PR changes no flow, both screens parts skip, and its phone checks show green after running only core and live (0.1.6's #1947, Dec 28).

Before the release PR, go through the [agreed list](decisions.md#agreed-features): every row planned for this version is in it, or moved with a reason the owner is told. Read the owner's messages since the last release against the list too, for anything agreed that has no row.

Before merging a PR, and before the release PR, read what each merged PR's server part does to phones still on the last version: it goes live with the merge, while its phone part waits for this release (`docs/conventions/mobile-release.md`, "The backend and installed versions").

Each line names what to do and what should happen. A line that the Maestro flows already cover says so, and the run's screenshots stand in for tapping it by hand on the emulator; on the phone, tap every line.

## Getting in

- [ ] **The rules:** signing in on a fresh install shows **A few rules first** before anything else, and so does the first opening after an update from a version without them. **Read the full rules** opens the page, **Sign out** goes back to sign-in, **Delete account** opens its page and comes back, someone in a circle can **Take a break from all circles** (their circles see it at once), and after **I agree** it isn't shown again, with airplane mode on too.
- [ ] **Fresh install:** the welcome from Pip shows, then the four pages. **Skip** and **I already have an account** both reach sign-in.
- [ ] **Sign in with Google:** lands on Home. Light and dark both look right.
- [ ] **Signed up on an iPhone? Continue with Apple** (Android): opens Apple, or says Apple "isn't ready yet" while its Firebase setup is open.
- [ ] **Reopen the app:** it opens signed in, past the intro.

## Questions and sheets

- [ ] **Your account, then Sign out, at the end of the list:** the list fades at the bottom until its end, and the question opens. **Cancel**, a drag down, Back and a tap outside each close it and leave you signed in.
- [ ] **Sign out again:** it opens a second time, and **Sign out** signs you out.
- [ ] **Two questions in a row** (**See the components**, in development builds only, so on the emulator): the second opens after the first is closed by dragging it down.

## Sharing

- [ ] **Each circle on Sharing says the same as its badge on the map:** switch one to **Hidden**, then take a break from another. Both read the same in both places, and the break says when it ends.
- [ ] **A long circle name** is cut short on its row, and what it sees of you still shows whole.

## Your account

- [ ] **Your picture is at the top right of Map, Places and Sharing,** with a small **You** under it, and opens **Your account** from each. With a photo set it's your photo.
- [ ] **Ways to sign in:** each way you use shows, with **Add** only beside the ones you don't.
- [ ] **Add a phone number:** the code box shows within a few seconds of **Text me a code**; once added, the row shows the number and the reminder card is gone, without restarting the app.

## The map

- [ ] **Zoom in to a street** (light, then dark): shop, cafe and landmark names show small and grey from street level, never at city level, and people's pins stay on top of them.
- [ ] **Open in maps** beside a person whose spot shows: the sheet says how old the spot is; **Open in maps** opens the phone's own map app with a pin labelled "Waybi spot" and a time, never the person's name.

## Tracking

- [ ] **Tracking test, Start tracking:** asks for location all the time, notifications and physical activity; the tracking notification shows.
- [ ] **Clear the test data:** asks first; **Clear** empties the counters and says "Cleared the test data".
- [ ] **Swipe Waybi away, then restart the phone:** tracking comes back on its own.

## Places

- [ ] **Places, then +, then Use where I am now:** your street shows under it; inside a place already saved, Waybi offers it first (**Open** it, or save another here). (Maestro covers the search path, `places.yaml`.)
- [ ] **Search an address:** suggestions come after three letters, with "Search by Geoapify · © OpenStreetMap" under them; tapping one opens the pin with its name filled in. On the first Play release with places, this is the live search's proof (owner, Dec 23: "Wait for Play release").
- [ ] **A place's address:** a place added from a search shows that address under its name, on your phone and on someone else's in the circle; a dropped pin shows "Near" and the street (or, with no street, the neighborhood, park, lake or town) and a place with no address shows its map numbers, like "30.2672, -97.7431" (a long press copies an address or the numbers); and a pin moved far from its address gets the name nearest its new spot. Adding it to a circle says people there will see the address.
- [ ] **Search with larger text:** in the phone's settings, set the font size to the largest, then on a short screen (a folded Fold 8 if you have one) search an address on Add a place and search Places: the search box moves to the top and the results sit above the keyboard; a swipe reaches any beyond the third. The phone checks cover normal text only ([#1844](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1844)).
- [ ] **Drop a pin with no spot yet:** the map starts on the whole country and says to zoom in.
- [ ] **Move the map under the pin, tap each size label, drag the slider:** the circle follows, the map zooms to keep it in view, and Back with changes asks **Keep editing** or **Discard** (the iPhone's edge swipe is off there).
- [ ] **Which circles:** every circle starts off; turning one on says who will see the place; **Save place** shows it under **Yours**.
- [ ] **A place from someone in your circle:** "Added by …", your **People can hear when I'm here** switch flips at once and stays, and only its maker can change it.
- [ ] **Take your place out of a circle:** a toast with **Undo** puts it back.
- [ ] **Your places** (from **Who hears** on the Yours group): each of your places shows the circles that hear about it, or **Only you**; tapping one opens a sheet with a switch per circle, and **Done** closes it.
- [ ] **Take a place out of a circle, then Undo** (on its page or in **Your places**): a second phone in that circle sees the place come back.
- [ ] **Remove a place:** asks first, then it's gone from Places and the screen goes back.
- [ ] **Map with places:** the picked circle's places show as rings with their pictures, people's pins sit on top of them (also after switching light and dark), and tapping a place's picture opens it.
- [ ] **Map tab:** the picked circle's places (yours among them) show as rings with their picture in the middle; switching circles changes which circle's places show; tapping a picture opens the place.
- [ ] **Leave a circle where you added a place (with someone else still in it):** the sheet names your places and asks **Keep them in …** or **Take them with me**; **Leave …** stays off until you pick. Taken places drop off the circle and stay under **Yours**; left ones stay for the others, and anyone there can change them.

## Blocking and removing

- [ ] **Block someone** (a person's page, last row; Maestro `block.yaml`), with a second phone signed in as them: their map loses you within seconds and says "You don't see where they are", with no error. Take a break, end it, and close and open Waybi on their phone: the line never changes. **Unblock** in **Your account**, **People you blocked** brings you both back.
- [ ] **Take someone out of a circle you made:** their phone says "You're no longer in …" once, and the old invite code no longer works.

## Reporting a problem

- [ ] **Shake the phone on the map** (a phone only, an emulator can't be shaken): **Did something go wrong?** opens once. Walking, running for a bus or putting the phone down never opens it. Turning off **Shake to report** on **Your account** stops it.
- [ ] **Report a problem from the map, then Add the picture:** the picture shows the map, the people on it, the buttons and the list, with nothing black or missing. **Take it out** leaves it out.
- [ ] **What's sent:** every line is true of this phone.
- [ ] **Send with airplane mode on:** **Your reports** says it is saved on your phone. Close Waybi, turn airplane mode off and open it: the report goes out by itself, once.
- [ ] **Report someone** (a person's page, last row, **Report**; Maestro `report-person.yaml`): **What's sent** is true, their phone shows nothing, **Your reports** says **About a person** with no name, and the owner's phone is notified that one came in. In the owner's Drive, **Waybi reports about people** has it (the first one makes the folder), with no name in the sheet, and **Waybi reports** doesn't.
- [ ] **A question on a report:** the phone is notified without the report's words, a tap opens that report with Waybi closed or open, and the answer goes out.

## Location and notifications

- [ ] **Location ask, then each refusal** (Maestro `location-ask.yaml`): **Don't allow**, **While using the app** and **Allow all the time** each land where the flow expects, and the last goes on to the notifications ask.
- [ ] **Turn the phone's Location switch off with Waybi open in the background, then open it** (a device check, `.maestro/device/location-phone-switch.yaml`): the blocking screen says location is off for the whole phone, **Turn on location** opens the phone's location page, and switching it back on goes on by itself with tracking running again.
- [ ] **On the blocking screen, Your account:** opens your account, **Sign out** works, and Back returns to the blocking screen.
- [ ] **A friend watching you** while you turn location off: they read why your spot stopped, and it still says so after the tracker's next upload.
- [ ] **Notifications ask after the location ask:** it shows once, and **Not now** keeps it away after reopening Waybi.

## Units and words on every screen

- [ ] **Distances:** miles by default, kilometres when chosen in settings; close by, the smaller unit (feet, or metres in km mode). Minutes read "min", never a bare number or "m" (owner, Dec 22: "Is this 20 minutes or 20 miles? ... Design should've caught this").
- [ ] **Store pictures:** any line of `docs/waybi/store-pictures.md` changed since the last release is a picture to make again (`npm run make:waybi-store-pictures -- <folder>`), show Nova and upload with this one.

## Before 0.1.4 can go out

0.1.4 goes to Play only on the owner's word. These come first:

- [ ] **Required before release: Live keeps going with Waybi closed, on CI's Android emulator.** Go Live in a circle, close Waybi, and check that Live's day keeps renewing and its spot keeps reaching the server with Waybi closed. The fix is [#1805](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1805) (merged Dec 24, 12:18 AM ET); its checks cover the server and the renewal rules, and an emulator flow for the closed app is still to be added. No real phone has run this yet. The owner said 0.1.4 waits for this fix (Dec 23, 10:17 PM ET).
- [ ] **After release: the same on a real phone.** Once 0.1.4 is on Play internal testing, go Live, swipe Waybi away, leave the phone for 60 minutes, part of it walking or in slow traffic, and the person watching still sees **Live**. Share the run log before and after (**Tracking test**), so the hour gives Live's real battery cost at one update a second ([#1792](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1792); not measured yet). The owner only installs from Play, so this comes after the release. Tick it only on that test.
- [ ] **After release: Live lasts past a full day with Waybi closed.** Go Live, swipe Waybi away and leave it closed for a bit over a day (about 26 hours): the person watching still sees **Live**. No check covers the real 1-day limit, since test builds use a 5-minute one ([#1817](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1817)); the owner OK'd that on Dec 24, 12:43 PM ET.
- [ ] **Required: the map opens without crashing on a cold start** ([#1770](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1770)). Close Waybi fully and open it three times: the map shows each time. CI's three-reopen check covers it too. Before this fix, CI's phone crashed now and then as the map loaded after a restart, and a real phone could too.
- [x] **Required: the owner has reviewed the help answers on Live's limits** (approved Dec 23, 11:27 PM ET) in [#1763](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1763) (why Live stops, leaving a circle, Live's battery), since she OK'd [#1805](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1805)'s limits as long as the help center makes them clear.
- [ ] **Required: Live doesn't stop early after two quick level changes** ([#1845](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1845)). The server's copy that the phone reads to keep Live going with Waybi closed now always ends on the newest level and break. Its server check covers runs finishing out of order. After it merges, the function deploy has to finish before 0.1.4 goes out.
- [ ] **Required: a change made with no signal isn't lost** ([#1833](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1833)). In airplane mode, pick **Hidden** in a circle, close Waybi, then turn the signal back on and open it: the circle still shows Hidden, and while offline its page said **Not sent yet**. The owner said 0.1.4 waits for this fix (Dec 24, 7:29 AM ET).
- [ ] **Required: breaks per circle** ([#1721](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1721)). On a circle's page, **Take a break** for **1 hour**: that circle stops seeing you, the page says until when, and your other circles still see you; **I'm back** ends it early. The owner said 0.1.4 waits for it (Dec 24, 7:29 AM ET).
- [ ] **Required: opening Waybi after a gap gets a fresh spot within a minute** (owner, Dec 24, 4:17 PM ET). Leave the phone with Waybi closed long enough that the spot goes stale, then open Waybi: within a minute the person watching sees a new spot and a new time.
- [ ] **Required: viewers see "Last seen …" on an old spot** (owner, Dec 24, 4:17 PM ET). A spot that's hours old never reads as where someone is now, on the map's list, the pin and the person's page. The owner sees the wording and pictures before it merges.
- [ ] **Moved to 0.1.5** (its silent push check failed on the 0.1.4 run, Dec 25; owner: anything not ready moves to the next update): **the sharer is notified when Waybi stops updating, with one tap to fix it** (owner, Dec 24, 4:17 PM ET). For example after Battery Saver, or a permission taken away. The owner sees the wording and pictures before it merges.
- [ ] **What's new names only what's in:** `src/constants/whatsNew.ts` covers what's merged, and a piece left out takes its line with it. The first entry is the one the map's card names, and `whoSeesYou` is true of everything merged.
- [ ] **Target: the missing-permission banner, Physical activity included** ([#1759](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1759)). Deny location, then Physical activity: the map and **Sharing** each say what's missing and how to turn it on. If it isn't ready, the owner decides whether 0.1.4 waits for it.

## Added in 0.1.4

- [ ] **Bottom tabs on your OnePlus 12 and on the Galaxy Fold 8, folded and unfolded:** **Map** and **Sharing** sit fully above the phone's buttons or gesture bar, with large text too (#1761).
- [ ] **Start a circle:** the invite code shows on the ready screen at once, or "Making your code…" for a moment, never an empty box (#1762).
- [ ] **Your account:** Google's and Apple's logos and the phone icon show beside each way to sign in (#1657).
- [ ] **Delete account on a test account:** **Your account**, **Delete account**, **Delete my account** shows the day it runs and **Cancel deletion**; cancelling brings everything back; on the day, the phone signs out with "Your Waybi account was deleted." (#1660; CI runs the closed-app case on every Waybi PR).
- [ ] **Delete account with a place in a circle:** **Your places in your circles** asks, and **Delete my account** stays off until you pick; with **Keep them**, the circle still shows the place as added by someone who left once the account is gone.
- [ ] **Fresh install:** the welcome and the four intro pages draw from the shared pictures, nothing overlapping or cut off (#1663).

## Added in 0.1.7

- [ ] **A circle's picture with no signal** ([#1914](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1914)). In a circle you made, tap **Change picture** and pick one, turn on airplane mode, wait a few seconds and tap **Save**: it says it couldn't reach Waybi and your pick stays. Turn the signal back on, tap **Save** again, and the circle shows it. CI's phone can't lose its signal for this one.
- [ ] **A circle's picture from your own photos** ([#1914](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1914)). In a circle you made, tap **Change picture**, then **Choose your own photo**, pick one and tap **Save**: it shows on the circle's page and on the map's circle button. CI's phone can't open the photo picker.

## Load times, for the next release

- [ ] **Copy this release's tab load times into `.maestro/ci/load-limits.json`**: the release PR's core part writes `load-times.json` (in the run's files) with the middle time of each tab's first open and return. Put them under `release.loads`, with the version in `release.version`, so the next PR's phone checks name any tab much slower than this release (`docs/conventions/mobile-design.md` "Screens show fast").

## After it's out

- [ ] **Play's internal testing** shows the new version and it updates over the old one, keeping you signed in and the tracking counters.
- [ ] **What's new** in Play matches `BETA_UPDATE_NOTES.txt`.
- [ ] **The Waybi status page** shows the version as out.
- [ ] **Tab labels on the owner's OnePlus 12** ([#1855](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1855)): **Map**, **Places** and **Sharing** sit fully above the three buttons. The fix wasn't proven on her phone, and she'll say how they look once 0.1.4 is out (Dec 25, 12:05 AM ET). If they're still cut off, **Your account → Details** shows the numbers to finish the fix.
- [ ] **Invite link on a phone** (#1754, owner: "Can do", Dec 24): send your partner an invite from **Share**; the message shows a tappable `https://apps.moondreams.dev/waybi/join/…` link with Waybi's banner, and tapping it on their phone, with 0.1.4 installed, opens Waybi on **Join with an invite** with the code filled in. If it opens the web page instead, Android hasn't verified the link yet: note it, and use the page's **Open in Waybi**.
