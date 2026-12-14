# Waypoint redesign: UX (draft)


Sections to fold into `src/apps/waypoint/UX.md` and, where marked, `.claude/rules/waypoint.md` and `docs/conventions/` (the "all apps" rules). Read with `canvas.md`, whose **Design language** section is binding for every screen here (type, spacing, rows, radii, icon tiles, surfaces, tokens, the route, motion) and whose boards carry the example trip. Gates: **easier-planning** covers every screen here except the wallet (6.1, W.1 to W.3, **wallet-card**); the step 1 fixes, the expense forms and the close-out are ungated. A gate changes screens, never data. **On hold (owner, Dec 4):** all AI help with planning (Plan with me and the `plan-with-me` gate, its doors, Look into this, Find a place for this, Find stays that fit, Read this listing, Replan today's AI footer, Copy for an assistant) and several payers per expense: not built, not stubbed, no issues; canvas.md "On hold (owner, Dec 4)" lists every held board and part. canvas.md's intro maps each of the owner's notes to its board.

## What is specific to the redesign


The rules now live in one place, canvas.md "Rules: ALL and WAYPOINT", each tagged (owner):
- **ALL** (to `docs/conventions/design-ux.md` at the docs fold, each with its reviewer's test): ALL-1 icons first, emoji sparingly and in character; ALL-1a an app where people choose emoji uses none of its own; ALL-2 quiet actions look quiet; ALL-3 one job per first screen; ALL-4 cards are for things; ALL-5 a person's thing shows its own mark; ALL-6 a watched change is animated; ALL-7 what leads to a warning carries it; ALL-8 inserted content is contained; ALL-9 a main view accounts for what the person did; ALL-10 guide, don't only present; ALL-11 a first-run ask can't be missed; ALL-12 quick picks allow your own value.
- **WAYPOINT** (to `.claude/rules/waypoint.md`, written for the next agent, a cheaper model included): W-1 no emoji of Waypoint's own; W-2 quiet actions are icon chips; W-3 nothing floats over a row; W-4 a to-do rides on its stop and its tone runs the whole path; W-5 a watched change marks itself; W-6 Overview shows only ideas you haven't voted on, by kind; W-7 every quick pick has its own-value control; W-8 total or each person is its own question, a personal expense can be a range; W-9 the day header never changes height, "All" pinned first; W-10 a boat or flight between stops is a real travel entry; W-11 "plan" is the whole itinerary; W-12 the first-run ask is the raised setup card; W-13 the planning blocks guide. Plus the "Rules for the next agent" (13 now: a status mark never takes a selection mark's place; held boards aren't built and one payer per expense; a block with nothing to say isn't drawn; the wallet card is one set of fields).
- **WAYPOINT spec** (numbers in `waypoint.css`, the components and the boards; no rules file): type, spacing, rows, radii, tokens, the icon map, the route's drawing, motion.

**Retired from the rules file:** "Emoji carry meaning", "A dining card's badge is its meal tint" (superseded by W-1); the floating Now pill, the nudge row, the "To do today" block for to-dos due before an event, the earlier three empty-day buttons and the words "hold a spot" are retired too, along with the Expenses `FloatingAction`, "Switch to per person", the "Paid by" select of Mark paid (one payer stays, as pills; several payers are on hold), the "Decide later" wording and the earlier ALL rows "One type and space scale", "Forms ask one question", "A count fits the first screen" and "Dark is designed" (per app, or already in the conventions).

## Sitemap (changes only)


```
My Trips → New trip (Subview, QuestionFlow: where → dates being considered → people, from earlier trips or new emails → shared album → tags and name) · an invitation → Join / Not for me
Joining → the trip, with the raised setup card on Overview (0 of 2: how you're getting there → travel flow; drop an idea → drop sheet); Not now folds it to "Finish setting up · 0 of 2"; never blocking
Trip shell (bottom nav: Overview · Timeline · Expenses)
├─ Overview
│  ├─ Before the trip
│  │  ├─ Needs you
│  │  │  ├─ For you → a to-do's sheet · the travel flow · an event's Other options · a stay comparison · Pack N things · Set up a shared album · the Wallet offer · "See all N · 1 due soon"
│  │  │  ├─ Money → a Dues pair sheet · Owed to you → pair sheet · What did N expenses cost? → (1 to 3) the Closed fold · (4 or more) Settle what closed
│  │  │  └─ Waiting on (Admins) → people → a person (Remind)
│  │  ├─ Phase block: Ideas (Admins: "Time to plan?" card when a sign holds that wasn't dismissed → Start planning, Not yet (until a new sign); else a quiet "Start planning" row at the end; drop field; Food, Activities, Stays, 2 each you haven't voted on; See all) · The trip so far ("Alex started planning · Feb 21" for three days; guide line → its step, e.g. Fill Fri; a line a day with date tiles; from 6 days a strip and 3 lines) → a day
│  │  ├─ Start planning (Subview, Admins): each day's divider and what's on it, up to two ideas (Add to Thu, Other day; ⋯ Not this time, Pencil it in) → Still in Ideas → "Start planning with N ideas"
│  │  └─ Doors: Bookings · Checklist · Ideas · Members · Album
│  ├─ During the trip ("Today"): until the first event, Before you head out (when it has a line) · Next up compact; then Now · Next up card · Before you head out stepped down · Rest of today (Admins: Replan the rest of today) · For you · Money · trip strip (preview → an event)
│  └─ After: Add your photos → album · Money (closed expenses, dues)
├─ Ideas (Subview): drop sheet · Food · Activities · Stays · an idea → details (Add to the plan → quick add filled) · Stays → What matters · Compare · a stay idea (We booked this one → stay flow)
├─ Timeline
│  ├─ Day: title, with "Replan the rest of today" on a live today for Admins (same height every day), date strip ("All" pinned first, view options pinned last), sticky "Now" chip when live
│  ├─ Quick add → preview · `+` add menu (Add something · Pencil something in · Make an outing · Add someone's travel)
│  ├─ Day notice (warning band when due within 24 h) → the day's to-dos by event · To do on <day> block
│  ├─ Route: stop → details (the viewer's own open to-dos first, contained, with others' in neutral ink beside them; time; place; Links; Other options; who's coming; notes; with none of the viewer's open, the block at the bottom: others' open ones, "To-dos · all 3 done", or "Add a to-do" for Admins and Editors; ⋯ Edit every detail, Choose a mark, Move to another day, Archive, Delete) · pill → the stop's to-dos · path → leg sheet (mode pills + the chosen mode's panel: drive, walk/bike/scooter with "Beta from Google", transit, boat flow, flight flow, Other) · markers → their thing
│  ├─ Empty day: the stay, "Nothing on Sat yet" → Fill Sat (From your ideas, up to three with Add to Sat · Pencil something in · Keep it free; the same sheet for Fill Thu and Fill Fri), a guide line and two ideas (Add to Sat)
│  └─ Hold → selection bar
├─ Expenses: title with "Add expense" (→ trip bar Plus when scrolled) → the expense flow · totals · Dues · list · closed card → Settle what closed (batches, selection bar, Leave the rest closed) · an expense → details (Mark paid → Who paid? one payer · Edit split · Pay early)
└─ Trip menu (⋯): History · Members · Print the plan · Your travel (→ the travel flow; for everyone, gate or not) · Add to Wallet (→ the pass: Apple front and back, Google card and details) · Trip settings (name, city, cover, dates, meals, tags) · Post an announcement
```

## Screens


| Screen | Container | Board | Gate |
|---|---|---|---|
| New trip | `Subview` with `QuestionFlow` | N.1 | easier-planning (outside it, today's form) |
| A member's first landing | raised setup card on Overview | N.2 | easier-planning |
| Overview before the trip (by phase) | tab | I.0, 1.1, 1.1b, 1.1c, 4.3, A.1 | easier-planning |
| Overview during the trip ("Today") | tab; Before you head out a toned block | L.1, L.1b | easier-planning |
| Time to plan?; Start planning; what members see | card in Ideas; `Subview`; Overview | J.1, J.2, J.3 | easier-planning |
| Trip strip and its preview | docked on the nav | S.1, S.2 | easier-planning |
| Waiting on; Owed to you; Checklist; a to-do; Packing; Album | sheets and `Subview` | 1.2 to 1.8 | easier-planning |
| A to-do's due | step in the to-do sheet | F.6 | easier-planning |
| Members; a join request; joining; an invitation | `Subview`; `DetailSheet`; `FormSheet` | M.1, M.2, F.4 | easier-planning (outside it, today's drawer, restyled) |
| Trip settings and its sheets | `Subview`; `FormSheet`s | T.1, F.3, F.13 | easier-planning |
| Announcement | `FormSheet` | F.5 | none (restyle) |
| Ideas; an idea; a stay idea; Compare; criteria; tags | unchanged | I.1 to I.6, I.8, I.9 (I.7 Find stays on hold) | easier-planning |
| Adding an idea by hand; an idea onto the plan | `FormSheet`; quick add drawer | F.7, F.8 | easier-planning |
| Timeline day | tab | 3.1, 3.9, 3.11, L.2 | easier-planning |
| The tone path | reference | 3.11b | easier-planning |
| Quick picks and own values | reference | 3.15 | per screen |
| Quick add; Pencil in; Find a place; add menu; Fill Sat | drawers and sheets | 3.2 to 3.5, 3.9 | easier-planning |
| Add an event; edit an event; event details; Change time; to-dos; mark; selection; links | unchanged | 3.6 to 3.14 | easier-planning |
| Making an outing | drawer, then the outing sheet | F.12, 5.2 | easier-planning |
| Timeline view options | `Drawer` | F.14 | easier-planning |
| History; undo; versions | unchanged | 3.10 to 3.10b | easier-planning |
| Getting there; travel flow; arrivals | unchanged | 4.1 to 4.5 | unchanged |
| Leg sheet with the mode panel | `Drawer` | 5.1 | easier-planning |
| A boat between stops; a flight between stops | inside the leg sheet's panel | 5.1b, 5.1c | easier-planning (the flight lookup as step 4) |
| Outing; Other options; I'm in; Bookings; rental details | unchanged | 5.2 to 5.6 | easier-planning |
| A stay; a rental | `QuestionFlow` in `FormSheet`; `FormScreen` to edit | F.9, F.10 | easier-planning (outside it, today's forms restyled) |
| Shared album link | `FormSheet` | F.11 | none (restyle) |
| Replan the rest of today | `Subview` (no footer; its AI is on hold) | L.3 | easier-planning |
| The wallet offer and the pass | Needs you row and sheet; Apple and Google passes | 6.1, W.1 to W.3 | wallet-card |
| Plan with me (doors, setup, results, Find a place for this, Look into this, How we're planning) | on hold (owner, Dec 4) | 7.0 to 7.9a | on hold |
| Print the plan | `Subview` + pages | P.1, P.2 | easier-planning |
| Expenses; a closed expected expense | tab; card and fold | E.1, E.2 | none |
| Settle what closed | `Subview` | E.3, E.4 | none |
| The group expense flow; the personal expense flow | `QuestionFlow` in `FormSheet`; `FormScreen` to edit | E.5, E.6 | none |
| Who paid (one payer) | `FormSheet` | E.7 | none |
| Edit split; pay early; receipt split | `FormSheet`; `Subview` | E.8, E.9, E.10 | none (receipt reading: as today) |

## The form audit


Every form in the app, its verdict and its board: canvas.md "The form audit (B8d)". In short: **redesign** Create trip, Add member, Let someone in, a member's role, Checklist item, Event, Travel leg fields, Group, Suggest a change, Idea to event, Stay, Rental, Expense, Personal expense, Mark paid, View options; **restyle** Trip name, dates, city, cover, meals, Announcement, Join request and invitation, Idea (Stay kind added), Shared album link, Split, Paid early, Receipt split, Packing suggestions, Day sheet; **keep** Join with code, Who's paid you back, Link an expense or to-do, Saved: add the rest, Delete an event, Fill from a confirmation; **fold** Stack; **none** `StepThroughModal` (no caller). **New**: Start planning (J.2) and Settle what closed (E.3, E.4: a batch payer preset to the viewer and a payer per row). Mark paid and Receipt split end on one payer. Every one loses its emoji.

## Not yet drawn


- The scale trip (14 days, 250 to-dos, 60 ideas) at 320px: the checklist with search, Ideas with search. (Drawn at scale: the trip so far, the trip strip, Settle what closed at 75.)
- Desktop from `lg`: the route beside a day list; Compare with four columns; Settle what closed as two panes (batches left, the open batch right).
- The setup card's "Alex added your flight" state as its own board (described in N.2).
- Dark versions of the print preview (the pages are always light).
- "For tomorrow" (Before you head out the evening before) as its own board: the same parts as L.1 (described there). Samsung Wallet: a note only, until tech reads its docs.

## Where it stops


- The route draws a day; it never draws a map. Navigate hands off to the maps app in the leg's mode.
- No day total of drives, no live status posts, no Call button, no "Suggest a change".
- No automatic start from location: "Starting now" is a tap.
- The trip strip previews; letting go never navigates.
- "Before you head out" and the guide lines are plain code from the trip's own facts; they never guess, and are not drawn when they have nothing to say (no all-clear row).
- Ideas never book anything; "We booked this one" opens the stay flow.
- Start planning offers only ideas the group added, at most two a day, and writes nothing until its footer; it never changes the phase on its own, and members are told once (one push, a meta line for three days). Plan with me is on hold.
- A watched change is marked for seconds, then leaves one quiet line in the surface's meta; there is no activity feed.
- The emoji set is curated; nothing gets an emoji the person didn't pick, and Waypoint draws none of its own.
- A boat leg has no lookup or status; a flight leg uses step 4's lookup and budget.
- Expenses keeps its layout; the tokens, the add in the title row, the close-out, the batch and row payers and the forms reach it. One payer per expense.
- The wallet card never carries money, codes, to-dos or the join code, and shows the same fields on every wallet.
- Settle what closed never marks anything without the person's tap; "Leave the rest closed" is a resting state, never a failure.

## Components


**Existing, used as is:** `QuestionFlow`, `SkipQuestionButton`, `FormSheet`, `FormScreen`, `ModalFooterActions`, `ClearOfFooter`, `DetailSheet`, `Subview`, `Drawer`, `StickyAppBar`, `SectionHeader`, `SectionDivider`, `PillGroup` (`isThin` for filters), `SegmentedControl` (`isCompact`), `NotchedSlider` (pace), `AppToggle`, `AppCheckbox`, `ActionChips`, `EmojiField`, `useGrowingTextarea`, `SuggestionChips`, `AddFieldChips`, `OptionalDetailRows`, `useLongPress` with `useSelection` and `SelectionBar`, `SearchInput`, `LazyMount`, `PhotoStrip`, `PhotoPicker`, `FilePickCard`, `FallbackImage`, `UserAvatar`, `AvatarStack`, `ExternalLinkText`, `LinkedText`, `LinkAttachField`, `FeatureOffer`, `DeleteIconButton`, `useDiscardGuard`, `useFormDraft` with `DraftRestoredNotice`, `useLinkPreview` with `LinkPreviewCard`, `PlaceAutocompleteInput`, `CitySelect`, `Calendar mode='range'`, `useKeptScroll`, `DateChip` (the trip so far's date tiles), `HelpTip`, `AmountHero`, `MoneyInput`, `InlineNotice`. **No longer used in Waypoint:** `FloatingAction`.

**Changed, shared:**
- `IconTile` (`src/ui`): `size` (40, 28), `tone` (neutral, selected, attention, now), `isDashed`, `image`, `emoji`. Every app's tiles follow.
- `Pill` / `PillGroup`: an `icon` prop beside the `emoji` one (today's `emoji` is the only mark), so Waypoint's pills carry lucide icons; and an "own value" last option the caller supplies (`otherOption`: label, the editor it opens) for ALL-12. Every app gets it.
- Site header: hamburger and avatar move to the 20 gutter with the page.

**New, shared (no trip words; a second app is likely):**
- `RouteRail`, `QuickAddField`, `TimeStep`, `EmojiPicker`, `ScrubBar`, `CompareTable`, `StandingLine`, `MarkerBlock`, `UndoSheet` (unchanged).
- `useWatchedChange` and `ChangeLine`: a hook that compares a listener's value with the last one this device wrote or saw and returns what changed and who changed it, and the pill that says it ("Alex changed Sat to Easy") with the tint, hold, fade, batch and reduced-motion branch of Design language 12; the motion tokens move to `src/index.css` once a second app uses them. Any shared-editing app (Runway's plan, Pinch's shopping list) is likely to want it.
- `SetupCard`: the first-run card (title, progress "0 of 2", steps each with a mark, words and its own button, the next step's filled, Not now folding to one row). No trip words; every app with a joiner's first landing (Nine Lives' household, Runway's shared budget) fits.
- `GuideLine`: one row, a `Signpost` tile in `secondary`, one sentence and an optional action chip; the caller works out the sentence.
- `PayersField` : not built now. The earlier "Who paid?" is plain payer pills (`PillGroup` with avatars) and one meaning line inside Waypoint's `MarkPaidSheet`.
- `BatchReview`: a page of sections, each a batch answered in one go, with progress, a selection bar and a "leave the rest" end; the caller supplies the batches. Waypoint's Settle what closed is its first use. A section can carry a batch value with per-row overrides (the payer chip: a row set by hand keeps its value when the batch changes, in the `secondary` tint); the caller supplies the value and its picker.

**New, Waypoint only:**
- The earlier set (unchanged): `TripStartFlow`, `TodayOverview`, `TripStrip`, `TripSoFar`, `PlanningStatusRow`, `HowWerePlanningSheet`, `PackingSheet`, `AlbumSheet`, `MembersSubview`, `JoinRequestSheet`, `TripSettingsSubview`, `TripDayHeader`, `DayToDoNotice`, `ToDoOnDayBlock`, `StopToDoPill`, `StopToDosSheet`, `NotTimedList`, `EmptyDayRow` with `FillDaySheet`, `ArrivalsFold`, `ArrivalsSheet`, `FreeSpanBand`, `LegSheet`, `WhereItFits`, `EventEditScreen`, `PencilInFlow`, `PencilledInSheet`, `KindPills`, `ChangeTimeSheet`, `EventLinksRow`, `EventLinksField`, `EventMark`, `NeedsYou` and its sections, `DoorsRow`, the Ideas components, `PlanWithMeSubview` and its steps, `TripHistorySubview`, `SaveVersionSheet`, `GettingThereSubview`, `TravelFlow`, `OutingSheet`, `OtherOptionsSection`, `ClosedExpenseCard`.
- Also new: `WelcomeSetup` (the trip's steps over `SetupCard`; replaces `WelcomeCard`), `IdeasToVote` (Overview's grouped sample), `DayToDoNotice` gains its warning band, `EventToDoBlock` (the contained block in details), `LegModePanel` with `BoatLegFlow` and `FlightLegFlow` (the flight over step 4's lookup), `EmptyDayIdeas`, `PaceDayRows` with `PaceInWordsSheet`, `SettleClosedSubview` over `BatchReview`, `ExpenseFlow` (group and personal, one component; `PriceQuestion` the two cards, `WorkedNumbers` the rows), `ExpenseDetails` for personal expenses, `StayFlow`, `RentalFlow`, `OutingStartFlow`, `TimelineViewOptions` (three switches).
- Also new: `StartPlanningCard` (J.1's card and its quiet row), `StartPlanningSubview` (J.2, staged ticks, one write), `BeforeYouHeadOut` as a toned block that leads and steps down (L.1), `DayToDoNotice`'s dot inside the date pill and the nav's corner badge (3.11), `EventToDoBlock` at the top with `EventToDosDoneRow` and `AddToDoRow` at the bottom (3.7), `MarkPaidSheet` (one payer), `PayerChip` (E.3), the Wallet Add sheet's short list of what the card holds (6.1; no drawing of the pass, design-ux "Show it before you describe it"), `FillDaySheet` gains "From your ideas".
- Retired: `NudgeRow`, `HeldSpotSheet`, `DriveSheet`, the earlier `PhaseBlock`, `WelcomeCard`, `PersonalExpenseFormModal` and `ExpenseFormModal`'s add path (into `ExpenseFlow`), `MarkExpensePaidModal` (into `MarkPaidSheet`), `IdeaToEventModal` (into quick add), `EventGroupModal` (into `OutingStartFlow`), the Expenses `FloatingAction`.

## Journeys


1. **Starting the trip (Alex, Jan 17).** Unchanged.
2. **Joining (Jordan, Jan 20).** Accepts; Overview leads with the raised setup card "Two things only you can tell us · 0 of 2", the filled "Add how I'm getting there"; his flight isn't booked: Not now. The card folds to "Finish setting up · 0 of 2" at the top of For you; on Feb 18 he adds WN 1477 from it ("1 of 2").
3. **Ideas, weeks out (Sam, Priya, Alex, Jan 30).** Unchanged; Alex's Overview shows Food: Tacos Chiwas; Activities: Cubs spring training, Hole in the Rock; Stays: "2 to vote on" under "Ones you haven't voted on yet". He votes Tacos Chiwas: it folds away a second later.
3b. **From ideas to a plan (Alex, Jordan, Feb 2 to 21).** Feb 2: Alex's Ideas block leads with "Time to plan? · 4 ideas have votes from most of you"; Not yet (it stays away until a new sign). Feb 18, the date sign is new: "3 weeks away · 4 ideas have votes from most of you". Feb 21, 7:08 PM: Start planning; he moves Pizzeria Bianco to 7:30 PM, ticks "Add to Thu", "Start planning with 1 idea" (7:10); toast "Planning started · 1 idea added · Undo". Jordan gets one push, opens Overview: "Alex started planning · Feb 21", "Thu, Mar 11 · travel day · Dinner at Pizzeria Bianco"; in Ideas "On the plan · Thu 7:30 PM".
4. **Planning night (Alex, Feb 24).** At 9:30 PM the trip so far says "Sat is empty: start there"; Sat's Timeline shows the stay, "Nothing on Sat yet", "Two ideas would fit Sat" (Cubs spring training, Camelback hike). At 9:44 the trip so far says "Fri afternoon is open after brunch"; "Fill Fri" → From your ideas → Desert Botanical Garden at 4:00 PM (9:46); the ATV tour by quick add (9:47). (Plan with me and Jordan watching it are on hold.)
5. **Before the trip (Jordan, Feb 28).** Unchanged; the trip so far's guide line reads "Sat has no dinner yet" with "Add dinner".
6. **The night before (Alex, Fri 9 PM).** Sat's notice is a warning band, "3 things still to do before Sat's events · First by 7:45 AM tomorrow", in the same tone as the ATV tour's pill; Sat 13's date pill carries the warning dot inside it, after the date; the Timeline tab's icon carries the corner badge.
7. **Live (Sat).** 7:00 AM: "Before you head out" leads in the warning tint, "Leave by 7:03 AM · 2 to do first": the waiver, the booking, "You won't be back at Arcadia house before Exploring downtown", "1 more"; Next up compact under it. 8:00 AM it steps down under Now and Next up. L.2's notice is a warning band naming the museum tickets.
8. **Brunch (Sam, Sun 10:05 AM).** Mark paid on Brunch at Matt's: "I paid it"; "Everyone else owes Sam $28.50." Alex's Money on Mon: "Owed to you · $936" and "Pay Sam $28.50".
9. **After (Theo, Sun 9 AM; Alex on the Coast road, Tue Jun 15).** Theo enters $116 each for Cubs tickets (one closed; the box says "each"). Alex's 13 closed open Settle what closed: "Who paid these 9?" with nobody picked, he picks Sam, then sets the deposit's row to himself: "8 by Sam, 1 by Alex", "Mark 9 paid"; two estimates entered with their payers, one left; "Just yours · 1", his souvenirs; "Leave the rest closed".
10. **A ferry and a seaplane (Alex, Coast road, Jun 7 and Jun 10).** The leg to the lighthouse walk: Boat, "Leaves 10:25 AM · Gets in 11:30 AM", everyone on it. The leg to Canlis: Flight, "M5 113", looked up, Alex and Sam on it; Jordan and Priya keep their ferry.

## Form field organisation


| Form | Steps or fields, in order | Notes |
|---|---|---|
| New trip (`QuestionFlow`) | Where → Dates being considered → People → Shared album → Tags and the name again | Unchanged (product's dates switch: see Needs). |
| Add an event (`QuestionFlow`) | Kind → What → Day → Time → Who → Anything else | Unchanged. |
| Edit an event (`FormScreen`) | Kind → What → When → the moving preview → Who → More | Unchanged. |
| Change time | Starting now → the new time → quick shifts → Also shift what's after it | Unchanged. |
| Pencil in | What (field + chips) → When (day pills + "Another day…"; part of day + "Pick a time") | "Not sure yet? Pencil it in"; never "Decide later". |
| Quick add; Drop an idea; Links; Stay idea; Criterion; Trip tags; Version name; Print | unchanged | Ground rule on hold. |
| Start planning | Per day: Add to the day / Other day (⋯ Not this time, Pencil it in), a food row's time chip → Still in Ideas → Start planning (with N ideas) | Staged; one write, one history entry, one Undo. |
| Pace | Every day → each day (title, one short meta, slider) → "Say it in your words" | On hold with Plan with me. |
| A to-do | Title → Who → Due (The day before the trip, On the first day, Before an event…, Pick a date…) → Category → Note | Category icons, no emoji. |
| Travel | How → Same as someone? → Flight and date → Confirm → And home? | Unchanged. |
| A leg | Mode pills (… Other…) → the chosen mode's panel | Boat: leaves, gets in, from, to, which boat → who. Flight: number and date → confirm → who. Walk, bike, scooter: "Beta from Google". |
| Group expense (`QuestionFlow`) | What's it for? → Who's it for? → How is it priced? (two cards, nothing preselected) → Do you know the amount? → How much? (worked rows) → Paid yet? → summary and chips | Editing: one `FormScreen`, payment never in it. |
| Personal expense | What's it for? (+ Fill from a receipt) → Do you know the amount? (Roughly allowed) → How much? → Paid yet? → summary and chips | Its row opens details; "Share it with the trip" in `⋯`. |
| Who paid | (an estimate: What did it come to?, its box labelled "each" or "total") → Who paid? (I paid it, a member, Each paid their own) → what it means in one line | One payer; several payers on hold. |
| Settle what closed | Who paid these? (exact amounts with their basis; "Pick who paid", unset to start; a payer chip per row that keeps its own; only rows with a payer are marked) → What did these cost, and who paid? (amount, labelled "each" or "total", and payer side by side) → Just yours (amount only) → Leave the rest closed | Put back and Delete on any selection; the split said above "Mark N paid"; an expense with an unreturned early payment opens its own Mark paid instead. |
| Split; Pay early; Receipt tip | Evenly / Set amounts with running line; amount with Your share, Half, Other…; tip %, Other… (% or $) | Restyles. |
| Stay | Kind → Which nights → Check in and out → Already booked? → summary and chips | Filled from the idea; steps it answered are skipped. |
| Rental | Who's it with? → When? → What car? (photo, size) → Already booked? | |
| Trip dates | Range calendar → These dates might change → What happens to your plans? (when days drop) | |
| Join request; invitation | Trip card → Ask to join / Join, Not for me | No role emoji. |
| Announcement | What's it about? → Anything else? → Send a push too | |
| Outing | What's it called? → When? → the outing's sheet (Add a stop) | From a selection, only the name. |
| View options | Only what I'm in · Hide travel, stays and rentals · Show archived · Reset | Immediate switches. |
