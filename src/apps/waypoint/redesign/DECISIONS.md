# Waypoint redesign: decisions log

- Three gates: redesign UI, AI help (admins first), wallet (on for everyone). Bug fixes ungated. (owner)
- Build order 1 fixes, 2 checklist, 3 fast itinerary, 4 travel, 5 places and drive times, 6 wallet, 7 Plan with me. 
- Apple Wallet is possible: owner has an Apple Developer membership. (owner)
- Pinned trips on Home: later. (owner)
- Attire, maps app choice, second link, rental photo picker, rental mileage and gas: in the plan. (owner)
- "Suggest a substitute" pattern goes; replaced by "Other options" on an event. (owner disliked it; owner has not objected to the replacement)
- Trip history gets named versions and automatic milestones. (owner)
- Drive times between events automatic; stop at the stay; avoid tolls setting; live traffic only for "from where I am". (owner)
- Wallet card shows a stored estimate and tappable address, not live distance. (owner agreed)
- Flights: FlightAware AeroAPI Personal, free $5/mo, server stops near 900 lookups; provider swappable behind one server function. Waypoint is personal, non-commercial. (owner)
- GRADUATING.md gets a section on services used on free or non-commercial terms. (owner asked)
- Google lookups stop at the free monthly amounts until the owner raises the limit. 
- Free time: no new event kind; an ordinary event for that person plus a one-tap "I'm in". 
- Usefulness test is the bar for every existing and proposed feature. (owner)
- Process: check facts at the source before raising them; raise fewer things. (owner)

## Early decisions

