# Waybi decisions

The owner's decisions on Waybi, newest first, with her words where we have them. Read this before asking her anything: the answer may already be here. A new decision goes at the top in the same turn it is made, in the PR or lane that acts on it The [Waybi status](https://claude.ai/artifact/AJ8muze6SxPuShQLP4x7yx) page doesn't keep decisions; this file does. A decision that needs its reasons and alternatives written down for later also gets a record in `docs/decisions/` (its README says when), linked from here.

How the lanes work is in [lanes.md](lanes.md).

## Open questions

Questions for the owner that can wait. Each lane adds its own here and on its task, and moves it into the log below once she answers.

- **The update screen's hard block** (#1671, build lane): the gate goes up as soon as Play has a build, hours before phones can update, so for a while people are told to update to a version they can't get yet. Should the gate wait until the update reaches phones (a delay or a check), or is the gap fine for the private beta?
- **Cloud backup for failed builds** (Angelia PR #140): should Expo's cloud back up any failed build on GitHub's machines, PR builds included, or release builds only? PR builds spend the same monthly Expo allowance.
- **What counts as Live on the map** (#1677, live lane): how recent a spot must be to show "Live". The live lane's pick: under 15 seconds while moving, under 90 seconds while still.

## Log

### Dec 29

- **When sharing stops, Waybi gets it going again, tells you, and never presses you to change your phone** (11:54 AM to 12:10 PM ET). "Our focus is picking the sharing back up and/or getting the user to do so once the mode is turned off", and "I'd like for us to not force a user to do so. We can just generally inform users that power saving can cause this behavior". Being notified at once has its own switch, **Tell me right away**, "separate from the other notification we're building with back off" (**Keep reminding me**). Others see that someone's power saving is on only while it is, as a mark on their picture, for at most 10 hours without a new spot, and never as an extra line in the list. The mark is a dark battery with a plus ("let's go with 1", 12:27 PM ET), the sign Android uses. Once that mark ends with still no new spot, their page (not the list) says "Sharing may be paused" and "Ask them to open Waybi." until the next spot, so anyone can tell them ("Let's go with 1 for now", 2:23 PM ET). It names no cause, since a stopped phone and one with no signal look the same from outside. No share button: "I think they would just tell the person" (2:28 PM ET). An email to the person is for later. The reason for a gap stays in the person's day for 30 days. Drawings: power-saving-1, 3, 4 and 7.
- **A person's page has a bell in the corner and no stacked buttons** (11:09 AM and 11:26 AM ET, "These look great!"): **Directions** and **Check in** share a row, and the bell replaces the **Alerts** button. The bell is solid only when an alert is on for the place they're at now. It opens the alerts on that place, "either modify the alerts for the current place or create a new place". "Most likely within 50 ft" leaves the page for the help center. As a rule for every screen: "We should also consider/weigh user likely-intent like this."
- **You can add a place from where someone in your circle is now, and they're notified** (11:36 AM ET, "Yes, we should notify them"). It goes in the one circle you saw them in, and only while it shows you their spot. Only the person who added a place can remove it, as before ("I thought only those created by the user can be removed by them"), so nothing new is saved. Anyone can stop alerts about themselves at any place. A place counts only in the circles it was added to, for names on the map and for alerts. Each of these gets a help center answer.

### Dec 28

- **Waybi asks each person once before their circles are notified about arrivals** (10:14 AM ET, "Yes to all", to "may Waybi ask each person once before circles are notified about places they already saved? Nobody is notified until they say yes, and no answer in 14 days counts as no"). The answer is `waybi/settings/{uid}/arrivals`, read only by them and our server. Arrive & leave already says the circle is notified, so picking it is the yes for that circle.
- **A circle may see that someone's arrivals are off** (10:19 AM ET, "Yes to 1", to "may people in the circle see \"Kai isn't sharing arrivals right now\"?"). It learns on or off and nothing more: `waybi/arrivalsOn/{cid}/{uid}`, written by the server, is true or not there. A no, a question closed and a question never answered look the same, and the question says so before anyone picks.
- **A place someone adds to a circle themselves follows that answer too** (10:53 AM ET, "Yes to both"; the question: "should these also follow the new arrivals question?"). This replaces the Dec 21 pick that such a place starts on. Otherwise a circle could read "off" and still be notified about it. Each place's own switch still starts on, and counts once arrivals are on.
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
