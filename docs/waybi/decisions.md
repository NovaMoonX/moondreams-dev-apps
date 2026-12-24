# Waybi decisions

The owner's decisions on Waybi, newest first, with her words where we have them. Read this before asking her anything: the answer may already be here. A new decision goes at the top in the same turn it is made, in the PR or lane that acts on it, and the [Waybi status](https://claude.ai/artifact/AJ8muze6SxPuShQLP4x7yx) page's Decisions list is updated with it. A decision that needs its reasons and alternatives written down for later also gets a record in `docs/decisions/` (its README says when), linked from here.

How the lanes work is in [lanes.md](lanes.md).

## Open questions

Questions for the owner that can wait. Each lane adds its own here and on its task, and moves it into the log below once she answers.

- **The update screen's hard block** (#1671, build lane): the gate goes up as soon as Play has a build, hours before phones can update, so for a while people are told to update to a version they can't get yet. Should the gate wait until the update reaches phones (a delay or a check), or is the gap fine for the private beta?
- **Cloud backup for failed builds** (Angelia PR #140): should Expo's cloud back up any failed build on GitHub's machines, PR builds included, or release builds only? PR builds spend the same monthly Expo allowance.
- **What counts as Live on the map** (#1677, live lane): how recent a spot must be to show "Live". The live lane's pick: under 15 seconds while moving, under 90 seconds while still.
- **Late visits** (#1708, live lane): which of the causes the live lane lists should show a late alert ("Kai arrived at 2:10 PM") and which none.

## Log

### Dec 22, morning list (her answers at 8:54 AM ET)

- **Who sees someone's day** (#1698, live lane): "By default, everyone, except those who are sharing Nothing. Respect "taking a break" as well. Give users the option to turn off personal history for specific users or circles."
- **Visits that reach the server 30+ minutes late** (#1708, live lane): she asked "In what cases could this happen? Can we account for them?" The live lane answers with the cases and a plan; kept, not pushed, until she decides.
- **Ask to check in, Not now and the cap** (#1711, live lane): "That's fine. We should give the person sending the request feedback that it was sent and track and display how many check ins were sent recently to each person." Not now stays private and at most 3 asks an hour reach one person.
- **Point 4 on her list**: "Agreed", as suggested.
- **Live at low battery** (#1686, live lane): "Go with "slowed" for now. In the UI, make it easily accessible for a user to understand what that means." Returning to Live at 25% stands.
- **Units** (#1714 and every screen): miles by default, with kilometres as a choice in settings, and smaller units (feet, or metres for kilometre users) when close. A bare "m" is never used where minutes could be read; minutes are "min". Her words: "Is this 20 minutes or 20 miles? ... Design should've caught this." Design review and the CI screenshot review check units and abbreviations from now on.
- **iPhone push setup** (#1705): "Make this a flag for me to do before that PR is merged." #1705 carries a merge-blocking checklist item for her.

### Dec 22

- **The MVP is built in parallel lanes** (her yes at 1:29 AM ET; "Yes, split it up"): phone checks in CI, circle places, Live and **Go Live**, and the main build (her feedback fixes, tracking and the battery test, releases and merges). Waiting PRs get one grouped check on the Mac.
- **Ownership, labels and one merger** ("Set these up"): each lane owns the files listed in `lanes.md`, shared files need a heads-up through the coordinator, every Waybi issue and PR carries a `lane:*` label, and the build lane alone merges, one at a time with the merge lock.
- **Five orchestration changes** ("Do all five"): each lane keeps a handoff note in `/mnt/project-files/waybi/lanes/`; each lane subscribes to its own PRs' activity so CI wakes it; questions that can wait go on the lane's task and into this file; an internal-testing release each evening when anything merged; and required checks on main, set up by the owner (steps in `lanes.md`).
- **Keep moving while waiting on her**: "While something is waiting on me and work is possibly paused, we should also ensure that it continues. For example, it moves on to what can be done in the meantime and doing it at that time won't pose any significant risks or consequences."
- **App Store header and search image** use the Day look, cream and lilac with Pip on a pin; the search image fills its whole card, since an iPhone shows all of it.

### Dec 21

- **Debug details start closed behind a trigger with an icon, in every app** (from #1654): "i don't like how debug details are initially visible. we should have it as a trigger that expands/opens the view. keep this in mind for all apps", then "it should carry an icon as well". A failure's reason stays inside it for debug viewers.
- **Shop and landmark labels on the map and Open in maps** join the beta (#1669).
- **Store screenshots are marketing frames**: one benefit and a short caption per frame on Waybi's plum, eight frames with what sets Waybi apart in the first three, key parts lifted off the screen rather than outlined.
- **Places can be added to circles**: everyone there can use them and set alerts; leaving a circle asks whether to leave your places or take them; search goes through our server; a slider with labeled stops sets the size; nobody sees a new place until it's added to a circle; anyone still in a circle can change places left with it; each circle place has a switch to stop others hearing when you're there; deleting an account asks the same leave-or-take choice.
- **Address search uses Geoapify, not Google**, because Google's terms don't allow its results on Waybi's own map.
- **The Hidden level (stored as `nothing`, named Hidden on Dec 22) is explained by its benefit** wherever it appears: you still see where your family or friends are without sharing your own location.
- **Builds run on GitHub's free machines**, with Expo's cloud as the backup, an `ota` label and an account-wide build guard; a trial of five release builds first (#1668).
- **The tagline is "Location sharing that feels right."**, and the web page's subheadline names private circles, your dot, arrive and leave notes, and breaks.
- **Firestore daily backups on, kept 14 days; Delete account keeps the shared Moondreams Dev sign-in; PR test builds only with the `eas-build` label** (#1660, #1664).
- **OpenFreeMap's free map tiles for the beta**, with a plan to serve our own map at launch (#1659).
- **Nothing that doesn't need the battery results waits for them**, and the status page changes when work starts.
- **The status page is kept current**: "it should be guaranteed that it's maintained". Every merge, release, test result and decision updates it in the same turn.
- **The web page** lives at apps.moondreams.dev/waybi with its own layout, a Phone apps row on Home, Coming soon store buttons, Delete account in the app done within 14 days, not for children under 13, and the support alias as the contact.
- **Five testing and review changes come before circles**: full `pr-wrap-up` on every PR, Maestro emulator checks in CI (#1533), a check on the Mac before a screen PR merges until then, a release check list, and the check that would have caught it with every bug or piece of feedback (`.claude/rules/waybi.md` "How Waybi is checked").
- **Life360 stays on for the 24-hour battery baseline**, then its location is off for a day.
- **One account per person**; the phone number is asked for after the first circle and can be skipped; a small Apple link on Android.
- **Debug viewers see why a failure happened**: "a dev user should be able to see the reason why".
- **The intro has four pages, including places**, and talks about what people experience, not settings.
- **Plum unDraw art with Pip, an invite link plus a short code, and a MapLibre map.**

### Dec 18

- **The MVP**: circles, one-to-one and timed shares, a level and breaks per circle, alerts, 30 days of history, private beta only.
- **The name Waybi and Pip the owl**, on the flat dusk purple `#B4A8CC` (picked over a deeper plum, which was too dark behind the owl); the design board is the source of truth for every screen.
