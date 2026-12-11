# Waypoint redesign: product draft


Written as the sections that fold into `src/apps/waypoint/PRODUCT.md` (and a short README delta at the end). Where this draft states a fact about today's app, it was checked in the code (file named in brackets the first time). It applies the owner's answers and notes on the prototypes: the trip so far recommends what to do next; Overview's ideas are grouped; a first landing that can't be missed; real flight and boat legs between stops; close-out at 30 and 150; both expense forms redesigned; every other form audited. **The owner's Dec 4 approval:** AI help with planning, several payers on one bill and shared ↔ personal conversion are **on hold** and moved, unchanged, into "On hold (owner, Dec 4)" at the end, and every section that leaned on them now says what it does without them; "Who paid these?" sets a payer per row; an event's to-dos come above its time; "Before you head out" leads the live morning; a new journey, "From ideas to a plan"; and the Wallet card's contents for what is built now.

The journey reads **ideation → planning → during the trip**: people drop ideas (things to do, places to eat, stays to compare), the planner turns them into the plan (from the top-voted ideas, by hand, by quick add or by pencilling something in), and on the trip the plan keeps up with the day.

**Waypoint's own screens carry no emoji at all** (owner: when people choose their own emoji for things in an app, the app uses none of its own, so the two never mix). Event kinds, meals, transit, sections, expense categories, roles and filters are line icons. The one emoji on Waypoint's screens is an event's own mark when a person chose one (Step 3, "An event's mark"). The words here are the words on screen.

---

## Who It Is For


Every change names the person it serves and is walked as that person. A change for one never breaks another's journey.

### The planner (an Admin, the owner on the Phoenix trip)

- **Situation.** Starts the trip with a rough idea of where and when, invites the usual friends, books the flights early, compares stays with the group and books one, then plans the days, often the night before, while four people talk over each other. Replans during the trip when a day goes sideways. On a live trip they are the only one who can change the shared itinerary (`canCreateItem`, `canEditExistingItem` in `utils/roleGuards.ts`).
- **Journey they repeat.** Set what the group wants in a stay and line the candidates up; decide it's time to plan and turn the ideas the group voted up into the days; type or say what the group just agreed ("dinner Fri 7 at Pizzeria Bianco"), or pencil it in ("dinner Fri evening") to decide later; shift things by any amount without a form; undo a mistake and put it back.
- **Level.** Everything.
- **Never wants to see.** A form with a dozen fields to add one dinner; typing an address, hours or a website a picked place already knows; retyping an idea the group already voted for; a question they must answer for every friend because a friend didn't; nagging the group chat about a waiver.

### Sam, along for the trip (an Editor or Commenter)

- **Situation.** Rarely opens the app. Finds things on Instagram, Google Maps or Airbnb and wants to drop them somewhere the group will see; has a couple of things to do before the trip (give their flight, pay back the stay, sign the ATV waiver); on the trip wants to know what's next, what to bring and where the stay is without asking the group chat.
- **Journey they repeat.** Join from an invitation and give their flight on the first screen; paste a link into Ideas and close the app; vote on the two stays the planner shortlisted; see the ideas they voted for land on the days; open the trip, see "Needs you" with their two or three things, answer each in one tap; on a trip morning read "Before you head out" first (sign the waiver, bring a jacket, dinner is smart casual) and glance at the Wallet card for what's next and where the stay is; add photos when asked.
- **Level.** Ideas, Overview, the Wallet card, their own travel, to-dos and dues. Rarely the Timeline.
- **Never wants to see.** Seven cards before the one thing they must do; a packing list spelled out row by row on Overview; a money row that looks like a task list; a vote they can't tell matters; a reminder for something already done.

### Jo, who does their own thing

- **Situation.** Goes off during free time (a sunrise hike, a grocery run for the house) and is happy for others to tag along.
- **Journey they repeat.** Add "hike Camelback 6am Sat just me" or "groceries 5pm" as an event that is theirs, see it on everyone's timeline, see who tapped "I'm in", and get the same reminder, Now pill, Navigate and Wallet line as for any group event.
- **Level.** Their own events and "I'm in" on other people's; otherwise like Sam.
- **Never wants to see.** Their own thing hidden from the people who might join, or needing an Admin to add it for them.

A family member who stays home is served by the printed plan (Step 3, "The printed plan") and never opens the app.

---

## The usefulness test


A feature stays in Waypoint only if it does at least one of these:

- **(a) Saves the planner typing or time.**
- **(b) Tells someone something they would otherwise have to ask the group.**
- **(c) Changes what someone does next:** go, pay, book, pack.

If its only effect is that a record holds more or looks different, it is cut or folded into something that passes. Every feature in the build plan names which of a, b, c it serves, and a reviewer who can't name one flags it. (This paragraph also goes into `.claude/rules/waypoint.md` as one bullet.)

### Verdicts: what is built today


