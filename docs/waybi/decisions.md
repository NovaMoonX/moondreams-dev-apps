# Waybi decisions

The owner's decisions on Waybi, newest first, with her words where we have them. Read this before asking her anything: the answer may already be here. A new decision goes at the top in the same turn it is made, in the PR or lane that acts on it, and the [Waybi status](https://claude.ai/artifact/AJ8muze6SxPuShQLP4x7yx) page's Decisions list is updated with it. A decision that needs its reasons and alternatives written down for later also gets a record in `docs/decisions/` (its README says when), linked from here.

How the lanes work is in [lanes.md](lanes.md).

## Open questions

Questions for the owner that can wait. Each lane adds its own here and on its task, and moves it into the log below once she answers.

- **The update screen's hard block** (#1671, build lane): the gate goes up as soon as Play has a build, hours before phones can update, so for a while people are told to update to a version they can't get yet. Should the gate wait until the update reaches phones (a delay or a check), or is the gap fine for the private beta?
- **Cloud backup for failed builds** (Angelia PR #140): should Expo's cloud back up any failed build on GitHub's machines, PR builds included, or release builds only? PR builds spend the same monthly Expo allowance.
- **Coming back from slowed Live above 25%** (#1686, live lane): Live slows at 20% battery (her rule) and comes back only above 25%, so a phone sitting at 20% doesn't switch every minute. The margin is the live lane's addition; confirm or change it.
- **Which cases make a visit late** (#1707, #1708, live lane): her question of Dec 22, "In what cases could this happen? Can we account for them?", for the late-alert rule below. The live lane answers it.

## Log

### Dec 22

- **The Life360-off day starts at about 10:40 AM, not 9:30 AM** (Dec 22): Life360's background use was restricted at 10:37 AM, so the 24 hours run to about 10:40 AM on Dec 23, and the native tracking PRs (#1681, #1672, #1690, #1693, then #1701 and #1707) wait until her screenshots then.
- **Late arrive and leave alerts** (#1708; her yes at 8:59 AM): a visit under 30 minutes late alerts as it is; from 30 minutes to 3 hours late it alerts with the time it happened; older, or superseded by a newer visit at the same place, it sends nothing. How it works: `algorithm.md` "Visits and alerts".
- **Who sees a person's day history** (#1607, 8:54 AM): "By default, everyone, except those who are sharing Nothing. Respect 'taking a break' as well. Give users the option to turn off personal history for specific users or circles."
- **Live that's slowed by the battery is labelled "slowed"** (#1686, 8:54 AM): "Go with 'slowed' for now. In the UI, make it easily accessible for a user to understand what that means."
- **The Live label window** (#1677, 8:54 AM, agreed): **Live** shows while the spot is under 15 seconds old as the person moves, under 90 seconds while they're still.
- **Units** (8:54 AM): "Generally, we use miles (give users the option to view in km in their settings). When a user is closer, we shift to smaller unit measurements." Never a bare "m"; minutes are "min".
- **How the location algorithm works is kept in the repo** ("ensure the repo is maintaining a doc for how our algorithm works, decision points, improvements over time, etc"): `docs/waybi/algorithm.md`, updated in every PR that changes tracking, detection, sending or Live.
- **The MVP is built in parallel lanes** (her yes at 1:29 AM ET; "Yes, split it up"): phone checks in CI, circle places, Live and **Go Live**, and the main build (her feedback fixes, tracking and the battery test, releases and merges). Waiting PRs get one grouped check on the Mac.
- **Ownership, labels and one merger** ("Set these up"): each lane owns the files listed in `lanes.md`, shared files need a heads-up through the coordinator, every Waybi issue and PR carries a `lane:*` label, and the build lane alone merges, one at a time with the merge lock.
- **Five orchestration changes** ("Do all five"): each lane keeps a handoff note in `/mnt/project-files/waybi/lanes/`; each lane subscribes to its own PRs' activity so CI wakes it; questions that can wait go on the lane's task and into this file; an internal-testing release each evening when anything merged; and required checks on main, set up by the owner (steps in `lanes.md`).
- **Keep moving while waiting on her**: "While something is waiting on me and work is possibly paused, we should also ensure that it continues. For example, it moves on to what can be done in the meantime and doing it at that time won't pose any significant risks or consequences."
- **App Store header and search image** use the Day look, cream and lilac with Pip on a pin; the search image fills its whole card, since an iPhone shows all of it.

### Dec 21

- **Live's pace** (the Live write-up, Dec 21): Live measures every second while moving at any speed and sends every 2 seconds, and slows to the On the map pace at 20% battery or in Battery Saver, never cutting viewers off (#1674, #1675). How it works: `algorithm.md` "Live".
- **Debug details start closed behind a trigger with an icon, in every app** (from #1654): "i don't like how debug details are initially visible. we should have it as a trigger that expands/opens the view. keep this in mind for all apps", then "it should carry an icon as well". A failure's reason stays inside it for debug viewers.
- **Shop and landmark labels on the map and Open in maps** join the beta (#1669).
- **Store screenshots are marketing frames**: one benefit and a short caption per frame on Waybi's plum, eight frames with what sets Waybi apart in the first three, key parts lifted off the screen rather than outlined.
- **Places can be added to circles**: everyone there can use them and set alerts; leaving a circle asks whether to leave your places or take them; search goes through our server; a slider with labeled stops sets the size; nobody sees a new place until it's added to a circle; anyone still in a circle can change places left with it; each circle place has a switch to stop others hearing when you're there; deleting an account asks the same leave-or-take choice.
- **Address search uses Geoapify, not Google**, because Google's terms don't allow its results on Waybi's own map.
- **The Nothing level is explained by its benefit** wherever it appears: you still see where your family or friends are without sharing your own location.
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

- **The tracking rules are written once, in Kotlin Multiplatform**, with a fall back to two native cores if it's painful (#1591): reasons and what would change it in `docs/decisions/2026-12-18-waybi-tracking-core.md`.
- **The MVP**: circles, one-to-one and timed shares, a level and breaks per circle, alerts, 30 days of history, private beta only.
- **The name Waybi and Pip the owl**, on the flat dusk purple `#B4A8CC` (picked over a deeper plum, which was too dark behind the owl); the design board is the source of truth for every screen.