- SUPERSEDED: "each place looked up once on the server and kept for every trip". Google's Places and Routes policy pages (checked Nov 14 2026) allow storing only the place ID; other content may not be cached. Pending the owner's choice between "fill the event's own fields once, saved by the person" (recommended) and "fetch on every open".
- Outings are built in step 3 (they replace the Group and Stack buttons there); only drive times between stops wait for step 5. (product over design)
- Stacks fold into arrival rows (3+ arrivals on a day become one "N arriving" row); travel-leg groups become a person's travel; other groups read as outings, nothing rewritten; no new groups or stacks. 
- A traveller's way there and way home: Flying, Driving, Train or bus, "I live there", "Not sure yet"; a car or flight can hold several people. (product; design's list aligned to it)
- Phones: press and hold selects, then the selection bar moves; no drag. Drag from md up only. (product and design agree)
- Needs you holds: my to-dos, my missing way there or home, money I owe, an open Other-options vote on an event I'm in, idea votes only in the 14 days before the trip, packing suggestions. (product's rule over design's)
- "Suggest a change" (time/detail proposals) is replaced by Other options; pending suggestions show as options. (product + tech; design's "kept in details" dropped)
- Chip label is "Add to this event", never "plan". (rules file)
- No phone number among a place's details (no field; Call/Book reduces to Book/Website). (other option: add a phone field)
- "From Google Maps" sits beside filled-in hours and website. (tech requirement)
- Walks under 15 min are estimated from distance, no extra Google call. (other option: real walking request)
- Restore covers the itinerary only; leaves travel info, checklist and money alone; stays/rentals added since are kept and named in the message; always saves "Before restoring" first. (product + tech)
- Labels typed on a private to-do are not saved to the trip. (tech constraint, accepted)
- Flight lookup budget is a $4.50/month spend stop (schedules lookups cost $0.02); status: once the day before, then every 30 min from 3 h before departure, max 16 checks a flight; no delay push. (tech + product)
- Plan with me: friends are asked "what I'm up for" only once it is used on a trip; the AI gets counts, never names; daily stop $2 separate from Helm's. (decided on the owner's behalf; other options: planner's picks only; a higher stop)
- Easier planning gate starts admins-only (testing); wallet everyone; plan-with-me testing. Gate ids: easier-planning, wallet-card, plan-with-me. A gate changes screens, never what data exists or who can see it.
- Place cover photo comes from the website's link preview, not Google Photos. 
- Follow-up outside this plan: the site has no public Terms of Use / Privacy Policy page, which Google requires for showing Places content (already true of today's place search).

## Owner answers after the first prototype (Nov 14)

- Google place details: fill the event's hours and website when a place is picked. Owner: "I'm getting tired of cutting costs for a cheaper experience… we'll learn how to manage costs." Read as: stop designing for the cheapest path; show the cost and build the better experience.
- Rental photo picker (#184) STAYS: a real photo of that kind of car (not white-background stock), subtle.
- Stay ideas STAY (comparing stays is part of ideation). Stay criteria STAY and grow: the group sets criteria, and the assistant helps find stays against them. Ideation is not broken but feels bare-bones and disconnected; it should be a primary place people drop things. The journey is ideation → planning → during the trip.
- Search-and-compare logic for stays is encapsulated on its own, with no trip words in it: the owner plans a future apartment-search app that will reuse it.
- Trip tags STAY ("for the guys", "birthday"), and are shared with and surfaced in Helm.
- Printable summary STAYS and gets better: organised so a family member who prints it understands the plan, not jumbled text.
- Daily travel effort summary: REMOVED. Free-text live status posts: REMOVED (people text each other).
- Design process: once a look lands, fold it into how every app is designed (shared rules vs Waypoint-only).

## Product decisions

- Plan with me daily stop is $5 across everyone, separate from Helm's (following the owner's "tired of cutting costs for a cheaper experience"; a planning night is 15 to 25 runs; other option $2). The per-person caps (20/day, 3 per 10 min are too tight for slot redos) are re-priced and loosened.
- Ideas is Step 3b, after step 3 (it reuses quick add's reader, placeholders and Other options). Other option: earlier.
- Event kinds: Activity, Food & drink, Errand (new), Free time, Travel; OTHER leaves the picker, old events keep it.
- Placeholder = title + day + part of day or a time, no place; hollow stop; no reminder; becomes real via Find a place or Let the group pick.
- Needs you has For you / Money / Waiting on (Admins, no money in it).
- Light calls accepted as written (parts of day, two alternatives, tags up to three on My Trips, printed plan codes off, ground rules shown only in Plan with me, one flow for meals).
- Technical work owed: shapes for ERRAND, part-of-day time, placeholders, ground rules, setup memory, stay ideas/criteria/marks as a general compare module, trip tags + Helm scopeVersion 2, print layout; whether stay listing pages can be read at all; prices for Find stays that fit and Read this listing.
- arrivals unfold in place on the route with a link to the sheet (design over product; owner liked arrivals on the route). Overview's For you shows 4 rows plus "See all N" (design). A part of day sorts at Morning 9:00 AM, Afternoon 1:00 PM, Evening 6:00 PM and shows the word, never the time. Design's light calls accepted (20 gutter, neutral kind tiles, no photos on route rows, Ideas as a door not a tab, quick add field atop Timeline, box ticks / words open).
- Whether the look becomes every app's rules waits for the owner's reaction (owner already said a landed look becomes the site's).

## Owner notes on the second prototype (Nov 15, 29 items)

## Product decisions

- 26 light calls accepted as written. Notable: "Pencil in" replaces "Hold a spot"; pace = NotchedSlider "Every day" + day rows, travel day = any day someone arrives or leaves; members-watch switch starts on and shows setup + ground rules, never picks; Plan with me is Admin-only; scrubber on live Overview only; Album is a fifth door; no All tab in Ideas; photo beats chosen emoji; links on events only, up to 10; delete not undoable after its toast; close-out at midnight trip time for exact, range and personal expected expenses; people picked in the start flow join as Editors (differs from email invites = Viewers; listed for the owner).
- Reverses two earlier lines at the owner's request: ground rules are visible to members when the switch is on; photos return to route rows when an event has an image.
- Emoji choice (note 24) fails the usefulness test alone; kept at its smallest because the owner asked (a tap on the mark in details, never a step when adding).
- Answers to open technical questions: close-out is derived on read from the day and the trip's clock (no midnight job; the Admin push line is the only server part) unless tech finds a reason; the 6 PM evening-before push counts inside the 3-a-day budget and falls back to the next morning push; scooter uses bike time unless Routes prices TWO_WHEELER the same; boat and flight legs are typed by the person.
- Technical work owed, beyond the earlier list: Routes modes and prices, readable listing sites, inviting a past co-traveller by uid without exposing email, planning-status doc readable by members only while the switch is on (rules), shapes for per-day pace, links array, event mark, leg mode, "dates might change", redo state; re-priced Plan with me.

## Design decisions

- Light calls accepted as written: default mark is the kind's icon refined by the title's words; trip strip on the live Overview only, "Now" on the Timeline is the stop's ring plus a chip in the day header, nothing floats; the trip so far is a line a day; the drop field opens a sheet; Ideas opens on Food; Find stays drops "Not this"; Change time has no stepper; Move to another day stays in the details menu; Expenses gets a close-out card as well as the folds; the welcome card never blocks.
- "Also shift what's after it" is a checkbox (staged until the footer button; design, by the conventions).
- "You won't be back at the stay" line shows until the day's first event the person is in starts, then goes (no location is read, so "has left" is the clock, not the phone).
- On the event's own day the details footer is Navigate; other days follow product's link rule 
- Missing-meal notice is one chip, "Add dinner", with "Not sure yet? Pencil it in" inside the sheet (design over product's "Pencil in dinner").
- Example facts: canvas.md's facts table wins; product's journeys are aligned to it when the docs are folded (Barrio Café is Fri; Sat has no weather line).
- Time-fit: an event with no end is assumed 1 hour (errand 30 min) for overlap; the "not much time there" warning fires under 45 min (errand 15). Both stand.
- A join request from someone who was on an earlier trip defaults to Editor, anyone else to Viewer 
- Stops are 82px.

## Technical decisions

- `redesign/TECHNICAL.md` and `ISSUES.md` held issues 40-101 at this point (MVP 40-72 = fixes, close-out, steps 1-3; Next Steps 73-89 = steps 3b, 4, 5; Beyond 90-101 = steps 6, 7).
- Light calls accepted as written: tags reach Helm via the trip record's subtitle; Read this listing on Haiku; idea pushes go quiet for an hour per person; newest stay mark wins; criteria by anyone but a Viewer; Plan with me caps 40/person/day, 10 per 10 min, 60/trip/day; editing an expected expense's day clears "put back"; scooter uses bike time; close-out derived on read plus stored `reopenedAt`.
- Airbnb listings are never read by the assistant (Airbnb's terms): an Airbnb link fills what its preview gives, the rest is typed, and the Read button does not show for Airbnb. Vrbo, Booking and hotel sites start off until their terms are read at build (Issue 100). Product copy to align at the docs fold.
- Evening-before push dropped by the daily budget with an event before 8 AM: accepted, the to-do still leads For you 
- Idea push wording for one idea: "Sam added an idea: {title}" 
- Walk, bike and scooter legs carry a quiet "Beta from Google" note in the leg sheet; board 3.3's "Decide later" becomes "Pencil in" (design aligns at the fold).
- Costs: Plan with me about $1.50 a planning night, $3.80 a trip; $5/day stop kept. Google stops stay at the free amounts (lifting them is about $6.55 more a trip).
- Follow-up outside this plan: no public Terms/Privacy page (needed before step 5).

## Owner notes on the third prototype (Nov 15)

- The look becomes shared rules only as guidelines that fit a strong majority of apps (owner). Emoji: icons first, emoji where they fit an app's character; hard rule: an app where people choose their own emoji uses none of its own. Waypoint therefore has no emoji of its own. Quiet actions look quiet (no fixed shape; Waypoint's are rounded chips). Type scale is per app.
- App rules files hold only what the next agent (a cheaper model too) would get wrong; Waypoint's is rewritten to that bar at the docs fold 
- Follow-up issue: research good design and good product, improve the skills, owner approves each suggestion.
- New shared considerations: animate watched changes; what leads to a warning carries the warning; inserted content is contained; a main view accounts for what the person already did; guide, don't only present; a first-run ask can't be missed; quick picks take the person's own value.
- Expenses reopen: close-out at scale, several payers on one expense, the group and personal forms redesigned (personal range, total vs per person), and every other form audited.

## Product decisions

- 18 light calls accepted as written, including: recommendation order (overlap, empty day, spot to decide, tight gap, missing meal, empty travel day, free stretch); up to 2 unvoted ideas per group on Overview, own ideas count as handled; welcome card ends on the second "Not now", "Not sure yet" counts; close-out asks Admins, the batch's payer, author, batches from 4 (the payer part since replaced: see Dec 4, answers written in); total vs per person is its own never-preselected step (stay/rental = one price); "Paid yet?" step replaces "Add and mark paid"; redesigned expense forms ship to everyone (ungated); flight leg buffer 90 min before, 30 after.
- N.1 dates: design's "Still deciding / These are set" pills win over product's switch (owner saw and did not object). N.2: product's two-"Not now" rule wins; design draws it.
- I.9 shows no Read button on vrbo.com (off until terms are read).
- OPEN for the owner (money, hard to reverse): who may change a several-payer expense (rec: any payer, others told); how dues are shared with two payers (rec: proportional to what each paid beyond their share); shared <-> personal conversion (rec: allow, guarded, author only, Expected with no payments or marks).

## Technical decisions

- Light calls accepted: `paidBy` map + `repaidTo`, old fields deprecated and still read; proportional dues with a cent-balancing pass; up to 6 payers; one `lastChange` on the planning doc; new money fields in dollars to match siblings (Waypoint stores dollars today; moving to cents is a follow-up); batch answers in chunks of 100 with re-read and skip; a booked between-stops flight outlives its stops; Editors may write between-stops legs; shared `WeatherIcon`; Markdown copy drops our emoji inside the gate; between-stops flight not on the Wallet pass.
- Several payers, personal estimate, close-out batches ship ungated (dues arithmetic must be everywhere). New issues 102-108; forms pending the design audit become 109+.
- Product and tech agree: own idea counts as handled; flight buffer 90 min (boat 30, tech); batch "Paid by" defaults to the viewer; no batch "We didn't spend these" beyond product's Delete on a selection.
- Watcher's mark: product's 8 s highlight + "New" for 10 min wins over tech's 4 s (design sets the motion).
- Old tabs: accept that a tab on the old build misreads a new paid expense until it reloads (other option: mirror `payerUid` for one payer).
- Follow-up outside the plan: Waypoint money to integer cents.

## Design decisions

- Light calls accepted. canvas.md now holds the ALL list (ALL-1..12 with tests), the WAYPOINT list (W-1..13), "Rules for the next agent", the emoji sweep table, Motion (section 12), the form audit of all 41 forms and boards E.3-E.10, F.3-F.14, 3.11b, 3.15, 5.1b, 5.1c, 7.9a.
- Two-payer example everywhere is the canvas's Brunch at Matt's ($142.50: Sam $90, Priya $52.50), not product's $300 Pizzeria Bianco.
- Guide line order is product's (overlap, empty day, spot to decide, tight gap, missing meal, empty travel day, free stretch); on an empty day an idea naming that day leads, then most votes 
- The trip so far's day meta names the day's first two things (canvas). First-landing copy is the canvas's ("Two things only you can tell us · 0 of 2", "Add how I'm getting there"). Pace has one "Say it in your words" under the day list 
- 3.11b's tone leaders approved (date-strip dot, "See all N · 1 due soon", nav dot when overdue, "1 due tomorrow").
- N.1 keeps the "Still deciding / These are set" pills.
- Watched changes: `lastChange` already carries up to 12 changes per save; the client folds saves within 2 s into one line. Mark: row tint 4 s, line 6 s (design's Motion wins over product's 8 s; "New" for 10 min stays).
- Redrawn expense forms are ungated. Receipt split ends on "Who paid?" with several allowed.
- `Pill`/`PillGroup` gain `icon` and an "Other" slot as shared changes (added to Issue 102 or a new issue at the fold).
- First landing is the raised setup card, a shared `SetupCard` (other option: a one-time welcome sheet).
- Verify at build: whether a seaplane flight returns from the flight lookup (5.1c's example).
- At the docs fold the form audit becomes issues 109+ and copy and examples align to this section.

## Fourth prototype

- Builder's resolutions accepted: no emoji on custom expense categories; "Replan today" at 390; real counts over the canvas where they differed. Canvas to be corrected at the fold (3.9 ideas, Fill Sat count, 7.4 Sat meta, E.5 date, E.4 weekday).
- Weak spots to fix at build, noted for design: E.7 running total must stay in view (pin it above the footer); E.10 one-letter people; E.4 "The 46, by day" density; 5.1b truncation at 320; F.8 pulse.
- OPEN for the owner: (1) who may change a several-payer expense (rec any payer); (2) dues shared in proportion (rec) vs fewest payments; (3) shared <-> personal conversion (rec allow, guarded); (4) approve the ALL list (ALL-1..12) for shared conventions; then approve the plan -> docs PR + create-issues.
- Follow-up issue created: #1123 (research good design and product). Not yet filed: public Terms/Privacy page; Waypoint money to cents.

## Owner's answers after the fourth prototype (Nov 16 and Dec 4)

- The 13 shared guidelines (ALL-1..12 incl. 1a) are APPROVED for every app.
- HOLD: several payers on one bill (issue 103 and everything that depends on it: `paidBy`, `repaidTo`, E.7, receipt split's "Who paid?" with several, the balances port). Single payer stays. The dues-sharing and who-may-change questions are moot until it returns.
- HOLD until the owner says so: all AI help with planning the trip (Plan with me / the `plan-with-me` gate: propose, replan, slot redo, Find a place, Find stays that fit, Read this listing, pace, ground rules, setup memory, members watching 7.9/7.9a, doors by intent). Owner is weighing whether Google Maps' own trip planning makes it redundant. Do not build, do not create its GitHub issues. Existing AI already in the app (receipt and confirmation readers) is untouched.
- Everything else in the redesign may start.
- Shared <-> personal expense conversion: not answered; left out (today's delete and retype stays) (other option: allow it, guarded).
- UI notes worked into the plan before the docs fold:
  1. Timeline day notice: the warning dot above the date pill is odd placement; find a better carrier (in the pill, or drop it and rely on the band).
  2. "Before you head out" is important; its UI must show that (today it reads as ordinary rows).
  3. Event details: the To-dos container moves to the top, above the time.
  4. First-landing setup card: the "Add how I'm getting there" button is too wide/large.
  5. Settle what closed: "Who paid these?" must let the person set a different payer per expense where needed; for estimates, set or change who paid along with the exact amount in the same row.
  6. New journey: how a trip moves from Ideas to planning (what tells the group it's time, what the Admin taps, what carries over). Product writes it, design draws it.
  7. Wallet card: decide what belongs on the card for what is being built now (no AI), and consider Samsung Wallet alongside Google Wallet and Apple Wallet (tech verifies Samsung Wallet's pass types, API and cost at the source).
  8. Note for the future (not this plan): when an app is created, consider a phone home-screen widget for it.

## Dec 4: plan approved by the owner (build starts; AI planning help, several payers and shared<->personal conversion are out)

- Wallet card: build Apple Wallet and Google Wallet now; add Samsung Wallet in the same step only if its docs can be read online and it fits without changing the card (owner). Otherwise it is a later add.

## Dec 4: readings applied when the plan was finished
- Hold reading: "Replan today" stays as plain code (shift, move, archive, Find something nearby); only its AI footer is held. The plain "Find a place" sheet (search, from your ideas) and "Fill Sat" stay. "Copy for an assistant" is held with step 7. (other option: hold all of them)
- Settle what closed: button reads "Mark 5 paid"; the split ("3 by Theo, 1 by Sam, 1 each their own") is a line just above it, since it does not fit at 320 or 390. Product's wording follows design. 
- Event details: a photo shows once; the large photo sits below open to-dos; title carries no mark when a large photo shows. 
- "You won't be back at the stay" ends at the day's first leave-by: it is dropped once it can no longer be acted on. (other option: keep all day)
- Ideas to a plan: signs only ask the Admin (21 days out, or ideas with half the votes >= trip days; both wait for set dates); phase flips on Start planning, 3 events/pencilled spots, or trip start; planning-started (who, when) stored on the trip; one push if an idea was added.
- Date strip: warning dot inside the pill after the date; nav: 8px corner badge on the tab icon.
- Wallet: one wallet-neutral field set; Waypoint primary background; no image; never money, codes, to-dos, join code; Apple pass sharing off.

## Dec 4: answers written in after a last check of the plan

- Expected expenses keep no payer (`payerUid` null until paid), with no new field. Settle what closed has three sections: "Who paid these?" (exact amounts, payer asked), "What did these cost?" (estimates, amount and payer side by side) and "Just yours". The batch payer starts unset ("Pick who paid": each member or "Each paid their own"); "Mark N paid" counts only rows with a payer, and the rest stay closed. The close-out push and Needs you row go to Admins and the expense's creator. (Other option: a "Who'll pay?" field on expected expenses.)
- Every amount box in Settle what closed and Mark paid names its basis from the expense ("each" or "total"), and the write keeps it.
- A closed expense with an unreturned early payment is never in a batch; its row opens its own Mark paid sheet.
- Mark as unpaid at or after the close instant writes `reopenedAt: now`.
- The trip rule checks `planningStartedBy` only when the planning keys change, so a second Admin can edit the trip after planning starts.
- Start planning saves in a transaction that skips ideas already converted or deleted and names them in its toast.
- Planning with zero events shows every day as "nothing yet" with the empty-day recommendation; History's undo of the Start planning batch removes its events and leaves the phase, and "Back to collecting ideas" is the way back.
- The phase is planning while planning was started, the plan has 3 or more events or pencilled spots right now, or the trip has started; a hand-built plan that drops under 3 returns to ideating.
- Removing a pencilled spot clears the "added" mark on the ideas behind its options; the Start planning batch tags those options.
- Issue 118 needs Issue 70.
- Every save path, old forms included, writes the new shapes; outside the gate, Group and Stack make outings and Suggest a change makes another option, so nobody loses a function.
- Issue 79 adds an ungated "Your travel" in the trip menu and a slim arrivals row on today's Timeline.
- The Wallet card shows a travel time only from minutes the person typed or a booked leg, else the place alone; no Routes call for it.
- "Before you head out" has no empty row; any urgent line makes it warning and keeps its warning ink after the step down; "For tomorrow" shows from 8 PM only once nothing is left today.
- Private to-dos never link to an event, so none shows on the route, in "Before you head out" or in an event's details; "Add a to-do" in an event's details is for Admins and Editors only. (Other option: let a private to-do link to an event.)
- An event's details read: title with its meta, the viewer's open to-dos, the large photo, the time row.
- The to-do block leads, and takes the attention tone, only when the viewer has an open to-do due before the event; others' show in it in neutral ink, and a to-do due on a day is listed but never makes it lead.
- "Not yet" hides the Start planning card until a new sign appears, with no timer; the "Start planning" row is always there.
- The votes sign counts joined members who can vote (invitations left out); an idea needs votes from half of them, at most 5.
- The planning-started push counts ideas, not events, and names a pencilled spot's choices ("Dinner on Thu: Pizzeria Bianco or Tacos Chiwas").
- Outside the gate, that push opens the Timeline on the first day with something placed.
- The viewer's own closed personal expenses are a last section, "Just yours", amount only, counted in their own number.
- The Wallet offer row leaves once the person has added the card for that trip, or after Not now; "Add to Wallet" stays in the trip menu.
- Wallet lock-screen messages are their own budget of 3 a day per card, outside the push budget; no Google limit is claimed.