| Feature (today) | Verdict | Serves | What changes |
|---|---|---|---|
| Trips, invite code, join approval, add by email | Keep | b, c | A new trip starts with a short question flow that can invite people from your earlier trips (Step 2, "Starting a trip"). |
| Create trip form (title, dates, time zone, city) | Fold | a | Into the trip start flow. |
| Roles (Admin, Editor, Commenter, Viewer) | Keep | c | One widening: any member but a Viewer adds an event that is just theirs, and anyone says "I'm in" (see Your own thing). |
| Pre-trip Overview: album banner, Members/Checklist pills, Ideas card, packing card, Before the road card, Stays row, Rentals row (seven surfaces, ~1,700px, walked) | Fold | b, c | One "Needs you" list, one block that follows the phase (Ideas while ideating, the trip so far while planning), one row of doors. |
| Live Overview: Now pill, today's agenda, check-in and pick-up cards | Keep and change (owner) | b, c | It must feel different from the pre-trip screen: it leads with now and next, then "Before you head out", then the rest of today (Step 2, "The live Overview"). |
| Live Overview weather card with hourly strip above the agenda | Simplify | b | Below the rest of today, same card; its warnings move into "Before you head out". |
| Trip progress bar ("Day 2 of 4") | Keep and grow (owner) | b | It was folded into the header once; the owner likes it, so it stays at the bottom of the live Overview and becomes a scrubber that previews any point of the trip (Step 3, "The trip scrubber"). |
| Timeline cards, slim logistics rows, day sheet, Meals to plan | Keep | b, c | The day becomes a route (design); desktop cards lose their footer controls. |
| "+ Suggest a change" under every desktop card; event suggestions | Fold | b, c | Into "Other options" on an event. Pending suggestions show as options. |
| Change badges and per-event change history | Keep | b | Also feed the trip History. |
| What's new panel | Keep | b | Archived events leave it (step 1). |
| Announcements | Simplify | b | A live announcement for you also sits at the top of Needs you until dismissed. |
| Ideas board: restaurant and activity ideas, votes, idea to event (`IdeasSection`, `IdeaFormModal`, `IdeaToEventModal`; stay ideas not built) | Keep and grow | a, b | The primary place to drop things: one drop field that grows with what is pasted; Food & drink, Activities and Stays kept as separate groups, as today's views are; stay ideas with criteria and a comparison that says how it is built; ideas feed the days when planning starts, pencilled-in spots and Other options (Step 3b, and the journey "From ideas to a plan"). |
| Stacks ("Everyone arriving") | Fold | b | Into arrival rows. No new stacks; old ones still show. |
| Groups | Fold | a, b | Travel legs into a person's travel; everything else into outings. No new groups. |
| Timeline search | Simplify | a | Shown once the trip has 25 or more events. |
| Timeline View options (8 switches) | Simplify | a | Three: "Only what I'm in", "Hide travel, stays and rentals", "Show archived", plus Reset; "no expense yet" moves to Expenses as a row. |
| Copy as Markdown | Keep | b | Nothing ("Copy for an assistant" on top of it is on hold). |
| Keyboard shortcuts (desktop) | Keep | a | Nothing. |
| Weather per day and its sheet | Keep | b, c | Nothing. |
| Pack for the weather | Keep | c | Folded into the one Packing row in Needs you, with the same sheet; attire adds a "For what you have on" reason. |
| Checklist | Simplify | c | Step 2. |
| Private to-dos | Keep | c | Nothing. |
| Event to-dos and the booking question | Keep and grow (owner) | c | A to-do linked to an event is due before it, by default; it is pushed ahead of time, leads For you, shows on the event's stop as "2 to do" and in "Before you head out", and comes first in the event's details when the viewer has one open. |
| Saving offers an expense and a to-do (`AddRelatedFlow`) | Keep | a | Never opens after a quick add. |
| "No expense yet" tab, "No expense needed" | Keep | c | Design decides how the tab reads as a button. |
| Arrive by | Keep | c | Nothing. |
| Venue hours typed by hand | Fold | a | Filled from the picked place (step 5). |
| Notes, reminders per event | Keep | b, c | Nothing. |
| Travel prompts on Overview (`TravelPrompts`) | Fold | a, b | Into travel info. |
| Fill from a confirmation (`UploadAutofill`) | Keep | a | Also offered in the travel flow. |
| Stays and Rentals screens | Keep | b, c | One "Bookings" door on Overview opens both. |
| Event form | Simplify | a | Quick add and "Pencil in" are the main ways in; the form asks the time zone only when it differs; the "Before / After" lines become the "where it fits" preview, which warns when a time doesn't fit and, when editing, shows where the event moves from and to. |
| Expenses | Keep | a, b, c | The two step 1 fixes, and expected expenses close out once their day has passed (step 1). The layout stays; the three tabs take the new tokens. |
| Shared album link and end-of-day banner | Keep and grow (owner) | c | Visible in every phase: set it up before the trip (start flow, then an Admin's For you row), an Album door, "Add today's photos" each live evening, "Add your photos" after. |
| Pushes (morning note, idea, announcement, 9 PM expense wrap-up) | Keep | b, c | The idea push folds several ideas by one person into one ("Sam added 4 ideas"); the morning note carries the photo ask after the trip and, for the planner, spots still to decide today. |
| Trip city, time zone, date shift, days around the trip | Keep | b | Nothing. |
| Members (a drawer today, `MembersSection`) | Keep and change (owner) | b, c | A full screen, with join requests and invitations on it; each row says how that person is getting there (Step 2, "Members"). |

### Verdicts: what is planned but not built (README "Next", ISSUES.md)


| Feature | Verdict | Serves | Why |
|---|---|---|---|
| Live travel status posts (Issue 21) | Cut (owner) | none | People text each other. Flight status comes from the lookup; a driver's "Running late" moves their own arrival. |
| Stay ideas and stay criteria (Issues 25, 26) | Keep and grow (owner) | a, b, c | The group's criteria and a side-by-side comparison answer "which one do we book?" without a chat thread. Built on a general compare module (Step 3b). |
| Batch plan from ideas (Issue 28) | Fold | a | Into "Start planning" (the top-voted ideas offered day by day), "Add to the plan" from Ideas (several at once) and a placeholder's "From your ideas". |
| Auto-suggested transit between events (Issue 31, #113) | Fold | a, b | Into drive-time connectors: shown, never created as events. |
| Offline support (Issue 32) | Keep, later | c | Not in this plan. |
| My Trips search, filter, sort (Issue 29) | Keep, later | a | Not in this plan; trip tags become one of its filters when it ships. |
| Trip tags (Issue 30) | Keep (owner) | a, b | Helm offers the routine that fits the kind of trip and answers "when's the guys trip?" (a, b). Shown on My Trips; not in the trip's header. |
| Calendar export (Issue 33) | Keep, later | c | Not in this plan. |
| Google Maps link parser (Issue 34) | Fold | a | A Maps link pasted into quick add, Ideas or a location field resolves to the place. |
| Booking link metadata (Issue 35) | Fold | a | Already `useLinkPreview`; an event's links and stay ideas reuse it. |
| Printable trip summary (Issue 36) | Keep and redesign (owner) | b | For a family member at home and the traveller who wants paper: an organised plan, page by page (Step 3, "The printed plan"). |
| Covered-by toggle and multi-currency (Issue 37) | Keep, later | c | Not in this plan. |
| Daily travel effort summary (Issue 39) | Cut (owner) | none | Removed from the roadmap, including the one-line day total an earlier draft kept. |

### Verdicts: what this redesign proposes


| Feature | Step | Verdict | Serves |
|---|---|---|---|
| Soft "No lunch planned" notice; day total on its own line; day total tabs filter rows; archived events leave What's new | 1 | Keep | b, c |
| Expected expenses close out once their day has passed: out of the totals, with "Enter what it really cost" or "Put it back" | 1 | Keep (owner) | b (the totals stop counting money nobody will spend), c (enter what was paid, so dues settle) |
| Trip start flow: where, dates being considered, people from earlier trips, album, tags | 2 | Keep (owner) | a |
| A member's first landing: their travel, then Ideas | 2 | Keep (owner) | c |
| Needs you list, with Money as its own section | 2 | Keep | b, c |
| Packing as one row | 2 | Keep (owner) | c, without misleading: a row per item read as eight separate tasks |
| To-dos due before an event: pushed ahead, first in For you | 2 | Keep (owner) | c (the waiver gets signed without the group chat) |
| Edit a to-do in place; back-to-back and pasted adds; saved custom labels | 2 | Keep | a |
| Hide done; soonest first | 2 | Keep | c |
| To-do due before an event; a "To do on Fri" block only for to-dos due that day with no event; link an event from the to-do | 2 | Keep | c |
| Waiting on (Admins) and Remind | 2 | Keep | b, c |
| Members as a full screen with requests and invitations | 2 | Keep (owner) | b (who's coming and how), c (approve a request) |
| The live Overview: now, next, "Before you head out" | 2 (weather and to-do lines), 5 (what to wear and "won't be back" lines) | Keep (owner) | b, c (bring the jacket, dress for dinner, sign the waiver) |
| The trip so far (one line a day, scales to 10 days) | 2 | Keep | b (where the gaps are) |
| The shared album in every phase | 2, 6 | Keep (owner) | c |
| Event kinds with an Errand | 3 | Keep | a (a grocery run has a home), b |
| Quick add by typing or voice | 3 | Keep | a |
| Pencilled in (placeholders; was "Hold a spot") | 3 | Keep | a (the plan keeps up with talk before the place is known), b (everyone sees dinner is at 7 even before where) |
| Change time: quick shifts, any new time, "Starting now", also shift what's after it, one history entry | 3 | Keep (owner) | a |
| A time that doesn't fit is said on the time step; editing shows where the event moves from and to | 3 (overlap, time there), 5 (travel time, opening hours) | Keep (owner) | b, c (fix it before saving instead of on the day) |
| Move to another day; drag (desktop) and hold-to-select moves (phone) | 3 | Keep | a |
| The empty day: one quiet invitation | 3 | Keep (owner) | b, c, with less noise than the earlier three buttons a day |
| To-dos on the route: "2 to do" on the stop, one quiet notice a day; to-dos first in an event's details | 3 | Keep (owner) | c |
| Replan today | 3 | Keep | a |
| Trip History with honest undo and redo; automatic milestones; named versions | 3 | Keep (owner) | a, b |
| An event's mark: a chosen emoji from a curated set | 3 | Kept at its smallest (owner asked) | none on its own; see "Additions, tested (first set)" |
| The trip scrubber (the "Day 2 of 4" bar, interactive) | 3 | Keep (owner) | b, narrowly; see "Additions, tested (first set)" |
| Every row that names a thing opens it | 2, 3 | Keep | b |
| Outings | 3 | Keep | a, b |
| Other options (replaces suggestions) | 3 | Keep | b, c |
| Your own thing and "I'm in" | 3 | Keep | b, c |
| The printed plan | 3 | Keep | b |
| One drop field for ideas (names, links, pasted lists) that grows with what's pasted | 3b | Keep | a |
| Ideas in three groups: Food & drink, Activities, Stays | 3b | Keep (owner) | b (where should we eat is one tap) |
| Ideas connect to pencilled-in spots, Other options and the plan | 3b | Keep | a |
| Stay ideas, group criteria, compare and shortlist, said on screen how the ranking is built | 3b | Keep | b, c |
| Trip tags, shared with Helm | 3b | Keep | a, b |
| Travel info with flight lookup | 4 | Keep | a, b |
| Arrival and departure markers; arrivals card with flight status; "Going home" | 4 | Keep | b |
| Same flight / same car as someone | 4 | Keep | a |
| Stay, rental and travel forms as short question flows | 4 | Keep | a |
| Place details fill in (hours, website; photo from the website's preview) | 5 | Keep | a, b |
| Links on an event (website, reservation, menu, tickets…), replacing "second link" | 5 | Keep (owner) | a, c (Tickets at the door) |
| The event's photo on its stop, when it has one | 5 | Keep (owner) | b (the place is recognised at a glance), narrowly |
| Drive time between events, from the stay, stop at the stay | 5 | Keep | b, c |
| A travel mode per leg (walk, drive, bike, scooter, transit, boat, flight) | 5 | Keep (owner) | b (the right time between stops), c (the tight-gap warning is true) |
| Avoid tolls / avoid highways | 5 | Keep | b |
| "How far is it?" from where I am | 5 | Keep | b, c |
| Maps app choice | 5 | Keep | a |
| What to wear | 5 | Simplify | c |
| Rental photo (#184), a subtle real-world photo of that kind of car | 5 | Keep (owner) | b (the friend picking up the car knows what to look for in the lot) |
| Rental mileage and gas estimate | 5 | Keep | b, c |
| Wallet card (Apple, Google; Samsung only if it fits unchanged) | 6 | Keep | b, c |
| Stronger photo ask after the trip | 6 | Keep | c |
| From ideas to a plan: "Time to plan?" for the Admin, "Start planning" with the top-voted ideas offered day by day | 3b | Keep (owner) | a, b |
| Everything in step 7 (Plan with me, its doors, pace, ground rules, members watching, Find a place for this, Find stays that fit, Read this listing, Look into this, What I'm up for, Copy for an assistant) | 7 | **On hold (owner, Dec 4)** | See "On hold" |

### Additions, tested (first set)


Every owner note was run through the test. All but one pass; two pass only narrowly, and they are built at their smallest.

- **An event's chosen emoji fails the test on its own.** Picking an emoji changes how a stop looks and nothing else: no typing saved, nothing learned, nothing done differently. What I did: the owner asked for it, so it is kept at its smallest cost: it is never a step when adding (a tap on the stop's mark in the event's details), and the part that does pass is the default: the mark follows the words ("coffee", "walk", "hike" pick the coffee, walking and boot marks the owner liked), which tells everyone at a glance which stop is the hike with no typing (b). No colour, kind or filter hangs on the emoji.
- **The trip scrubber passes narrowly (b).** It answers "where are we sleeping Saturday?" and "when's dinner tomorrow?" without leaving Overview, which the Timeline already answers in two taps. Built small: the preview holds four facts and no actions, and it lives on the live Overview only.
- **The event's photo on its stop passes narrowly (b).** A photo of the place is recognised faster than an icon. It costs no input (it is the photo the place or link already brought), so it stays; a stop with no photo keeps its mark.
- **Ideas in three groups** passes on b only because it makes "where should we eat?" one tap; it is a view, so it adds no data.
- **Everything else passes clearly:** the heads-up, due-before-event to-dos, the time-fit warnings, travel modes, close-out, undo and redo, shifting, the start flow, the first landing, packing as one row, Members as a screen, the album in every phase, the empty day, and the Plan with me doors and pace (now on hold).

### Additions, tested (second set)


| Addition | Serves | Verdict |
|---|---|---|
| The trip so far recommends one next step ("Sun is empty: start there") | a (the planner doesn't scan four days to find the gap), c (one tap into the fix) | Passes |
| Overview's ideas grouped, unvoted first, voted ones gone from the main view | c (vote on what's waiting), b (food and things to do are different questions) | Passes |
| A first landing that can't be missed | c (the newcomer gives their travel and an idea in the first minute) | Passes |
| A flight leg between stops is a real flight from step 4 (number, who is going) | a (the lookup fills the times), b (everyone sees "AS 1234 · lands 11:15 AM"), c (the tight-gap warning is true) | Passes |
| A boat or ferry leg has a departure and an arrival | b, c (the 9:00 ferry is not "40 min by boat" at any time) | Passes |
| Quick picks always take the person's own value | a (no workaround for "20 min" when the picks say 15 and 30) | Passes |
| Watching Plan with me says who changed what, animated | b | **On hold (owner, Dec 4)** with all AI planning help |
| Close-out at scale: batches answered in one go, and "leave the rest closed" | a (75 closed expenses in about ten taps, not 75 sheets) | Passes |
| Several payers on one bill | b, c | Passed; **on hold (owner, Dec 4)** |
| A personal expense can be an estimate | b (Mine's totals stop pretending a dinner is exactly $40) | Passes |
| Total or per person asked as its own question | b (the commonest money mistake, a total typed as a per-person price, stops) | Passes |
| Fill a personal expense from a receipt photo | a | Passes **narrowly**: one amount and a title are quick to type; kept because the reader already exists and it is one row, never a step. |
| Turn a shared expense into a personal one, or back | a, b | Passed narrowly; **on hold (owner, Dec 4)**: delete and retype stays |
| Every other form audited (B8d) | none on its own | A check, not a feature: it adds nothing that has to pass. |

### Additions, tested (third set)


| Addition | Serves | Verdict |
|---|---|---|
| "Who paid these?" sets a payer per row, the batch pick (unset until chosen) as the default | a (a batch with two payers is one screen, not two passes) | Passes |
| An estimate's row takes its amount and its payer together | a | Passes |
| An event's to-dos above its time | c (the waiver is the first thing seen) | Passes |
| "Before you head out" leads the live Overview until the day's first event starts | c (bring it, sign it, before leaving) | Passes |
| **From ideas to a plan.** "Time to plan?" for the Admin; "Start planning" offers the top-voted ideas day by day; members told once | a (the planner adds the group's favourites in a few taps instead of retyping them), b (Sam sees the idea he voted for land on Sat without asking) | Passes. What fails and is left out: an automatic phase change on a date (nobody asked the Admin, so the group would see "planning" with nothing planned), and a push for every idea placed (one push for the start says it). |
| **The Wallet card's contents** (the trip, your way there and home, tonight's stay with its address, the rental, what's next, a link back) | b (where's the stay, when do I land, what's next, without opening the app), c (go: the address opens Maps) | Passes, line by line; what fails stays off: the join code (the holder is already in; b for nobody), money (not a lock-screen fact; a row that looks like a task), confirmation and door codes (a lock screen is not private), other people's private items, and "Before you head out" lines (they change by the hour; the morning push already carries the first) |

---

## How the redesign works


1. **A trip starts with a few questions.** Where, the dates you're considering, who's coming (picked from your earlier trips), an album and a tag; each can be skipped but the dates.
2. **Ideas are where things land.** Paste a link, type a name or drop a list; food, activities and stays sit in their own groups, the group votes, and stays line up against what the group wants in one. When it's time to plan, the Admin starts planning and the top-voted ideas are offered day by day.
3. **Overview says what you need to do.** One "Needs you" list: what's due before an event first, your travel if it's missing, your to-dos, one packing row, votes waiting on you; money sits in its own section.
4. **The checklist is a list you work through.** Soonest first, done hidden, tap to change, add several in a row, due before an event, which pushes and shows on the event's stop.
5. **The itinerary keeps up with talk.** Type or say "dinner Fri 7 Pizzeria Bianco", or pencil in "dinner Fri evening" and decide the place later; shift anything by any amount without a form, and undo or put back from History.
6. **Travel is about people arriving.** A flight number and date fill the rest; the route shows "Sam lands 3:40 PM".
7. **Places fill themselves in.** A picked place brings its hours, website and photo, and the route shows the walk, drive or ride between stops, starting from the stay.
8. **On the trip, Overview is about today.** Before the day's first event, what to bring, sign or wear leads; then what's now and next and the rest of the day. Your trip sits in your phone's wallet (where you sleep, when you land, what's next) and prints as an organised plan for whoever stays home.

(Plan with me, the earlier item 9, is on hold: see the end.)

### The phases on Overview


Overview's second block follows the trip's phase, so the first screen stays within the screen budget (one title, one primary action, about five things):

- **Ideating** (before the trip, until planning starts): Needs you, then **Ideas**: the drop field and the ideas still waiting on the viewer, in three groups (Step 3b, "Ideas on Overview"). For Admins, once a sign says it's time, a "Time to plan?" card leads the Ideas block (Step 3b, "From ideas to a plan").
- **Planning** (before the trip, from the moment planning starts): Needs you, then **the trip so far** with its one recommendation (Step 2, "The trip so far"); Ideas becomes a door whose meta counts what waits on the viewer ("3 to vote on"), else the total ("10 ideas").
- **During the trip** (Day 1 until the end of the last day; from 6 PM the evening before Day 1 the block below reads "For tomorrow"): the live Overview (Step 2, "The live Overview"): "Before you head out" first until the viewer's first event of the day starts, now and next, the rest of today, then Needs you, Money and the weather, and the trip scrubber at the bottom.
- **After the trip:** the photo ask, Money, the trip's cover card linking to the album.

**When ideating becomes planning** (one rule, worked out on read from the trip, never by a job). The trip is planning while any of these holds:
1. **An Admin tapped "Start planning"** (the "Time to plan?" card, or the quiet "Start planning" row at the end of the Ideas block, any time before the trip). This is the normal way: the Admin's call, kept on the trip.
2. **The plan holds 3 events or pencilled-in spots right now** (travel, stays and rentals not counted), the earlier rule, kept so a planner who simply starts adding by hand is never left looking at the ideating screen.
3. **The trip has started** (Day 1): the live Overview takes over whatever the phase was.

The signs that only **ask** (they never flip the phase: a group must never see "planning" with nobody planning) are the date and the votes, in "From ideas to a plan". A hand-built plan that falls back under 3 (a delete, an undo) returns to ideating unless planning was started. The Admin's tap can be taken back from its own toast, or from the trip so far's `⋯` "Back to collecting ideas" while the plan holds fewer than 3 events or spots. The moment is kept on the trip (who started planning and when), so every member's Overview flips together and the trip so far can say "Alex started planning · Feb 21". Planning started with nothing on the plan shows the trip so far with every day "nothing yet" and its empty-day recommendation ("Thu is empty: start there").

The doors row (Bookings, Checklist, Ideas, Members, Album) sits at the bottom in every phase. The Album door shows once a link is set, and always for people who can set one (it opens the album sheet on its link field).

### Words on screen


- **"Plan" is the whole itinerary, never one item** (rules file). A count of items says "things" ("Fri · 4 things"), or names them ("2 events", "1 to decide"); a single item is an event, a stay, a rental, or "this". "Thursday · 2 plans", "6 plans already set" and "Every day has plans" do not appear; their replacements are "Thu · 2 things", "Already set: Arcadia house, the rental, 4 ways there and 6 events" and "Every day already has something".
- **"Pencil in" replaces "Hold a spot".** The owner didn't understand "Hold a spot". A placeholder is called pencilled in, with the action "Pencil in" ("Pencil in dinner", "Pencil it in instead") and, wherever it first appears in a flow, its meaning beside it: "A time now, the place later". On the stop it reads "To decide", as before. "Spots still to decide" becomes "2 still to decide".
- **Doors are named by what they do.** "Replan the rest of today", "Start planning", "Fill Sat", "Add to Sat"; the stay criteria row reads "What matters to us · 6".
- The stray line "the same long form" (seen in the prototype) is removed wherever it appears; the full edit form is just "Edit with all the details".

### Every row that names a thing opens it


A row that names an event, a stay, a rental, a person's travel, a to-do, an idea or an expense opens that thing's details when tapped, wherever it appears: Overview's "Rest of today" (a check-in opens the stay's details, a rental pick-up the rental's, an arrival that person's travel), "Before you head out" (the event it is about, or the to-do), the trip so far (the day), Needs you, the scrubber's preview (the event), History (the change's sheet, which links to the item), and the printed plan's preview. A row that only counts things ("4 arriving") unfolds or opens the list. No row that names a thing is dead text.

### Who sees the redesign: the gates


Two switches in `FEATURE_GATES` (ids `easier-planning`, `wallet-card`, read per person with `useIsGateOpen`):

- **Easier planning** (steps 2 to 5, and 3b). Starts at `testing` (admins only); the owner moves it to `everyone` before the next real trip.
- **Wallet card** (step 6). Starts at `everyone`.

The third, **Plan with me** (`plan-with-me`), belongs to the held AI planning help and is not created until the hold lifts (see "On hold").

**A gate decides which screens and planning controls a person gets, never what data exists or who can see it.** Anything someone inside a gate creates shows to everyone on the trip in today's read views: an outing as its stops, an arrival as a slim travel row, an Other option under its event, a pencilled-in spot as an event titled "Dinner (to decide)", a stay idea as an idea with its link, a trip tag on My Trips, an event's several links as its website and booking link. Server lookups check the gate on the server. Running for everyone once their step ships: entering your own travel (only the flight lookup is gated), "I'm in", the trip tags' share with Helm (data, not a screen), the push for a to-do due before an event (a push, not a screen), and the close-out of expected expenses (step 1: it changes the totals everyone sees, so it can't follow a screen gate; it is drawn in today's Expenses screen). Step 1 fixes have no gate, and the earlier money work joins them (Step 1, "Paying, and the expense forms"): personal estimates change what everyone's totals say, and two expense forms kept side by side behind a gate would drift, so the redesigned forms ship to everyone. The phase change from "Start planning" is data (a moment on the trip), so a member outside the Easier planning gate sees today's Overview unchanged; the ideas placed show to them as ordinary events, and the push opens their Timeline on the first day with something placed.

**Nobody outside the gate loses anything.** Today's forms keep working outside the gate and save into the new shapes, so what they write reads right inside it: editing an event's link edits its first link and keeps the rest; picking a place for a pencilled-in spot decides it; setting a time on a part-of-day event replaces the part of day. Today's Group, Stack and Suggest a change stay for them too: a group or a stack they make is an outing, and a suggestion is an Other option. Entering your own travel is open to everyone ("Your travel" in the trip menu, and a slim arrivals row on today's Timeline), so the Wallet card can carry anyone's way there and home.

---

## Step 1: Fixes, In Detail


No gate. Serves the planner (a, c) and everyone who reads the totals (b).

- **"No lunch planned" becomes a soft notice.** Today it is a tiny muted "+ No lunch planned" link in a day (TimelineSection). It becomes a soft notice line inside the day, "No lunch planned for Sat", with "Add lunch" (opens a dining event for that meal at 12:30, as today) as a small rounded chip with an icon, never a text link, and stays editors-only, with the trip menu's "Meals to plan" unchanged. Zero meals watched: no notice. One missing: one line. Two missing on one day: one line, "No lunch or dinner planned for Sat", with "Add lunch" and "Add dinner". (Once step 3 ships, the notice's second chip is "Pencil in lunch", which makes a lunch placeholder; see Pencilled in.)
- **A day's expense total on its own line on phones.** In the Expenses day divider at 390px the total sits on a second line under the day label, right-aligned, so a range ("$120–$180") never squeezes the label. From `sm` up it stays beside the label.
- **"Each day's total" also filters the rows.** Paid shows only paid expenses in each day, Expected only expected ones, Total all. A day left with no rows under the filter shows "Nothing paid yet this day" / "Nothing expected this day" in one muted line rather than vanishing.
- **Archived events leave What's new.** An archived event drops out of the panel and its count; unarchiving brings it back if it is still within the panel's window.

### Expected expenses close out


**The problem.** An expected expense (status Expected: a known price not yet paid, or an estimate "$120–$180") stays in the totals forever if nobody comes back to it. After the trip the hero numbers still count a dinner that cost something else, or a tour that never happened. Today's 9 PM wrap-up (`sendExpenseWrapUp`) names that day's expected expenses to the Admins, and nothing happens after it.

**Which expenses.** Every trip expense still marked Expected, exact or estimate, and the person's own personal expenses marked Expected (they close for that person only). Paid expenses never close.

**Its day.** The expense's own trip day; with none, the day of what it is linked to (an event's day, a stay's check-out day, a rental's return day); with neither, the trip's last day ("closes when the trip ends").

**When.** Once its day is over: at midnight trip time at the end of that day. The 9 PM wrap-up still comes first, so the Admins get one evening to enter amounts before anything closes. A day before the trip (a deposit on Day −2) closes the same way.

**The states.**

| State | Counted in the totals? | What the row says | Who can move it |
|---|---|---|---|
| **Expected** | Yes, as Expected (as today) | As today | As today |
| **Closed** (automatic) | No: it leaves Paid, Expected and Total in every view (Per person, Group, Mine), and the day totals | "Closed · its day passed without a final amount" | Anyone who may mark it paid or change it (`canChangeExpense`: Admins, Editors, its author; a personal one, its owner) |
| **Paid** (from "Enter what it really cost") | Yes, as Paid | As today | As today |
| **Expected again** (from "Put it back") | Yes, as Expected | As today | As today |

**The two offers,** on a closed expense's row details, for the people who may change it (everyone else sees the closed row read-only):
- **"Enter what it really cost"** opens the Mark paid sheet ("Who paid for …?", one payer or "Each paid their own"; an estimate's amount starts empty with the range shown as a hint, "You expected $120–$180"; see "Marking it paid"). Saving makes it Paid, so dues work as today.
- **"Put it back"** returns it to Expected, for something still coming ("We pay the tour on the way home"). Put back before the trip ends, it closes again when the trip ends; put back after the trip has ended, it never closes again on its own.
- Deleting stays where it is today (the expense's own Delete), for something that never happened.

**Where closed expenses show.**
- **Expenses list:** in their day as today, folded into one quiet line per day, "2 closed · Show", and in a fold at the end of the list, "Closed · 2", with one help line: "These were expected on days that have passed. Enter what they cost, or put one back if it's still coming."
- **Money in Needs you** (step 2): for the people who may change them, one row, "What did 2 expenses cost?" with the titles in its meta ("Cubs tickets, Groceries"), opening the Closed fold. Never one row per expense.
- **The morning push** (step 2 ships the line; the push exists): the Admins' 8 AM push the morning after adds one line, "Closed 2 expected expenses from yesterday: enter what they cost", inside the push they already get, so it costs no extra push.
- **"No expense yet"** does not come back on the linked event: a closed expense still exists and is still linked.

**Early payments.** A closed expense keeps any early payment made toward it, held by the person it was sent to, exactly as while it was expected; until it is returned, the expense is answered from its own Mark paid sheet, never in a batch. Its row says "Jordan paid you $40 early", and the Dues summary's notice for the recipient reads "ATV tour was closed with $40 Jordan paid you early. Enter what it cost, or send it back."

**Zero / one / many.** Zero closed: no fold, no row. One: "1 closed · Show" in its day and the Needs you row names it ("What did Cubs tickets cost?"). Many: one fold at the end, "Closed · 6"; the scale trip's 150 expenses close in one pass with one push line.

### Close-out at scale: 30 and 150


**The real input.** A normal trip closes a handful (Phoenix: Cubs tickets on Sun Mar 14). A long or big trip closes many at once: a 10-day trip with 30 expected expenses closes 3 a day and about 12 by the end; the scale trip ("Big Group Reunion", 150 expenses, half of them estimates) closes about 75 by the last day. Answering 75 one sheet at a time is the bug (`docs/conventions/product.md` "Every list that piles up has its bulk end"). Most of them fall into a few shapes that can each be answered in one tap.

**Who is asked.** Not every Editor (on the scale trip that is a hundred people nagged about the same 75 rows). The Money row and the push line go to: the Admins, and the expense's creator. An expected expense has no payer until it is paid, so nobody is asked as "its payer". Everyone else who may change it (`canChangeExpense`) still sees the Closed fold in Expenses and can act there, unasked. Each person's row counts only what they are asked about, plus their own closed personal expenses ("What did 4 expenses cost?").

**Where it opens.** Up to 3 closed: the card and rows as above, each opening its own two offers. **From 4:** the card reads "What did 12 expenses cost?" · "Expected $1,840 · not counted now" with one button, **"Go through them"**, which opens **"Settle what closed"** (a page-sized `Subview`): the title, the line "These days have passed. Answer what you can; anything you leave stays closed and out of the totals.", progress ("8 of 12 answered"), then the batches below, each a section that disappears once answered. The scale trip's 75 open the same screen, each section's list mounted lazily, with a search from 8.

**The batches, in order** (each answerable in one go; the order is "least typing first"):

| # | Batch | What it holds | Answered in one go by | Copy |
|---|---|---|---|---|
| 1 | **Who paid these?** | Exact amounts (not ranges); an expected expense never has a payer yet | All rows ticked to start, each showing its amount with its basis ("$164 total", "$40 each"). The pills at the top set **the batch's payer**, which **starts unset** ("Pick who paid": each member, "Each paid their own"); a row has no payer until the batch pick or its own chip sets one. Its payer shows at the row's end ("Theo", or "Pick" while unset) and a tap opens the same pills for that row only, so a row set this way keeps its own payer when the batch pick changes. One button saves the rows that have a payer, saying how they split: **"Mark 5 paid · 3 by Theo, 1 by Sam, 1 each their own"**; a row with no payer stays closed | "Who paid these 5?" |
| 2 | **What did these cost?** | Estimates (ranges) | **Each row holds both answers side by side:** the amount box, labelled "each" or "total" from the expense, the range as its hint ("$120–$180"), and its payer chip (the batch's payer once picked, else "Pick"; a tap changes it for that row). The number keyboard's Next moves down the list. **"Save 4"** saves the rows with both an amount and a payer, each by its own payer, and leaves the rest closed | "4 were estimates. What did each cost, and who paid?" |
| 3 | **Just yours** | The viewer's own closed personal expenses (nobody else sees them) | The amount box alone, with the range as its hint when it was one; no payer, since a personal expense is the person's own. **"Save 2"** saves those with an amount | "Just yours · 2" |
| 4 | **Still coming** | Anything the person ticks from any batch | Select rows → **"Put back 2"** (Expected again, counted again) | — |
| 5 | **Didn't happen** | Anything the person ticks | Select rows → **"Delete 2"**, one confirm naming them ("Delete Kayak rental and Spa day? Nobody owes anything for them.") with Undo in the toast | — |

**One payer per expense** (several payers are on hold): each row is paid by one person, or "Each paid their own". A bill two people split is entered as one payer and settled between them outside the app, as today.

**The basis is always named.** Every amount, shown or typed, in Settle what closed and in Mark paid says whether it is each person's share ("each", an expense priced per person) or the whole bill ("total"), and saving keeps the expense's own basis: $40 each for a tour priced per person is saved as $40 each, never as a $40 total.

Batches 4 and 5 are actions on a selection (the select mode of `useSelection`, a pinned `SelectionBar` with Put back and Delete), available in every section, not sections of their own. A closed expense with an early payment not yet returned is never in a batch: its row opens its own Mark paid sheet, with the early-payment warning that sheet already shows.

**Ending it.** At the bottom: **"Leave the rest closed"** · "They stay out of the totals. You can still enter them from Expenses." It ends the Money row and the card for this person until something new closes. A closed expense is an honest resting state, so leaving it is never a failure.

**The push at scale.** One line in the Admins' morning push, whatever the number ("Closed 14 expected expenses from yesterday: enter what they cost"); the creator of an expense that closed, when not an Admin, gets the same line for theirs ("2 you added closed yesterday: what did they cost?"). Never one push per expense.

**Zero / one / many.** Zero: nothing. 1 to 3: the card and the rows. 4 to 30 (a batch 1 with two payers is answered in one pass, the second payer set on its row): "Go through them", usually batches 1 and 2 with a few rows each. 150 (75 closed): the same screen; batch 1 holds the exact ones, answered with one payer pick and one tap, batch 2 the estimates, and "Leave the rest closed" ends it.

---

## Paying, and the expense forms


No gate (see "Who sees the redesign"). Serves the planner (a), Sam (b, c) and whoever paid (b). Built with step 1, after the close-out, because "Enter what it really cost" opens Mark paid. **An expense has one payer, as today** (or "Each paid their own"); several payers on one bill is on hold (see the end).

### Marking it paid


Today's one-payer `MarkExpensePaidModal`, restyled, with one addition: an estimate asks its amount first. It is also what "Enter what it really cost" opens.
- Title "Who paid for Dinner at Pizzeria Bianco?"; meta "$300 · split among 5".
- An estimate first asks **"What did it come to?"**: one money field, "You expected $250–$350" as its hint.
- The amount box, here and for a closed exact expense, names its basis from the expense: "each" for one priced per person, "total" otherwise; saving keeps that basis.
- **"Who paid?"** as pills: "I paid it" (preselected), the other members, "Each paid their own".
- When the payer is someone else, the line under it stays ("Once it's marked paid by Alex, only Alex can change or delete it").
- Early payments are said in the sheet before saving, as today ("If Sam isn't who paid, they'll still owe it back").
- A receipt split (`ReceiptSplitScreen`) ends on the same one-payer "Who paid?".

### The group and personal expense forms: what differs today


Read from the code: adding a shared or a personal expense is one form, `ExpenseFormModal` ("Just me" turns it private in place); editing a personal one is a second form, `PersonalExpenseFormModal`. Every gap between them, and the owner's two:

| # | Gap | Group (shared) | Personal |
|---|---|---|---|
| 1 | **An estimate (owner)** | Exact amount or Estimate (a range) | Exact only: picking "Just me" turns a range into one amount (it keeps the highest), the editor has one amount box, and the record has no range fields |
| 2 | **Total vs per person (owner)** | A small "Switch to per person" link at the right of the amount's label; the worked line is 12px muted under the box; Total is the default, so a $116 ticket price typed into "Total amount" silently becomes $23.20 each | Not asked (one person), correct |
| 3 | Itinerary link | Linked; "Linked to" summary with Change and Remove link | Only "Filled in from" when adding; the editor has no link and no "What's it for?" at all |
| 4 | Paid or not | Never in the details form; "Add and mark paid" when adding; Mark paid / Mark as unpaid in the expense's details | A "Paid / Still to pay" bar with Mark paid / Mark as unpaid **at the top of the editor** (disabled while the form is dirty) |
| 5 | Changing who it's for | Hidden when editing (only Edit split) | Can't become shared; a shared one can't become personal: delete and retype (stays so: conversion is on hold) |
| 6 | Trip day | An "Add to this expense" chip, hidden when the link has a day | Always a `Select` |
| 7 | Group | A chip | None (right: groups are shared) |
| 8 | Receipt | "Split a receipt" | Nothing: a personal receipt can't even fill the amount |
| 9 | Dining defaults to an estimate | Yes | No (no estimate) |
| 10 | Unsaved work | No draft kept in the form itself | A draft (`useFormDraft`) and "Draft restored" |
| 11 | Money entry | A plain number field | A plain number field; neither uses `MoneyInput` |
| 12 | A row's tap | Opens the details (split, payments, actions) | Opens the editor straight away |
| 13 | Close-out | "Enter what it really cost" / "Put it back" on the details | Closes too, but the editor has no place for the two offers |
| 14 | Emoji | Kind filters and "Who's this for" pills carry emoji | "Paid" / "Still to pay" carry emoji |

### The redesigned group expense flow


Adding is a short `QuestionFlow` in the `FormSheet` drawer (one question per step, a choice advances by itself, Back on every step, the footer button names what it will do). Editing stays a form with every answered field open. Copy is what shows.

1. **"What's it for?"** (skipped when the trip has nothing on it). The events, stays and rentals with no expense yet as pills (two rows, "Show all 14", a search past 12), under thin kind filters with icons (All, Travel, Activities, Food & drink, Errands, Stays, Rentals, Other; one with nothing is hidden). Below them, side by side as rows (every way in at once, `product.md` "A new record asks how to start"): **"Something else"** · "Type a title" and, for Admins and Editors, **"Split a receipt"** · "Take a photo; an AI reads the items". A pick fills title, day and category and shows as the "Linked to" summary (its own title, kind icon and day; Change; Edit title or category).
   - "Something else": **"What was it?"**, the title (placeholder "Groceries at Sprouts") and the category pills in their fixed order, then Next.
2. **"Who's it for?"** "Everyone · 5", "Some of us", "Just me". "Some of us" shows the people as pills (at least one). "Just me" turns it into a personal expense in place, keeping what was typed, with the line "Only you can see this. It stays out of everyone's list, totals and dues." and continues as the personal flow (below) from its step 3.
3. **"How is it priced?"** (only when 2 or more share it) Two answers, each with an example worked from this trip and this expense's people:
   - **"One price for all of us"** · "Like the $300 dinner bill"
   - **"A price for each person"** · "Like $116 a ticket"
   Not preselected (the owner's bug was the silent default), except where the item says which: a linked stay or rental is "One price for all of us". It advances on the tap, so it costs one tap, and on every later step the price's label carries it ("Per person · Change").
4. **"Do you know the amount yet?"** "Yes, exactly" / "Roughly" (a range). A Food & drink pick starts on "Roughly" (a bill is rarely known ahead), as today.
5. **"How much?"** `MoneyInput`, labelled by step 3: "Total for everyone" or "Each person pays"; "Roughly" shows "From" and "To". Under it, the worked numbers as rows, body size, never a 12px line:
   - Total: "$300 total · ÷ 5 people · = $60 each"
   - Per person: "$116 each · × 2 people (Theo, Jordan) · = $232 total"
   - A range: "$250–$350 total · = $50–$70 each"
   - A custom split from editing: "Shared with amounts you set" (and, when a price change will reset it, "Your custom split starts over as an even one" before saving).
6. **"Paid yet?"** "Not yet" · "I paid it" · "Someone else paid". The last opens the members as pills, plus "Each paid their own" (one payer, as in "Marking it paid"). With "Roughly" picked, any paid answer first asks "What did it come to?", because a paid expense has one amount. Replaces "Add and mark paid".
7. **The last step** holds the summary ("Dinner at Barrio Café · Fri, Mar 12 · $300 for 5 · not paid yet", each part tappable back to its step) and the "Add to this expense" chips: Trip day (hidden when the link has one), Group, Note. Footer: **"Add"** ("Add as paid" when step 6 said paid).

Kept from the rules file: the "Linked to" summary and Change; picking another item replaces only what an item filled; "Choose from your itinerary" after "Something else" keeps the typed words; flipping "Who's it for?" never returns to step 1; "Use the itinerary item title / day"; a dirty editor's Mark paid says "Save your changes first"; Mark paid and Mark as unpaid as transactions; a price change resets a custom split, said first. The form keeps a draft through the phone closing the app (`useFormDraft`), like the personal one.

**Editing** a shared expense: one form, all fields open in step order (what it's for, who it's for, how it's priced, the amount, the chips), payment never in it (Mark paid lives in the details). A shared expense stays shared (moving it to personal is on hold; delete and retype, as today).

### The redesigned personal expense flow


The same flow and the same look, never a second form. Reached by "Just me" in step 2, by "Add" in "Just for me", and always for a Commenter (who skips step 2).

1. **"What's it for?"** Every item on the itinerary (not only those with no expense), as in the group flow; a pick fills title, day and category ("Filled in from Dinner at Barrio Café"; nothing is linked, since the expense is private). "Something else" asks the title and category. Third row: **"Fill from a receipt"** · "An AI reads the total and the date. The photo isn't kept." (the shared reader, `@/lib/receipts`; fills the title from the merchant, the amount and the day; no item split).
2. (Skipped: it is yours.) The line "Only you can see this. It stays out of everyone's list, totals and dues." heads every later step.
3. (Skipped: no total vs per person for one person.)
4. **"Do you know the amount yet?"** "Yes, exactly" / "Roughly" (a range). **New: a personal expense can be an estimate**, and a Food & drink pick starts on "Roughly", as in the group flow.
5. **"How much?"** `MoneyInput` ("Amount", or "From" / "To").
6. **"Paid yet?"** "Not yet" / "I paid it" ("Roughly" asks "What did it come to?" first).
7. The summary and the "Add to this expense" chips (Trip day, Note). Footer "Add" / "Add as paid".

**A personal expense's row opens its details**, like a shared one (gap 12): the amount, day, "Filled in from", note, and the actions: **Mark paid** / **Mark as unpaid** (the editor no longer carries the paid bar, gap 4), the close-out's two offers when closed (gap 13), **Modify**, and Delete in `⋯` (sharing it with the trip is on hold; delete and retype, as today). Mine's totals count a personal estimate's range like a shared one's.

**Rules-file bullets that change** (`.claude/rules/waypoint.md`, rewritten at the docs fold):
- "Emoji carry meaning" and "Theme"'s last sentence: superseded by "Waypoint's own screens carry no emoji".
- "A price says who pays it, in one question": total or per person becomes its own question with worked examples; the "Switch to per person" link goes; the worked line is rows at body size.
- "An expense asks what it is for first, then reveals the rest in stages": the stages become the seven steps; kind filters are icons; "Add and mark paid" becomes the "Paid yet?" step; "a personal expense … never asks who it is for" stays; "Just me" no longer turns a range into one amount.
- "Personal expenses are private and added on top": a personal expense can be an estimate and its row opens details.
- "The Expenses view reads in three matching blocks": rows lead with the category's icon, not an emoji.
- "Forms ask little up front": the expense form, adding, is a question flow inside its `FormSheet`.
- Unchanged: "A paid expense is its payer's", "Expenses can be paid early", "Paying back is marked by either side" (several payers are on hold), "The split editor has two answers", "Split presets fit the group", "A receipt splits item by item" (it ends on "Who paid?"), "'No expense yet' says what is missing", "A plan can say it needs no expense", "A linked expense offers to follow its item".

### Every other form (B8d)


Enumerated from `src/apps/waypoint/components`. Design draws the ones marked restyle or redesign; behaviour for each redesign is in the section named.

| Form (code) | Verdict | Why, from the person's side |
|---|---|---|
| Create trip (`CreateTripModal`) | Redesign | The start flow (Step 2): one empty trip after a form was where the owner got stuck. |
| Trip title (`EditTripTitleModal`) | Restyle | One field; nothing wrong but the look. Moves into trip settings. |
| Trip dates (`EditTripDatesModal`) | Restyle, one row added | "What happens to your plans?" works; it gains the "These dates might change" switch so the start flow's answer can be undone. |
| Trip city (`EditTripCityModal`) | Restyle | Works; moves into trip settings. |
| Trip cover (`EditTripCoverModal`) | Restyle | Works. |
| Meals to watch (`EditTripMealsModal`) | Restyle | Works; it now also feeds the trip so far's "No dinner on Sat" recommendation. |
| Announcement (`AnnouncementFormModal`) | Restyle | Short and clear. |
| Add member by email (`AddMemberByEmailModal`) | Redesign | Folds into Members' "Add people" (from your trips and by email), so a past co-traveller isn't retyped (Step 2, Members). |
| Join with code (`JoinWithCodeModal`) | Keep | One field, already short. |
| Join request / invitation (`JoinTripModal`, `EmailInviteJoinModal`) | Restyle | Works; emoji leave. |
| Let someone in (`PendingMembersPanel`) | Redesign | Becomes the "Let in" card on Members (Step 2). |
| A member's role (`MembersSection` drawer) | Redesign | The member's sheet on the Members screen (Step 2). |
| Checklist item (`ChecklistItemFormModal`) | Redesign | Edit in place, several in a row, paste a list, "Before an event" (Step 2, The checklist); "Complete by" quick picks take any day (Quick picks, Step 5). |
| Event (`EventFormModal`) | Redesign | Quick add and Pencil in are the ways in; the form is "Edit with all the details" with the where-it-fits preview, links, attire (Step 3). |
| Travel leg fields in the event form (`TransitDetailsFields`) | Redesign | Arrivals and departures become a person's travel (Step 4); a flight or boat between stops reuses it (Step 5, Flight and boat legs). A Travel event during the trip keeps the fields, restyled. |
| Group (`EventGroupModal`) | Redesign | An outing (Step 3). |
| Stack (`EventStackModal`) | Fold | No new stacks; an old one reads as arrivals or opens read-only. |
| Suggest a change (`EventSuggestionFormModal`) | Redesign | "Add another option" (Step 3, Other options). |
| Idea (`IdeaFormModal`) | Restyle, Stay kind added | The drop field is the main way in; the form stays for adding by hand (Step 3b). |
| Idea to event (`IdeaToEventModal`) | Redesign | "Add to the plan" opens quick add filled (Step 3b). Done behind Easier planning (`IdeaToPlan`); the modal stays outside the gate until graduation. |
| Stay (`StayFormModal`) | Redesign | A question flow; "We booked this one" fills it (Step 4, Step 3b). |
| Rental (`RentalFormModal`) | Redesign | A question flow with the car photo and its size for gas (Steps 4, 5). |
| Shared album link (`SharedAlbumLinkModal`) | Restyle | Leads with "Open album" (rules file); works. |
| Expense (`ExpenseFormModal`) | Redesign | Above. |
| Personal expense (`PersonalExpenseFormModal`) | Redesign | Above; it becomes the same flow. |
| Split (`ExpenseSplitModal`) | Restyle | Two answers and presets work; set amounts get a running "$20 still to place" line like Mark paid's. |
| Mark paid (`MarkExpensePaidModal`) | Restyle, one step added | One payer as today; an estimate asks its amount first (Marking it paid). |
| Paid early (`EarlyPaymentModal`) | Restyle | Works. |
| Who's paid you back (`PaidBackSheet`) | Keep | Owner-designed. |
| Receipt split (`ReceiptSplitScreen`, `ReceiptPhotoStep`, `ReceiptSplitEditor`) | Restyle | Works; it ends on the one-payer "Who paid?"; the tip already offers "Other amount". |
| Link an expense / a to-do (`LinkExpenseSheet`, `LinkChecklistSheet`) | Keep | Pickers that work. |
| Saved: add the rest (`AddRelatedFlow`) | Keep | Never after a quick add (Step 3). |
| Delete an event (`DeleteEventChoices`) | Keep | Says what goes with it. |
| View options (`TimelineViewOptions`) | Redesign | Down to three switches (verdicts). |
| Packing suggestions (`PackingSuggestionsEntry` sheet) | Restyle | Opens from the one Packing row (Step 2). |
| Fill from a confirmation (`UploadAutofill`) | Keep | Lives inside the travel, stay and rental flows. |
| Day sheet (`DayDetailHost`) | Restyle | Gains quick add at its top (Step 3). |
| `StepThroughModal` | None | No caller found in the app; tech confirms before the fold. |

Read-only sheets (weather, place details, notes, a logistics row's details) are not forms and are out of this audit; their look follows the boards.

---

## Step 2: Starting a trip, Needs you, a real checklist and the live Overview, In Detail


Easier planning gate. Serves the planner (a), Sam (b, c) and Jo (b).

### Starting a trip


**Replaces** the Create trip form (title, dates, time zone, city in one modal) and the empty trip it leaves behind. "New trip" on My Trips opens a short `QuestionFlow` in a drawer: one question per step, a choice advances by itself, one footer button, every step skippable except the dates (`SkipQuestionButton` under the answers).

1. **"Where to?"** A city (`CitySelect`). It sets the trip's city and time zone (the zone is the city's, never asked). Skip ("Not sure yet"): no city, the device's time zone, both changeable in trip settings.
2. **"When are you thinking?"** A calendar (`Calendar mode='range'`, the pattern for a range that is its own question), with the line under it "Tap the first and last day" until both are picked, then "Thu, Mar 11 to Sun, Mar 14 · 4 days". Under it a switch, **"These dates might change"** (off). Not skippable: every day of the plan hangs on the dates. With the switch on, the trip's header and card read "Mar 11 to 14 · dates not final", and the "Time to plan?" signs wait for it to be off (From ideas to a plan); an Admin turns it off in trip settings ("These are the dates"), and changing the dates later uses today's dates flow.
3. **"What should we call it?"** A field already filled from the city ("Phoenix trip"; with no city, "My trip"), so Next alone works.
4. **"Who's coming?"** Two ways on one step:
   - **"From your trips"**: people you have been on a trip with (members of any trip you are a member of, archived trips included) and people you invited by email, most trips together first and then the most recent, as avatars with their names; tap to pick, tap again to unpick; the first 8 show with "Show all N" (picked people stay in view); past 12, a search. Never listed: anyone who answered "Not for me" to an invitation of yours, and you.
   - **"Add by email"**: a field that takes one or several emails (commas or new lines).
   - Each pick becomes an invitation, never a membership: the person sees it on My Trips and chooses Join or Not for me, as today's email invites (`apps/waypoint/emailInvites`). Everyone picked joins as an **Editor** (they can add ideas and their own things), changeable in Members. The line under the step says so: "They'll see an invitation next time they open Waypoint. Nothing is emailed."
   - Skip: "Just me for now".
5. **"Got a shared album?"** A field for the album's link (Google Photos, iCloud or any shared album) with one line: "Everyone's trip photos in one place. You can add it later." Skip: "Not yet" (an Admin's For you row asks again later; see The shared album).
6. **"What kind of trip?"** The trip tags step (Step 3b, Trip tags). Skip.

The last step's footer reads **"Start the trip"**. The trip opens on Overview in the ideating phase: the drop field, and For you holding only what is left (the album, if skipped). Zero people picked: nothing changes; the trip is the creator's alone until they share the code or add people in Members.

**What the real input looks like.** People the creator travels with again are already in Waypoint; a new friend is an email. Both arrive on one step and become the same invitation. A person both picked and typed as an email becomes one invitation. An email that belongs to someone already listed is merged into their avatar.

### A member's first landing


The owner found the earlier two asks easy to miss: two rows on a flat card read like any other rows. A newcomer has exactly two things to do, so the landing is about those two until they are done (rule: a first-run ask cannot be missed). Production apps that get this right (Slack's and Notion's setup checklists, Duolingo's first lesson) share three things: the ask is the first thing on the screen, it counts down ("1 of 2 done"), and the first step is one tap from a big target. No blocking modal: the trip is still readable behind it, and a modal on join would sit on top of the invitation Join the person just tapped.

**What must be done** (each one is also what the group is waiting for):
1. **"How are you getting there?"** · "So everyone knows when you land". Opens the travel flow (Step 4) at its first question. When someone already entered it for them: "Alex added you to WN 1477 · lands Thu 5:05 PM" with "That's right" and "Change" in the row.
2. **"Add an idea"** · "2 so far · Camelback hike, Arcadia house". Opens Ideas with the drop sheet open. Before the trip only.

**How it shows.** The welcome is the first block on Overview, above everything else, in a tinted card (design draws the tone: an intentional treatment, not a louder button): "Welcome, Jordan" · "Two things only you can tell the group · 0 of 2 done". Each ask is a large row with a number in its tile ("1", "2"), the first one carrying the card's one filled button, **"Add how you're getting there"**. A done row ticks in place (the tick animates) and the count moves ("1 of 2 done"); the filled button moves to the next open row.

**What counts as done.**
- Travel: a way there is saved for them in any of the five answers (Flying, Driving, Train or bus, I live there, **Not sure yet**), or they tapped "That's right". "Not sure yet" counts: they answered, and the quiet For you row keeps asking later.
- Idea: they added an idea **or voted on one**. Voting is taking part, and a friend who arrives to ten good ideas shouldn't have to invent an eleventh to clear the card.

**When it stops showing.**
- Both done: the card says "You're all set · thanks" for that visit, then is gone next time.
- **"Not now"** (a quiet text button under the rows): the card folds to one row for the rest of that visit, "Finish setting up · 1 of 2 done", and comes back as the full card on the next visit; a second "Not now" ends it for good, and the travel ask lives on as For you's usual "How are you getting there?" row. (The ideas ask simply ends.)
- The trip starts: the idea ask goes; the travel ask becomes "How are you getting home?" if that is the one missing.
- The mark is kept per person and trip in the cloud, so it follows them to another device.

**Joining on a live trip:** no ideas ask; the card asks only "How are you getting home?" when that is missing, and with nothing to ask there is no card.

**States.** Zero asks (travel given, trip live): no card. One: "One thing only you can tell the group" and that row. Two: both, travel first.

**Example (canvas):** Jordan, Wed Jan 20, 8:05 PM. Nobody has entered his travel; ideas are Camelback hike and Arcadia house. He taps "Not now" (his flight comes Feb 18): the card folds to "Finish setting up · 0 of 2 done". On his next visit it is back in full; he votes for Camelback hike (idea done, "1 of 2 done") and taps "Not now" again; from then on "How are you getting there?" is a For you row until Feb 18.

### Needs you


The top of Overview, before and during the trip, for every member. It lists only what the viewer can act on, in three sections; a section with nothing in it is not drawn.

**For you** (in this order):
1. A live announcement for you: title; tap opens it, Dismiss inside.
2. **To-dos due before an event**, within the next 7 days, soonest event first: "Sign the ATV waiver" · "Before ATV tour · Sat 7:45 AM" (the due is in warning ink within 24 hours). These are the owner's waivers: they lead because missing one costs the group the event. The box ticks; the words open the to-do.
3. Your way there or home, if missing: "How are you getting there?" opens the travel flow. "Not sure yet" keeps a quiet version; "Don't ask again" removes it, as today.
4. Your other to-dos, soonest due first (overdue, due today, dated, undated): shared ones assigned to you, to Anyone or to Everyone, and your private ones, **except packing**, which is row 5. The box ticks (Undo in the toast); the words open the to-do already editable.
5. **Packing, as one row**, never a row per item. "Pack 4 things" with what they are in its meta, cut to one line: "Sunscreen, swim trunks, a headlamp, hiking boots". It counts your open Packing to-dos (assigned to you, Anyone, Everyone, or private, with no event; a packing to-do due before an event is a row 2 item, "Bring a headlamp · Before Camelback hike") and folds in the weather and attire suggestions not yet decided: with both, the meta ends "· 3 ideas for sun"; with suggestions only, the row reads "Pack for sun and 84°" · "3 ideas". Tap opens the checklist on Packing (Mine) with the suggestions at its top (today's sheet). Zero of both: no row.
6. Votes waiting on you: "Other options for Dinner Sat" while an option is open on an event you're in; "2 stays to vote on" while the planner has shortlisted stays for nights that have no booked stay (any time before the trip, since stays are booked early); and, only in the 14 days before the trip, "3 ideas to vote on". Tap opens the event, the stay comparison or Ideas.
7. The shared album (see The shared album): "Set up a shared album" for those who can set it, before the trip; "Add today's photos" each live evening; "Add your photos" after.
8. The Wallet card offer (step 6), from three days before the trip, with Not now; gone for that trip once the card is added or after Not now.

(row 9, "What are you up for?", is on hold with Plan with me.)

For you shows **four rows**, then "See all 9" (design count, accepted), which opens the full list in a sheet; to-dos there open the checklist on "Mine" from its own "See the checklist" row.

**Money** (its own section, under its own heading, never among the to-dos):
- **"Pay Alex $312"**, one row per person you owe, with what it is mostly for in a muted line ("The stay and 2 more"). Tap opens that pair's sheet (today's Dues pair sheet: Mark repaid).
- **"Owed to you · $120 from 3 people"**, one row whatever the number of people. Tap opens the Dues summary on its "To collect" list; each person there opens their pair sheet, which has Mark received and "Remind Jordan" (below).
- **"What did 2 expenses cost?"**, one row for the people who may change closed expected expenses (Step 1, "Expected expenses close out").

**Waiting on** (Admins only):
- Join requests: "Jordan wants to join", tap opens Members, where the request sits at the top.
- The plan, before the trip: "Sat and Sun have nothing planned" (tap opens the first on the Timeline) and "2 still to decide" (tap opens a list of the pencilled-in spots, each opening its "Find a place": search, from your ideas, or let the group pick). While ideating, the "Time to plan?" card sits in the Ideas block instead (it is a step for the Admin, not a person to chase).
- People: "4 people have things left", tap opens a sheet with one row per person ("Jordan · way home, 2 to-dos"); a row opens that person's sheet listing their missing way there or home and their to-dos overdue or due within 7 days, with one "Remind Jordan". Money is not in this sheet: it lives in the Money section and the Dues summary.

States:
- **Zero:** "You're all set" with one muted line naming the next thing ("Trip starts in 12 days"). On a live trip Needs you is not drawn at all when empty: now and next already say what's next.
- **One:** the row alone, under its section heading, no "See all".
- **Many:** For you shows four with "See all N"; packing, votes, the album and the Wallet offer are each at most one row; the Money section holds at most one "Owed to you" row, one close-out row, plus one row per person you owe (on the scale trip, "Pay" rows cap at three with "See all 7", which opens the Dues summary).

### Remind

One way to remind, per person: "Remind Jordan" in the Waiting on person sheet, in a Dues pair sheet where Jordan owes you, and in the sheet of a to-do you made that is assigned to Jordan and due within 7 days or overdue. One push through `sendBudgetedPush` names what is waiting from the place it was sent ("Alex R. is waiting on your trip home and 1 more thing for Phoenix"; from the pair sheet, "Alex R. is waiting on $42 for Phoenix") and opens Overview. One per sender, person and day, whichever place sent it; after it every button reads "Reminded today".

### The checklist


- **One list, soonest first.** Overdue, due today, due before an event (in event order), dated, undated. Each row: the box, the title, one muted line ("You · Due Fri", "Anyone · Before Dinner Sat 7 PM"). The category pills filter it, with "Mine" first.
- **Done is hidden.** Ticked items collapse into "Done · 12" at the bottom, closed by default. A ticked row stays in place for a moment so a mis-tap can be unticked.
- **Tap a to-do to change it.** The sheet opens editable. No Modify step.
- **Add several in a row.** The add sheet stays open after Add: the title clears and keeps focus, category, who and due are kept, and "Added: Sunscreen, Hat" with Undo on the last. Done closes it.
- **Paste a list.** Several lines pasted into the title offer "Add 6 to-dos" with the lines listed; bullets and boxes dropped, empty lines skipped, a line already on the list marked "Already on your list" and left out.
- **Custom labels stay** as pills on the add sheet for everyone; rename renames everywhere; remove only while unused.
- **Due before an event.** "Complete by" offers a day or "Before an event" (searchable past 12). It works for any event, during the trip too. It is due at the event's arrive-by when it has one, else its start ("Before Camelback hike · by 6:15 AM"). If the event moves, the due moves; if it is archived or deleted, the to-do keeps its last due day and says "Event removed".
- **To-dos on the timeline stand apart from the route.** To-dos due before an event are shown on that event's stop, never above the day (Step 3, "To-dos on the route"); the earlier "To do today" block is kept only for to-dos due that day with no event: "To do on Fri", each with a real box that ticks and words that open it, at most three with "2 more".
- **States.** Zero: "Nothing to do yet" with the add field. One: the row, no filter pills. Many: search from 8 rows, the scale trip's 250 items mounted lazily.
- **Roles stay as they are.**

### A to-do due before an event is pushed


The owner had to nag the group chat about waivers. A to-do due before an event, not yet done, reaches its people without anyone sending a Remind:

- **Its people:** the people it is assigned to; for Anyone or Everyone, the people on the event. A private to-do never links to an event, so it is never one of these.
- **In the morning push, from three days before the event:** each 8 AM morning push those days (it already folds to-dos due that day) adds the line, "Before ATV tour on Sat: Sign the ATV waiver". No extra push; several fold into "2 things to do before Sat's events".
- **One push of its own, the evening before, at 6 PM trip time**, only if still open: "Sign the ATV waiver before ATV tour tomorrow, 7:45 AM" (opens the to-do). Several for one person fold into one ("2 things to do before tomorrow's events"). Through `sendBudgetedPush`, so quiet hours and the three-a-day cap hold; a person already at three that day gets it inside the next morning push instead. An event before 8 AM is the reason this push is in the evening.
- **Never** after the event has started, and never for a to-do that is done.
- The author's own "Remind Jordan" (Remind, above) still works on top, once a day.

### Members


**Replaces** today's Members drawer (`MembersSection`). A full screen (`Subview`) from the doors row, from Waiting on's join request and from the trip menu, for every member; only Admins act on it.

- Display "Members"; meta "5 going · 1 waiting to join".
- **"Waiting to join"** (Admins, while any): each request is a card of something waiting on the Admin (the one row kind allowed a button): avatar, "Jordan Tate", "Asked Feb 18", and **"Let in"**; Decline is in the card's sheet, with the reason it is quiet ("They can ask again with the code").
- **"Invited"**: email invitations and people picked from earlier trips, not yet joined: "dana@…" or "Dana Wu" · "Invited Feb 2 · Editor"; Remove (Admins) in the row's sheet.
- **"Going"**: one row per member: avatar, name, meta with role and how they're getting there ("Editor · lands Thu 5:05 PM", "Editor · lives here", "Admin · way home not added"). A row opens that person's sheet: their role as pills (Admins change it), their way there and home (opens their travel), Remove from the trip (Admins).
- **Adding** (Admins): one "Add people" row under the title, opening the same step as the trip start flow ("From your trips" and "Add by email"), and one "Share invite link" row (the code and link, as today).
- **States.** One member (you): the add and share rows and "Just you so far". Many: search from 8 (`LIST_SEARCH_THRESHOLD`); the scale trip's 120 members mount lazily.

### The shared album


Visible in every phase, so nobody has to be nagged after the trip:

| Phase | Who | What |
|---|---|---|
| Starting the trip | The creator | Step 5 of the start flow, skippable |
| Before the trip, no album | Admins and Editors (who may set it) | For you row from 14 days before the trip: "Set up a shared album" · "One place for everyone's photos"; the Album door opens on the link field |
| Before the trip, album set | Everyone | The Album door; nothing in For you |
| Each live day | Everyone | For you row from 6 PM trip time: "Add today's photos" · opens the album (today's end-of-day banner, as one row) |
| After the trip | Everyone | "Add your photos" · "3 of 5 have added theirs", with "I've added mine"; the trip's cover card links to the album (Step 6, The photo ask) |

The album sheet leads with "Open album" once a link is set (rules file).

### The trip so far


Overview's block while planning, replacing the earlier "the plan so far" (whose rows read "Thu · 2 plans").

**Where it is and what a tap does.** It is the second block on Overview from the planning phase until the trip starts (after Needs you), and its own entry is Overview: there is no separate screen. Its heading has no action (the earlier "Plan the trip with me" is on hold); for the first three days after planning starts its meta reads "Alex started planning · Feb 21" (From ideas to a plan). Each part opens one thing:
- **The recommendation line** (below) opens the fix itself: the "Fill Sun" sheet, the pencilled-in spot's "Find a place", the Change time sheet, or "Pencil in dinner" for that day.
- **A day line** opens that day on the Timeline, scrolled to what the line is about: the empty day's row, the first spot to decide, or the top of the day.
- **"See all 4 days"** (from 6 days, or always on the strip) opens the Timeline's All view.

**Telling the days apart at a glance.** Every line leads with the weekday and date ("Fri, Mar 12"), then its state in words, then what anchors it, so two "4 things" days never look alike:
- "Fri, Mar 12 · 4 things · Camelback hike to Barrio Café" (the first and last event's names);
- "Sat, Mar 13 · 4 things · 1 to decide" (a spot still to decide replaces the anchor);
- "Thu, Mar 11 · travel day · 2 things" (a travel day is any day on which someone on the trip arrives or leaves, from travel info; "I live there" and "Not sure yet" don't count);
- "Sun, Mar 14 · nothing yet" (with the empty tile; design gives it the empty day's dashed mark).
A day that is the recommendation's target carries the recommendation's tone on its line (a lighter version, rule "what leads to a warning carries the warning").

**The one recommendation** (rule "guide, don't only present"). One line at the top of the block, for people who can change the plan (Editors before the trip; Admins). It names one day or gap, the reason, and the tap's outcome. It is worked out by plain code from the plan, in this order of priority; the first rule that finds something wins, and within a rule the soonest day wins:

| # | Finds | Line | Tap |
|---|---|---|---|
| 1 | **An overlap**: two events sharing a person overlap | "Fri: Brunch at Snooze and Desert Botanical Garden overlap. Change one?" (had the garden been set at 10:00 AM) | The later event's Change time |
| 2 | **An empty day** that is not a travel day (nothing but arrivals, stays, rentals or errands) | "Sun is empty: start there" | "Fill Sun" |
| 3 | **A spot still to decide** | "Dinner on Sat is still to decide: find a place" | Its "Find a place" |
| 4 | **A tight gap** (step 5): the travel between two stops is longer than the time between | "Sat is tight after the ATV tour: 40 min drive, 30 min between" | Change time on the next stop |
| 5 | **A missing meal** the trip watches, on a day that has things | "No dinner on Sat yet: pencil one in" | "Pencil in dinner" for Sat |
| 6 | **An empty travel day** | "Thu is a travel day with nothing yet: one easy thing after everyone lands?" | "Fill Thu" |
| 7 | **A free stretch** of 3 hours or more between 9 AM and 9 PM, not marked free time | "Fri afternoon is open after brunch" | "Fill Fri" |
| — | Nothing found | "Every day has something. Next: Jordan's way home is still missing" (the first Waiting on row) or, with none, no line | That row |

Why this order: something already wrong (1) before adding more; a whole empty day (2) is the biggest gap and the owner's own example; a spot to decide (3) is something the group already agreed to fill; tight gaps (4) and meals (5) are smaller fixes; a quiet travel day (6) and a free afternoon (7) may be intended, so they come last and are worded as a question. Dismissing is never needed: the line changes as soon as the thing is fixed, and it is one line, never a list.

**Example lines from the canvas facts.** Planning night, Wed Feb 24, 9:44 PM (Thu: Pizzeria Bianco, Grocery run; Fri: Brunch at Snooze, Camelback hike; Sat: Dinner at Barrio Café; Sun: Matt's Big Breakfast): no overlap, no empty day, nothing to decide; with Sat lunch and dinner watched, rule 5 finds nothing (Barrio Café is Sat's dinner then); rule 7 finds Fri after brunch: **"Fri afternoon is open after brunch"** → "Fill Fri", whose "From your ideas" offers Desert Botanical Garden (2 votes). Feb 28 (after the ATV tour, the outing and Cubs spring training; Barrio moved to Fri): rule 4 with step 5, **"Sat is tight after the ATV tour: 40 min drive, 30 min between"**; before step 5 ships, rule 5, **"No dinner on Sat yet: pencil one in"**. The 10-day scale check: **"Tue, Jun 8 is empty: start there"**.

People who can't change the plan (Commenters, Viewers; Editors on a live trip) see no recommendation; the block is unchanged for them.

- **What a day's line says** (counts). "Things" counts events (outings once, errands included); travel info, stays and rentals are not counted. With only errands: "Thu, Mar 11 · 1 errand, nothing else yet".
- **Up to 5 days:** one line per day.
- **From 6 days** (a 10-day trip): a summary line, "10 days · 6 with things, 1 to decide, 3 open", over a strip of the days (one small tile per day showing its date, filled when it has things, a dashed edge when it has something to decide, empty when it has nothing), then **at most three lines for days that need something**, soonest first ("Tue, Mar 16 · nothing yet", "Wed, Mar 17 · 1 to decide"), then "See all 10 days" (the Timeline's All view). A tile opens its day.
- **States.** Zero events (the trip is still ideating): the block isn't drawn; Ideas leads instead. Every day full: the summary line and "See all".

### The live Overview


**Replaces** the earlier live board (L.1), which the owner found too like the pre-trip screen. During the trip Overview is about **now**: what is happening, what is next, what to bring or wear before heading out, and the rest of the day. It reads in this order:

1. **The title** and one meta line: "Day 3 of 4 · 81° and sunny".
2. **Before you head out**, first, from the start of the day until the viewer's first event of the day starts, when it has anything (below). After that it moves to sit under now and next.
3. **Now and next.** "Now · ATV tour · until 12:30 PM", then the next event as a card (a real object): its photo, "1:00 PM · Exploring downtown", and when to leave, "Leave by 12:20 PM · 40 min drive". A tight gap says so in warning ink ("40 min drive · 30 min between"). Between events: "Next" alone. Nothing left today: "Nothing else today · Tomorrow 6:30 AM Camelback hike". Pencilled in and nothing else next: "Up next: Dinner (not decided)".
4. **Before you head out** here once the day's first event has started, and "For tomorrow" in the evening (below).
5. **Rest of today**: the route slice from now, every row opening what it names (a check-in opens the stay, a pick-up the rental, an arrival that person's travel); the meal notice under it ("No dinner planned for Sat · Pencil in dinner").
6. **For you** (what is still due, minus what "Before you head out" already says), **Money**, the weather card.
7. **The trip scrubber** at the bottom (Step 3, "The trip scrubber").

### Before you head out


A short block of what not to forget before leaving for the next thing, each line built by plain code from facts the trip already holds (to-dos, attire, the hourly forecast, the route). No AI. Each viewer sees their own (Overview is about me): only events they are in, only their to-dos.

**Why it matters, and how much weight it gets**(owner: "Before you head out is important; its UI must show that"). It is the one block on the live Overview that changes what someone does in the next hour, and the only one with no second chance: once the person has left the stay, a jacket, a waiver or a change of clothes can't be fixed. Now and next can wait (it's on the route, the Wallet card and the push); this can't. So:
- **When it shows.** During the trip, whenever it has at least one line; from 6 PM the evening before Day 1, as "For tomorrow". Never drawn empty.
- **Where it sits.** **Above now and next, as the first block under the title,** from the start of the day until the viewer's first event of the day starts (the morning, at the stay, is when the jacket goes in the bag). Once that event starts it moves below now and next: the person is out, and what's left is mostly for the next leg. An urgent line keeps its warning tone there; only the block around it goes quiet. In the evening, "For tomorrow" sits under now and next ("Nothing else today"), unless it holds an urgent line, which brings it back to the top.
- **What makes a line urgent.** A line is **urgent** when missing it costs the person the event or can't be fixed later: (1) an open to-do due before an event (a waiver, tickets to print); (2) "You won't be back at the stay" (line 2), since there is no stop to fix it; (3) a storm. Rain, cold, heat and attire when they will pass the stay are **ordinary**. Urgent lines come first, carry the warning tone with their icon, and give the block's heading the attention tone (rule "what leads to a warning carries the warning"); with only ordinary lines the block is still a distinct, tinted block above now and next in the morning, never plain rows like the rest of today.
- **Acting from it.** A to-do line has its own box: ticking it there marks it done (Undo in the toast) and the line leaves, animated; its words open the to-do. Every other line opens what it names (table below).
- **The count when folded.** "2 more" names how many of those are urgent ("2 more · 1 urgent").

**What it covers.** From now until the end of the viewer's last event today. From 8 PM, once nothing is left today, the block becomes **"For tomorrow"** and covers tomorrow from its first event to noon, so a 6:30 AM hike is warned about the night before. The evening before Day 1 (from 6 PM), "For tomorrow" covers Day 1.

**Which facts produce which line** (thresholds are the packing sheet's own, `utils/packingSuggestions.ts`, applied hour by hour instead of to the day):

| # | Shown when | Line on screen | Tap opens |
|---|---|---|---|
| 1 | An open to-do of the viewer's (assigned to them, Anyone or Everyone; a private to-do never links to an event) is due before an event they are in within the window | "Sign the ATV waiver · before ATV tour, 7:45 AM"; a Packing one, "Bring water · for Camelback hike" | The to-do |
| 2 | The viewer won't pass the stay before an event that needs something (a line 1 packing to-do, line 3 or 4 weather, or line 5 attire for that event) | "You won't be back at Arcadia house before Dinner at Barrio Café: bring a smart casual change and a jacket" (one line gathering what that event needs, replacing those lines for it) | The event |
| 3 | The chance of rain is 50% or more in an hour the viewer is at an event not marked indoor, or away from the stay between events; 30 to 49%, a possible shower; a thunderstorm code, storms | "Rain likely around 3 PM: bring an umbrella"; "A shower is possible around 3 PM: an umbrella won't hurt"; "Storms possible around 3 PM" | The day's weather sheet |
| 4 | At a later event's hour it is 55°F or colder, or 15°F or more colder than now; or 85°F or hotter during an event not marked indoor | "Down to 52° by Dinner at Barrio Café: bring a jacket"; "92° at Desert Botanical Garden at 4 PM: bring water and sunscreen" | The event |
| 5 | A later event in the window has a What to wear other than Casual | "Smart casual for Dinner at Barrio Café, 7:30 PM"; "Active for Camelback hike" | The event |

**"Won't be back at the stay"** (line 2) is true for an event when, between now and its start, the viewer's day has no stop at the stay (no "Stop at the stay first" on a path, no event at the stay's address, no check-in) and no free stretch long enough to go back: a gap between their events at least the drive to the stay plus the drive back plus 30 minutes (2 hours when a drive time isn't known). The stay is the one the viewer sleeps at that night. A viewer with no stay that night (they live there, or none is entered) never gets line 2. When they will be back, a line 5 attire line shows only from 3 hours before the event.

**Order and size.** Urgent first: to-dos (soonest event first), then "won't be back", then storms; then ordinary: rain and temperature, then attire. At most three lines, then "2 more" opening the rest in a sheet. Lines say the same thing once: a jacket in line 2 doesn't repeat in line 4.

**Zero / one / many.** Zero: the block isn't drawn (never "Nothing to bring"). One: the heading and the line. Many: three and "2 more".

**Where else it appears.** The first line (an urgent one when there is one) rides inside the 8 AM morning push ("Today: bring a jacket for dinner, down to 52° by 7 PM"), costing no extra push. Steps: lines 1, 3 and 4 ship with step 2, reading the forecast for the day's place (today's weather already finds it); with step 5 they read each event's own place. Lines 2 and 5 need step 5's What to wear and drive times, and appear when step 5 ships.


---

## Step 3: A fast itinerary, In Detail


Easier planning gate. Serves the planner (a), Sam (b, c), Jo (b, c) and the family at home (b).

### Event kinds


Before #1340, `EventType` was `TRAVEL`, `DINING`, `ACTIVITY`, `FREE_TIME`, `OTHER` (`types.ts`); `OTHER` is in both `EXPENSE_TRACKED_EVENT_TYPES` and `TODO_TRACKED_EVENT_TYPES` (`constants.ts`). The owner had nowhere to put "grocery shopping". The kinds the picker offers become:

| Kind (picker label) | For | What it changes for the person |
|---|---|---|
| **Activity** (`ACTIVITY`) | a hike, museum, show, tour | "Does anything need booking ahead?" after saving; to-dos tab; "No expense yet"; what to wear; arrive by; indoor or outdoor and the weather chip; makes a day count as planned. |
| **Food & drink** (`DINING`) | breakfast, lunch, dinner, drinks, coffee | The meal pick and its badge; counts toward the meal watch ("No lunch planned"); to-dos tab; "No expense yet"; what to wear; arrive by; makes a day count as planned. |
| **Errand** (new `ERRAND`) | groceries, the pharmacy, picking up keys or tickets, laundry, gas, an ATM | Defaults to **just the person adding it** (their own thing, so Jo can add a grocery run on a live trip without an Admin; others tap "I'm in"); no "No expense yet" tab and no booking question (the save sheet still offers "Add an expense", for the shared groceries); no meal watch, attire or weather chip; a day with only errands still counts as having nothing planned; with no end time it counts as 30 minutes for the tight-gap warning only (never stored). Shown on the route as a stop like any other. |
| **Free time** (`FREE_TIME`) | the pool, a nap, a free afternoon | As today: "Keep it free" makes one; someone's own thing is drawn inside it. |
| **Travel** (`TRAVEL`) | a train, ferry or flight that moves the group during the trip | As today; arrivals and departures are travel info (step 4), not events. |

Under the pills, one line: "Several stops? Make it an outing" (an outing is made, not picked; see Outings).

**What happens to `OTHER`:** it leaves the picker. Existing events of that kind keep it, read "Other" with a neutral icon, keep their expense and to-do tabs, and can be changed to any kind in the form. Nothing is rewritten.

**Picking up the rental:** on a trip with a rental, quick add's "pick up the rental" or "return the car" doesn't make an event: its preview says "That's your Enterprise pick-up · Fri 3:00 PM · Change its time", which opens the rental's pick-up time. With no rental on the trip it makes an Errand "Pick up the rental" and offers "Add the rental's details" (the rental flow).

### Quick add


- **Where.** One field at the top of the Timeline and at the top of a day's sheet, growing with its text like the drop field (Step 3b), with a mic (the device's speech recognition into the field; free, no model). Its help line says so: "Read on your device, no AI: try 'dinner Fri 7' or 'lunch Sat'". Editors before the trip, Admins on a live trip; any member but a Viewer for a line that is their own thing ("just me", or an errand).
- **What it reads (plain code, `parseNaturalDate` plus Waypoint's own day and keyword reading).**
  - *Day:* a weekday means the trip day with that weekday (the first; "next Fri" the second); "Day 3"; "tonight", "today", "tomorrow" on a live trip; a date. No day said: the day picked in the day tabs or sheet; on All, the first day.
  - *Time:* a clock time ("7", "at 7" is 7 PM for 1 to 7; "7am", "7:30", "noon"); a range ("7-9"); "around 7", "7ish", "~7" read as that clock time; a part of day ("morning", "afternoon", "evening", "tonight"; "night" and "late" read as evening). A part of day is kept as a part of day, never turned into a clock time.
  - *Kind:* breakfast, brunch, lunch, dinner, drinks, coffee, snack make Food & drink; groceries, grocery, store, market run, pharmacy, drugstore, Target, Costco, Walmart, pick up, drop off, laundry, gas, ATM make an Errand; hike, tour, museum, show, game, class, spa and similar make an Activity; "free", "pool", "nap", "downtime" make Free time; anything else is an Activity. "Fly"/"flight" points to travel info.
  - *Place and title:* what's left is searched as a place near the trip; a hit is the place and title (and an errand's shop type, when the place is a store, makes it an Errand); a miss is the title. A pasted Google Maps link resolves to its place.
  - *People:* "just me" makes it the adder's own; an errand is the adder's own unless "with everyone" is said; otherwise everyone.
  - *Pencilled in (placeholder):* see Pencilled in, "What quick add reads".
  - *A link:* a pasted link is kept as the event's first link (Step 5, Links); a Google Maps link resolves to its place.
- **Preview before it lands.** One line per event as it would be saved ("Dinner · Fri, Mar 6 · 7:00 PM · Pizzeria Bianco", or "Dinner · Fri evening · to decide"), each part a chip that opens its own picker. Two more chips when they apply: "Save as an idea instead" (always, so a thing with no day yet goes to Ideas) and "Pencil it in instead" (when a place was found but the group hasn't agreed). Enter or Add saves it, the field clears and keeps focus, toast "Added Dinner to Fri · Undo · Open". The preview also shows the time-fit warning when the time doesn't fit (see "When a time doesn't fit").
- **Several at once.** New lines, semicolons and "then" split the text; a part with no day takes the day of the part before. A part matching an event already on that day says "Already on Fri" and is unticked.
- **What it never does.** Never opens the expense and to-do offer, never asks a time zone, never saves a part it couldn't place on a day without showing it, never guesses a clock time from a part of day.
- **Failure.** No voice in this browser: the mic is hidden. A place search that fails keeps the words as the title.

### Pencilled in (placeholders; the earlier "Hold a spot")


**The name.** The owner didn't understand "Hold a spot". On screen the action is **"Pencil in"** and the state "To decide"; where the action first appears in a flow its meaning sits beside it: "Pencil in · A time now, the place later". Internally (and in TECHNICAL.md) it stays a placeholder.

**What one is.** A placeholder holds a time for something the group hasn't chosen yet: **a title, a day, and either a part of day (Morning, Afternoon, Evening) or a clock time, and no place.** "Dinner · Fri evening", "Something fun · Sat afternoon", "Lunch · Sun", "Groceries · Fri around 5". It is marked "To decide" everywhere it shows. A meal placeholder needs no part of day: the meal says when ("Lunch · Sun" sits where lunch sits).

**How it differs from "Not timed yet".** "Not timed yet" is a chosen thing with no time ("Desert Botanical Garden" on Sat, time to be set): the *what* is known, the *when* isn't. A placeholder is the opposite: the *when* is known, the *what* isn't. The route draws them differently: a "Not timed yet" event sits in a short list at the top of its day; a placeholder sits on the route at its time, as a hollow, dashed stop.

**Two ways in, both kept.**
- **The typed or spoken line** in quick add (below).
- **"Pencil in"**, two questions: *What?* (a field with chips: Breakfast, Lunch, Dinner, Drinks, Something to do, Groceries) and *When?* (the day, then Morning / Afternoon / Evening, or "Pick a time", which opens the phone's own time picker; a meal skips the part of day). The second answer adds it. Reached from the Timeline's add menu ("Pencil something in · A time now, the place later"), a day's sheet, an empty day's invitation and the meal notice ("Pencil in lunch").

**What quick add reads as a placeholder.**
- A meal or kind word with no place found: "dinner fri", "lunch sat", "drinks fri night", "hike sat morning" (no trail named).
- Undecided words: "something", "somewhere", "TBD", "tbd", "?" ("something fun sat afternoon", "dinner tbd fri 7", "? sat evening").
- "somewhere downtown", "near the stay", "near the garden": the words after "somewhere"/"near" are kept as the placeholder's area, which "Find a place" searches around. ("dinner somewhere downtown fri 7" is "Dinner · Fri 7:00 PM · to decide · around downtown".)
- A line with words that are not a place and not a kind ("pool time", "pack up") is an ordinary event with no place, not a placeholder.
- "Pencil it in instead" in the preview turns any line into one.

**On the route and Overview.**
- On the route: a hollow, dashed stop at its time (a part of day sits at that part's start among the timed events, a meal at the meal's usual time; neither time is shown, only "evening" or "Lunch"). Drive times skip it: the path runs from the stop before it to the stop after it. Its one button is "Find a place". It never shows a photo.
- Overview: the trip so far counts it ("Sat · 3 things · 1 to decide"); the planner's Waiting on has "2 still to decide"; on a live trip the rest of today shows "Dinner · this evening · not decided yet".
- The Now pill skips it for "Now" and shows it as "Up next: Dinner (not decided)" only when nothing else is next.
- The Wallet card shows it as "Dinner around 7 · place not decided yet".
- The meal watch counts a meal placeholder as planned (no "No lunch planned" notice beside "Lunch · to decide").

**Reminders.** A placeholder sends no reminder (there is nowhere to go). The planner's morning note on a trip day names today's spots still to decide ("Still to decide today: Dinner"), inside the existing morning push, costing no extra push. Nobody else is reminded.

**How it becomes a real event.** "Find a place" opens one sheet with two ways, side by side (third, the AI's "Find a place for this", is on hold):
1. **Search** (places near the area, else near the stop before it, else the stay).
2. **From your ideas**: ideas of the matching kind, those suggested for that day and part of day first, then by votes.

Picking one turns the placeholder into that event in place: same id, day, attendees and links; the place fills its hours and website (step 5); the title becomes the place's name and the meal stays as the badge; a part of day stays until someone sets a clock time, with a "What time?" chip on the event (the event then sits in its part of day on the route, labelled "evening"). Picking several instead ("Let the group pick") attaches them as Other options on the placeholder, which has no "keep" option of its own; Swap in on the winner makes it real. History says "Alex R. decided Dinner: Pizzeria Bianco".

**States.** Zero: nothing drawn. One: the stop. Many on one day: each at its time; a day of only placeholders reads "Sat · 3 to decide" and does not count as empty.

### Change time: shifting an event


**Replaces** the earlier fixed nudge row (−30 −15 +15 +30), which the owner found too rigid. One **"Change time"** control in an event's details (and in Replan today's rows) opens a small sheet; who may use it is who may edit the event (Editors before the trip, Admins on a live trip, the author of their own thing).

- **Title** "Change time"; meta "ATV tour · 8:00 AM to 12:30 PM".
- **Quick shifts** as pills: "15 min earlier", "15 min later", "30 min later", "1 hour later".
- **"Pick a new time"**: the phone's own time picker, any minute. This is the "any amount": the shift is the difference from the old start, said under it ("25 min later").
- **"Starting now"**, on a live trip, for today's event that is next or current and whose start is within 2 hours of now either way: sets the start to now (to the nearest 5 minutes), keeping its length: "Starting now · 10:55 AM · 25 min later". There is no automatic start from location (the owner considered and dropped it).
- **"Also shift what's after it on Sat"**, a switch, off each time the sheet opens. Under it, which events and by how much: "Exploring downtown, Cubs spring training, Dinner at Tacos Chiwas · 25 min later"; a tap on that line lists them with ticks, all ticked, so one can be left where it is. Which events: the later ones that day that share at least one person with this one (an unrelated person's own thing stays put); pencilled-in spots with a clock time move, those with a part of day or a meal don't; travel info, check-ins and rentals never move.
- **Footer**, one filled button saying what it will do: "Move 30 min later", "Move to 8:25 AM", "Move 4 events 25 min later".
- **What moves with it:** the end and the arrive-by keep their lead; a reminder follows; to-dos due before it follow (Due before an event); the Wallet card updates.
- **After:** the sheet closes and the toast says it: "ATV tour now 8:30 AM, and 3 after it · Undo". History records **one entry** for the whole shift: "Alex moved ATV tour and 3 after it 30 min later" (its Undo moves all four back; see Trip History). Shifts of one event by one person within two minutes fold into one change badge entry, as before.
- **Warnings:** if the new time doesn't fit (below), the amber line shows in the sheet before the button; it never blocks.
- **Past midnight:** a shift that would carry an event past midnight of its day isn't offered: that pill prints its reason in place of its label, "Runs past midnight: move it to another day instead" (a locked option explains itself, never a greyed-out control).

### When a time doesn't fit


The time step of adding an event (and of editing it), quick add's preview and the Change time sheet say when a time doesn't fit, in amber with words, before saving. Never a block. An event with no end counts as **1 hour** for every check here (an errand **30 minutes**); this replaces the earlier "an event with no end gets no warning", so a dinner added with only a start is still checked. "Its people" are the people the event is for; a check looks only at events that share at least one of them (free time is never an event to clash with).

| Check | Shown when | Line |
|---|---|---|
| Overlap | Its span overlaps another event with one of its people | "Overlaps ATV tour (8:00 AM to 12:30 PM)" |
| Too little time there | The next event with one of its people starts, after the travel between them, less than its counted length after its start | "Only 35 min at Snooze before Desert Botanical Garden" |
| Not enough travel from the stop before (step 5) | The previous stop's end (or start plus its counted length) plus the travel time is later than this event's arrive-by, else its start | "14 min drive from Desert Botanical Garden, 5 min between" |
| Not enough travel to the next stop (step 5) | This event's end (or counted length) plus the travel time is later than the next stop's arrive-by, else its start | "16 min drive to Dinner at Barrio Café, 10 min between" |
| Closed (step 5) | The start or the end falls outside the place's hours that day | "Closed by 9 PM on Fri"; "Opens at 11 AM on Fri" |
| Already past | A live trip, today, and the time is earlier than now | "That's earlier than now" |

Travel uses the leg's mode (Step 5, Travel modes). Several lines show together, overlap first. The "where it fits" preview turns the path amber in the same cases.

**Editing shows where it moves from and to.** When an event that already has a time is edited, the "where it fits" preview draws its old place faintly ("Was 7:30 PM") and its new one outlined. Moved to another day, the preview shows two slices, "Leaving Sat" (the old neighbours closing the gap) and "Moving to Fri" (the new neighbours with it slotted in), each with its warnings.

### Moving and selecting


- **Move to another day.** In an event's details (`⋯`); the day pills; the time is kept; the toast names any overlap.
- **Hold to select (phone).** Press and hold starts selection; the pinned `SelectionBar` has Earlier, Later, Move to day, Make an outing, Archive (live) and Delete (before). Earlier and Later open the Change time sheet for all selected at once (one history entry).
- **Drag (desktop).** From `md` up, rounded to 15 minutes, toast with Undo.
- **Replan today (live trip, Admins).** Today's remaining events, each with Change time, Move to day and Archive in its opened row, quick add at the bottom, and "Find something nearby" (ideas near the group listed first, then a place search biased to the current event's place, else the stay). Reached from "Replan the rest of today" in today's day header on the Timeline and on Overview's "Rest of today", while anything is left today (no AI; the earlier "Ask Plan with me" inside it is on hold).

### The empty day


**Replaces** the earlier three buttons on every empty day ("Hold a spot", "Keep it free", "Plan with me"), which the owner found noisy and partly not understood.

- **What counts as empty:** no events; travel info, stays, rentals and errands don't count; pencilled-in spots do.
- **One quiet invitation per empty day:** a single row on the route where the stops would be, with the dashed tile: "Nothing on Sat yet" · "Add something above, or see ways to fill it" · chevron. The quick add field above it stays the main way to add.
- **The row opens one small sheet, "Fill Sat"**, with the ways, each with its outcome line:
  - **"From your ideas"**· the top ideas not yet on the plan, at most three, those that named Sat first, then by votes, never one that named another day ("Cubs spring training · Sat afternoon · 3 votes"), each with **"Add to Sat"**; "See all ideas" opens Ideas. Shown only when such ideas exist. It is the same offer as "Start planning" makes, for one day (From ideas to a plan).
  - "Pencil something in" · "A time now, the place later: dinner Sat evening"
  - "Keep it free" · "Marks Sat as free time, so nobody fills it" (makes an all-day Free time event, "Free day")
  - "Arrivals, stays and errands don't count toward a planned day." as its last line, muted.
  - (the earlier "Plan Sat with me" is on hold.)
- **The same sheet for a gap**: the trip so far's "Fill Thu" (an empty travel day) and "Fill Fri" (a free stretch) open it for that day, its pencil-in preset to the gap ("Fri afternoon") and "Keep it free" marking only the stretch ("Free afternoon").
- **Not repeated:** in the All view, a run of empty days in a row is one row, "Sat and Sun: nothing yet", opening the same sheet for the first of them. A single day's view shows its one row.
- **Who:** people who can add (Editors before the trip, Admins live) get the chevron and the sheet; everyone else sees "Nothing on Sat yet" alone, with no chevron.
- **States.** One empty day: one row. Several apart: one row each, only on their own days. A whole trip empty (ideating): the Timeline's first day shows the row and the rest read "Nothing yet" in the All view's one folded row.

### To-dos on the route


**Replaces** the earlier "To do today" block for to-dos due before an event, which put a hike's to-dos at the top of the day, away from the hike.

- **On the stop.** An event the viewer is in, with open to-dos of theirs due before it (assigned to them, Anyone or Everyone; a private to-do never links to an event, so none is ever counted here), carries a small indicator beside its time line, in the attention tone so it stands out while scrolling: **"2 to do"**. A tap opens the event's details, where the to-dos come first (below). It leaves once they are done or the event has started.
- **One notice per day, at most, in the attention tone.** A day with such to-dos shows one line under the quick add field: "3 things still to do before today's events" (on another day, "before Sat's events"). An earlier draft drew it quiet and the owner found it too subtle: it carries the same attention tone as the stop's "2 to do" pill, at a lighter weight (a tinted line with its icon, never a banner), because it is what leads the person to them. A tap opens a sheet listing them grouped by event, each with its box and words that open it. The same holds wherever a row leads to something that needs the person: For you's due-before-event to-do (its due in warning ink within 24 hours), the trip so far's line for the recommended day, Members' "Waiting to join" door, and the Arrivals row when a flight is delayed.
- **To-dos due that day with no event** keep the small "To do on Fri" block (at most three, then "2 more").
- **States.** Zero: nothing drawn. One: "1 to do" on the stop and "1 thing still to do before today's events". Many: the count on each stop, one notice for the day.

### An event's details: what comes first


An event's details read in this order, so what someone must still do is the first thing under the title (owner: the to-dos move above the time):

1. **The title** with its meta (day, time, who), as the sheet's heading, with the event's mark beside it when the large photo isn't shown.
2. **To-dos**, **first, above the time, only when the viewer has an open one due before the event** (assigned to them, Anyone or Everyone): each open to-do with its box and who it is for ("Sign the ATV waiver · Jordan, Sam · by 7:45 AM"), then a quiet "Show done · 2"; "Add a to-do" at the end. It carries the attention tone when one of the viewer's is due within 24 hours, like For you's row. Other people's open to-dos for the event sit inside the same block in neutral ink, never the attention tone. A to-do linked to the event but due on a day rather than before it ("Buy sunscreen · due Thu") is listed in the block too, but never makes it lead. When the viewer has none open, the block sits at the bottom instead: it lists the others' open ones and the day-due ones in neutral ink, reads "To-dos · all 3 done" when every one is done, and with none at all is a quiet "Add a to-do" row. "Add a to-do" shows only to those who may add a shared to-do (Admins and Editors); Commenters and Viewers never see it, since a Commenter's to-dos are private and a private one never links. A private to-do is never in this block: it never links to an event.
3. The large photo, when it has one (never above the viewer's open to-dos; with none open, it is the hero at the top), then the time line with **Change time** (for those who may edit).
4. The place (address, the travel from the stop before), hours with "From Google Maps", what to wear.
5. Links (Step 5, Links).
6. Other options.
7. Who's coming, with "I'm in".
8. Notes.

The footer's one filled button is the most useful link (Step 5, Links); Move to another day, Edit with all the details, Archive and Delete are in `⋯`.

### An event's mark: a chosen emoji, or its photo


This refines the earlier rule: the app's own chrome stays emoji-free, but **an event's mark is the person's choice**, and a stop shows the event's photo when it has one.

**What a stop shows, in order:**
1. **The event's photo**, cropped to fill the square tile, when the event has one (the place's website preview, the link's preview, or the idea's photo it came from). The owner asked for photos on stops when an image exists; this reverses the earlier "no photos on route rows".
2. **The chosen emoji**, when the person picked one (or the photo is switched off for this event).
3. **The default mark**: the kind's line icon, refined by the event's words (below).

A pencilled-in stop is always its dashed tile, never a photo or emoji. The "now" ring and the selection check draw over whichever mark it has.

**Choosing.** Tapping the mark in the event's details (for those who may edit it) opens "Choose a mark": the curated set by category, opening on the event's kind's category, with "Use the default" first, and, when the event has a photo, a switch "Show the photo on the route" (on). Never a step when adding.

**The curated set** (about 60, in six categories; one emoji never appears in two):

| Category | Emoji |
|---|---|
| Food & drink | ☕ 🥐 🥞 🥪 🍽️ 🍕 🌮 🍣 🍔 🍜 🥗 🍦 🍷 🍺 🍸 |
| Outdoors | 🥾 🚶 🚴 🏊 🏖️ ⛰️ 🌵 🌅 🏕️ 🛶 ⛳ 🐾 |
| Culture and fun | 🏛️ 🎨 🎭 🎵 🎟️ ⚾ 🏀 🎳 🎢 🛍️ 💆 📸 |
| Getting around | 🚗 ✈️ 🚆 ⛴️ 🚌 🛵 |
| Errands | 🛒 💊 🔑 🧺 ⛽ 🏧 📦 |
| Rest and celebrate | 🛋️ 😴 📖 🎉 🎂 🥂 |

**Default marks** (line icons, no emoji, so the route stays calm unless someone chooses one): by kind, unchanged's icon map (Activity `Ticket`; Food & drink by meal `Coffee` / `Sandwich` / `UtensilsCrossed` / `Wine`; Errand `ShoppingBag`; Free time `Armchair`; Travel `Navigation`), refined by words in the title or the place's type: coffee, café → `Coffee`; walk, wander, stroll → `Footprints`; hike, trail → `Mountain`; museum, gallery → `Landmark`; beach, pool, swim → `Waves`; game, stadium, spring training → `Trophy`; show, concert, theatre → `Music`; groceries, market, Costco → `ShoppingCart`; gas → `Fuel`. Design owns the exact icons; the rule is that the words pick the mark, so nobody has to.

**Who sees it.** Everyone sees the same mark on the route, Overview, the scrubber's preview and the Wallet card's details (the card shows the title, never the emoji). The printed plan prints no marks.

### Trip History


- **Where.** The trip menu's "History", for every member. Newest first, grouped by day. Milestones and named versions stand out as markers with a name and date; ordinary changes are quiet rows between them (rule 9). A row opens a small sheet holding its Undo.
- **What it covers.** Events (outings, stops and pencilled-in spots), travel info, stays and rentals. Not the checklist, expenses, ideas, votes or members.
- **Versions.** "How the plan looked" first; an Admin can "Restore this version", which says its effect first. A restore covers the itinerary only: events go back (those added since are archived, never deleted, so expenses and to-dos keep their link); travel info, the checklist and money are left alone; stays and rentals added since are kept and named in the message ("1 stay added since stays"). It always saves a "Before restoring" version first.
- **Automatic milestones:** "Before the trip started", "Everyone's travel is in", "Morning of Day N" (only if anything changed). **Named versions:** "Save this version" (Admins), one field.
- **States.** Zero: "No changes yet. Edits to the plan show up here." Many: loaded as the list scrolls.

### Undo and put it back


Every row's sheet says plainly whether its change can be undone, and why not when it can't. Who may undo: whoever may change that item now (Editors before the trip, Admins live, the author of their own thing); everyone else sees the sheet without the button.

**What can be undone, and the wording:**

| Change | Undo does | Can't be undone when | What the sheet says |
|---|---|---|---|
| Added an event, outing or pencilled-in spot | Removes it: deleted before the trip, archived on a live trip; archived also whenever a to-do or expense is linked to it, so the link survives | It was changed since by someone else (see "stacked") | "Undo this change" · "Removes Dinner at Barrio Café" (or "Archives it, because 1 expense is linked") |
| Changed an event (time, day, place, title, people, links, mark) | Puts back what it was | Changed again since (stacked) | "Undo this change" · "Puts Dinner back to 7:30 PM on Sat" |
| A shift of several events (one entry) | Puts all of them back | Any of them changed since (stacked) | "Undo this change" · "Puts ATV tour and 3 after it back 30 min earlier" |
| A batch ("Start planning"'s adds, "Add 3 to the plan") | Removes all of them, by the add rule | Any changed since (stacked) | "Undo these 4" |
| Archived | Unarchives | Deleted since | "Undo this change" · "Brings ATV tour back" |
| Changed travel info, a stay or a rental | Puts back what it was | Changed again since (stacked) | As for an event |
| Decided a pencilled-in spot (picked a place) | Turns it back into "Dinner · Sat evening · to decide" | Changed since (stacked) | "Undo this change" · "Makes Dinner undecided again" |
| Restored a version | Restores "Before restoring" | Anything in the itinerary changed since the restore | "Undo this restore" |
| **Deleted** an item | Not from History: only the toast's Undo, for its few seconds | Always, once the toast is gone | "Can't be undone: Dinner at Barrio Café was deleted." |
| Any change to an item that was later **deleted** | Nothing | Always | "Can't be undone: Dinner at Barrio Café was deleted since." |

**A stacked change.** When the item was changed again since, the sheet says by whom and what, and offers to undo the later changes too, naming them: "Sam moved Dinner to 8:00 PM at 3:10 PM, after this. Undo both?" with **"Undo both"** (the later change first, then this one; one history entry, "Alex undid 2 changes to Dinner"). When a later change was a shift of several events, it names how many more it would touch: "Undoing this also undoes Sam's shift of Dinner and 2 after it." A chain that runs into a deletion can't be undone, and says so. A batch with some items changed since offers "Undo the 3 that haven't changed" and lists the one it will leave.

**Put it back (redo).** After an undo, the toast and the undone row's sheet offer **"Put it back"** while the items are still exactly as the undo left them. Once anyone changes them, "Put it back" goes and the sheet says "Changed since by Sam at 3:20 PM". The undo itself is a quiet row ("Alex undid: moved Dinner to 8:00 PM"), and a put-back marks it "Put back by Alex at 3:14 PM" rather than adding a third row.

### The trip scrubber


**What it is for (the test, b).** The owner likes today's "Day 2 of 4" bar and asked to make it interactive. Its job: answer "what are we doing Saturday afternoon?", "where do we sleep tomorrow?" and "when's dinner?" from Overview, without leaving it for the Timeline.

- **Where and when.** At the bottom of the live Overview (Day 1 to the last day), above the bottom nav and clear of the Now pill (design places it). Not before or after the trip, and not on the Timeline (its date strip already moves through days).
- **At rest:** "Day 3 of 4" with the bar filled to now, as today.
- **The notches.** One per event the viewer is in (and, once travel is built, their own arrival and departure), grouped by day with a wider gap at each day boundary; dragging snaps event to event with a light tick and a stronger one at each day. When the busiest day's events would sit under 12px apart (more than five on a day at 320px wide), the notches become days only, and the preview lists that day's first three events with a door to the rest of the day.
- **The preview** (a compact card above the bar while dragging, staying 4 seconds after letting go): the day ("Sat, Mar 13 · Day 3"), the event at the thumb ("1:00 PM · Exploring downtown · Heard Museum"), the next one that day ("then 7:00 PM Dinner at Tacos Chiwas"), and that night's stay and weather ("Arcadia house · 81°"). Tapping the preview opens that event's details; letting go never navigates, and the thumb returns to now when the preview fades.
- **Access.** The bar is a slider: arrow keys step event by event, Page Up / Page Down day by day, and a screen reader reads the preview's first two lines.
- **States.** One event in the whole trip: one notch per day and the event's notch. A day with nothing for the viewer: its notch's preview reads "Sun, Mar 14 · nothing for you yet · Arcadia house".

### Outings (replace groups)


- **What it is.** A named stretch of time with stops: "Exploring downtown · 1:00 to 5:00 PM", one row on the route; a tap opens it.
- **Inside.** The header (tap to rename), who's coming, the stops in order with or without a time, drive times between stops with a place (step 5), "Add a stop". Stops reorder by hold-and-drag in the sheet.
- **Making one.** Quick add with a span and no place ("exploring downtown 1-5"); "Make an outing" in the selection bar; "Split into events" undoes it.
- **Live.** "Exploring downtown · at the Library" on the Now pill; Navigate to the current or next stop with a place; reminders follow the outing's start.
- **Old data.** A group of non-travel events reads as an outing; travel groups and stacks keep today's look; no new groups or stacks (outside the gate, today's Group and Stack buttons make outings).

### Other options (replace "Suggest a change")


- In an event's details: "Other options" with each option and "Add another option", any member. An option is a place or title, an optional different time and a note; the event itself is the first option ("Keep Postino"); one vote per person.
- "Swap in" (Admin, or Editor before the trip) swaps place, title and time, keeping id, attendees, to-dos, expenses and reminder; the old one becomes an option.
- A quiet "2 other options" line on the card; Needs you asks the event's attendees to vote.
- A pending `EventSuggestion` shows as an option. An idea can be added as an option from Ideas (Step 3b).

### Your own thing and "I'm in"


- Any member but a Viewer adds an event that is only theirs ("just me", or any errand), before or during the trip; its author and Admins may change it. Everyone sees it.
- "I'm in" on any event a member isn't part of adds them; "I'm out" removes them. The author sees "Sam is in" in What's new.
- Not a new event kind and not a separate "my free time" entry (logged decision).

### The printed plan


**Who prints it.** A family member who stays home (a parent watching the dog, a partner not going) who wants to know where everyone is each night and when they land; and the traveller who wants paper in the bag or for an older relative on the trip. Neither should need the app to read it.

**Where.** The trip menu's "Print the plan", any member. It opens a preview screen with two choices and the print button: **Whole trip** / **Just mine** (the events I'm in, my travel, the stays I'm in), and a switch **"Include confirmation codes"** (off; on for a traveller's own copy). Printing uses the browser's print (which also saves a PDF).

**What an organised version holds, page by page.**
1. **The trip at a glance** (page 1). The title, dates and city; who's going (first names); **where everyone sleeps**, one line per stay with its nights and full address ("Casa Saguaro · Fri to Mon · 1234 E Camelback Rd, Phoenix"); **arrivals and departures**, one line per person ("Sam and Jo · land Fri 3:40 PM · American 1234 into PHX"; "Dana · driving, arrives around 2 PM"; "Kim · lives here"); the rental (company, pick-up and return). A footer line: "Printed Nov 14. Plans can change: the latest is in Waypoint", with the trip's link written out.
2. **Each day** (from page 2), headed "Day 2 · Sat, Mar 7 · Phoenix" with that night's stay and the day's weather in one short line when known. Then the day in order: time (a clock time, "Evening", or "Not timed yet"), title, the place's name and street address, "Arrive by 9:00 AM" when set, who's coming when it isn't everyone ("Jo, Sam"), the drive from the stop before ("18 min drive") when known, and the event's notes in smaller type. A pencilled-in spot reads "Dinner · Evening · not decided yet". An outing prints as its name and span with its stops indented. To-dos and money never print. A day with nothing reads "Nothing planned yet". A day stays on one page unless it is longer than a page.
3. **Bookings** (last page). Each stay: name, address, check-in and check-out times, the link written out, the confirmation code only with the switch on. Each rental the same.

Never printed: money, anyone's email, private to-dos, ideas, votes, history. A long trip (the scale trip's 14 days) is about 15 pages; nothing is cut.

---

## Step 3b: Ideas, stays to compare, and trip tags, In Detail


Easier planning gate. No AI: the earlier AI parts (finding stays, reading a listing) are on hold. Serves Sam (a, b), the planner (a, b, c). Built after step 3, because the drop field reuses quick add's reader and an idea becomes a pencilled-in spot or an option.

**What is built today:** restaurant and activity ideas (`TripIdea`: title, note, link, suggested days and parts of day, cuisines or indoor/outdoor) in separate views, votes (`voterUids`), Overview's Ideas card, and idea to event (`IdeaToEventModal`, which looks the idea up as a place first). Stay ideas and stay criteria (Issues 25, 26) are not built.

### Dropping an idea


**The real input** is mostly links and names: a Google Maps share, an Instagram or TikTok post, a restaurant's site, a Yelp page, an Airbnb, Vrbo or hotel listing; a name typed from memory ("that taco place, Tacos Chiwas"); a list pasted from the group chat ("ideas: Hole in the Rock, Desert Botanical Garden, Pizzeria Bianco"); or a link with a few lines about it ("https://… Sam says the patio is great, go before 6").

- **One drop field** at the top of Ideas, and on Overview while ideating: "Drop an idea: a name, a link, or a few lines". Any member, any time (as today). A mic for speaking a name.
- **It grows; it never scrolls sideways.** On focus the field opens as a drawer (on a phone, so the keyboard and the preview both fit) holding a box that wraps its text and grows with it up to about eight lines, then scrolls inside itself. A long link wraps. Quick add's field behaves the same.
- **A link with lines about it is one idea with a note.** When the text holds exactly one link, the other lines become that idea's note, and the preview says "1 idea with a note" with a chip "Make these separate ideas". With no link, or several links, each line is its own idea.
- **What it reads (plain code, no model):**
  - *A listing link* (Airbnb, Vrbo, Booking.com, Hotels.com, Expedia, a hotel's own site found as lodging): a **stay idea**, with the link's preview (title and photo).
  - *A Google Maps link*: the place; a restaurant, bar or café is **Food & drink**, lodging is a **stay**, anything else an **activity**.
  - *Any other link*: its preview's title is searched as a place near the trip; kind from the place, else from words in the title, else Activity. A post with no usable title keeps the link and asks "What's it called?" on the preview line.
  - *Words*: searched as a place near the trip (hit fills the place; miss keeps the words); "dinner", "brunch", "tacos" make it food; "Fri", "Sat evening" fill its suggested day and part of day.
  - *Several lines*: one idea each, listed as a preview ("Add 3 ideas"), each fixable; a line matching an idea already there says "Already in Ideas" and is unticked.
- **Preview** as in quick add: one line per idea with its group (Food & drink, Activity, Stay), place and day as chips. Add saves; toast "Added 3 ideas · Undo"; an idea that lands in a group other than the one open says where: "Added to Activities · Show".
- **One push for a batch.** The new-idea push (`notifyTripIdea`) reads "Sam added an idea: Tacos Chiwas" for one, and folds every idea one person adds within an hour into one ("Sam added 4 ideas"); pushes go quiet for an hour per person after one (decisions log).
- **The form stays** for adding by hand (`IdeaFormModal`), gaining the Stay kind.

### The Ideas screen


- **Three groups, as today's separate views:** **Food & drink**, **Activities**, **Stays**, as one bar of tabs with counts ("Food & drink 3", "Activities 4", "Stays 3"). No "All": food and things to do are different questions ("where do we eat?", "what do we do?"). A group with nothing in it still shows its tab, so its empty state can invite the first one.
- **Which group opens:** the one named by the door it came from (Overview's group rows, Needs you's "2 stays to vote on"), else the one last open on this device, else Food & drink.
- **Each idea** (Food & drink and Activities): its photo (from the link's preview or the place's website preview), title, one muted line ("Sat evening · Jordan"), its vote (a filled icon when voted). The words open it.
- **Order:** most votes first, then newest. Ideas already on the plan collapse below into "On the plan · 6" (each says where: "Fri 7 PM"), per group.
- **An idea's details** hold its link, note, place details (hours, website), the votes (first names), and the ways it connects to the plan (below).
- **States.** Zero in a group: "No food ideas yet. Paste a link or type a name; everyone on the trip can add and vote." (Activities and Stays the same, in their words.) One: the idea. Many: the scale trip's 60 ideas with a search from 8 in each group and lazy mounting.

### Ideas on Overview


**Replaces** the earlier one mixed list of top ideas on Overview (I.0), where food and activities ran together and ideas the viewer had already voted on took the space (rules: a main view accounts for what the person already did; it shows what still needs them).

**Where.** Overview while ideating, under the drop field. For Admins, a "Time to plan?" card leads the block once a sign shows, and a quiet "Start planning" row ends it (From ideas to a plan); neither counts toward the five rows below. (While planning, Ideas is a door whose meta says "3 to vote on".)

**Three groups, in this order, each with its own heading and count:** **Food & drink**, **Activities**, **Stays**. A group with no ideas at all has no heading.

**Which ideas show, per group:**
- Ideas **the viewer hasn't voted on**, not on the plan, and **not their own** (adding an idea is their say on it), **most votes first, then newest**. **Up to 2** in Food & drink and in Activities.
- **Stays** is one row, not a list: for someone who hasn't voted on every shortlisted stay, "2 stays to vote on · Arcadia house, Old Town casita"; once they have, or with nothing shortlisted, for Editors and Admins (who book) "3 stays to compare · Arcadia house meets every must"; for everyone else, once voted, the group's caught-up line (below).
- **The viewer has voted on all of a group:** the group shrinks to one quiet line, "Food & drink · you've voted on all 3", opening that group in Ideas. No idea rows.
- **The viewer has voted on everything:** the block shows the drop field and one line, "You've voted on every idea · 10 ideas · See them all", nothing else.

**How it says these are not all.** Each heading carries what's waiting and what exists: "Food & drink · 2 to vote on of 3" with a trailing "See all 3" (opening Ideas on that group). The block's own heading is "Ideas waiting on you" (not "Ideas"), so it never reads as the whole list.

**Counts and the budget.** At most: the drop field, 2 food rows, 2 activity rows and 1 stay row: five things under one heading, the screen budget. A voted vote button fills (rules file) and the row leaves after a short moment, animated (rule: a change someone is watching is animated), with the next waiting idea sliding in.

**Example (canvas, Alex, Sat Jan 30, 11:00 AM; who voted for what is design's to add to the facts table, this assumes Alex voted for Pizzeria Bianco):** Food & drink · 1 to vote on of 3 · "Tacos Chiwas · Sam · 3" (Barrio Café is Alex's own; Pizzeria Bianco he voted on). Activities · 3 to vote on of 4 · "Cubs spring training · Theo · Sat afternoon · 3", "Desert Botanical Garden · Priya · 2" (Camelback hike is his own; Hole in the Rock behind "See all 4"). Stays: "3 stays to compare · Arcadia house meets every must" (Alex is an Admin).

**States.** Zero ideas: the drop field and "Start with a few ideas, or wait for the group's". One idea, not the viewer's: its group with that row. Many: the scale trip's 60 ideas still show at most five rows.

### How ideas connect to planning


From an idea's details, for the people who can change the plan (Editors before the trip, Admins on a live trip):

- **"Add to the plan"** opens quick add filled with the idea (its day and part of day if suggested). It lands as an event with a time, or as "Not timed yet" when only a day is known. Several ideas at once: hold to select on the Ideas screen, then "Add 3 to the plan", one preview line each.
- **"Use for a pencilled-in spot"** lists placeholders of the matching kind ("Dinner · Fri evening"); picking one makes the placeholder that place.
- **"Add as another option"** lists events of the matching kind; the idea becomes an Other option there, carrying its votes as the first votes.
- Everyone else sees "Suggest it for…" with the same lists, which adds it as an Other option (any member may add an option today).
- From the other side, a placeholder's "Find a place", an empty day's "Fill Sat" and "Start planning" offer the ideas (below).
- During the trip, Replan today's "Find something nearby" lists ideas within about 20 minutes first.

An idea that becomes an event or option is marked "On the plan" or "An option for Dinner Fri" and leaves the undecided list (today's `convertedToEntityId`).

### From ideas to a plan


**The problem** (owner: how does a trip move from Ideas to planning?). Until now the trip slid from ideating to planning on its own once the plan reached 3 events: nobody decided it, nothing told the group, and the ideas they had voted up were turned into events one at a time or retyped. Serves the planner (a: the group's favourites land in a few taps) and Sam (b: the idea he voted for is on Sat, without asking). No AI anywhere in it: every offer below is plain code over votes, days and meals.

**What tells the group it's time.** Two signs, worked out on read. They only **ask the Admins**; they never change the phase on their own (decision: the Admin's call).
1. **The date:** the trip starts within **21 days** ("Phoenix Weekend is 3 weeks away"). Three weeks is when tables and tickets start to need booking.
2. **Enough votes:** at least **as many ideas as the trip has days** (food and activities; stays don't count) each have votes from **at least half the people who can vote** (joined members who can vote; invitations not yet accepted don't count), and never more than 5 votes are needed, so a big group isn't held back ("4 ideas have votes from most of you"). The group has said what it wants.

Both wait for **the dates to be set**: while "These dates might change" is on, days can't be planned, so neither sign shows (the Admin can still start by hand).

**Where the Admin sees it.** While ideating, for Admins only, a **"Time to plan?"** card leads the Ideas block on Overview (a card of something waiting on the person, so it carries its button): the sign's line (both when both: "3 weeks away · 4 ideas have votes from most of you"), the filled button **"Start planning"**, and a quiet **"Not yet"** ("We'll ask again when there's a new reason"), which hides it until a sign shows that wasn't showing when the Admin tapped it (on Feb 2 the votes sign; on Feb 18 the date sign brings it back). No timer. Whenever the card isn't showing (no sign yet, or after "Not yet"), the Admin's call is still there: a quiet "Start planning" row at the end of the Ideas block, any time before the trip. Members never see either: they can't start it, and their Ideas block stays about voting.

**What the Admin taps: "Start planning"**, a page-sized screen (`Subview`) titled "Start planning", with one line: "The group's favourite ideas, a day at a time. Add what you like; the rest stay in Ideas." Then each trip day, under a `SectionDivider` ("Thu, Mar 11 · travel day"), with one muted line of what's already on it ("Alex and Sam land 3:40 PM · check-in 4:00 PM") and **at most two offered ideas**, each a row with its photo, title, votes and who suggested it, and:
- **"Add to Thu"**, staged (the row ticks; nothing is written until the footer). A food idea is offered **as a meal** ("Thu · dinner · 7:00 PM", the trip's default meal time, a chip to change it); an idea that named a part of day keeps it ("Sat afternoon"); any other lands as "Not timed yet" on that day, as "Add to the plan" does today.
- **"Other day"** (the trip's days as pills) and **"Not this time"** (it drops to the bottom list).
- On a food row, **"Pencil it in"** · "Pizzeria Bianco and Tacos Chiwas as options to vote on" (this idea and the next food idea by votes), for when the group hasn't agreed: it makes the pencilled-in spot "Dinner · Thu" with both as its Other options, carrying their votes as the first votes (the existing rule).

**Which idea is offered on which day** (plain code, in this order):
1. Ideas not on the plan, Food & drink and Activities, most votes first, then newest.
2. An idea that named a day ("Cubs spring training · Sat afternoon") is offered on that day.
3. Each other idea goes to the soonest day with room: a food idea to a day with a watched meal not yet planned or offered, after the day's arrivals and before its departures (offered as that meal); an activity to a day that isn't a travel day while one has room. A day holds at most two offers. What finds no day waits below.

At the bottom, **"Still in Ideas · 3"**, each with "Add to a day". The footer says what it will do: **"Start planning"** (nothing ticked; it only starts the phase), or **"Start planning with 3 ideas"**.

**Two Admins at once.** If someone else added one of the ticked ideas to the plan (or deleted it) while the screen was open, it is skipped, never added twice, and the toast names it ("Planning started · 2 ideas added · Tacos Chiwas was already on the plan · Undo").

**What carries over.** Each added idea becomes an event with the idea's title, place, links, photo and note, on its day (as a meal, a part of day or "Not timed yet"); the idea is marked **"On the plan · Thu 7:00 PM"** and leaves the undecided list (today's `convertedToEntityId`), its votes kept on the idea. A "Pencil in" row becomes a spot to decide with the ideas as options. The whole tap is **one history entry** ("Alex started planning and added 3 ideas"), undone as one. Nothing else moves: ideas left over stay in Ideas with their votes, and the drop field keeps working.

**What members see change.**
- **Overview flips for everyone** to the planning phase (the rule in "The phases on Overview"): the trip so far replaces the Ideas block, its meta reading **"Alex started planning · Feb 21"** for three days; Ideas becomes a door ("3 to vote on").
- **Their ideas say where they went:** in Ideas, "On the plan · Thu 7:00 PM"; on the trip so far, the day line names it ("Thu, Mar 11 · travel day · Dinner at Pizzeria Bianco").
- **One push**, only when at least one idea was added, to every member but the Admin who started, through `sendBudgetedPush`. It counts ideas, not events: "Alex started planning Phoenix Weekend: Pizzeria Bianco is on Thu" (two: "Pizzeria Bianco on Thu and Camelback hike on Fri"; a pencilled-in spot with two as options: "Dinner on Thu: Pizzeria Bianco or Tacos Chiwas"; three ideas or more: "3 of the group's ideas are on the plan"). Opens Overview; for a member outside the Easier planning gate, whose Overview is today's, it opens the Timeline on the first day with something placed. Never a push per idea.
- Afterwards the ideas keep feeding the plan where it has gaps: an empty day's "Fill Sat" and a spot's "Find a place" both offer "From your ideas".

**Taking it back.** The toast "Planning started · 1 idea added · Undo" undoes both (ideas back to undecided, the phase back to ideating); later, the trip so far's `⋯` "Back to collecting ideas" while the plan holds fewer than 3 events or spots. Undoing the "started planning" entry in History removes the ideas it added (they go back to undecided, a pencilled-in spot's options included) but leaves the trip in planning; "Back to collecting ideas" is the way back. Removing any pencilled-in spot, by delete or undo, sends the ideas behind its options back to undecided too.

**Zero / one / many.** No ideas: the screen reads "No ideas to place yet. You can start with an empty plan." and the footer "Start planning". One idea: offered on its day. The scale trip (60 ideas, 14 days): at most two offers a day, the rest in "Still in Ideas · 32" with a search from 8, mounted lazily.

**Who.** The trip's Admins, before the trip. An Editor adding events by hand still moves the trip to planning at the third (rule 2 of the phase change), with no push and no card.

### Stays to compare


**A stay idea** is a candidate place to sleep: its link and preview, the nights it is for (all of the trip's nights by default, or a part: "Fri to Sun" on a two-stay trip), the price (one question, total or per night, with the worked line: "$1,200 for 4 nights is $300 a night, $60 a night each for 5 people"), and optional facts: sleeps, bedrooms, beds, bathrooms, and the area (a place search, filled from a Maps or hotel link). Marks against the group's criteria (below). Votes.

**The group's criteria.** One list per trip, shared by all its stay ideas, each a short line with a tier, **Must** or **Nice**:
- a yes or no ("Free parking", "A pool", "A bed each", "Kitchen");
- or a limit on a fact: price ("Up to $60 a night each"), sleeps, bedrooms, beds or bathrooms ("At least 3 bedrooms"), or time to a place ("At most 20 min to downtown"; the place is picked: the trip's city centre, the airport from travel info, or any place on the plan or in Ideas).

Any member adds a criterion; its author, Editors and Admins change its tier or remove it. Suggestions under the add field when the list is empty: Free parking, A bed each, Pool, Kitchen, Walkable, Up to $___ a night each.

**Marks.** Each stay idea shows each criterion as met, not met or not known. A limit on a fact is marked from the fact itself (price, beds, the drive time worked out live). A yes or no is marked by a tap from anyone (who marked it shows in the details). Not known never counts as met.

**Where a stay's facts come from** (said wherever facts show):
- **Typed** by whoever added the stay or can edit it: price, sleeps, bedrooms, beds, bathrooms, and the area (a place search). Shown with who typed them ("Sam").
- **Read from the link's preview** when the link carries them (a title and photo always; a price or bedrooms only when the preview holds them). Shown as "From the link".
- **Worked out**: the price a night each (from the price, the nights and the people going) and the time to a place (live). Shown as "Worked out".

**Saying how the ranking is built, on screen.** The owner had to work out that the order comes from the group's criteria and each stay's facts. So:
- **The Stays tab** opens with one line: "Ranked by what matters to the group, using the facts on each stay." Under it, one tappable row, **"What matters to us · 6"** with a chevron, its meta naming the musts ("Must: A bed each, Up to $110 a night each, Pool"). It replaces the earlier "6 · Change", which read as two things.
- **Each stay** shows its standing in words ("Meets all 3 musts · 3 of 3 nice · $104 a night each") and, under it, where its facts came from: "Facts from Sam", "Facts from the link", or, when some are missing, "2 facts missing: add them to rank it fairly" (a not-known fact never counts as met, so a stay with missing facts sinks; saying so is the fix).
- **A stay's details** have a "Facts" section headed by "These fill the comparison. Type what the listing says.", one row per fact with its value and source, and "Add" on an empty one.
- **Compare** carries one line under its title: "One row for each thing that matters to the group. Yes, No and Not known come from each stay's facts." A Not known cell reads "Not known · Add", which opens that fact on that stay.
- **Zero criteria:** the Stays tab's line reads "Add what matters to the group, and the stays line up against it." with the suggestions; ranking falls back to votes, then price.

**Comparing.**
- **The Stays tab** lists stay ideas in rank order, grouped by the nights they are for when there is more than one stay to book: an idea that misses a Must sinks to the bottom under "Misses a must"; then most Nice met; then most votes; then lowest price each a night. Each row says its standing in words: "Meets all 3 musts · 2 of 4 nice · $58 a night each".
- **Compare:** pick two to four (hold to select, then "Compare"), shown side by side: photo and price first, then one row per criterion with its mark, then the facts, then votes. "Only where they differ" is on by default. On a phone two columns show and the rest scroll sideways (design).
- **Shortlist:** the planner (Editors and Admins before the trip) marks "Shortlist" on an idea; shortlisted ideas lead the list and are what Needs you asks people to vote on ("2 stays to vote on").
- **Book it:** "We booked this one" opens the stay flow filled from the idea (name, address, link, nights, price as an expected expense when given), asking only "Already booked?" (confirmation) and the check-in and out times. The idea is marked "Booked" and the others for those nights fold under "Didn't book · 3". Issue 27's rule holds: criteria marks don't carry onto the stay.
- **States.** Zero stay ideas: the Stays tab shows its empty line, "No stays yet. Paste an Airbnb, Vrbo or hotel link to compare it."; Overview has no stays row. One: the idea with its marks, no Compare. Many: rank order, Compare, the scale trip's stay ideas grouped by nights. Zero criteria: ranking by votes then price, with the line under "Saying how the ranking is built".

### The compare logic, said with no trip words


The owner plans an apartment-search app that reuses this. The general part is a **search**: a set of **criteria**, a set of **candidates**, **marks**, a **ranking**, a **comparison** and a **shortlist** (two assistant actions are on hold; the module leaves room for them, a mark's source already allowing one that isn't a person). It never says stay, trip, night or member:

| General (shared) | Waypoint supplies |
|---|---|
| A **criterion**: words, a tier (Must or Nice), and either yes/no or a limit (at most / at least) on a named fact | The suggestions ("Free parking", "A bed each") and the fact names it offers |
| A **candidate**: a link and its preview, a price with its period, named facts (number or yes/no), a location | Period = the nights it is for; facts = sleeps, bedrooms, beds, bathrooms |
| A **mark**: met / not met / not known, with its source (a person and when, "from the link", worked out from a fact) | Who may mark (any trip member) |
| **Price per unit**: price ÷ period ÷ people sharing | People sharing = the people going; the period's unit = a night |
| **Time to a place**: the candidate's travel time to a chosen place (worked out live) | The places offered: the trip's city, the airport, places on the plan or in Ideas |
| **Ranking**: misses a must last, then nice met, then votes, then price per unit | Votes = trip members' votes |
| **Compare** 2–4 side by side, "only where they differ" | The words ("a night each") |
| **Shortlist** and **pick** (the pick closes the search for its scope; the rest fold away) | Scope = which nights; the pick opens the stay flow |

An apartment search would supply a monthly rent as the price period, occupants as people sharing, "in-unit laundry" as a criterion, and a commute as the time-to place. Nothing in the general part changes.

### Trip tags


- **What they are.** Up to three short words an Admin gives a trip, saying what kind of trip it is: "For the guys", "Birthday", "Family", "Work". Free text, with the tags the person used on their other trips offered as chips first.
- **Where they're set.** New trip (an optional last question, skippable) and the trip menu's trip settings beside the title and city (Admins).
- **Where they show.** On the trip's card in My Trips, as one quiet line under the dates. Not in the trip's header (screen budget). When My Trips search and filter ships (later), they become a filter.
- **What they change.** Helm reads them (below), and My Trips shows them.
- **What Helm gets.** Waypoint's `trips` share category (`share/manifest.ts`) today reads each trip's name, its dates and time zone, and the city. It gains one read, **"Its tags"**, which is a widening: the category's `scopeVersion` goes to 2 with the new read dated the day it ships, so Helm's connection row shows it as New for 30 days, as `docs/conventions/connections.md` requires; the Never lines are unchanged and don't contradict it. `fields.ts` marks the tags field `shared`. Helm then (its own docs change in the same PR): names a trip by its tag when the person asks ("when's the guys trip?"), and offers the procedure usually run for that kind of trip ("Run Packing for a guys trip?") where it already offers one for a trip. Each member's Helm sees the tags the trip's Admin wrote, which is what the trip shows them in Waypoint.
- **States.** Zero: no line. One to three: one line, "For the guys · Birthday".

---

## Step 4: Travel as its own thing, In Detail


Easier planning gate for the lookups; the entry flow runs for everyone. Serves Sam (a, b) and the planner (b).

### What travel info is

**Each person has a way there and a way home**: who (one or more people), which way, how (**Flying, Driving, Train or bus, I live there, Not sure yet**), its legs, and the final arrival at (or departure from) the trip. A car or a flight can hold several people. It is not an event: the route shows a light marker, "Sam lands 3:40 PM". Travel that moves the group during the trip stays a Travel event.

**Scenarios:** different places and times (one marker each); several on one flight (one travel info, "Sam and Jo land 3:40 PM"; "Same flight as Sam" to join); driving alone or together ("Leaving from", "About when do you get there?"); train or bus with no lookup (times typed); "I live there" (no marker; "Dana · lives here" in the arrivals sheet); joining late or leaving early; connecting flights (asked when a flight lands more than about 100 km from the trip; only the arrival at the trip shows); "Not sure yet" (a quiet Needs you row); "Change just mine" / "Change for everyone on it".

### Entering it

From Needs you, from your own marker, or for an Admin "Add travel for someone" in the arrivals sheet. For everyone, gate or not, **"Your travel"** in the trip menu opens the same flow, and today's Timeline shows a slim arrivals row on a travel day ("Sam lands 3:40 PM"), so anyone can fill the way there and home the Wallet card shows. A short `QuestionFlow`: how → (Flying) same flight as someone? → flight number and date (just "1234" when the carrier is known) → the lookup's answer to confirm, or "Couldn't find that flight. Type the times instead" → and home? "Have your confirmation?" stays. "Change flight" in your marker's details asks only the number and date; a driver's has "Running late" (+30 min, +1 h) on travel day.

### On the route and Overview

- **Markers.** Each arrival and departure is a small marker on the route at its time, lighter than a stop: "Sam lands · 3:40 PM · PHX", "Jo leaves · 6:10 PM", "Dana arrives around 2 PM". Three or more on a day fold into "4 arriving · 11:20 AM to 5:05 PM", which opens the arrivals sheet.
- **Arrivals card** on a travel day and the day before: each person's status ("Jo · WN 2210 · Delayed 25 min · lands 5:30 PM", "checked 10 min ago").
- **Status checks:** on entry, once the day before, then every 30 minutes from 3 hours before departure, at most 16 checks a flight; never by a tap; no delay push. Lookups used up for the month: "Status checks are paused until next month".
- **Going home.** After arrivals day, Overview keeps "Getting there and home" one tap away (a row "Going home · Sun" from the day before departures), so departures and their status are as easy to reach as arrivals were.
- **From the airport.** With step 5, an arrival is followed by its drive to the stay ("25 min to the stay").

### Forms as short question flows

The stay and rental forms and the travel flow become `QuestionFlow`s in drawers: one question per step, the footer button reads "Add" only on the last step. A stay: Where → Which nights → Already booked? → done; check-in and check-out default from the place, else 3 PM and 11 AM. A price says total or per person in one question with the worked line. The event form stays a `FormScreen` for full edits.

---

## Step 5: Places that fill themselves in, In Detail


Easier planning gate; every lookup runs on the server under a monthly stop. The owner asked for the better experience with its cost shown, not the cheapest path: picking a place fills its hours and website (Enterprise place details, one call per pick). Google's terms let us keep only the place's id, so the filled hours and website are saved as the event's own fields when the person saves, with "From Google Maps" beside them, and are never kept elsewhere. Serves the planner (a) and everyone (b, c).

### Place details


- **Picking a place** (quick add, the event form, an option, a stop, an idea, a placeholder's "Find a place") fills the opening hours for that event's day, the website (as the event's first link), and the address and coordinates, with "From Google Maps" beside the hours and website. The cover photo comes from the website's link preview, and it is also the photo the event's stop shows on the route (Step 3, "An event's mark"). Nothing is typed. The card's details show "Open 11 AM–9 PM"; when the event's time is outside the hours, a warning line says "Closed by 9 PM on Fri" (b, c), and the time step says it before saving. No phone number is shown or stored (no field). A lookup that fails or is over the month's stop: the event saves with what was typed and the hours stay "Add hours", no error on the card.

### Links


**Replaces** the earlier "second link" (a website and one booking link): an event can hold several links (website, reservation, menu, tickets…), kept quiet.

- **Adding.** The form's "Links" (and the details' "Add a link"): paste a link; it is labelled from its address, and the label can be renamed: OpenTable, Resy, Tock → "Reservation"; Ticketmaster, Eventbrite, AXS, StubHub, SeatGeek, a venue's box office → "Tickets"; an address with "menu" in it → "Menu"; Airbnb, Vrbo, Booking.com, Expedia → "Booking"; the first other link → "Website"; any further one → its site's name ("yelp.com"). A Google Maps link is read as the place, not kept as a link. Up to 10; past that the field says "That's 10 links. Remove one to add another." Reordered by holding and dragging in the form.
- **In the details.** One quiet row, "Links", listing the labels ("Website · Menu · Reservation"), each label opening its link. The footer's one filled button is the first Reservation, Tickets or Booking link, else the Website ("Reservation", "Tickets", "Website"); with no links, no link button.
- **The preview photo** comes from the first Website link, else the first link that has one.
- **Old events.** An event's existing website and second link read as its first two links; nothing is rewritten until it is edited.
- **States.** Zero: "Add a link" only. One: the footer button, no Links row. Many: the Links row and the footer button.

### Travel between stops


- **Between stops.** Between two consecutive stops with a place, the route's path carries the travel: "18 min drive", "9 min walk", "25 min by transit". Worked out when the day is shown, never stored.
- **A mode per leg.** Each leg has a mode, and its label and icon follow it:

| Mode | Label | Where the time comes from |
|---|---|---|
| Walk | "9 min walk" | Under 15 minutes: estimated from the distance (no lookup, logged); longer: a walking route |
| Drive | "18 min drive" | A driving route (avoid tolls and highways when set) |
| Bike | "11 min bike" | A cycling route |
| Scooter | "8 min scooter" | The bike route's time, unless TECHNICAL.md finds a scooter route where the trip is |
| Transit | "25 min by transit" | A transit route at that time of day |
| Boat or ferry | "Ferry · 9:00 to 9:40 AM" | Its departure and arrival, typed (below) |
| Flight | "AS 1234 · 10:05 to 11:15 AM" | The flight, looked up as in step 4 (below) |

- **The default** for a leg: walk when the two places are within about 1.2 km (a 15-minute walk); otherwise the trip's usual way of getting around (Drive, or Transit when the trip setting says so). Boat and flight are never a default.
- **Changing it.** Tapping a path opens its sheet, which starts with the mode as pills ("Walk", "Drive", "Bike", "Scooter", "Transit", "Boat", "Flight"); a pick saves at once and the label changes. Who may change it: who may edit the itinerary. The chosen mode stays with that pair of stops; it is forgotten when either stop moves to another day or another stop comes between them. Boat and Flight are real trips, not minutes (below); a walk, bike or scooter leg carries the quiet "Beta from Google" note (decisions log).

### Flight and boat legs between stops


**Replaces** the earlier "About how long?" minutes for boat and flight (owner: a flight between stops is a real flight; a ferry has a departure and an arrival). Seen on a multi-city trip (Seattle to Juneau for two days) or an island day (the 9:00 ferry to Bainbridge).

**Flight.** Picking "Flight" in the leg sheet opens a short question flow inside the sheet (contained in its own card, rule "inserted content is contained"):
1. **"Which flight?"** The flight number ("AS 1234"; "1234" when the carrier is known from the trip's other flights) and the date, preset to the day of the stop before. The lookup (step 4's, the same server function and monthly stop) answers with "Alaska 1234 · Seattle to Juneau · leaves 10:05 AM · lands 11:15 AM" to confirm. A miss: "Couldn't find that flight. Type the times instead" (leaves, lands, airports as `CitySelect`-style airport search).
2. **"Who's on it?"** Everyone on both stops, preselected; tap to unpick. A person not on it keeps their own way between the stops (no leg drawn for them).
3. Saved, it is a **flight between stops**: the same record shape as a person's travel in step 4 (who, flight, airports, times), with no "way there or home" role. It shows on the route as the path between the two stops: "AS 1234 · 10:05 to 11:15 AM", plus a light marker at each end ("Leaves SEA 10:05 AM", "Lands JNU 11:15 AM"), and each airport joins the drive legs: "25 min drive to SEA" after the stop before, "15 min drive from JNU" to the stop after. Flight status checks follow step 4's schedule and the same lookup budget. "Same flight as someone" doesn't apply (it is already everyone's).
- **The time check names the trip**: "Your flight leaves at 1:30 PM, only 30 min after Discovery Park hike ends (airports want about 90)", "Your flight lands at 3:10 PM, after Powell's Books starts at 3:00 PM"; it shows on the leg row, in Change time and in Where it fits.
- **Tight gaps** are worked from the real times: the stop before's end plus the drive to the airport plus 90 minutes (domestic) before departure; landing plus 30 minutes plus the drive to the next stop's arrive-by, else its start. "1 h 40 min from Pike Place to departure: tight for a flight" in amber, never a block.
- **History** records adding or changing it (it is a change to the plan, unlike a walk/drive mode).

**Boat or ferry.** Picking "Boat" asks, in the same contained card:
1. **"When does it leave?"** and **"When does it get in?"** (the phone's own time picker; no quick picks, since a ferry's times are its own), and optionally **"From where?"** and **"To where?"** (a place search; the dock or terminal). An optional "Which boat?" field ("Seattle–Bainbridge ferry").
2. **"Who's on it?"** as for a flight.
- On the route: "Ferry · 9:00 to 9:40 AM", the drive or walk to the dock before it and from the dock after it. Tight gaps: the stop before's end plus the way to the dock must reach the departure ("Leaves at 9:00: 5 min after you'd reach the dock"); arrival plus the way from the dock must reach the next stop.
- No lookup; no status checks.

**Old legs.** A leg saved in the earlier shape (a mode plus typed minutes) reads as "about 40 min boat" until someone adds the times.

### Quick picks always take the person's own value


Wherever quick picks offer values, the person's own value is one tap away, in the same control (rule A12). Every such place:

| Place | Quick picks | The person's own value |
|---|---|---|
| Change time | 15 min earlier, 15 min later, 30 min later, 1 hour later, Starting now | "Pick a new time" (any minute; already so) |
| Running late (a driver's travel) | +30 min, +1 h | "Pick a new time" |
| Leg mode | Walk, Drive, Bike, Scooter, Transit, Boat, Flight | A boat or flight's own times (above); "Other" with typed minutes for anything else (a gondola) |
| Event reminder | 15 min, 30 min, 1 hour before (the form's hour and minute selects today; max 3 h) | "Pick a time" (any 5 minutes to 3 hours, as today) |
| Due day on a to-do | The day before, On the day, Before an event | "Pick a date" (any day; already allowed by the rules file) |
| The booking question's chips | Book, Reserve, Buy tickets | "Add another to-do" opens the form (already so) |
| Pencil in, "What?" | Breakfast, Lunch, Dinner, Drinks, Something to do, Groceries | The field (already so) |
| Pencil in, "When?" | Morning, Afternoon, Evening | "Pick a time" (already so) |
| What to wear | Casual, Smart casual, Dressy, Formal, Active | Own words (already so) |
| Food wishes | Mexican, Sushi, Pizza, Local favourite, Something nice, Quick and casual | Own words (already so) |
| Stay criteria suggestions, trip tags | Their chips | The field (already so) |
| Split presets | 25 / 50 / 75 / 100% and the even share | The amount field (already so) |
| Receipt tip | On the receipt, the percents | "Other amount" (already so) |
| Close-out "Who paid these?" | "Pick who paid" (nothing picked to start): the members, Each paid their own | Any row's own payer, set in the row |
| Start planning's offered day | The day the idea is offered on | "Other day" (any trip day) |
| Album | Google Photos, iCloud | Any link (already so) |
- **From the stay.** The first stop of a day starts from the stay the group slept at: "12 min from the stay". An arrival starts from its airport.
- **Stop at the stay.** The path's sheet offers "Stop at the stay first"; both legs then count in the time. It is also what tells "Before you head out" the viewer will be back at the stay.
- **Tight gaps.** When the travel is longer than the time between two stops, the path turns amber: "18 min drive, 10 min between". An event with no end counts as 1 hour, an errand as 30 minutes (Step 3, "When a time doesn't fit", which replaces the earlier "no end, no warning"). A boat or flight leg with no typed time gives no warning.
- **Trip setting "Getting around"** (Admins): "Usually we drive" / "Usually we take transit" (the default mode for legs over a walk; Drive by default), Avoid tolls, Avoid highways (off by default).
- **No day total.** The daily travel effort summary is off the roadmap (owner), so no day line adds the travel up.
- **Failure.** No travel time: no label on the path (never "0 min"); a mode the route service can't price there (transit in a town with none) falls back to the label "Transit" with no time, and the sheet says "No transit times here".

### "How far is it?"

In an event's details and the Now pill's details (Easier planning on, the event not archived, a pinned place, the trip not over), a quiet row "How far is it from me?" sits right after the place, with "Uses your location once. It's never saved." under it. A tap asks for the position, shows a spinner and answers "25 min drive from you now"; a drive adds "With today's traffic". The sheet's own Navigate is the way there, so the answer carries no second button. The way is the trip's usual one (Drive or Transit), and a walk when the place is under 1.2 km away. The position is used for that one answer and kept nowhere. When it can't answer, the line under the row says why and the row can be tapped again: "Location is off for this site. Allow it in your browser, then tap again.", "Couldn't find where you are just now", "Live times are paused for now" (the monthly or daily limit) or "Couldn't get a time right now" (debug viewers also see the details). The route's "18 min from the stay" stays.

### Maps app

The first Navigate asks "Open directions in" Google Maps, Apple Maps (only on Apple devices) or Waze, opens it at once and remembers the choice for that person on every trip and device. Every Navigate button and directions link then opens that app with directions from where the person is (Waze only drives, so a walk or transit leg opens in Google Maps). My Trips has a "Directions open in" row ("Asks the first time" until chosen) that opens the same sheet to change it. With Easier planning off, Navigate opens as before.

### What to wear


Food & drink and Activity events get one optional pick: Casual, Smart casual, Dressy, Formal, Active, or own words. Shown on the event and the agenda line; feeds the packing sheet's "For what you have on" reason and "Before you head out" (Step 2). No AI.

### Rentals

- **Photo** (#184, kept by the owner): a real-world photo of that kind of car (not a white-background studio shot), one of a small licensed set by the car's size (Compact, Mid-size, Minivan, SUV, Pickup, Van), guessed from the vehicle's name or picked, shown small on the rental's details and its pick-up row's details, so whoever picks it up knows what to look for. Optional; a rental with none shows no image slot.
- **Mileage and gas.** "About 240 miles of driving · about $35 of gas", from the drive times on the rental's days. It uses the size the rental flow already asked for, asks once for the gas price; "Add as an expected expense" fills a Gas expense with the range ±15%.

---

## Step 6: The Wallet card, In Detail


Wallet gate (on for everyone). Serves Sam (b, c) and Jo (c): the friend who never opens the app keeps the trip in the phone's wallet, where the lock screen, a glance and a tap to Maps answer "where are we staying, when do I land, what's next?". No AI on it or behind it: every line is read from the trip.

**Which wallets.** Apple Wallet and Google Wallet, built now. **Samsung Wallet only if** tech finds, at the source, that it takes this card as written (the same fields, the same updates) without changing it; otherwise it is a later add (owner, Dec 4). So the card below is written as **a set of fields every wallet can show**, never leaning on one wallet's features: a header, one main line, two short lines under it, and a list of detail rows (Apple's back, Google's details screen, Samsung's equivalent). Anything a wallet adds on top (Apple's lock-screen relevance by time and place, Google's nearby notice) is a bonus, and nothing on the card depends on it.

- **One card per person per trip**, built from that person's own trip: their events, their travel, the stay they sleep at, the rental.
- **Adding it.** Needs you offers it from three days before the trip ("Keep what's next on your lock screen"), with Not now; the row leaves for that trip once the person has added the card, or after Not now. The trip menu has "Add to Wallet" any time. On a computer: "Add it from your phone".

**What is on it, per field** (example: Jordan's card, from the canvas facts):

| Field | Before the trip | Travel day, until you arrive | During the trip | Nothing left today | After the trip |
|---|---|---|---|---|---|
| **Header** | "Phoenix Weekend" · "Mar 11 to 14" | the same | "Phoenix Weekend" · "Day 3 of 4" | the same | "Phoenix Weekend" |
| **Main line** | "In 3 days" | Your way there: "WN 1477 · lands 5:05 PM" (driving: "Driving · arrive around 6 PM") | The next thing for you: "1:05 PM · Cubs spring training" (while it's on: "Now · Cubs spring training") | "Nothing else today" | "Thanks for coming" |
| **Line 2** | Your way there: "You land Thu 5:05 PM · WN 1477" (lives there: "Day 1 · Thu, Mar 11") | "DEN 3:05 PM → PHX" | Where: the place's name, with a travel time only when one is stored (minutes someone typed for that leg, or a booked leg's times), "Sloan Park · about 55 min from the ATV tour"; otherwise the name alone, "Sloan Park" | "Tomorrow 9:00 AM · Brunch at Matt's Big Breakfast" | "Add your photos" |
| **Line 3** | Where you sleep: "Arcadia house · check-in Thu 4:00 PM" | the same | Tonight's stay: "Arcadia house" (on the last day, your way home once it is added, as Alex's "AS 613 · leaves 2:15 PM") | "Arcadia house" | — |

What counts as "the next thing for you": your events (yours and ones you're in, a pencilled-in spot as "Dinner · this evening · place not decided yet"), the stay's check-in and check-out, the rental's pick-up and return, and your own arrival and departure. Others' things you're not in never show.

**Details** (Apple's back, Google's details screen; in this order):
1. **Rest of today**, one row per thing for you, with first names only where it isn't everyone ("1:05 PM Cubs spring training · Theo, Jordan"), then **tomorrow's first thing**.
2. **Your way there and home**: flight number, airports and times ("WN 1477 · DEN 3:05 PM → PHX 5:05 PM, Thu Mar 11"), or "Driving · arrive around 6 PM", "Lives here", "Not added yet". The flight's status from the existing lookup when it has one ("Delayed 25 min · lands 5:30 PM"), updated quietly.
3. **Where you sleep**: the stay's name, its **address, tappable to Maps**, and check-in and check-out times. On a two-stay trip, tonight's first, the next under it. A friend's or family home shows its address here only, never on the front.
4. **The rental**, when the trip has one: company, pick-up place (tappable to Maps), pick-up and return times, the car ("Enterprise · PHX Sky Harbor Rental Car Center · pick-up Thu 4:15 PM · return Sun 12:30 PM · Toyota Sienna").
5. **The album** link, once set.
6. **"Open in Waypoint"**: a link back to the trip (signed in, it opens the trip; signed out, sign-in first). **Not the join code**: the person holding the card is already on the trip, and a card can be seen or shared on a phone, so a code there would only let others ask to join.

**Never on it** (a wallet card is seen on a lock screen and can be shared): money of any kind (dues, totals, prices); confirmation codes (decided and kept; the printed plan's "Include confirmation codes" switch stays the only place they leave the app), door and lockbox codes or a stay's notes; anyone's email; other people's private to-dos, personal expenses and their own things the person isn't in; to-dos at all (they live in Needs you and the pushes); ideas, votes and history; event marks (the card shows titles). A between-stops flight is not on it yet (a possible follow-up).

**What updates it, and when.** The card is refreshed from the server whenever something on it changes: one of the person's events today or tomorrow (time, place, title, being added or removed, "I'm in" / "I'm out"), their travel or its flight status, the stay or rental, the trip's name or dates, the album link. Changes within a few minutes are sent as one update. It also rolls forward on the clock: when the main line's event ends, the card moves to the next one, and at the end of the day to "Nothing else today" (tech picks how close to the minute; within about 15 minutes is the bar). A **lock-screen message** is sent only for a change to a time or place of today's or tomorrow's events the person is in ("Dinner moved to 7:30 PM"), at most three a day, never from 10 PM to 8 AM trip time. These lock-screen messages are a budget of their own, counted per card apart from the app's pushes, so a card message never uses up a push and a push never blocks a card message. A flight delay changes the card silently: there is no delay push (decision), and the card follows that. 

**Ends** a week after the trip (the "Thanks for coming · Add your photos" front until then). Leaving or being removed from the trip voids the card.

### The photo ask after the trip


The last day's Needs you row, the morning after (inside the morning note), and three days later only to those who haven't tapped "I've added mine". The album sheet tells the planner "3 of 5 have added theirs". No album link set: the album is asked for from the start flow and then from 14 days before the trip (Step 2, The shared album), so by now it rarely is; if it still isn't, the Admins' row stays and the others' photo ask waits for it.

---

## Journeys


### Starting the trip (step 2; the planner)

1. My Trips, New trip. "Where to?" Phoenix. "When are you thinking?" taps Mar 11 and Mar 14, turns on "These dates might change". "What should we call it?" keeps "Phoenix trip", renames it "Phoenix Weekend".
2. "Who's coming?" taps Sam, Jordan and Priya from last year's trip, types Theo's email. "Got a shared album?" Not yet. "What kind of trip?" Friends. "Start the trip".
3. Overview opens on Ideas with the drop field. Four invitations wait on My Trips for the others; nothing was emailed.

### Joining (step 2; Jordan)

1. Wed Jan 20, 8:05 PM. Jordan opens Waypoint, sees the invitation, taps Join.
2. Overview opens on the welcome card: "Welcome, Jordan · Two things only you can tell the group · 0 of 2 done", the first row's filled button "Add how you're getting there". His flight isn't booked yet: "Not now". The card folds to "Finish setting up · 0 of 2 done".
3. Next visit the card is back. He votes for Camelback hike ("1 of 2 done"); "Not now" again. "How are you getting there?" waits in For you until Feb 18, when he enters WN 1477 in four taps.

### Dropping ideas weeks before (step 3b; Sam, the planner)

1. Sam sees a taco place on Instagram, taps Share, Copy link, opens Waypoint's Ideas, pastes. The preview: "Tacos Chiwas · Food & drink · Phoenix". Add. The group gets one push: "Sam added an idea: Tacos Chiwas".
2. Priya pastes a link and two lines from the group chat; the box grows to show all three; Tacos Chiwas says "Already in Ideas", two land in Activities ("Added 2 ideas to Activities · Undo").
3. Over the week people vote. Overview, while ideating, shows each person only the ideas still waiting on them, grouped: Alex sees Tacos Chiwas under Food & drink and two activities; once he votes, each slides away.

### Choosing the stay (step 3b; the planner)

1. The Stays tab says "Ranked by what matters to us, using each stay's facts." The group's list: Must "A bed each", "Up to $110 a night each", "Pool"; Nice "Kitchen", "Parking for 2 cars", "At most 20 min to downtown".
2. Sam pasted Arcadia house (Airbnb): its preview filled the title and photo, and Sam types sleeps 8, 4 bedrooms, 5 beds, 3 baths and $1,560 from the listing. Priya types the Old Town casita's facts the same way.
3. Compare: Arcadia meets all 3 musts and 3 of 3 nice; the casita misses "A bed each" (the sofa bed). Both are shortlisted; Needs you asks everyone "2 stays to vote on".
4. Votes come in; Feb 2, "We booked this one" on Arcadia opens the stay flow already filled.

### From ideas to a plan (step 3b; the planner, Jordan)

1. Tue Feb 2. Arcadia house is booked and Alex sets the dates ("These are set"). Four ideas have votes from at least 3 of the 5 (Pizzeria Bianco 4, Camelback hike 4, Tacos Chiwas 3, Cubs spring training 3) and the trip has 4 days, so Alex's Ideas block on Overview now leads with "Time to plan? · 4 ideas have votes from most of you". Six weeks out, he taps "Not yet": the card stays away while only the votes sign holds. Sam, Jordan, Priya and Theo see nothing new: their Ideas block is still about voting.
2. Thu Feb 18, the trip is 3 weeks away, a sign that wasn't showing on Feb 2: the card is back, "3 weeks away · 4 ideas have votes from most of you".
3. Sun Feb 21, 7:08 PM. Alex taps "Start planning". Each day offers up to two ideas: Thu, Pizzeria Bianco as dinner, 7:00 PM, and Desert Botanical Garden (Fri and Sat are full, so an activity may go on a travel day); Fri, Camelback hike and Tacos Chiwas as lunch; Sat, Cubs spring training (it said Sat afternoon) and Barrio Café as dinner; Sun, Hole in the Rock. Nothing is left for "Still in Ideas". He moves Pizzeria Bianco's time chip to 7:30 PM and ticks "Add to Thu", leaving the rest for the group call. "Start planning with 1 idea" (7:10 PM). Toast: "Planning started · 1 idea added · Undo".
4. Everyone's Overview turns to the trip so far: "Alex started planning · Feb 21", "Thu, Mar 11 · travel day · Dinner at Pizzeria Bianco". Jordan, whose idea it was, gets one push: "Alex started planning Phoenix Weekend: Pizzeria Bianco is on Thu". In Ideas his idea reads "On the plan · Thu 7:30 PM".
5. Alex types two more in quick add, Matt's Big Breakfast on Sun and the grocery run on Thu (7:12, 7:14 PM).

Count: one tap on the card, one tick and one footer tap move the trip to planning with the group's top dinner on it; nobody had to ask "are we planning yet?"

### Planning night with the group talking (steps 3, 5; the planner)

1. Wed Feb 24, 9:44 PM. Overview's trip so far: "Thu, Mar 11 · travel day · 2 things", "Fri, Mar 12 · 2 things · Brunch at Snooze to Camelback hike", "Sat, Mar 13 · 1 thing · Dinner at Barrio Café", "Sun, Mar 14 · travel day · 1 thing". Its recommendation: "Fri afternoon is open after brunch" · "Fill Fri".
2. Alex taps it. "Fill Fri" offers, from the ideas: Tacos Chiwas (3 votes), Desert Botanical Garden (2), Hole in the Rock (1); Cubs spring training isn't offered, it said Sat. "Add to Fri" on the garden; its time chip, 4:00 PM (9:46).
3. Priya has found ATV tours. Quick add: "ATV tour Sat 8 to 12:30 Sonoran Trail Rides": the preview reads "ATV tour · Sat 8:00 AM to 12:30 PM · Sonoran Trail Rides, Cave Creek". Add (9:47).
4. Someone says "exploring downtown Sat 1 to 5". Quick add, mic: the preview reads "Exploring downtown · Sat 1:00 to 5:00 PM · an outing". Add (9:49). Then "move Barrio to Friday": Barrio Café's Move to another day, Fri (9:52). Alex saves the version "After the group call" (9:58).
5. The route on Sat shows an amber "40 min drive · 30 min between" from the ATV tour to downtown; the trip so far's recommendation now says so. They leave it: the tour may end early.

Count: Fri's gap filled from Ideas in two taps; the ATV tour and the outing in one line each.

### The friend who must do two things (steps 2, 4; Sam)

1. Three days before the ATV tour, Sam's morning push: "Before ATV tour on Sat: Sign the ATV waiver". The evening before it, at 6 PM, still not signed: "Sign the ATV waiver before ATV tour tomorrow, 7:45 AM".
2. Needs you, For you: "Sign the ATV waiver · Before ATV tour · Sat 7:45 AM" first, then "How are you getting home?", "Pack 4 things · Sunscreen, swim trunks, a headlamp, hiking boots". Money: "Pay Alex $312 · The stay".
3. Signs the waiver on the outfitter's site, ticks the box. Travel home: Flying → Same flight as Jo → done. Pay row: the pair sheet, Venmo outside, Mark repaid. "You're all set". Nobody nagged the group chat.

### A trip morning (steps 2, 5; Sam)

1. 6:50 AM Sat. Sam's first event (the ATV tour) hasn't started, so Overview opens on **Before you head out**, above everything else, its heading in the attention tone because one line is urgent: "You won't be back at Arcadia house before Exploring downtown: bring comfy shoes" (urgent: the day runs ATV tour → downtown with no stop at the house), then "Active for ATV tour: closed-toe shoes". No weather line: Sat is sunny, 64° to 81°.
2. Under it: "Next · 8:00 AM ATV tour · arrive by 7:45 AM · leave by 7:00 AM · 42 min drive". At 8:00 AM, once the tour starts, Before you head out moves below now and next.
3. The ATV stop on the route shows no "to do": Sam signed the waiver on Mar 2. Sam changes shoes and goes.
4. At lunch Sam drags the scrubber to Sun: "Sun, Mar 14 · 9:00 AM Brunch at Matt's Big Breakfast · then check-out 11:00 AM · Arcadia house". Lets go; back to now.

### Replanning a live day (steps 3, 5; the planner)

1. Rain at 1 PM. "Replan the rest of today": archive the hike, move the market to tomorrow, "Find something nearby" shows two ideas within 20 minutes first; one added at 2:00 PM.
2. Lunch ran long: the group sits down at 1:25 instead of 1:00. Lunch's Change time, "Starting now · 1:25 PM · 25 min later", "Also shift what's after it": the museum and dinner move with it. One history entry.
3. Wrong move: History, the shift's row, "Undo this change" ("Puts Lunch and 2 after it back 25 min earlier"); then "Put it back" because it was right after all. Or the "Morning of Day 2" marker, Restore, with its effect stated first.

### Arrivals day (steps 4, 5; everyone)

1. The day before, the arrivals card lists each person and flight.
2. On the day, Kim "Delayed 25 min · lands 5:30 PM · checked 10 min ago"; the route shows the 25 min drive from PHX to the stay after Sam and Jo's marker.
3. Sam lands; Sam's Wallet card moves to the stay's check-in. The check-in row on "Rest of today" opens the stay's details with the door code.

### After the trip (steps 1, 2, 6; the planner, Sam)

1. Sun Mar 14, 8 AM. Theo's push (he added the Cubs tickets): "1 you added closed yesterday: what did it cost?"; Alex's morning push carries "Closed 1 expected expense from yesterday". Theo's Expenses: Paid $1,970, Expected $0; the card "What did Cubs tickets cost?" · "Enter what it really cost": the amount box reads $116 "each" (it was priced per person; "$232 total" under it), "Who paid?" "I paid it". Mark paid. Jordan's Dues gain "Pay Theo $116".
2. The scale trip, the same morning after: Dana (an Admin) has "What did 77 expenses cost?" (75 on the trip, 2 of her own). "Go through them": "Who paid these 55?" · "55 with an exact amount · $8,000": nobody is picked yet, so she picks Lee as the batch's payer, sets 6 rows to herself and 3 to "Each paid their own" in the rows themselves, "Mark 55 paid · 46 by Lee, 6 by Dana, 3 each their own"; 20 estimates, she picks Lee for that section, enters 12 amounts (each box says "each" or "total"), changes two rows' payer to herself in the same rows, saves, and ticks 2 "Put back"; "Just yours · 2", she types both; "Leave the rest closed". About thirty taps and fourteen amounts.
3. Sam's Needs you: "Add your photos · 3 of 5 have added theirs"; the Album door is where it always was.

### The friend who never opens the app (step 6; Sam)

Adds the card three days before: "Phoenix Weekend · In 3 days · You land Thu 3:40 PM · AS 612 · Arcadia house, check-in Thu 4:00 PM". On Thursday the front is his flight until he lands, then the check-in; the stay's address in the details opens Maps. Each day the front says what's next for him; "Dinner moved to 7:30 PM" on the lock screen; never a price or a code. The morning after, "Thanks for coming · Add your photos".

### The family at home (step 3; the planner's mother)

The planner prints "Whole trip" the day before leaving. Page 1 tells her where they sleep each night and when everyone lands; the day pages say where they'll be; the footer says the plan may change and where the latest is.

### Your own thing (step 3; Jo)

"groceries 5pm Fri" lands as an Errand that is Jo's; Sam taps "I'm in". "sunrise hike Camelback 6am Sat just me" lands inside Sat morning's free time, its mark the mountain icon because it says "hike" (nobody picked one); both get the reminder and Wallet line.

---

## How it Feels (additions)


- **Drop it and go.** A link or a name is an idea in one paste; nobody fills a form to suggest something.
- **As fast as it's said.** Adding a dinner takes a sentence; not knowing where yet is fine: pencil it in.
- **Yours first.** Overview opens on what you need to do, and on a trip morning on what to bring before you leave, then what's now and next; money is never dressed as a task.
- **Nobody has to nag.** A waiver due before the tour reaches the people who owe it, ahead of time.
- **Honest.** Undo says what it will do and why it can't; totals stop counting money nobody will spend; a ranking says how it is built.
- **Your votes count.** When the planner starts planning, the ideas the group voted up are the first ones offered, and everyone is told where theirs landed.
- **Nothing for show.** Every screen passes the usefulness test, and the two that pass narrowly are built small.

---

## The Build Plan (redesign)


Each item names what it serves (a, b, c). Gates as in "Who sees the redesign". Six steps (and 3b); the earlier step 7 and the held money items are in "On hold" at the end, with their own build lists.

**Step 1: Fixes (no gate)**
- [x] "No lunch planned" as a soft notice with a chip (c)
- [x] A day's expense total on its own line on phones (b)
- [x] "Each day's total" filters the rows to match (b)
- [x] Archived events leave What's new (b)
- [x] Expected expenses close out at the end of their day: out of the totals, "Closed · N" fold, "Enter what it really cost" and "Put it back", early payments held (b, c)
- [ ] Close-out at scale: "Settle what closed" with its batches, "Who paid these?" with the batch's payer (unset until picked) and any row's own, estimates taking amount and payer in one row, "Just yours" for the person's own, each amount labelled "each" or "total", select to put back or delete, "Leave the rest closed"; asked of Admins and the expense's creator (a)
- [x] The group expense form as a question flow: what it's for, who, how it's priced (total or each), exact or roughly, how much with worked rows, paid yet (one payer), chips; a draft kept (a, b)
- [ ] The personal expense flow: the same steps, estimates allowed, fill from a receipt, its row opens details (a, b)
- [ ] The other forms restyled as audited (no behaviour change except the dates switch, split's running line and Mark paid asking an estimate's amount first) (none on its own). The Idea form is done: one sheet with Stay as a kind ([#1323](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1323)); idea to event is done: "Add to the plan" opens quick add filled from the idea ([#1324](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1324))

**Step 2: Starting a trip, Needs you, a real checklist, the live Overview (Easier planning)**
- [x] Waypoint's own emoji become icons (kinds, meals, transit, categories, roles, tones, weather, packing, badges), Copy as Markdown in words; today's emoji with the gate closed (Issue 102) (none on its own)
- [x] Trip start flow: where, dates being considered ("These dates might change"), name, people from earlier trips and by email as invitations, album, tags (a) (Issue 42 built where, dates, name, email invitations and album; Issue 44 added "From your trips"; Issue 78 added tags)
- [ ] A member's first landing: the welcome card with two numbered asks and a count, "Not now" twice to end it, voting counts as taking part (c)
- [ ] Needs you with For you, Money and Waiting on sections, replacing the seven pre-trip surfaces; due-before-event to-dos first; packing as one row; the close-out row in Money; Overview's phase block; doors row with the Album door; weather below the day (b, c)
- [ ] The trip so far: a line a day with its anchor up to 5 days, a strip and three attention lines from 6, and one recommendation by the priority table (a, b, c)
- [ ] Checklist soonest first, Done hidden, Mine pill, edit in place (a, c)
- [ ] Back-to-back and pasted adds; custom labels as pills (a)
- [ ] Due before an event (due at the arrive-by); "To do on Fri" only for to-dos with no event; the event pick in the to-do sheet (c)
- [x] The due-before-event push: morning pushes from three days out, one 6 PM push the evening before (c)
- [ ] Waiting on (Admins), "Owed to you", and Remind from either, one push per person per day (b, c)
- [x] Members as a full screen: requests to let in ("Waiting to join"), invitations ("Invited"), who is going with their roles, add people by email, share invite link (b, c). "From your trips" picking in Add people (#1329). Later: how each person is getting there (#1370), Remind from Waiting on (#1331)
- [ ] The shared album in every phase: start flow, Admins' setup row, Album door, "Add today's photos" (c)
- [x] The live Overview: "Before you head out" leading until the day's first event starts, urgent lines first in the warning tone, to-dos ticked in place, with its to-do, rain and temperature lines and "For tomorrow"; now and next with leave-by; rest of today with every row opening what it names (b, c) (#1338). Later: leave-by and "You won't be back at the stay" (#1378)

**Step 3: A fast itinerary (Easier planning)**
- [x] Event kinds: Errand added, Other out of the picker (a, b) (#1340)
- [ ] The rental pick-up recognised by quick add (a)
- [x] Quick add by typing, then voice, with parts of day; its field grows (a). Typing, parts of day, untimed events and the growing field ([#1341](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1341)); voice and the phone drawer ([#1342](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1342))
- [ ] Pencilled in: "Pencil in" with its meaning, quick add's reading, the hollow stop, "Find a place" by search and from ideas, or let the group pick (a, b)
- [ ] Change time: quick shifts, "Pick a new time", "Starting now", also shift what's after it (untickable), one history entry (a)
- [x] When a time doesn't fit: overlap, too little time there, already past; editing shows from and to (b, c) ([#1348](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1348)). Later: the travel and opening-hours lines (#1376, #1374)
- [x] Move to another day; hold-to-select with Earlier and Later through Change time; drag on desktop (a) ([#1349](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1349)). Later: Make an outing in the selection bar ([#1354](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1354))
- [ ] The empty day: one quiet row, the "Fill Sat" sheet (from your ideas, pencil in, keep it free), runs of empty days as one row (b, c)
- [ ] To-dos on the route: "2 to do" on the stop, one notice a day; to-dos first in an event's details, above the time, done behind "Show done" (c)
- [ ] An event's mark: default icons from the words, a chosen emoji from the curated set (none on its own; kept at its smallest)
- [x] Replan today, from today's day header and Overview's rest of today (a) ([#1349](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1349)). Later: ideas within 20 minutes first, once travel times exist
- [ ] Trip History with milestone and version markers, restore of the itinerary only (a, b)
- [ ] Undo and put it back: the table of what can and can't be undone and why, stacked changes, redo (a, b)
- [x] The trip scrubber on the live Overview: notches by event or by day, the four-fact preview (b)
- [x] Outings replace groups (a, b) ([#1354](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1354))
- [x] Other options replace "Suggest a change" (b, c)
- [x] Your own thing on a live trip and "I'm in" (b, c)
- [x] Timeline View options down to three; search from 25 events; desktop card controls into the details (a)
- [x] The printed plan: whole trip or just mine, codes switch, page 1 at a glance, a page per day, bookings (b)

**Step 3b: Ideas, stays to compare, trip tags, from ideas to a plan (Easier planning)**
- [ ] One drop field for ideas that grows: names, links, pasted lists, a link with lines as one idea with a note; a preview; one push per batch (a)
- [ ] Ideas in three groups (Food & drink, Activities, Stays), votes, "On the plan" folded; Overview's ideating block: ideas waiting on the viewer, grouped, up to 2 each, caught-up lines (b, c)
- [ ] Ideas to the plan: add (one or several), use for a pencilled-in spot, add as another option (a)
- [ ] From ideas to a plan: the two signs (21 days, enough votes; dates set), the Admin's "Time to plan?" card and "Start planning" row, the Start planning screen offering up to two ideas a day (as a meal, a part of day or not timed; Other day; Pencil it in), one history entry and Undo, the phase change, "Alex started planning", one push to members (a, b)
- [ ] Stay ideas with nights, price and facts (typed or from the link) and where each fact came from; the group's criteria with Must and Nice; marks (b, c)
- [ ] Rank with "Ranked by what matters to the group…", "What matters to us · 6", facts missing said on the stay; Compare 2–4 with its line; Shortlist and its vote row; "We booked this one" (b, c)
- [ ] The compare logic as a shared module with no trip words (a, for the next app)
- [x] Trip tags on new trip, trip settings and My Trips; shared with Helm as a new read on "Your trips" (a, b) (Issue 78)

**Step 4: Travel (Easier planning for lookups; entry for everyone)**
- [ ] Travel info and its flow, with flight lookup and the typed fallback (a)
- [ ] Arrival and departure markers, "N arriving", arrivals card with status, "Going home" (b)
- [x] Same flight / same car, change just mine, Admin adds for someone (a) (Issue 81, with "Going home")
- [ ] Stay and rental forms as question flows; the event form trimmed (a) (stays and rentals done in Issue 82; the event form trim is still to do)

**Step 5: Places, links and travel between stops (Easier planning)**
- [x] Place details fill hours and website on pick, saved on the item with "From Google Maps"; closed warning; cover from the website preview (a, b) (Issue 83, in the event form; quick add, options, ideas and Find a place still to do)
- [x] The event's photo on its stop, the mark as fallback (b) (Issue 67, and the filled website's preview in Issue 83)
- [x] Links on an event, labelled from their address, the most useful one as the footer button; old website and second link read as the first two (a, c) (Issue 84)
- [ ] Travel between stops with a mode per leg (walk, drive, bike, scooter, transit, boat, flight), defaults from distance and the trip's Getting around, from the stay, stop at the stay, tight gaps (b, c)
- [x] Flight legs between stops as real flights (lookup, who's on it, airports joined by drive legs); boat and ferry legs with departure and arrival (a, b, c) (Issue 108; the drive legs to and from the airports are not built yet)
- [ ] Quick picks take the person's own value everywhere listed (Running late, reminders, leg "Other") (a)
- [ ] Time-fit warnings for travel from and to the neighbours and for opening hours (b, c)
- [ ] "Before you head out" gains "won't be back at the stay" and what to wear, and reads each event's own place (b, c)
- [x] "How far is it from me?" (b, c)
- [x] Maps app choice (a)
- [ ] What to wear, feeding packing and "Before you head out" (c)
- [x] Rental photo, a subtle real-world photo (b)
- [ ] Rental mileage and gas estimate (b, c): the mileage allowance and gas policy are in; the estimate waits for drive times

**Step 6: Wallet (Wallet gate)**
- [ ] The card's contents as one set of fields per person: trip name and dates, your way there and home with flight number and times, tonight's stay with its tappable address, the rental, what's next for you, rest of today and tomorrow's first, the album, "Open in Waypoint"; never money, codes or others' private items (b, c)
- [x] Apple Wallet card: add, front, back, updates on change and on the clock, lock-screen messages (b, c)
- [ ] Google Wallet card: front and details, the same fields (b, c)
- [ ] Samsung Wallet card, only if it takes the same card unchanged (tech confirms at the source); otherwise later (b, c)
- [ ] Photo ask after the trip with "I've added mine" and the planner's count (c)

**Later, not in this plan:** pinned trips on Home, offline viewing, My Trips search and filter (tags become a filter then), calendar export, multi-currency, sharing into Waypoint from a phone's share sheet, several links on stays and rentals, an automatic start from location (considered and dropped by the owner), a between-stops flight on the Wallet card.
**Later, site-wide (not Waypoint's):** when an app is created, consider a phone home-screen widget for it (owner, Dec 4).
**Cut from the roadmap:** daily travel effort summary, free-text live status posts.

---

## Under the Hood (additions)


- Flight, place, travel-time and Wallet calls run in Cloud Functions, one function each, under a monthly or daily stop, so a provider can be swapped; the browser never holds those keys.
- Quick add, the idea drop field, the checklist's paste reader, an event's default mark, link labels and every "Before you head out" line are plain code on the device (`parseNaturalDate` plus Waypoint's own day, part-of-day and keyword reading; the packing thresholds in `utils/packingSuggestions.ts` read hour by hour); voice is the device's speech recognition.
- The due-before-event push and the expected-expense close-out run on the server on the trip's own clock, through `sendBudgetedPush` and alongside the existing 9 PM wrap-up and 8 AM morning push.
- A multi-event shift, a batch, an undo of a chain and a put-back are each one history entry.
- The compare logic (criteria, candidates, marks, ranking, compare, shortlist) is a shared module with no trip words; Waypoint's stay ideas sit on top of it.
- "Time to plan?", the offers on "Start planning" and "Fill Sat", and the phase are plain code over votes, days, meals and the trip's planning-started moment; no AI.
- The Wallet card is one list of fields built on the server per person; each wallet (Apple, Google, Samsung if it fits) only lays it out.
- Data shapes (the planning-started moment, links, an event's mark, a leg's mode, the closed state, past co-travellers for the start flow), the history model and the gates' enforcement: `TECHNICAL.md`.

---

## README.md delta


Replace "How it works" and the Status lists with:

```
## How it works

1. Start a trip with a few quick questions (where, roughly when, who's coming from your earlier trips) and share an invite.
2. Drop ideas by pasting a link or typing a name; food, activities and stays each have their place, and stays rank against what the group wants. When it's time to plan, the group's favourite ideas are offered day by day.
3. Overview lists what you need to do, with anything due before an event first; on a trip morning it leads with what to bring before you head out, then what's now and next.
4. Add to the plan by typing or saying it ("dinner Fri 7"), or pencil it in ("dinner Fri evening") and pick the place later; shift anything by any amount and undo or put it back from History.
5. Give your flight number and date and the rest fills in; picked places bring their hours, website and photo, and the route shows the walk, drive or ride between stops.
6. Keep your trip in your phone's wallet (where you sleep, when you land, what's next), print the plan for whoever stays home, and settle up with a running summary of who owes whom.

Next:
- [ ] A quick start for new trips, Needs you, a checklist you work through, and a live Overview that says what to bring
- [ ] Quick add, pencilled-in spots, shifting and honest undo, trip history, outings, other options and the printed plan
- [ ] Ideas as the place to drop things, stays to compare, trip tags, and starting to plan from the group's favourite ideas
- [ ] Travel info with flight lookup and arrival markers
- [ ] Places that fill in, several links, and travel times between stops by walk, drive or transit
- [ ] Wallet card for Apple and Google
```

The "Built" list stays as it is until each step ships; the README's old "Next" items are replaced by the list above and "Later: offline viewing, My Trips search, calendar export". "Live travel status updates" leaves the list (cut). Step 1's close-out joins "Built" with the fixes: "Expected expenses close once their day has passed, so the totals stay true".

---

## On hold (owner, Dec 4)


The owner approved the plan on Dec 4 with three things held: **all AI help with planning a trip** (owner: weighing whether Google Maps' own trip planning makes it redundant), **several payers on one bill**, and **turning a shared expense into a personal one or back**. None of it is built, and none of its issues are created, until the owner says so. The AI already in the app (the receipt reader and the confirmation reader) is not held and is untouched. The text below is kept as written so the work can resume from it; every section above reads complete without it.

### What comes back when the hold lifts


Each place above that lost a held part, and what it gains back:

| Where | Built now | Added back when AI planning returns | Added back when several payers return |
|---|---|---|---|
| "Fill Sat" sheet (Step 3, The empty day) | Pencil something in, From your ideas, Keep it free | "Plan Sat with me" | — |
| The trip so far (Step 2) | No heading action; rule 7's tap is "Fill Fri" | Heading action "Plan the trip with me"; rule 7's tap "Plan Fri with me" for Admins | — |
| A pencilled-in spot's "Find a place" (Step 3) | Search, From your ideas, Let the group pick | "Find a place for this" (AI) | — |
| Replan today (Step 3) | Change time, Move, Archive, quick add, "Find something nearby" (ideas and a place search) | "Ask Plan with me" | — |
| Overview's planning phase | The trip so far | The "Alex is planning Sat and Sun" row | — |
| Needs you, For you | — | Row 9, "What are you up for?" | — |
| Members, your own row | — | "What I'm up for" | — |
| Start flow's "These dates might change" | The "dates not final" line on the trip | The AI runs naming "(not final)" | — |
| Stays (Step 3b) | Facts typed or from the link's preview | "Find stays that fit", "Read this listing", "From the listing" marks | — |
| The compare module (Step 3b) | Criteria, candidates, marks, ranking, compare, shortlist | Its two assistant actions | — |
| Trip tags | My Trips and Helm | Read as the trip's vibe | — |
| Mark paid (Paying) | One payer, or each paid their own | — | "Several of us" with amounts |
| Close-out's "Who paid these?" and estimates | One payer per expense, set per row | — | Several per expense |
| Receipt split | Ends on one "Who paid?" | — | Several allowed |
| Dues, Paid back, Paid early | As today (one payer) | — | Proportional dues, per-payer marks, early payment to its recipient's part |
| Expense editor and personal details | Delete and retype to move between shared and personal (as today) | — | — |

When conversion returns (its own hold): "Make it just mine" in a shared expense's editor and "Share it with the trip" in a personal one's details.

### Held: Plan with me (step 7)


Plan with me gate (Admins first, enforced on the server). **Only a trip's Admins run Plan with me**, before and during the trip (owner). Other members can follow along read-only when the Admin lets them (below). "Read this listing" stays with whoever can edit the stay idea. Serves the planner (a) and the group (b).

#### Where it starts: three doors, named by what they plan


One "Plan with me" button hid two jobs on a live trip: replanning the rest of today, and planning something else on the trip. Where the planner enters decides the flow, and each door says what it will do:

| Door | Where it sits | Shown when | What it opens |
|---|---|---|---|
| **"Replan the rest of today"** | Today's day header on the Timeline; Overview's "Rest of today" | A live trip, today, while anything is left today | Replan today: the rest of today from now and from where the group is (Live trip, below). No setup. |
| **"Plan Sat with me"** (the day's name) | A later day's header on the Timeline; the empty day's "Fill Sat" sheet; a day's sheet | Before the trip, any day; on a live trip, any day after today | The guided setup with that day already picked: it starts at "What should I plan?" and step 1 is skipped. |
| **"Plan the trip with me"** (before the trip) / **"Plan the rest of the trip"** (live) | The Timeline's All view header; Overview's "The trip so far"; the add menu | Before the trip; live, while days after today remain | The full guided setup; live, only days after today are offered. |
| **"Find a place for this"** | A pencilled-in spot's sheet | Any time | One slot, no setup (below). |

Past days never show a door. Also in this gate: **"Find stays that fit"** and **"Read this listing"** on Ideas (Step 3b), and **"Look into this"** on an event or idea.

#### The guided setup (still free-form)


One question per step, each with a sensible default so "Next" alone works, and an "Anything else?" field on the last step for free words ("rainy day ideas", "one big night out"):

1. **Which days?** The trip's days as pills; empty days and days with free stretches are picked by default. Zero empty days: "Every day already has something. Pick days with free time to fill" with the days that have gaps of 3 hours or more. (Skipped when entered from a day's door.)
2. **What should I plan?** Activities (on) and Meals: Lunch and Dinner on, Breakfast off, each a switch.
3. **What do people want to eat?** (only when meals are on) One line per picked day and meal, each optional, with chips (Mexican, Sushi, Pizza, Local favourite, Something nice, Quick and casual) and own words: "Sat dinner: something nice", "Sun lunch: quick", "For breakfast: somewhere with coffee and pastries". Below, "Any day:" for the whole trip.
4. **How full should each day be?** (pace per day, below).
5. **Ground rules.** The trip's list (below), with an add field. Zero rules: "Anything I should always keep in mind?" with suggestions (No early mornings, Easy on walking, Kid-friendly, Under $__ a head, Vegetarian options) and Skip.

Each step's answers are saved when the planner moves past it (so other members can follow, below, and a second run starts from them). What it reads besides the answers: the trip's city, dates and zone, what's already set (events, pencilled-in spots, arrivals and departures, stays and their places), the trip tags, ideas with their vote counts, and what the group is up for, as counts only ("food 5, hikes 3"). Never a name, email, money, note, confirmation code or anyone's private to-do. Setup answers (days excepted), the pace per day and the food wishes are remembered per trip.

#### Pace, per day


Pace is set for every day at once or day by day, and a day when people arrive or leave starts easy.

- **The scale:** Easy (one activity), A mix (two), Packed (three), each around the meals; a three-notch scale from less to more (the pattern index's `NotchedSlider`, not pills).
- **"Every day"** at the top: one scale that sets every picked day not set on its own.
- **Day by day** under it, one row per picked day, each with its own small scale: "Thu 11 · Travel day · Easy", "Fri 12 · A mix", "Sat 13 · A mix". "These two full, this one easy" is two drags. The rows are open by default when any picked day is a travel day or differs from Every day; otherwise folded under "Set days one by one".
- **Travel days default to Easy.** A travel day is a day on which anyone on the trip arrives or leaves, from travel info (a way there's final arrival, a way home's departure; "I live there" and "Not sure yet" don't count). Its row says why, from the facts: "Travel day · Alex and Sam land 3:40 PM, Jordan 5:05 PM · easy by default". It counts as set on its own, so moving "Every day" leaves it easy; the planner can change it like any row, and "Use Every day" on the row puts it back in step with the rest.
- **What Easy means on a travel day:** on an arrivals day nothing is placed before the last arrival's drive to the stay plus 30 minutes; on a departures day nothing within 3 hours before a flight's departure (2 hours before a drive). Meals are still placed.
- **In your own words**(quick picks take the person's own value): under each day's scale a quiet "Say it in your words" opens a short field ("only the morning", "one big thing, then rest"); Plan with me reads it with that day's notch, and the day's row shows it ("Sat · A mix · only the morning").
- **Remembered** per trip and per day, so a second run, and a "Plan Sat with me" door, start from it. A day whose travel changes later (a flight added) becomes easy only if nobody set it by hand.
- **States.** One picked day: no "Every day" row, just that day's scale. Many: Every day plus the rows; the scale trip's 14 days scroll within the step.

#### Members can watch


Only an Admin runs Plan with me, but the rest of the trip can see that planning is under way and what has been set so far, read-only. It is a summary that updates each time the planner moves past a step, never a live stream of typing, and **never the picks** before the planner adds them (they are proposals; once added they are ordinary events).

- **The switch.** Trip settings (Admins): **"Show everyone how we're planning"**, on by default, with the line "Everyone on the trip sees the days, pace, food wishes and ground rules you set in Plan with me. Never the picks before you add them." Off: only the trip's Admins see the status and the summary.
- **The status.**
  - While a setup has been saved within the last 30 minutes and not yet added or closed: Overview's phase block leads with **"Alex is planning Sat and Sun"** · "Updated 9:44 PM · See what's set so far", and the days being planned carry the meta "Being planned" on the Timeline.
  - After the planner adds picks: "Alex planned Sat and Sun · added 3 events and 1 to decide at 9:46 PM", until the end of that day.
  - Then the row leaves; the summary stays reachable from the trip menu, **"How we're planning"**, whenever a setup exists.
- **What a watcher is told changed, and by whom**(owner: a half-attentive watcher should catch a change and understand why). Each time the planner moves past a step, every change that step made becomes one line naming who made it, in words. On the Overview row the latest line replaces the meta for a moment ("Alex changed Sat to Easy · just now"), then settles back to "Updated 9:45 PM". In the open summary the changed item animates into its new value and carries the line under it, highlighted for about 8 seconds, then kept as a small "Changed by Alex · 9:45 PM" until the sheet closes. A watcher who opens the sheet later sees the changes from the last 10 minutes marked "New" with the same lines. The wording, by kind:

| Change | Line |
|---|---|
| Days picked | "Alex added Sun to the plan" · "Alex took Sun off" |
| Pace | "Alex changed Sat to Easy" · "Alex set every day to A mix" · "Alex put Thu back to Easy: travel day" |
| What to plan | "Alex turned meals off" · "Alex added breakfast" |
| Food wishes | "Alex added Sat dinner: something nice" · "Alex changed Sat dinner to Mexican" · "Alex removed the Sat dinner wish" |
| Ground rules | "Alex added a ground rule: No stairs" · "Alex removed a ground rule: Back by 10 PM" |
| Not again | "Alex ruled out Hole in the Rock" |
| Picks added | "Alex added 2 events: ATV tour, Desert Botanical Garden" (the row's existing "Alex planned Fri and Sat" line) |

  Several changes in one step: up to three lines, then "and 2 more changes". "By whom" is whoever saved the step (any Admin; two Admins planning show each one's name). Picks before they are added are never a change line.
- **The summary** ("How we're planning", a read-only sheet): Days and pace ("Thu · Travel day · Easy", "Sat · Packed"); what to plan ("Activities, lunch and dinner"); food wishes ("For breakfast we're thinking somewhere with coffee and pastries", "Sat dinner: something nice"); the ground rules with who added each; "Not again" places. No buttons but close. This reverses the earlier "ground rules show only inside Plan with me": with the switch on, every member sees them here.
- **Who.** Everyone on the trip, Viewers too, when the switch is on.
- **States.** No setup ever saved: no row, no trip menu item. A setup saved but never run: the summary without a status row.

#### Ground rules


- **What they are.** Short lines the assistant always follows on this trip: constraints ("No stairs", "Nothing over $40 a head", "Back at the stay by 10") and preferences ("Prefer local spots over chains").
- **Remembered for the trip, on every device.**
- **Who adds and removes.** The trip's Admins (who run Plan with me). Each rule shows who added it; a remove has Undo in the toast.
- **Where they show.** In the setup's last step, as one line at the top of the results ("4 ground rules · Change"), which opens the list, and, read-only, in "How we're planning" for every member when the switch is on.
- **Names stay out.** The field's help line: "The AI reads this as written, so leave names out." Before sending, any trip member's first name found in a rule is replaced with "someone in the group".
- **Cited when they shape a pick.** A pick a rule shaped says so in its why line ("Under $40 a head"); a well-known place left out because of a rule appears in a fold at the bottom, "Left out · 2": "Hole in the Rock hike · you said no stairs". The fold lists only places the assistant considered and dropped by a rule, at most five.
- **"Not this" becomes an offered rule.** Turning a pick down asks why, in one line of chips: Not this place · Too far · Too pricey · Not our thing · Wrong time. "Not this place" remembers the place on the trip's list as "Not again: Hole in the Rock" (removable like a rule), so it is never suggested again on this trip. "Not our thing" and "Too pricey" offer a rule worded from the pick ("No escape rooms?", "Nothing over $30 a head?") with Add rule and Just this once; nothing is added without the tap. The others redo the slot (below) and remember nothing.
- **States.** Zero: the suggestions. One: the rule. Many: the list; past eight, a search.

#### What comes back: a main pick, alternatives and why


The results are the picked days in order, each with **slots** (an activity in a free stretch, a meal at its time, as many as that day's pace) placed around what is already set, never over an event, an arrival or free time someone made.

- **Each slot** shows a **main pick** (title, place, time, the drive from the stop before) with **one line of why** ("12 min from the garden · open till 10 PM · 4 votes in your ideas"), and **two alternatives** below it, each with its own why line. A meal is placed near the activity before it, for the food wish of that day.
- **For each slot, one choice:** **Keep** (the main, or tap an alternative to make it the main), **Let the group pick** (becomes a placeholder holding the main and the alternatives as Other options to vote on), or **Not this** (asks why, above).
- **Adding.** The footer button counts what lands: "Add 4 · 1 for the group to pick". Kept picks become ordinary events with their place details filled; ones left to the group become pencilled-in spots with options. Nothing lands until that tap. History records one batch ("Alex R. added 4 events and 1 to decide with Plan with me"), undone as one (Step 3, Undo and put it back).
- **A slot with nothing that fits** says which rule or wish narrowed it ("Nothing under $40 a head near the garden on Sat evening") with "Pencil it in" and "Try without that rule".
- Labelled as suggestions from an AI. Closing with picks not added asks "Discard these picks?" The proposal is not kept once closed or added.

#### Iterating without re-running everything

- **"Something else"** on one slot (or any "Not this" reason but "Not this place") redoes only that slot, avoiding everything turned down so far in this sitting.
- **Changing the setup** (a rule added or removed, the pace, a food wish) offers "Redo the 2 picks this affects": a new rule redoes only the slots that break it; a food wish redoes that meal; the pace redoes the days it changes. Kept and added picks never change.
- **"Find a place for this"** on a placeholder is one slot with the placeholder's day, time, kind and area, the trip's rules and its ideas: a main pick and two alternatives, Keep or Let the group pick.

#### One flow for meals, not a second pass

One flow, activities first, then meals placed near them (the default, kept). A dinner pick is only good if it is near where the afternoon ends and open at the time, so a second pass would have to read the first pass's results anyway; two passes would also double the setup for the common case. The case for a separate meals pass, "just find us dinner", is served without one: switch Activities off in step 2, or pencil in "Dinner" and use "Find a place for this", which is the cheapest run.

#### Live trip


**Replan the rest of today** (live, Admins) opens Replan today (Step 3): today's remaining events to shift, move or archive, and "Ask Plan with me", which proposes the rest of today from now and from where the group is (the current event's place, else the stay), keeping the ground rules and today's pace, with the same main pick, alternatives and why, and Keep / Not this. Moves of existing events are not proposed; the planner moves them with Change time. Planning other days on a live trip is the other door, "Plan Sun with me" or "Plan the rest of the trip".

#### Look into this, Copy for an assistant, What I'm up for


- **Look into this** on an event, idea or pencilled-in spot: one question; the answer with its source links and "Found by an AI on the web: check before relying on it"; "Add to notes" saves it, otherwise nothing is stored.
- **Copy for an assistant:** the trip as Markdown (no money, no emails) with the request.
- **What I'm up for:** once Plan with me has been used on a trip, every member's Needs you asks once ("What are you up for?", pills plus own words), skippable, with "Plan with me uses it to suggest things for this trip. An AI sees it without your name." The planner sees counts only, and "How we're planning" never shows anyone's answer.

#### Runs, and how many a planning night needs

For tech to re-price (caps were 3 a person per 10 minutes and 20 a day):

| Run | What it does | Searches? | A planning night |
|---|---|---|---|
| Plan days | The guided setup over the picked days (slots, main + 2 alternatives each, why lines) | Yes | 1–2 |
| Redo one slot | One slot, with what was turned down | Sometimes | 6–10 |
| Redo affected | The slots a setup change touches | Sometimes | 1–2 |
| Find a place for this | One placeholder | Sometimes | 3–6 |
| Replan today | The rest of a live day | Rarely | 1–3 a live day |
| Look into this | One question with sources | Yes | 2–4 |
| Find stays that fit | Up to five candidates against the criteria | Yes | 1–3 a trip, early |
| Read this listing | One listing page against the criteria | No (reads one page) | 5–10 a trip, early |

A planning night is about 15–25 runs by one planner, so the per-person day cap must allow about 25 and the per-10-minute cap must allow quick slot redos (about 6 in 10 minutes).

#### Limits and failure

Reaching a cap: "You've used today's planning help. It's back tomorrow." A failure: "Couldn't plan right now" with Try again; nothing half-added; a slot redo that fails keeps the slot's last picks.

### Held build items (all three holds)

**Step 7: Plan with me (Plan with me gate; Admins run it)**
- [ ] Three doors: "Replan the rest of today", "Plan Sat with me", "Plan the trip with me" / "Plan the rest of the trip" (a)
- [ ] Guided setup: days, activities, meals and food wishes, each step saved as it is passed (a)
- [ ] Pace per day: Every day and day by day, travel days easy by default, remembered per day (a)
- [ ] Members can watch: status row, "How we're planning", the Admin's switch, who-changed-what lines animated in (b)
- [ ] Ground rules per trip: add, remove, cite, "Not again" places, names replaced (a)
- [ ] Main pick, two alternatives and why per slot; Keep, Let the group pick, Not this with an offered rule (a)
- [ ] Redo one slot; redo what a setup change affects (a)
- [ ] Find a place for this (pencilled-in spots) (a)
- [ ] Replan today's "Ask Plan with me" (a)
- [ ] Find stays that fit; Read this listing (a)
- [ ] Look into this (a, b)
- [ ] What I'm up for (b)
- [ ] Copy for an assistant (a)
- [ ] (money) Several payers on one expense: Mark paid with "Several of us", proportional dues, paid back per payer, early payments to their recipient's part, "its payers'" rule (b, c)
- [ ] (money) Make it just mine / Share it with the trip (a, b)
- [ ] (README "Next" line) Plan with me (AI, Admins first): plan a day, the trip or the rest of today, at each day's pace

### Held: Find stays that fit and Read this listing (from Step 3b)


**Find stays that fit** (AI gate, the planner). On the Stays tab, under "What matters to us": "Find stays that fit". It confirms what it will send ("Phoenix, Fri Mar 6 to Mon Mar 9, 5 people, your 6 criteria. No names.") and runs a web search; it returns up to five candidates, each with its link, the price as the listing showed it ("check the listing"), its marks with where each came from, and one line of why ("Meets every must; 12 min to downtown"). Each has Add to ideas or Not this; "Add 3 to ideas" adds the picked ones as stay ideas, marks "From the listing". Labelled "Found by an AI on the web: check prices and details on the listing." Nothing is added until the planner adds it. A run that finds nothing says which criterion narrowed it most ("Nothing under $60 a night each with 3 bedrooms near downtown").

**Read this listing** (AI gate, anyone who added or can edit the idea). On a stay idea with a link from a site that may be read (never Airbnb; others once their terms are cleared): reads the listing page once and fills the empty facts (price for those nights when the page shows it, sleeps, bedrooms, beds, bathrooms) and marks the yes or no criteria, each "From the listing". It never overwrites what a person typed or marked. Said before it runs: "An AI reads this listing and fills what it finds. Nothing else is sent."

**Airbnb listings are never read** (Airbnb's terms): "Read this listing" never shows on an Airbnb link, and the Facts section says "Airbnb doesn't let apps read its listings. Type what it says." Vrbo, Booking.com and hotel sites start off until their terms are read at build (Issue 100).

### Held: several payers on one bill (from Paying)


#### Paid by more than one person


**The real input.** At Pizzeria Bianco the $300 bill comes and two cards go down: Alex's for $180, Sam's for $120. Today Mark paid takes one payer (`payerUid`), so either one person is recorded as paying $300 and the other's $120 is settled by text, or nobody records it.

**The rule.**
1. **Who paid how much.** A paid expense has one or more payers, each with the amount they put down. One payer is today's case; "Each paid their own" stays as it is (nobody is owed anything).
2. **The amounts add up to the bill, to the cent.** Saving is off until they do, and the sheet says the gap in words ("$20 still to place" / "$20 more than the bill").
3. **Each person's position** on the expense is what they paid minus their share (the split, as today: even, picked people or set amounts).
4. **Who owes whom.** Someone who paid less than their share owes the difference to the payers who paid more than theirs, **in proportion to what each payer put in beyond their own share**. A payer who paid less than their share owes like anyone else. Cents are rounded so every person's parts add up to what they owe, the leftover cent going to the payer who put in the most. Proportional is chosen over "fewest payments" because it does not reshuffle who owes whom when a share changes, so a "paid back" mark never moves to another person.
5. **Dues follow.** The Dues summary already nets each pair across the whole trip, so several payers add no rows: "Pay Alex $302" still reads as one row per person you owe.
6. **"Paid back" follows each part.** A debtor's part to each payer is marked separately, by either side (as today). In the pair sheet with Alex, Jordan's line for this dinner reads "Pizzeria Bianco · $40" and marks only that part; his $20 to Sam lives in his pair sheet with Sam. Each payer's "Paid back by 3 of 4" row counts only who owes them.

**A worked example** (laid out as rows, `product.md` "Lay numbers out"): Dinner at Pizzeria Bianco, Thu Mar 11, $300, split evenly among 5, so $60 each.

| Person | Paid | Share | Position |
|---|---|---|---|
| Alex | $180 | $60 | +$120 |
| Sam | $120 | $60 | +$60 |
| Jordan | $0 | $60 | −$60 |
| Priya | $0 | $60 | −$60 |
| Theo | $0 | $60 | −$60 |

Alex put in $120 beyond his share and Sam $60, so each of the three owes **two thirds to Alex and one third to Sam**: Jordan owes Alex **$40** and Sam **$20**; Priya and Theo the same. Alex is owed $120, Sam $60, which is the $180 the three owe.

**An early payment toward it.** Jordan had sent Alex $50 early for the dinner while it was expected. Once it is paid this way, the $50 first covers Jordan's $40 part to Alex; the other **$10** is held by Alex for Jordan, as an early payment that went past its share is today, and the pair nets it: Jordan's one row reads "Pay Alex $302" ($312 for the stay, less the $10 Alex holds). Jordan still owes Sam $20: an early payment only ever counts toward the person it was sent to. An early payment to someone who is not among the payers is held by them, exactly as today ("If Sam isn't who paid, they'll still owe it back"). The Dues notice says it: "Pizzeria Bianco was paid by Alex and Sam. $40 of the $50 you sent Alex covered your part to him; he's holding $10 for you."

**Who may change it.** "A paid expense is its payer's" becomes **its payers'**: any of its payers may change it, re-split it, change who paid what, mark it unpaid or delete it; nobody else may (any role), and an Admin takes over only when every payer has left the trip. Others see the locked Modify naming them: "Alex and Sam paid this. Ask one of them to change it." A change by one payer to another payer's amount is said to that payer in What's new ("Alex changed what you paid for Pizzeria Bianco to $100") and in the expense's details (the last change, "Changed by Alex, Mar 12"). (For the owner: the other option is that each payer changes only their own part.)

**Marking it paid** (replaces today's one-payer `MarkExpensePaidModal`; also what "Enter what it really cost" opens):
- Title "Who paid for Dinner at Pizzeria Bianco?"; meta "$300 · split among 5".
- An estimate first asks **"What did it come to?"**: one money field, "You expected $250–$350" as its hint.
- **"Who paid?"** as pills: "I paid it all" (preselected), the other members, "Each paid their own", and **"Several of us"**.
- "Several of us": the members as rows with a money field each (the ones picked so far first), a running line under them, laid out as rows: "Alex $180 · Sam $120 · = $300 of $300". A quick action under the rows, **"Split the rest evenly between them"**, fills the empty boxes. Save ("Mark paid") stays off until they add up, with the gap said.
- When the payer is someone else, the line under it stays ("Once it's marked paid by Alex and Sam, only they can change or delete it").
- Early payments are said in the sheet before saving, worked for the payers picked (above).

**Old expenses.** An expense with one `payerUid` reads as one payer who paid it all; nothing is rewritten. "Each person" (`payerUid: null`) reads as today.

**States.** One payer: today's row ("Paid by Alex"). Two or three: "Paid by Alex and Sam" ("Paid by Alex, Sam and Priya"). Four or more: "Paid by Alex and 3 others", the details listing each with their amount. A receipt split (`ReceiptSplitScreen`) ends on the same "Who paid?" question.

#### Held journey: Two cards on one bill

1. Thu Mar 11, 9:20 PM, Pizzeria Bianco: $300, Alex's card $180, Sam's $120. The dinner's expense was added Feb 21 as "Roughly $250–$350 · One price for all of us · split among 5".
2. Alex opens it, Mark paid: "What did it come to?" $300; "Who paid?" "Several of us": Alex $180, Sam $120, "$300 of $300". Mark paid.
3. Jordan's Dues: he had sent Alex $50 early. The notice: "Pizzeria Bianco was paid by Alex and Sam. $40 of the $50 you sent Alex covered your part to him; he's holding $10 for you." His Money rows: "Pay Alex $302 · The stay and 1 more", "Pay Sam $20 · Pizzeria Bianco".
4. Jordan pays Sam $20 by Venmo and marks it repaid in his pair sheet with Sam. Sam's "Paid back by 1 of 3" moves; Alex's is unchanged.

### Held: shared and personal expenses turned into each other


Two guarded moves were proposed and are not built; today's delete and retype stays instead:
- **"Make it just mine"** in a shared expense's editor `⋯`, for its author while it is Expected, with no early payments and no paid-back marks: it moves it into their personal expenses, saying first "Only you will see it. It leaves everyone's list, totals and dues."
- **"Share it with the trip"** in a personal expense's details `⋯`: "Everyone on the trip will see it and it joins the totals. Who's it for?", then steps 2, 3 and 6 of the group flow.
- Its usefulness verdict was **narrow** (a, b: rare; no delete and retype).
