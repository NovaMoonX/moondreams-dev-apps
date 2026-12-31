# Waybi decisions

The owner's decisions on Waybi, newest first, with her words where we have them. Read this before asking her anything: the answer may already be here. A new decision goes at the top in the same turn it is made, in the PR or lane that acts on it The [Waybi status](https://claude.ai/artifact/AJ8muze6SxPuShQLP4x7yx) page doesn't keep decisions; this file does. A decision that needs its reasons and alternatives written down for later also gets a record in `docs/decisions/` (its README says when), linked from here.

How the lanes work is in [lanes.md](lanes.md).

## Agreed features

Every feature the owner agreed to that people don't have yet. A row is written in the same turn as his answer ([pipeline.md](../conventions/pipeline.md) "A feature the owner agrees to goes on the app's list"). **Update** is the version it's planned for, `in 0.1.9` once it's in one, or `later: why, and the day the owner said so or was told`. A check on every PR reads this table (`scripts/checks/agreedFeatures.ts`).

| Agreed | What people get | Issue or PR | Update |
|---|---|---|---|
| Dec 23 | Day history: your own day and its routes | [#1724](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1724), [#1819](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1819) | 0.1.9 |
| Dec 23 | Day history: the day of someone who shares it with you | [#1698](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1698), [#1911](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1911), [#1913](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1913) | 0.1.9 |
| Dec 23 | Signs on the map for walking, running, cycling or in a vehicle | [#1786](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1786) | 0.1.9 |
| Dec 25 | Choose a place's icon | [#2063](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2063) | 0.1.9 |
| Dec 30 | "I only want to see my people" asks whether to end a one-to-one share that is running | [#2076](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2076), [#2070](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2070) | 0.1.9 |
| Dec 31 | The Map tab opens at once when you go back to it, with a check on load times | [#2078](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2078), [#2080](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2080) | 0.1.9 |
| Dec 31 | Your account's buttons don't hide that there's more below, and scroll areas fade at the bottom | [#2090](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2090), [#2081](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2081) | 0.1.9 |
| Dec 31 | Names on the map stay steady when someone's spot updates | [#2085](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2085) | 0.1.9 |
| Dec 31 | "You're sharing again" shows once | [#2090](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2090), [#2086](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2086) | 0.1.9 |
| Dec 31 | Waybi asks for a location at least every 40 minutes while the phone lies still | [#2091](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2091) | 0.1.9 |
| Dec 28 | Ask each person once about arrivals, and say when someone isn't sharing them | [#2004](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2004) | 0.1.10 |
| Dec 27 | Pick what a circle sees of you before you join it | [#1934](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1934) | 0.1.10 |
| Dec 23, again Dec 31 | A See everyone button on the map that fits everyone in the circle | [#2103](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2103), first drawn on [#1788](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1788) | 0.1.10 |
| Dec 23 | What time it is for someone in another time zone | [#1793](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1793) | 0.1.10 |
| Dec 31 | One icon for taking a break ("Feet up"), used everywhere | [#2093](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2093), [#2082](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2082) | 0.1.10 |
| Dec 31 | The rules screen with the drawing on top | [#2093](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2093), [#2083](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2083) | 0.1.10 |
| Dec 31 | A short intro the first time you use Check in, drawings first | [#2094](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2094), [#2087](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2087) | 0.1.10 |
| Dec 31 | Opening Waybi says your own Live is slowed, and why, and lets you keep normal speed down to 5% | [#2100](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2100), [#2088](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2088) | 0.1.10 |
| Dec 31 | A moving person's speed on their picture on the map, and a list that says only where people are | [#2103](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2103), [#2098](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2098) | 0.1.10 |
| Dec 31 | A person's page with no picture on top, and room for a long name | [#2103](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2103), [#2099](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2099) | 0.1.10 |
| Dec 31 | The always-on Android notification's title and body both change with what's true right now, and one of its own shows only when there's something to do | [#2110](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2110), [#2101](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2101) | 0.1.10 |
| Dec 31 | Nobody and no place hides behind another on the map, a tap on people at a place shows the place, a tap on the place opens its page, an opened group stays in one place with how they travel and their speed on one line, and nothing jumps | [#2109](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2109), [#2102](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2102) | 0.1.10 |
| Dec 21 | Go Live for a while with a whole circle, with an end time and a message | [#1678](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1678) | 0.1.11 |
| Dec 23 | Look now: ask to see someone Live for 5 minutes | [#1795](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1795) | 0.1.11 |
| Dec 18 | A fresher spot when you open someone who isn't on Live | [#1603](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1603) | 0.1.11 |
| Dec 29 | Who looked at your location, and later at your day | [#2032](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2032), [#1771](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1771) | 0.1.11 |
| Dec 25 | How long someone has been at a place ("Here for 2 hr") | [#1899](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1899) | 0.1.11 |
| Dec 23 | A help center | [#1763](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1763) | 0.1.12 |
| Dec 28 | Clearer names and words for the sharing levels | [#1758](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1758) | 0.1.12 |
| Dec 18 | Be notified when something seems off (not home by a time, away for days) | [#2068](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2068) | 0.1.12 |
| Dec 23 | Everyone from all your circles on one map | [#1772](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1772) | 0.1.12 |
| Dec 28 | A fresh TestFlight build before the 90 days run out | [#2069](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2069) | 0.1.12 |
| Dec 23 | Live on an iPhone with Waybi closed | [#1807](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1807) | later: needs a real iPhone to test on, agreed Dec 23 |
| Dec 29 | A blocked person can't tell from the saved data either | [#2027](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2027) | later: before the full release; the owner, Dec 29: "Yes, that's fine" for the family test |
| Dec 31 | Scroll areas fade at the bottom in the web apps too | [#2089](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2089) | later: for every web app, no date yet, agreed Dec 31 |

## Open questions

Questions for the owner that can wait. Each lane adds its own here and on its task, and moves it into the log below once she answers.

- **The update screen's hard block** (#1671, build lane): the gate goes up as soon as Play has a build, hours before phones can update, so for a while people are told to update to a version they can't get yet. Should the gate wait until the update reaches phones (a delay or a check), or is the gap fine for the private beta?
- **Cloud backup for failed builds** (Angelia PR #140): should Expo's cloud back up any failed build on GitHub's machines, PR builds included, or release builds only? PR builds spend the same monthly Expo allowance.
- **What counts as Live on the map** (#1677, live lane): how recent a spot must be to show "Live". The live lane's pick: under 15 seconds while moving, under 90 seconds while still.

## Log

### Dec 31

- **"Feet up" is the icon for taking a break** (11:28 AM ET), everywhere a break shows, in 0.1.10 ([#2082](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2082)). He wanted it to say "relaxing, a personal time, me time", not a cup or a pause, which Waybi already uses for other things.
- **The rules screen gets the drawing on top** (11:25 AM ET, "I agree with the rule screen"), in 0.1.10 ([#2083](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2083)).
- **Drive history comes out first, for your own days and other people's** (11:12 AM ET): "Yes to all. Drive history (for myself and others) is the focus, so I want that out first." Both parts are in 0.1.9, and the features found missing on Dec 30 follow from 0.1.10 in the order he was shown. The same yes covers what drive history saves (each trip's route, a copy of the day for each person who may see it, and a server-only record of when someone was Hidden, at Arrive & leave or blocked; all gone after 30 days or with the account), and one more word on each Live update for the signs on the map ([#1786](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1786)).

### Dec 29

- **When sharing stops, Waybi gets it going again, tells you, and never presses you to change your phone** (11:54 AM to 12:10 PM ET). "Our focus is picking the sharing back up and/or getting the user to do so once the mode is turned off", and "I'd like for us to not force a user to do so. We can just generally inform users that power saving can cause this behavior". Being notified at once has its own switch, **Tell me right away**, "separate from the other notification we're building with back off" (**Keep reminding me**). Others see that someone's power saving is on only while it is, as a mark on their picture, for at most 10 hours without a new spot, and never as an extra line in the list. The mark is a dark battery with a plus ("let's go with 1", 12:27 PM ET), the sign Android uses. Once that mark ends with still no new spot, their page (not the list) says "Sharing may be paused" and "Ask them to open Waybi." until the next spot, so anyone can tell them ("Let's go with 1 for now", 2:23 PM ET). It names no cause, since a stopped phone and one with no signal look the same from outside. No share button: "I think they would just tell the person" (2:28 PM ET). An email to the person is for later. The reason for a gap stays in the person's day for 30 days. Drawings: power-saving-1, 3, 4 and 7.
- **A person's page has a bell in the corner and no stacked buttons** (11:09 AM and 11:26 AM ET, "These look great!"): **Directions** and **Check in** share a row, and the bell replaces the **Alerts** button. The bell is solid only when an alert is on for the place they're at now. It opens the alerts on that place, "either modify the alerts for the current place or create a new place". "Most likely within 50 ft" leaves the page for the help center. As a rule for every screen: "We should also consider/weigh user likely-intent like this."
- **You can add a place from where someone in your circle is now, and they're notified** (11:36 AM ET, "Yes, we should notify them"). It goes in the one circle you saw them in, and only while it shows you their spot. Only the person who added a place can remove it, as before ("I thought only those created by the user can be removed by them"), so nothing new is saved. Anyone can stop alerts about themselves at any place. A place counts only in the circles it was added to, for names on the map and for alerts. Each of these gets a help center answer.

### Dec 28

- **Blocking, reporting, removing and Waybi's rules** (1:45 AM CT, "Yes to all"): built as drawn, with the rules text she was sent. A block saves who blocked whom, which only the blocker sees. The person blocked isn't told. The person who made a circle can take someone out of it ([#1940](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1940) blocks and removes; reporting and the rules follow in their own PRs, the rules last, since they promise the other two). Why: [the decision record](../decisions/2026-12-28-waybi-blocking.md).
- **The map frames the others on show, not you** (10:24 AM ET), as a rule for all of Waybi: "I myself am aware of my location and I'm normally checking the app to see where others are. We should always have that consideration for Waybi." With nobody else on show it frames you; Center on me still goes to you. Record: `docs/decisions/2026-12-21-waybi-map.md`.

### Dec 24

- **Status pages show only what matters now, and are rewritten, not appended to, in every app** (4:41 AM ET): "can we rewrite the status page to only mention what matters and for it to be written in a way that's easily readable? Should be a given for all status pages going forward." The rule is `docs/conventions/status-pages.md`.
- **Notification taps** (#1795, 4:28 AM ET, "Yes"): place alerts and check-in replies open the map on that person; a check-in ask opens its own answer screen (#1808).
- **Associated Domains for dev.moondreams.waybi** is done (her step); a step that's hers is explained, what it does and why, in the first ask.

### Dec 23

- **Live help answers approved** (11:27 PM ET, "Yes"): the three answers on Live's limits in #1763, with the unmeasured "While you drive" battery line cut. Help answers like these say "you" ("'you' makes sense for this type of point").
- **Live on iPhone gets its own PR** (11:19 PM ET, "Yes. We can also add a caveat on FAQ"), tested beside Life360 on a real iPhone (#1807); the help center explains the limit until then.
- **Live with Waybi closed: its other limits are fine** if the help center makes them clear (10:51 PM ET, "That's fine, as long as we make it clear in our FAQ", #1805). The permission banner's items are all fine, and a watch-only choice is saved to the account (#1759).
- **0.1.4 waits for the fix that keeps Live on with Waybi closed** (#1805, 10:17 PM ET, "Yes"), and goes to Play only on her word.
- **Day history** (#1724, 10:15 PM ET): a stop can be saved as a place only from your own day. One map on top only if it opens full screen, keeps overlapping paths clear, zooms, can be tapped and shows the time of day; otherwise a small map per trip. Live and On the map viewers see routes, Arrive & leave viewers only arrivals at shared places, Watch only nothing.
- **Look now** (#1795, evening): a 5 min wait before asking the same person again; anyone in a circle can be asked, at any level; **Never** turns the button off with a reason; the Never and Always allow lists live in the Sharing tab.
- **Time zones and addresses** (9:31 PM ET): everyone who sees someone's spot or places sees their time zone (#1793); anyone who sees a shared place sees its address, and a spot with no street uses the next largest name nearby (#1801). Where someone is shows under their name, with Geoapify as backup (#1794). The map crash fix merges with its three known limits (#1770).
- **Live is real time** (afternoon, #1784): it sends every second while moving; dots glide between updates and never guess ahead; everyone with Live access sees speed. Looking asks first by default, with allow and block lists, and an approved look is only for the asker. Walking, running, cycling and In a vehicle signs show only when Waybi is sure; bus and train later. "Live" also means "Looking", a timed ask for real-time spots.
- **Hidden is renamed Watch only**, and each level's battery cost stands out in the picker (#1758). On #1791: the phone's own map search first with Geoapify as backup; miles only over 1 mile and not at a place; Arrive & leave viewers see "At Home"; the viewer's own time first; day history says whose day it is.
- **Delete account keeps the leave-or-take question for places** (#1774, 3:33 PM ET, "Keep the question"); address search is proven on the first Play release with places (#1692, "Wait for Play release").
- **The principles section is only for PRs that change what people get**; a notification is never called "a note", in every app; explanations of how Waybi works behind the scenes go in the help center (#1773).
- **Shared links are real https links** that open the app, with a web page for people without it and a branded preview, in every phone app.

### Dec 22

- **Only key assets must read the same everywhere** (brand, tagline, pictures, documents, store text); explaining words like the intros can differ. The sharing level is named **Hidden**, not Nothing (#1735).
- **Distances in miles by default, kilometers in settings, smaller units up close, never a bare "m"**; the repo keeps a doc of how the location algorithm works (#1730).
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
