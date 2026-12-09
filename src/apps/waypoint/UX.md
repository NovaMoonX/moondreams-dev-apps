# Waypoint — UX & Interaction Design

> Redesign in progress: a planned redesign is drafted in [redesign/README.md](redesign/README.md). This doc describes the app as built today.

## Design Principles

| Principle | Means |
|---|---|
| One border, not nested ones | a card gets a single bordered shell with a flat interior — never border-in-a-border |
| Mobile-first | single narrow column, bottom tab bar, full-width forms — wider screens reflow the same components, no parallel desktop layout |
| One card shell, everywhere | trips, events, ideas, expenses, stays all render as the same card pattern |
| DreamerUI first | `Form`, `Disclosure`, `Modal`, tabs — nothing bespoke unless the catalog doesn't cover it |
| Real empty states | icon + one line + one call-to-action, never a bare blank list |
| Stay on the screen, surface detail via overlay | modal/popover/drawer for anything short of switching between the trip's core sections — no full-page navigations within a tab. Honest caveat: a single truly-one-screen app isn't realistic given how many distinct concerns Waypoint has (timeline, checklist, expenses, ideas, stays, members) — the trip shell's tabs are the necessary compromise. The principle applies *within* each tab, not to collapsing all seven into one. |

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    subgraph Bad["❌ Nested borders"]
        subgraph BadInner[" "]
            BadContent["Content"]
        end
    end
    subgraph Good["✅ Single shell"]
        GoodContent["Content flows freely"]
    end
    style Bad fill:transparent,stroke:#888888,stroke-width:1px;
    style BadInner fill:transparent,stroke:#888888,stroke-width:1px;
    style Good fill:transparent,stroke:#888888,stroke-width:1px;
```

## Sitemap

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart TD
    A[My Trips] -->|+ New Trip| B[Create Trip modal]
    A -->|open invite link| C[Request to Join]
    B --> D[Trip Shell]
    C -->|approved| D
    D --> E[Overview]
    D --> F[Timeline]
    D --> G[Checklist]
    D --> H[Expenses]
    D --> I[Ideas]
    D --> J[Stays]
    D --> K[Members]
```

## Screens

*Every screen inside a trip shares a persistent header below the tab bar: trip title, destination badges, a separate line of general tags ("Guys Trip", "Couples Vacation"), and member avatars — so "the full view of the trip" always carries this, not just My Trips.*

**My Trips**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 6
  Title["My Trips"]:5
  NewBtn["+ New"]:1
  block:FilterGroup:6
    columns 3
    Search["🔍 Search"]
    Filter["▾ Filter"]
    Sort["▾ Sort"]
  end
  block:Trip1Card:6
    columns 1
    Trip1Main["🖼️ Tokyo Summer 2026 — 🟢 Live<br/>Jun 9 - Jun 16"]
    Trip1Dest["📍 Tokyo   📍 Kyoto"]
    Trip1Tags["🏷️ Guys Trip"]
  end
  Trip2["🖼️ Ski Trip 2027<br/>Feb 2 - Feb 6"]:6
  block:PendingGroup:6
    columns 1
    PendingLabel["PENDING"]
    Pending1["⏳ Bachelor Party — waiting"]
  end
  style Title fill:transparent,stroke:#888888,stroke-width:1px;
  style NewBtn fill:transparent,stroke:#888888,stroke-width:1px,padding:2px;
  style FilterGroup fill:transparent,stroke:#888888,stroke-width:1px;
  style Search fill:transparent,stroke:#888888,stroke-width:1px;
  style Filter fill:transparent,stroke:#888888,stroke-width:1px;
  style Sort fill:transparent,stroke:#888888,stroke-width:1px;
  style Trip1Card fill:transparent,stroke:#888888,stroke-width:1px;
  style Trip1Main fill:transparent,stroke:#888888,stroke-width:1px;
  style Trip1Dest fill:transparent,stroke:#888888,stroke-width:1px;
  style Trip1Tags fill:transparent,stroke:#888888,stroke-width:1px;
  style Trip2 fill:transparent,stroke:#888888,stroke-width:1px;
  style PendingGroup fill:transparent,stroke:#888888,stroke-width:1px;
  style PendingLabel fill:transparent,stroke:#888888,stroke-width:1px;
  style Pending1 fill:transparent,stroke:#888888,stroke-width:1px;
```
*One 6-column grid for the whole screen now — `Title`/`NewBtn` are a 5:1 width split, not equal boxes. Search/Filter/Sort are nested inside one Filters container, three-across, per your description. I added a `padding` hint to try shrinking `NewBtn`'s height, but that's not a documented, reliable block-beta property — width (the span) is still the lever that's actually guaranteed to work.*

**Sort**: alphabetical, start date, or end date — each ascending or descending.
**Filter**: status (live / pending / past), and destination. Filtering by destination implies `destinationLabel` needs to become an array of freeform strings (`destinationLabels: string[]`) rather than one label — e.g. a trip tagged both "Arizona" and "Grand Canyon" should surface under either filter term. Flagged for the TDD reconciliation pass.

**Destinations vs. tags — kept deliberately separate, not one combined row**: destination badges (Tokyo, Kyoto) describe *where*; tags (Guys Trip, Couples Vacation) describe *what kind of trip*. New `TripSpace.tags: string[]` field, freeform, same treatment as `destinationLabels` — flagged for the TDD reconciliation pass.

**Start a trip** (inside `easier-planning`: a `QuestionFlow` in a `FormSheet`, drawer on phones, five steps with a thin progress line: "Where to?" (city, skip "Not sure yet"), "When are you thinking?" (a range calendar with "Tap the first and last day" until both are picked, then "Sat, Dec 12 to Tue, Dec 15 · 4 days", and the "These dates might change" switch; not skippable), "What should we call it?" (filled from the city, skip keeps the suggestion), "Who's coming?" (add by email, removable rows, "Nothing is emailed"; skip "Just me for now") and "Got a shared album?" (skip "Not yet")). Back steps through the questions, every answered one folds into a row, and after the last the rows stay with "Start the trip" as the footer; the trip opens on Overview. A trip with the switch on reads "… · dates not final" on its card and header until an Admin turns it off in the dates sheet (or, on a trip whose dates are fixed, taps "These are the dates" in the trip menu).

**Create Trip** (modal, with the gate closed). When the admin's `create-trips` switch is off for someone, My Trips shows the button locked (lock icon, dashed outline); tapping it opens a small "Creating trips is turned off" dialog that says why, that joining and planning still work, and who to ask; a trip-less person sees "Join with code" instead of "Create your first trip", and a refused create (a stale page) says so in the modal and keeps what was typed.
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 2
  F1["Title"]:2
  F2["Start date (estimate)"]:1
  F3["End date (estimate)"]:1
  Cancel["Cancel"]:1
  Create["Create"]:1
  style F1 fill:transparent,stroke:#888888,stroke-width:1px;
  style F2 fill:transparent,stroke:#888888,stroke-width:1px;
  style F3 fill:transparent,stroke:#888888,stroke-width:1px;
  style Cancel fill:transparent,stroke:#888888,stroke-width:1px;
  style Create fill:transparent,stroke:#888888,stroke-width:1px;
```
*Dates are back on the create form — every day-based feature needs a `startDate` to build on, so deferring them like destination/currency would leave Timeline with nothing to work from. Labeled as estimates, changeable anytime; destination, tags, currency, and cover image stay deferred to later.*

**Overview — pre-trip**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 1
  Ideas["💡 Ideas for the trip<br/>🍣 Sushi Dai ▲12 · 🥾 Rattlesnake Ledge ▲7<br/>+ Add an idea · See all ›"]
  Checklist["▓▓▓▓▓░░░ Checklist progress"]
  Album["🔗 Shared album link"]
  style Ideas fill:transparent,stroke:#888888,stroke-width:1px;
  style Checklist fill:transparent,stroke:#888888,stroke-width:1px;
  style Album fill:transparent,stroke:#888888,stroke-width:1px;
```
*A prominent card with an Activities / Restaurants toggle (Activities first), the top three undecided ideas of that type with inline voting, and an add button; tapping an idea opens its details (a drawer with a big centered vote on phones, a popover on wider screens) — pre-trip is when ideas matter, so Overview asks people to act on them right here. Once the trip starts the card becomes a quiet "Ideas" row (phones) and the Ideas tab (desktop); anyone on the trip can still add ideas there, and voting stays open.*

**Overview — live**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 2
  Pills["Members · Checklist · Stays · Rentals"]:2
  CheckIn["CHECKING IN TODAY<br/>🛏️ Hotel · 3 PM"]:2
  Agenda["TODAY<br/>✓ Breakfast · 8 AM<br/>🍜 Dinner · 6 PM"]:2
  IdeasCollapsed["💡 Ideas (3 new) ▸"]:2
  Pill(["● NOW · 12m left — Dinner  ›  [Up next]"]):2
  style Pills fill:transparent,stroke:#888888,stroke-width:1px;
  style CheckIn fill:transparent,stroke:#888888,stroke-width:1px;
  style Agenda fill:transparent,stroke:#888888,stroke-width:1px;
  style IdeasCollapsed fill:transparent,stroke:#888888,stroke-width:1px;
  style Pill fill:transparent,stroke:#888888,stroke-width:1px;
```
*What is happening now and what comes next float as one pill over the main screens (Overview, Timeline, Expenses): it shows what is on, one button swaps to what is next, and a tap opens the details. The page keeps the static hub (today's check-ins and pickups, weather, agenda) and the entries to members, checklist, stays and rentals sit in one row at the top, with ideas below.*

**Overview — live (Easier planning).** The title's line reads "Day 3 of 4 · 64° and partly sunny". "Before you head out" leads, above Now and Next up, until the viewer's first event of the day starts: a toned block (radius 20, never raised) with a 40px backpack tile, the heading (16px below 360, 18px from it), "1 to do first" only when the block holds a to-do (never an all-clear over weather), and a help tip saying what it leaves out; up to three 56px rows whose leading mark (the to-do's `AppCheckbox` or a 28px icon tile) sits in one 40px column, so every row's text starts on the heading's edge, then "N more" on that edge opening every line in a `DetailSheet`. `--waypoint-warning-tint` with an amber edge in dark while any urgent line is open, `secondary` with only rain, cold or heat, no block with nothing. Once the first event starts it moves below Now and Next up as the `muted` block (radius 16, no tile, a 20px leading column with a bare icon), an urgent line keeping its amber ink. While it leads, Next up is a compact row; after, a card with the place's photo. A tick strikes the line, folds it after a moment and offers Undo, and the block stays while the struck line shows even when it was the last; a to-do line opens the to-do, a cold or hot line its event, a rain or storm line the day's weather opened at that hour and marked (the plan it falls in when that day has no forecast). From 20:00 with nothing left it reads "For tomorrow", up to tomorrow's noon. Rest of today lists check-ins, check-outs, pick-ups and returns among the events on a phone, each opening its sheet, and the floating Now pill hides while Overview shows Now itself.

**The trip strip (live Overview, Easier planning).** It takes the progress bar's place on the nav's surface, 56 tall: "Day 3 of 4 · Tue" (600, then `muted-foreground`) at the left and "Thu 10" with a 14px flag at the right, over a 4px track (`muted-foreground` at 25%) in one stretch per day with a 10px break at each midnight (narrower on a long trip, so the days still fit). The done part and the 16px knob are the live green (emerald 600, 400 in dark); a 4px dot per notch is `muted-foreground` until the knob passes it, then `foreground`. Notches are the viewer's events, a day with none keeping one, and become one per day when the busiest day's would sit under 12px apart. The whole strip is the hit area: a press snaps the knob to the nearest notch with a light buzz (a stronger one crossing a day) and a raised card (`popover`, radius 24, up to 350 wide) rises 8 above it: the day ("Wed, Dec 9 · Day 3"), the event's 40px mark with "1:00 PM · Hoh Rain Forest hike" and its place, "Then 6:00 PM Dinner in Port Angeles", and a 14px house with that night's stay (on its last morning, "… until 11:00 AM") beside a thermometer with "High 58°". On a day notch the card lists the day's first three events as 28px-mark rows starting on the day line's edge, then "2 more on Wed", which opens that day on the Timeline, or "Mon, Dec 7 · nothing for you yet"; then the stay line. The card is one button that opens the event (each row is its own on a day notch); after letting go it stays 4 seconds and fades (200ms) as the knob glides back to now. It is a slider: arrows step a notch, Page Up and Down a day, Home and End the ends, Enter opens the shown event (a day notch's first), Escape returns to now, and the value text is the day, the time and the event's name. Other tabs, the Timeline and a finished trip keep the plain progress bar.

**Timeline**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 4
  DayAll["All"]:1
  Day1["Day 1"]:1
  Day2["Day 2"]:1
  Day3["Day 3 ···"]:1
  StayBanner["🏨 Staying at: Shibuya Sky Hotel"]:4
  Add["+ Add Event"]:4
  Transit0["🚗 10 min drive (auto)"]:4
  E1["🛫 Flight to Tokyo · 8:00 AM · Navigate"]:4
  Transit1["🚗 15 min drive (auto)"]:4
  E2["🍜 Lunch — Ichiran · 1:00 PM · Navigate"]:4
  style DayAll fill:transparent,stroke:#888888,stroke-width:1px;
  style Day1 fill:transparent,stroke:#888888,stroke-width:1px;
  style Day2 fill:transparent,stroke:#888888,stroke-width:1px;
  style Day3 fill:transparent,stroke:#888888,stroke-width:1px;
  style StayBanner fill:transparent,stroke:#888888,stroke-width:1px;
  style Add fill:transparent,stroke:#888888,stroke-width:1px;
  style Transit0 fill:transparent,stroke:#888888,stroke-width:1px;
  style E1 fill:transparent,stroke:#888888,stroke-width:1px;
  style Transit1 fill:transparent,stroke:#888888,stroke-width:1px;
  style E2 fill:transparent,stroke:#888888,stroke-width:1px;
```
*One central "+ Add Event" right under the day tabs, not appended after the list — since the event's own day/time field is what determines where it lands, a single always-visible button reads better than implying "this only adds to the end," without the real complexity of buttons wedged between every pair of events.*

*Update: a day's header label opens a drawer (a modal from `sm` up) with that day's plans and a primary "Add to this day", the Timeline's central Add opens on the selected day tab, and the form says what comes before and after the start time on that day, so it is always clear which day's plans a new or edited event joins. There are still no buttons between events.*

*Update (behind `easier-planning`, relative trips): a quick add field sits under the Timeline's header, "Add to the plan", with its help line "Read on your device, no AI" and one example built from this trip's first two days. Each line typed becomes a preview row (a tick, the title, chips for kind, day, when, place and who's coming, and "Save as an idea instead"). A line with no day of its own takes the line above's, and its day chip says "as above". A flight line can't be added here: it says a flight is the person's travel and offers "Add my arrival" or "Add my trip home", which opens the travel form. A line already on that day starts unticked, and a Commenter's lines are only theirs (a quiet line says so once rows show). Bare hours read 1 to 7 as afternoon or evening and 8 to 11 as evening beside dinner, drinks or night. A Google Maps link becomes its place's name where the link carries one. On a phone the Timeline shows a field-shaped row with a mic beside it; a tap on either opens a drawer titled "Add to the plan" holding the box and its rows, and the drawer closes after a save. The box grows to eight lines, then scrolls inside itself, and a long link wraps. Its mic (hidden where the browser can't listen) shows a live wave and Stop while the person talks, then the words land after what is typed, to read, fix and add; they are never added by themselves. Enter adds on a computer (Shift+Enter starts a new line); on a phone the keyboard's return starts a new line and the round send button adds. One toast with Undo reports the save.*

*Update (behind `easier-planning`): an empty day (no events; travel, stays, rentals and errands don't count) shows one quiet row where its stops would be: a dashed 40px tile, "Nothing on Sat yet", "See ways to fill it" and a chevron, lined up with the stops above it. It replaces the day's missing-meal notice and the old "No events planned yet". The row opens the "Fill Sat" sheet: "From your ideas" (up to three, "Add to Sat · Sat afternoon · 3 votes", each opening the event form on Sat; then "See all ideas", which opens Ideas; left out when no idea fits), "Pencil something in" (the pencil-in flow on Sat) and "Keep it free" (a Free day from 9 AM to 9 PM with an Undo toast; that day loses its missing-meal notice, and Undo leaves the stop if someone edited it), ending in a muted "Arrivals, stays and errands don't count toward a planned day." In All, two or more empty days in a row with no weather or logistics fold under one divider ("Thu, Jan 7 to Sat, Jan 9") into one row ("Thu to Sat: nothing yet"), opening the sheet for the first. Past days never show it; people who can't add see the title alone beside a plain calendar, with no chevron.*

*Update: an event can have a day and no clock time. One with nothing more sits in a short "Not timed yet" group at the top of its day, under a small divider, with a "By time of day" divider where the timed plans begin; one given a part of day (Morning, Afternoon, Evening) sits among the timed plans where that part falls and its card shows the word where the time would be, never a time. The day's drawer, Today's agenda and the copied itinerary say the same words. The event form opens such an event with its time blank; setting a time there replaces the part of day.*

*Update: on desktop each day header is a tinted band with a primary edge, so it holds its own between cover images. From `md` up an event card's cover sits on its left, like a stay's; below that it stays the banner on top, since a narrow card's header (time, weather, actions) needs the full width. A card carries a "💸 N expenses" badge beside its to-do badge that lists the linked expenses, an "Add a to-do" action when it has none, and "Expense needed after all" once it was marked as needing none (the toast that marks it also has Undo). Upcoming days missing a watched meal show "+ No dinner planned" to editors, which opens a dining event for that meal; the trip menu's "Meals to plan" picks the meals (lunch and dinner by default) or turns the notes off for the whole trip. Picking a meal moves an untouched start time to 8:00, 12:30 or 19:00. On desktop, letters jump between the trip's tabs (O, T, M, E, S, R, C, I), J and K move between days and ? lists them, with a switch to turn them off; the trip menu's "Keyboard shortcuts" opens the same list.*

New elements, all flagged for the TDD reconciliation pass — and note the tiering, since this whole group is **not** MVP:
- **"All" tab** alongside the day tabs — a linear, unfiltered view of the whole trip, for whenever a specific day isn't what's needed.
- **Stay banner**: a persistent, thin strip at the top of each day naming that day's stay(s) — plural because a travel day can genuinely involve checking out of one place and into another, so it needs to support stacking two banners, not just one.
- **Auto-generated transit legs** (Next Steps, not MVP): a default `DRIVE` transit event is proposed before the first event of a day and between every consecutive pair, editable or removable — even a 10-minute walk is still a real commute worth accounting for. But downtime with no actual travel is just as real (a rest block between events isn't automatically a commute), so removing the proposed leg — or converting it straight into a Free Time event instead of a transit one — needs to be just as easy as accepting it. `Transit0`/`Transit1` above render as regular events in this diagram, but in the real UI they're meant to be visually thinner than a normal event card — not something Mermaid's height model can actually show, per the earlier limitation.
- **Travel-time/effort summary — removed from this diagram.** It was noise at the top of every day without more thought behind it — dynamic emoji by dominant travel method, an expandable breakdown, total effort/walking/standing as a future toggle — all of that is real but belongs in the README's Stretch Goals as a forward-looking idea, not sketched into the screen yet.

**Checklist** — the nested block shows one `Disclosure` group expanded
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 1
  Progress["▓▓▓▓▓▓▓░░░ 62% packed"]
  FilterMine["☐ Show only my items"]
  Documents["▸ Documents (3)"]
  block:PackingGroup
    columns 1
    PackingLabel["▾ Packing (5)"]
    Item1["☑ Passport — 👤"]
    Item2["☐ Adapter — 👤👤"]
  end
  Bookings["▸ Bookings (2)"]
  Logistics["▸ Logistics (1)"]
  style Progress fill:transparent,stroke:#888888,stroke-width:1px;
  style FilterMine fill:transparent,stroke:#888888,stroke-width:1px;
  style Documents fill:transparent,stroke:#888888,stroke-width:1px;
  style PackingGroup fill:transparent,stroke:#888888,stroke-width:1px;
  style PackingLabel fill:transparent,stroke:#888888,stroke-width:1px;
  style Item1 fill:transparent,stroke:#888888,stroke-width:1px;
  style Item2 fill:transparent,stroke:#888888,stroke-width:1px;
  style Bookings fill:transparent,stroke:#888888,stroke-width:1px;
  style Logistics fill:transparent,stroke:#888888,stroke-width:1px;
```
*👤 = the item's assignees (`assignedToUids`) — one icon per person, so "Adapter" with two icons means it's assigned to two people. The side-by-side layout on the items was a leftover from testing nested-block capability, not an actual design choice — a checklist is a vertical list, so it's fixed to stack now.*

**Expenses**
- **The expense form** (a `FormSheet` drawer on phones; adding is one question at a time at a fixed height, under a thin progress line, with Back in the footer in place of Cancel from the second question on (the phone's back gesture steps back one question the same way, and only the first question asks Keep editing / Discard); a linked plan stays on screen as one "Linked to" row with Change, and the last screen, "Anything else?", is the answers as rows you can tap to change): "What's it for?" (itinerary pills under kind filters, "Something else", "Split a receipt"), "What was it?" (title and category, folded when an item filled them), "Who's it for?" (Everyone, Some of us, Just me, which keeps what was typed and says only you can see it), "How is it priced?" (two cards with an example, "One price for all of us" and "A price for each person", nothing chosen for you unless a stay or rental is linked; "Each person pays · Change" and "Exact amount · Change" (or "Roughly") sit under "How much?" only, where a number depends on them, and step back to those questions), "Do you know the amount yet?" (Yes, exactly, or Roughly), "How much?" (a money box, or From and To, with the sum worked out in rows under it: "$116 each / × 2 people · Theo, Jordan / = $232 total"), and "Paid yet?" (Not yet, I paid it, Someone else paid, which opens the members and "Each paid their own", and says in the footer that only that person can then change or delete it; a roughly-priced expense asks "What did it come to?" first). A button that is off says why in the footer, on every question. Then the rows, "Add to this expense" chips and **Add** (**Add as paid**). Editing is one form with every answer open and no payment in it; "Who it's for" is a read-only row there ("Everyone · 5" or the names) with an info tip that points to Edit split, where who shares it is changed; the header reads "Edit expense". A draft survives the phone closing the app.
- **Mark paid** (a drawer): "Who paid for Dinner?", "$300 · split among 5"; an estimate (or a closed expense) first asks "What did it come to?" with "each" or "total" beside the box and "You expected $250–$350 total" under it; then "Who paid?" pills with pictures (you first, "Each paid their own" last; on a long trip "More people" opens a fixed-height searchable drawer with a Back chip), one line saying who owes whom, the early-payment sentence when one applies (money sent to someone who didn't pay is held by them: "Sam still owes Alex $20 back"), and "Once it's marked paid by you, only you can change or delete it."
- **Closed expenses** (Expenses tab): a closed row is muted throughout and reads "Closed" (an early payment shows once, on one line under it: "Jordan paid you $40 early"), with only "Enter what it really cost", "Put it back" and Modify. Rows fold quietly in full-width rows, "2 closed · Show" in their day, "Closed · N" at the end of the list for those with no day and "N closed · Show" under Just for me, and every open fold starts with the help line "These were expected on days that have passed. Enter what they cost, or put one back if it's still coming." Above Dues a card asks the Admins and the creator "What did Cubs tickets cost?" with a filled "Enter what it really cost" and a quiet "Put it back"; two or three read "What did 2 expenses cost?" with the titles and "Go through them", which opens the folds and scrolls to the first one; from 4 the card reads like "What did 13 expenses cost?" · "$1,400 expected and 3 estimates, plus 1 of yours · not counted now" and "Go through them" opens Settle what closed (below). The count beside the All expenses total counts only what the figure holds and ends "· 2 closed". A closed personal expense opens its details with "Closed", "Its day passed without a final amount, so it isn't counted now.", a quiet "Put it back" and a filled "Enter what it really cost" that asks the amount and marks it paid; a closed shared expense's sheet is "Who paid for Cubs tickets?" with an empty amount box. Someone who can't change it sees a locked "Put it back". A put-back toasts "Put back as expected" with an Undo.
- **Settle what closed** (a page-sized overlay `Subview`, from the close-out card at 4 or more): the title, "13 from Jun 5 to Jun 14", "These days have passed. Answer what you can; anything you leave stays closed and out of the totals.", and "0 of 13 settled" over a thin progress track (the line counts only rows marked paid or saved and adds "· 3 put back" or "· 2 deleted" once any are; the track fills with everything handled). Sections, least typing first, each gone once answered: **"Who paid these 9?"** (exact amounts; payer pills for the whole section under the heading, no label of their own, nothing picked to start; you first, "Each paid their own" next, then up to three others, with a picked person shown in place, and past six members "More people" opens a drawer with a search and one row per person, ordered by who paid the most expenses on the trip; each row shows its amount with "total" or "each", and its day too unless a day divider sits above it, and a payer chip at its end reading "Pick" until set; a chip's own pick takes the soft tint and stays when the section's pick changes; the line above the button says how they split, "8 by Sam, 1 by Alex", and the button "Mark 9 paid" counts only rows with a payer, locked with "Pick who paid first" at none), **"3 were estimates. What did each cost, and who paid?"** (an amount box with the range as its hint and "each" or "total" inside it, the payer chip beside it; "Save 2" counts rows with both; the line above the button says how the ready ones split and what is held back, "8 by Sam · 1 needs who paid · 2 need an amount", and a row with an amount but no payer reads "Who paid?" in a warning tone) and **"Just yours · 1"** ("Only you can see these.", an amount box each, no payer). A section past 8 rows folds to its verdict ("55 with an exact amount · $8,000", replacing the line under its title) with "Show the 55", a search and day dividers inside. The first standing section's button is the screen's one filled button. Press and hold a row, or a section's "Select", for Put back and Delete in a pinned bar (Delete confirms naming up to three, then Undo before anything is written). A toast says what was saved and what was skipped because someone else changed it. "Leave the rest closed" at the bottom closes the screen and keeps the card away on this device until something new closes; once nothing is left the screen names what happened, "Done: 8 marked paid, 3 put back, 2 deleted" (zero parts left out), and closes itself. An expense with an early payment not yet returned is never in a section and keeps its own Mark paid sheet.
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 5
  DayAll["All"]:1
  Day1["Day 1"]:1
  Day2["Day 2"]:1
  Day3["Day 3 ···"]:1
  DayOther["Other"]:1
  block:Totals:5
    columns 3
    TotalPaid["Paid so far: $180"]
    TotalExpected["Expected: $60-$90"]
    TotalAll["Total: $240-$270"]
  end
  Dues["You owe Sam: $4"]:5
  AddBtn["+ Add Expense"]:5
  Ex1["Ramen dinner — $42<br/>paid by Sam · split 3 ways"]:5
  Ex2["Taxi — $18<br/>paid by you · everyone"]:5
  Ex3["Farmer's market — $10-$30 est.<br/>upcoming"]:5
  style DayAll fill:transparent,stroke:#888888,stroke-width:1px;
  style Day1 fill:transparent,stroke:#888888,stroke-width:1px;
  style Day2 fill:transparent,stroke:#888888,stroke-width:1px;
  style Day3 fill:transparent,stroke:#888888,stroke-width:1px;
  style DayOther fill:transparent,stroke:#888888,stroke-width:1px;
  style Totals fill:transparent,stroke:#888888,stroke-width:1px;
  style TotalPaid fill:transparent,stroke:#888888,stroke-width:1px;
  style TotalExpected fill:transparent,stroke:#888888,stroke-width:1px;
  style TotalAll fill:transparent,stroke:#888888,stroke-width:1px;
  style Dues fill:transparent,stroke:#888888,stroke-width:1px;
  style AddBtn fill:transparent,stroke:#888888,stroke-width:1px;
  style Ex1 fill:transparent,stroke:#888888,stroke-width:1px;
  style Ex2 fill:transparent,stroke:#888888,stroke-width:1px;
  style Ex3 fill:transparent,stroke:#888888,stroke-width:1px;
```
Reworked from the last pass, all flagged for the TDD reconciliation pass:
- **Grouped by day now**, mirroring Timeline's day tabs (including the same "All" option) rather than one flat running list — easier to reason about "what did we spend on Day 3." An **"Other" tab** holds expenses that aren't tied to any specific day — paying for the whole hotel stay upfront, for instance. This means `TripExpense` needs a nullable `dayIndex` it currently doesn't have at all.
- **Add and Dues are now separate blocks** — cramming "you owe Sam $4" and the add button into one node was genuinely confusing, not just a layout accident.
- **Add creates an expense; Split is a distinct, later step**, not the same action. Creating one only needs title, amount (or a range) (and "Paid yet?" records who paid) and it defaults to split evenly among everyone, and "Split" is an explicit follow-up to customize that. See the reworked journey below.
- **Totals have three views (Per person, Group, Mine) as pills**; Mine shows what you paid, what is still expected for you and your total share, and a muted line for money you sent early. Each view shows three figures: paid-so-far, expected/upcoming, and their combined total — an expense can be a range instead of one fixed number ("$10-$30 est.") for cases like a farmer's market where the exact cost isn't known ahead of time, so "Total" is itself a range when any expected expense is. Under the day dividers, "Each day's total" (Paid, Expected, Total) also filters each day's rows, and a day left empty reads "Nothing paid yet this day" or "Nothing expected this day"; below `sm` a day's total sits on its own line under the day label so a range never squeezes it. In the Timeline, a day with a watched meal missing (editors only) shows one soft notice, "No lunch planned for Sat", with an "Add lunch" chip per missing meal; What's new leaves out archived events.
- **Who an expense is for needs one more distinction than just "everyone"**: Everyone (current members only, a fixed snapshot) vs. Everyone (including anyone who joins later — a live reference) are genuinely different outcomes as the trip's membership changes. The split editor offers Everyone (current members) and Pick people; the other two kinds are only read from older expenses. Whichever is chosen, the split itself is auto-suggested (even, across whoever's included) and then freely adjustable or clearable — the whole flow needs to stay simple to use even with this extra choice built in.

**Ideas**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 3
  FilterR["[Restaurant]"]:1
  FilterA["Activity"]:1
  FilterS["Stay"]:1
  Idea1["🍣 Sushi Dai ▲12 · link ↗ · Add to Itinerary"]:3
  Idea2["🍜 Ichiran ▲7 · Add to Itinerary"]:3
  style FilterR fill:transparent,stroke:#888888,stroke-width:1px;
  style FilterA fill:transparent,stroke:#888888,stroke-width:1px;
  style FilterS fill:transparent,stroke:#888888,stroke-width:1px;
  style Idea1 fill:transparent,stroke:#888888,stroke-width:1px;
  style Idea2 fill:transparent,stroke:#888888,stroke-width:1px;
```

*Dropping ideas (Easier planning): under the Ideas header, a one-line field reads "Drop an idea or a link" ("Drop a place to eat" with Restaurants open, "Drop something to do" with Activities open; short enough for 320px; only members see it). A tap opens a "Drop ideas" sheet (a drawer on phones, a centered modal from `sm`; "Read on your device, no AI: names, links, or a few lines") with a box that starts at 3 lines, grows to 8 and then scrolls (2 and 4 on screens 640px tall or less), with the longer placeholder ("Drop an idea: a name, a link, or a few lines", "Drop a place to eat: a name or a link" with Restaurants open), wraps long links, and has a mic and a Clear X once there is text. Under it, one row per idea with a small group pill (Food & drink or Activity, tap to flip it; the flipped group is what is saved), the day and part of day read ("Day 1 · Evening"), the link's host (once, and only beside a title: a link still waiting for a name shows the host as its heading), any note under it, and a tick (tap anywhere on the row); a link also shows its preview card. Exactly one link with other lines reads as "1 idea with a note" with a "Make these separate ideas" chip; no link or several links make each line its own idea. Food words (dinner, tacos, café, bar…) make it Food & drink, and "Fri" or "Sat evening" fill its suggested day and part of day. A link with no usable title asks "What's it called?" in its row and can't be added until named; a line matching an idea already there says "Already in Ideas" and starts unticked; a listing link (Airbnb, Vrbo, Booking.com, Hotels.com, Expedia) is a row with a plain "Stay idea" label (no group flip) and the site, "Stay idea · Airbnb", and is saved as a stay idea with all nights and no price; with Stays open the field reads "Drop a listing link". The footer reads "Add 3 ideas" ("Add 1 idea"); the toast reads "Added 3 ideas" or "Added Tacos Chiwas" (or "Added to Activities" when they land in a group other than the open one) with Undo; a failure stays in the drawer. Only the first 30 lines are read ("Only the first 30 lines are read. Add these, then drop the rest.") and the first 10 links get a preview; "today" and "tomorrow" don't set a day. Closing the drawer without adding keeps the text, shown on one line in the field, until it is added or cleared. The Add button in the header stays for adding by hand.*

*Ideas in groups (Easier planning): the Ideas screen has two pill tabs, "Food & drink 3" and "Activities 4" (counts, no All; a tab with none shows no count), and opens on the group of the door that was tapped, else the one last open on this device for the trip, else Food & drink. Cards run most votes first, then newest; ideas already on the plan sit under a closed "On the plan · 2" row per group, each card saying where ("On the plan · Fri 7:30 PM", "On the plan · Fri" for an untimed one). An empty group reads "No food ideas yet. Paste a link or type a name; everyone on the trip can add and vote." ("No activity ideas yet…"; "No food ideas yet." for someone who can't add), and a search box shows from 8 ideas in a group. People who can change the plan get a "Select" chip in the header and press and hold on a card; only ideas not yet on the plan can be picked, the pinned bar reads "Add 2 to the plan", and the picking ends when the tab changes. It opens "Add 2 to the plan": one row per idea with its group, its suggested part of day or "Not timed yet", and day pills under "Which day?" ("Thu 11"), set to the idea's first suggested day and left unpicked when it names none; adding with a row unpicked says "Pick a day for Hole in the Rock." in the sheet; the toast reads "Added 3 to the plan" with Undo, and names an idea that was already on the plan by then. An idea's sheet says "Add to the plan" where it said "Add to itinerary".*

*Stay ideas (Easier planning): the Ideas screen's third pill tab is "Stays 3". Its cards are a 28px bed mark, the title, "$60 a night each" (the price a night per person, the figure stays are compared on; "$180 a night" when one person goes; or "No price yet") in medium weight, "All 4 nights", "Both nights", "Fri night" or "Fri to Sun" with the listing's site ("Airbnb", or the host) under it, "Suggested by Sam" and the vote; they run most votes first, then the lowest price a night each, then newest. There is no "On the plan" fold, no Select chip and no search below 8. An empty tab reads "Drop a listing link from Airbnb, Vrbo or a hotel to compare stays here." The header's Add opens "Stay idea", a sheet of: Link ("Paste a listing link", with its preview card and Clear), Name (filled from the listing's title until typed over), "Which nights?" ("All 4 nights" or "Just some nights", then First night and Last night pills by weekday, "Fri night"), Price (an amount and a Total | A night switch, the worked line under it), four small number boxes (Sleeps, Bedrooms, Beds, Bathrooms; all optional) and a Note, with Cancel, a delete for its poster and Post (Save when changing). A stay idea's sheet shows the price as "$360 for 2 nights · **$60 a night each for 3**" (or "No price yet"), the nights, the facts line ("Sleeps 6 · 3 bedrooms · 2 baths") with "Typed by Priya" under it when one person typed them, "Visit on Airbnb" (the listing's site, or its host), Modify (opens that form) and Delete; it never offers "Add to the plan". On Stays, with Easier planning on and at least one stay idea, a row under the booked stays, a lightbulb, "Stay ideas to compare · 3" and a chevron, opens Ideas on the Stays tab. With the gate closed stay ideas show only as plain cards under All.*

*What matters to us (Easier planning): on the Stays tab, under the pills, a thin 48px row with no icon, "What matters · 6" (the count kept whole while the words truncate) over a one-line summary ("A bed each, Up to $110 a night each, Pool + 3 nice"; "Add what you'd compare stays on" when empty) and a chevron; under it, only while empty, "Add what matters to the group, and the stays line up against it.", and, when drive times can't be worked out, why ("Drive times aren't set up yet, so they read Not known.", "You've looked up a lot of drive times today. They come back tomorrow.", "Drive times are paused until Jan 1 to stay inside the free amount, so they read Not known." or "Couldn't work out drive times right now, so they read Not known."). It opens "What matters to us", a sheet (a drawer on phones): "Stays that meet every must come first, then ones with a must not known yet, then ones that miss one." (a viewer reads "You can answer Yes or No for a stay on its sheet."), a box "Add something that matters", under it "Try one" suggestion chips (Free parking, A bed each, Pool, Kitchen, Walkable, "Up to $__ a night each"; one already on the list is left out), and "Add a limit: price, beds, time to a place" (a sliders mark, left-aligned, with a chevron). Typing shows "Add as a must" and "Add as a nice-to-have" buttons, and a tap adds it. The limit view (with a "What matters" back chip) picks what to limit under a "What to limit" label (A night each, Sleeps, Bedrooms, Beds, Bathrooms, Time to a place), At most or At least, and the amount, or "To where" (a place search) and "At most, in minutes" (a stepper), then "How much does it matter?" with Must and Nice pills and "Must: stays that miss it drop to the bottom. Nice: helps break a tie." under them. Below, the list under Must and Nice, each row its words and who added it; a row opens the same view to change its tier or limit, with the same "How much does it matter?" pills and a pinned footer holding the delete beside Save, and a removal says "Removed" with Undo. At 12, "That's 12, the most a trip keeps. Remove one to add another." A viewer sees the list without the box or the doors. Stay cards then read their standing in medium weight ("Meets 2 of 3 musts · Pool not known · 1 of 4 nice", "Meets all 3 musts · 2 of 3 nice" or "Misses A bed each, Pool +1 · 1 of 3 nice"; a must with no answer, whether nobody marked it, a fact is missing or a drive time can't be read, is "not known"), breaking only between figures, then the price in its own muted line ("$58 a night each"), then "Facts from Jamie" or what is missing ("Bedrooms missing: add it to rank it fairly", "Pool not marked: add it to rank it fairly", "Bedrooms, Pool not known: add them to rank it fairly" when both a fact and a mark are missing), then the nights and site; cards that miss a must sit under a "Misses a must · 2" divider. A stay's sheet gains "Against what matters to us" with its rows under Must and Nice dividers (a group with none is left out), each row its words and Yes (a tick), No (a cross, warning colour) or Not known (a question mark) with a chevron slot so every row ends on the same edge, a limit showing its figure ("$80", "24 min"); a limit whose fact is missing (or a drive time to a place when the stay has none) reads "Not known" and opens Modify, while a drive time that can't be read yet reads "Not known" with nothing to open. A words-only row opens a small sheet titled with it, "A must" or "Nice to have" under the title and "Does this stay have it?" over Yes, No and Not known, that anyone on the trip can answer. Known limit: each stay is answered on its own sheet; there is no way yet to answer one criterion for every stay at once.*

*Compare, shortlist and booking (Easier planning): with two or more open stay ideas, the Stays tab's header carries "Select" for anyone on the trip (pressing and holding a card does the same); ticked cards fill a pinned `SelectionBar` reading "Pick 2 to 4", "3 selected" or, on a fifth tap, "Up to 4 at a time", with the primary "Compare 3" (disabled under two). It opens "Compare", an overlay `Subview`, with "3 stays" under the title and the line "Each row is something on What matters to us. Yes, No and Not known come from each stay's facts and the group's answers." ("Add what matters to the group, and the stays line up against it here." with no criteria), then "Only where they differ" (a switch, on; with everything hidden, "These stays agree on everything here."). The columns scroll sideways (two fill the width; three or four are 42% wide, so the next one peeks): each heads with the name (two lines at most), the price a night each and "$360 total", then one row per criterion ("Pool · Must") with Yes, No or Not known (or the figure, "$80", "17 min") in the sheet's tick, cross and question marks, then "The facts" (Sleeps, Bedrooms, Beds, Bathrooms; "Not given" when blank) and Votes; the row labels stay put while the cells scroll. Its footer's "We booked one…" (for anyone who can add stays) opens "Which one did you book?", a drawer of the compared stays, each opening the booking form. A stay idea's sheet leads with "We booked this one" for anyone who can add stays, and "Shortlist" / "Take off the shortlist" for Editors and Admins, which flips in place with no toast (a failure shows under the button with its debug details); a shortlisted card reads "Shortlisted · Suggested by Sam" and sits first among the stays in its rank group. "We booked this one" opens the stay form filled from the idea (name, a rental type for an Airbnb or Vrbo link, the address from its place, check-in and check-out from its nights, the link and the note) with "Add the price to Expenses" (a switch, on; "$360 as an expected cost, shared by everyone.") when the idea has a price, and the footer "Add the stay"; a failure shows inside the form and keeps it open. Saving toasts "Booked Arcadia house" / "It's in Stays.", with no Undo: removing the stay is the way back. The booked idea then leads the tab with "Booked · Both nights" and its sheet reads "Booked · in Stays"; open ideas whose nights overlap the booked stay's own nights move to a "Didn't book · 2" fold at the bottom, each sheet reading "You booked Arcadia house for these nights." with no booking or shortlist buttons. Removing the stay brings them all back, in their ranked order. "Stay ideas to compare · 3" on Stays counts only open ideas and hides at zero.*

*Ideas on Overview (Easier planning): while the trip is ideating, "Ideas waiting on you" replaces "The trip so far" (the old Ideas card is gone). Its header has a quiet "See all 10" and, for anyone who can add, the drop field. Each group with ideas has a line "Food & drink · 2 to vote on of 3" with "See all 3" (opens Ideas on that group) and up to two rows: a 40px mark tile, the title, "Sam · Day 2 · Afternoon" and the vote with its count in a 40px target (the count is on the vote, never repeated in the line); a row opens the idea's details. Voting fills the vote, the row stays for a second, then folds out over 240ms (no fold under reduced motion) and the next waiting idea slides in. A group voted on entirely is one quiet line "Food & drink · you've voted on all 3"; with nothing waiting anywhere, one row "You've voted on every idea · 10 ideas" with "See them all"; with no ideas, the drop field and "Start with a few ideas, or wait for the group's". Under the title, the "Ideas" door pill (a lightbulb) shows the count waiting on you.*

**Stays**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 1
  St1["🏨 Shibuya Sky Hotel<br/>Jun 9 - Jun 12 · Navigate"]
  St2["🏨 Kyoto Ryokan<br/>Jun 12 - Jun 16 · Navigate"]
  style St1 fill:transparent,stroke:#888888,stroke-width:1px;
  style St2 fill:transparent,stroke:#888888,stroke-width:1px;
```

**Members**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 1
  block:PendingGroup
    columns 1
    PendingLabel["PENDING (2)"]
    Req1["Jordan — 2h ago · Decline · Approve ▾"]
  end
  block:MembersGroup
    columns 1
    MembersLabel["MEMBERS"]
    M1["👤 You — ADMIN"]
    M2["👤 Sam — EDITOR ⋮"]
    M3["👤 Alex — VIEWER ⋮"]
  end
  style PendingGroup fill:transparent,stroke:#888888,stroke-width:1px;
  style PendingLabel fill:transparent,stroke:#888888,stroke-width:1px;
  style Req1 fill:transparent,stroke:#888888,stroke-width:1px;
  style MembersGroup fill:transparent,stroke:#888888,stroke-width:1px;
  style MembersLabel fill:transparent,stroke:#888888,stroke-width:1px;
  style M1 fill:transparent,stroke:#888888,stroke-width:1px;
  style M2 fill:transparent,stroke:#888888,stroke-width:1px;
  style M3 fill:transparent,stroke:#888888,stroke-width:1px;
```
*Invite link is visible/copyable by any member — every join still routes through Admin approval regardless of who shared it. (Assumption, flagging it as one.)*

**Members as a screen (Easier planning).** A `Subview` (a tab on desktop) with one meta line ("5 people · 1 asking to join · 2 invited"), then, for Admins, two 56px rows ("Add people", "Share invite link") that open sheets; "Add people" and the trip start flow's "Who's coming?" show the email field first, then a "From your trips" list of 64px rows (the whole row ticks, a checkbox, a 40px avatar, the name, the shared trips on one clamped line; most trips together first; the first 8 with "Show all N", picked rows staying in view; a search past 12), and the footer counts "Invite N" across both. Below, "Asking to join · N" cards (avatar, name, "Asked Feb 18 · joins as Editor", a "Let in" button with a 40px hit area and a chevron; "Let in" toasts "Sam joined as Editor" with Change, which opens their sheet; the card body opens a sheet with "was on Tahoe Cabin with you", the role pills Editor / Commenter / Viewer under "What can {name} do?", "Let {name} join" and a secondary Decline), "On this trip" rows (Admins first, then by name; rows the viewer can manage open a sheet with the same question over role pills and Remove from the trip, the rest have no chevron) and "Invited, not joined yet" rows (people picked from earlier trips show their name, typed ones their address; one who said Not for me reads "Said not for me" and isn't counted; Admins tap one for a sheet with Remove invitation; a declined one says when they said no and that removing it lets you add them again). Not for me on My Trips asks "Not for me?" in a plain (not red) confirm that says whoever added them will see the answer. A failed action stays in its sheet (or card) as a plain line with debug details; Add people keeps the addresses that failed. One member shows "Just you so far"; search appears from 8 people and long lists mount in lazy chunks. Closed gate: the drawer above is unchanged.

**Needs you (Easier planning).** The top of Overview, under the doors and the live strip: a "For you" heading with 64px rows (a 40px icon tile or an `AppCheckbox` in the 40px column, a title of up to two lines (the row grows past 64px for it), one muted meta line cut to one line; overdue words in the dark amber in light, a chevron where the row opens) and a "Money" heading with the same rows; titles line up with the heading's left edge. For you shows four rows, then a quiet "See all N" at the text column that opens a sheet with every row and a "See the checklist" row last; a box ticks the to-do with Undo in a toast, the words open the checklist. Packing is always one row ("Pack 4 things", the names in its meta, "· 3 ideas from the forecast"; ideas only reads "Pack for the weather"), opening a sheet with "On your list" ticks above the forecast ideas. An announcement from someone else opens a small sheet with Dismiss (your own stay in the bell only); a row opened from the See all sheet closes that sheet first; the travel row opens a sheet with Add my arrival, Not sure yet and Don't ask again. Money shows up to three "Pay Alex $312" rows ("See all N" opens Expenses), one "Owed to you · $120" row and "What did 2 expenses cost?" (two titles in its meta, then "ATV tour and 4 more"), which opens Settle what closed (an expense left there drops out of the count on this device; a Pay row with nothing open to name reads "See what’s left on Expenses"). Before the trip with nothing waiting it reads "You're all set" and "Trip starts in 12 days"; on a live trip an empty block is not drawn. Closed gate: the travel, packing and "Before the road" cards are unchanged.
**The trip so far (Easier planning, before the trip).** Under Needs you, once the trip has one event: a "The trip so far" heading. Up to 5 days, one 64px row a day: a 40px date tile, weekday over date (muted, or a dashed hairline when the day is empty), "Fri, Dec 18" and a meta naming the first two things by time ("Discovery Park hike, Powell's Books +1", "Dinner at Pike Place, nothing else yet", "Nothing yet"); a row opens that day on the Timeline. From 6 days: a summary ("10 days · 4 with things, 6 open"), a strip of day tiles (filled with things, a hairline when open; one row up to 14 days, rows of 7 after; each opens its day; a day with something to decide has a dashed edge; on the narrowest phones a tile is under 40px wide, with its hit area reaching the gaps), at most three rows for open days, soonest first, then "See all 10 days ›" (the Timeline's All). Travel, stays and rentals don't count; a trip with no events draws nothing.

**A member's first landing (Easier planning).** A member who joined in the last 14 days (never the trip's creator) meets a raised card first under the title, above For you: "Welcome, Jordan" (just "Welcome" with no name) and a "0 of 2" count, the title "Two things only you can tell us" ("One thing…" for one), and a step each with a ring mark (`PlaneLanding`, `Lightbulb`), its words and a 40px button under them at natural width (below 360px the button takes the step's full row, since "Add how I’m getting there" is wider than the words' column). The steps are how they are getting there (home, on a live trip; counts as answered once travel is added or put away), and, before the trip, dropping an idea (its line names the first two ideas, "Anything you’d love to do there" with none; done once they added or voted on any). Only the first open step's button is filled, the other outlined; a done step becomes a check with muted words and loses its button. "Not now" folds the card to a "Finish setting up · 1 of 2" row for that visit; on a later visit the same button reads "Don’t show again" and ends it for good, on every device. Finishing every step ends it too: the card reads "You’re all set · thanks" for the rest of that visit and is gone after. A failed close says so in the card, with its debug details. While the card shows an open travel step, For you does not repeat that ask.

**The shared album (Easier planning).** Album is the doors row's last door (the row scrolls sideways when it doesn't fit, the next door peeking) and opens one sheet: with no link, "Paste an album link" (Google Photos or iCloud) with a Clear control, the album's preview once its page is read (no card while it is read or when the read fails, and the link still saves), a "Make one in Google Photos" chip (only while there is no link) and Save link, which stays off until the link differs from the saved one (any member can set the first link); with one, the album's preview and Open album, and for Admins and Editors a `⋯` on the title's line holding Change link and Remove the link (which confirms). With the gate closed, the header album card, the live header's album icon and the end-of-day banner open the same sheet. For you gains one album row by the trip's own clock: Admins and Editors see "Set up a shared album" from 14 days before while there is no link; with a link, everyone sees "Add today's photos" from 6 PM on each trip day and "Add your photos" for two weeks after. Each opens the same sheet. The header album card, the live header's album icon and the end-of-day banner give way to these inside the switch. On a live trip, today's weather sits below Today's list instead of above it.

**Waiting on (Easier planning, Admins).** A third heading under Money with the same rows: "Jordan wants to join" / "3 people want to join" ("Someone wants to join" when the person has no name yet; opens Members), "Sat and Sun have nothing planned" (weekday names up to three days, dates such as "Dec 20" on a trip longer than a week, then "4 days have nothing planned"; before the trip only, and only until the trip so far shows, which counts the open days instead; opens the Timeline) and "4 people have things left" ("Jordan has things left" for one, with what is left in the meta, "Way home, 2 to-dos"; for several, first names in the meta, "Jordan, Sam and 2 more"), which opens the "Waiting on" sheet: a lead line, "Things left that are due within a week. Money owed to you is under Money.", then one row per person, soonest due first (avatar, full name so two people with one first name are told apart, "Way home, 2 to-dos", with "· Reminded today" once you have, chevron; a search above the rows from 8 people, "No one by that name" when it finds none). A row swaps the sheet's view in place (title the person's name, a "Waiting on" `BackLink`, rows "Way home" with "Not added yet" under it and each to-do with its due line) over a filled "Remind Jordan" footer with a bell; with only one person the sheet opens straight on their view, with no `BackLink`. The button never uses a native `disabled`: once reminded it reads "Reminded Jordan today" with a check, muted, with `aria-disabled` that does nothing. The same "Remind Jordan", outlined with a bell, is the footer of a Dues pair sheet where that person owes you and of a to-do's drawer you made for one other member that is due within a week or overdue (both inside `easier-planning`). While it sends, the button reads "Sending…". A sent reminder toasts "Reminded Jordan"; a repeat toasts "You already reminded Jordan today"; one that reached no phone toasts why (quiet hours on the trip, enough notifications today, or no Waypoint notifications yet) and leaves the button as it was, so it can be tried again.

## Split a receipt

From the add-expense form, an Admin or Editor can choose "Split a receipt": a row under the itinerary pills in "What's it for?", beside "Something else" (and, when the form opened from a saved item, one of the "Add to this expense" chips). It opens a full-screen subview: first a file slot ("Choose a photo of the receipt", with one line saying an AI reads it and the photo isn't kept) and, one tap away, "No photo? Add the items yourself". Then one screen with three blocks: **Who had what** (one row per item with its price and who had it; "Nobody yet" in amber until picked; each item is a two-line row with small pills under it (Everyone, then first names) that assign at once, a chevron opens Edit, "Same for all N" (units of an itemized quantity) and a red ✕ Remove with an undo; editing is a small form with Cancel and Done that closes with the row; "+ Add an item"), **Tax, tip and fees** (tax, optional service charge and discount chips, thin tip pills of No tip / On the receipt / 15% / 18% / 20% / 22% / Other…, which opens a field with a % | $ switch beside it (a tip typed either way splits the same, and switching only re-writes the other unit's text, never the tip's amount; the field takes focus only after a tap on Other…), and "Split the tip" evenly or by what they ordered) and **Who owes what** (each person's total with its parts, then the bill total). Under it, "Who paid?" (the members with their pictures and "Each paid their own", picked, never assumed, with one line saying who owes whom) and the title and a pinned footer whose Add says why it is off ("2 items have nobody yet."). Leaving after picking anything asks Keep editing / Discard.

## Reusable Components

| Component | Used in | Purpose |
|---|---|---|
| `Card` (DreamerUI) | Trips, Events, Ideas, Expenses, Stays | the one bordered-container pattern, reused everywhere — DreamerUI already provides this, not a custom build |
| RoleBadge | Members, header | Admin / Editor / Commenter / Viewer pill — built on DreamerUI's `Badge`, not from scratch |
| MapNavigationButton | Timeline, Stays, Overview | 1-tap native map deep link — built on DreamerUI's `Button` with an icon; on small screens only the Now / Up next details show it |
| LocationLink | Timeline, Stays, Overview | the location text itself as the same map deep link, so directions are one tap even without a button |
| PlaceDetailsDrawer | Timeline, Stays (small screens) | tapping an event/stay card opens its full details in a DreamerUI `Drawer` with large Navigate / Visit site / Modify actions; larger screens keep the details and buttons on the card |
| NotesField | Timeline & Stays cards, PlaceDetailsDrawer | an event's or stay's note as its own entry outside the event/stay form — muted left-bar text, with a subtle pencil button on larger cards and an "+ Add note" link in the drawer; editable by whoever can edit the event |
| ChangeBadge | Timeline, Overview | flags an edited event, expands to full history — built on DreamerUI's `Badge`/`Tooltip` |
| Avatar stack | Events, header, presence | overlapping member avatars — composed from the repo's existing central `UserAvatar.tsx`, not a new component |
| `Modal` (DreamerUI) | every `*FormModal` | consistent header / body / footer — DreamerUI's existing component, not a custom shell |
| FormSection (`Disclosure`) | Checklist, grouped forms | shared collapsible field-group wrapper, per the skill's central `src/ui/FormSection.tsx` |
| Empty state | any empty list | icon + line + one CTA — genuinely custom unless DreamerUI's catalog turns out to already cover this |
| `NavButton` (existing central `src/ui/`) | trip shell's Overview/Timeline/Checklist/etc. nav, My Trips ↔ a trip | real route changes, backed by react-router — not a generic tab component |
| `WaypointMark` (with `marks.ts`) | every kind, meal, transit, category, role, severity and badge | the app's own marks: a lucide icon in text colour inside the `easier-planning` gate, today's emoji with it closed; a `Pill` takes the same through `getPillMark`. Weather is the shared `WeatherIcon` through `WeatherEmoji`. Copy as Markdown writes words ("Dates:", "Rental:") inside the gate |
| Segmented filter (DreamerUI `Tabs`) | Ideas' type filter, My Trips' filter row | local filter state only, no route change |

## User Journeys

**Create a trip & invite**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[My Trips] --> B[+ New Trip] --> C[Create Trip modal] --> D[Overview, as Admin] --> E[Copy invite link] --> F[Share outside app]
```

**Request to join**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Open invite link] --> B{Signed in?}
    B -->|No| C[Sign in] --> D[Request to Join]
    B -->|Yes| D
    D --> E[Tap Ask to join] --> F["Waiting on a reply in My Trips"]
```
**Tell everyone.** The announcement sheet (Admins, from the trip menu) reads top to bottom: "How loud?" pills, "What's it about?" with a real example as its placeholder, "Anything else?" growing to six lines, then "An end date" as an add-field chip that opens "Take it down on" with a date and time and its own Remove, then one muted line saying where it lands ("It stays at the top of everyone's Overview until they dismiss it", adding "or it comes down" once an end date is set), then a whole-row "Send a push too" switch ("Everyone else on the trip gets a notification"), on by default. Post stays off until there is a title. An announcement with no details shows only its title in Needs you, its sheet and the bell.

**Joining shows the trip.** The link's sheet and an invitation's sheet share one card: a map mark in a soft square beside the trip's name, and for an invitation "Sam invited you". The link reads "Found your trip", "An Admin will be asked to let you in." and "Ask to join" (Cancel beside it); once asked, "**Asked** · An Admin will let you in" with "Cancel request" (secondary, no confirm, since asking again is one tap) and Done. Already a member: "You're already on this trip." with Open trip. A dead link: "Link not found" and to ask for a new one. An invitation reads "You can join without asking." and the role they join as with what it can do; Join and Not for me stay. "Waiting on a reply" rows on My Trips show an hourglass, "Asked … · an Admin will let you in" and a Cancel button. The card shows the name only: the link's preview reads nothing else of the trip.

*Will eventually need real redirect/deep-link infrastructure (land on the right screen post-sign-in, handle the app not yet being installed, etc.) — a cross-app concern for every app with an invite link, not specific to Waypoint. Noting it here rather than solving it now.*

**Admin approves**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Badge on Members] --> B[Open Pending Requests] --> C[Pick a role] --> D[Approve] --> E[Trip becomes open for requester]
```

**Idea → itinerary** (one at a time, any time)
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Overview: Ideas] --> B[Post a Restaurant idea] --> C[Others upvote] --> D[Add to Itinerary] --> L[Look the idea up in Places] --> E[Event form, pre-filled: place and address, or the idea's title if nothing is found] --> F[Pick day + time] --> G[Appears on Timeline] --> H[Offer an expense and, for an activity, the booking question, pre-filled]
```

**Plan itinerary from ideas** (batch, once the group's decided)
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Ideas screen] --> B[Pick the winning Stay first] --> C[Select as Stay]
    C --> D[Pick winning Restaurant/Activity ideas]
    D --> E[Build Itinerary from Ideas]
    E --> F[Each pre-fills a day/time from votes + suggested time block]
    F --> G[Confirm or adjust each] --> H[All appear on Timeline]
```
*Starts with the Stay deliberately — everything else about a day (which city, which events make sense) hangs off where the group is actually staying. This needs a corresponding bulk-conversion action in the eventual TDD pass; not designing that now.*

**Navigate to an event**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Tap Navigate or the location on an event/stay] --> B{Has lat/long?}
    B -->|Yes| C[Deep link with coordinates]
    B -->|No| D[Deep link with address/location text]
    C --> E{Platform}
    D --> E
    E -->|iOS| F[Opens Apple Maps]
    E -->|Android/other| G[Opens Google Maps]
    F --> H[Directions pre-loaded — Waypoint goes to background]
    G --> H
```
*This exits Waypoint entirely — it's a native map deep link, not an in-app map screen. No lat/long (e.g. Free Time's general area) falls back to a text query instead of coordinates.*

**Adding an event auto-proposes the commute** (Next Steps, not MVP)
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Add an event] --> B{Is there a prior event that day?}
    B -->|Yes| C[Propose a DRIVE transit leg between them]
    B -->|No, it's the day's first| D[Propose a DRIVE transit leg beforehand]
    C --> E{User's call}
    D --> E
    E -->|Keep as transit| F[Customize type/details]
    E -->|It's actually downtime| G[Convert to a Free Time event]
    E -->|Not needed| H[Remove it]
```
*Defaults to driving since that's the most common case, but downtime between events (no real travel happening) is just as common — converting straight to Free Time needs to be as easy as accepting the default, not just delete-or-keep. The total-travel-time rollup this would have fed is a separate, Stretch-tier idea — see Timeline above.*

**Edit split**

"Who's sharing Airport parking?" with a meta line ("$18 · paid by Alex", or "not paid yet"), an "Everyone" starting point, "Evenly" / "Set amounts" icon pills (Set amounts is left out for an estimate, which has no total to place) and the members as tickable rows with their pictures. The "Everyone" starting point is left out once everyone is ticked. With set amounts each ticked row has an amount box (a name wraps to two lines on a phone, and the picture drops below 360px so it stays readable) and a running line sits under the rows ("$18 of $18" with a green check, or "$8 still to place" in warning ink) with a quiet chip: "Split the rest evenly" (fills the empty boxes) when short, "Split it evenly again" (sets every ticked box to the even share) when over. Save split stays off until the line is placed, and the footer says what to do without repeating the line: "Place the last $5.00 to save." or "Take off $24.00 to save."

**Paid early**

An expected expense row offers "I paid early" to anyone in its split: the sheet is titled with the recipient's first name, "Pay Theo early for Cubs tickets", and picks who you paid (pills; the line asking for a pick keeps its height so nothing jumps), then a big amount (capped at your share; an estimate defaults to the share of its minimum, and an estimate that could be nothing shows just the empty field, no pills) with thin pills "Your share", "Half" and "Other…" (the field is the value), a line on who holds it ("Theo holds it until Cubs tickets is paid. If someone else pays it, they still owe it back to you."), and a footer that reads "Mark $116 sent". The Dues summary opens with a notice about your own early payments; the pair sheet adds a "paid early" block (Got it back, Remove) and "How the net adds up". When the recipient pays the expense it covers the sender's share and any excess stays owed back.

**Marking money paid back.** In a Dues pair sheet the person who owes taps an item once they have sent the money ("Mark repaid"), and the person owed taps it once it arrived ("Mark received"); either can undo it, and a marked item says who marked it. The first time, the Dues summary opens with a short "Settled up outside the app?" note (its X hides only the note) and the sheet's hint says what a tap does in full until that direction is used, then is one short line. The person who paid an expense sees one row on it, "Paid back by 3 of 12", that opens "Who's paid you back": a searchable list of everyone who owes them with a tick each, who marked it, and a History of every mark and undo, so it works the same for 2 people and for 20, on a phone and on a computer.

**Copy as Markdown.** The trip menu's "Copy trip as Markdown" (every member sees it) copies the whole itinerary; the Timeline's "Copy as Markdown" button beside View options (inside `easier-planning`, beside the date strip's options icon, on desktop) copies only the timeline. Both toast once the text is on the clipboard and ignore the view options and filters.

**Trip city and weather.** Creating a trip has an optional "Where is it based?" city search (it sets the time zone too); "Set city" / "Change city" in the trip menu edits it (inside `easier-planning`, the City row of Trip settings), and the city shows under the title on the trip card and in the header. A day's weather follows where its plans are: the trip city only fills days with no located plan, a day entirely elsewhere shows that place (the card names it), and a day spanning places shows the main place with "Also <place> ☁ 61°" chips, the place named under each weather strip tile with a "+1 more" marker and a "+1" on the compact line; an event in a different place than its day names that place on its chip. Tapping any weather card opens its details sheet (with an "Also on this day" list), whose one button ("Sounds good") just closes it.

**Trip settings** (inside `easier-planning`, Admins and Editors). The trip menu's separate edit entries become one "Trip settings", an overlay `Subview` with the line "Admins and Editors can change these for everyone." and two `SettingsGroup`s: The trip (Name, Dates and time zone when the trip's dates can move, City, Cover photo with the cover as the row's picture) and Planning (Meals to watch, Shared album). Each row says what is set now and opens a `FormSheet` (drawer on phones): Name and City save on their button; the City sheet has one line on the weather and a Time zone row ("Pacific Time ›") that opens the dates sheet, and says "Save the city first to change it" while a new city is unsaved; Cover shows a 16:9 preview, or a dashed 16:9 frame when there is none, with Upload and Remove; Meals to watch is three switches with meal icons, each saving the moment it flips and locking only itself while it writes, closed with Done; Shared album opens the album sheet. With the gate closed, the menu keeps Change title, Dates & time zone, Set city, Meals to plan and Set cover photo; the name, city and cover forms open as the same sheets.

**Before the road on Overview.** The card lists one row per category with open to-dos, soonest due first ("Pack 5 things", "Next: Reserve Salt Creek · Day 3"); a tap opens the checklist filtered to that category, where a thin pill row (All, Packing, Bookings… each with what is left) switches category. The entry pill or tab opens the whole list. Ticking is no longer on the card: it is two taps (the row, then the item).

**Checklist says who and when.** A one-line summary tops "Before the Road" and the Overview card (`getChecklistSummary`): "You have 2 things to do · first due Fri", "You have 3 things to do · 1 overdue" or "You're all set"; it counts your open items, your private ones and Anyone items (nobody picked: one tick finishes it for the group). Each row has one muted line: "You · Due Fri", "Alex R. + 1 · Overdue 2 days", "Anyone · Due tomorrow", and "Done by Alex R." once ticked (names are first name and last initial; a name with an @ reads "Trip member"). Due words come from `getDueInfo` (Due today, Due tomorrow, Due Fri within a week, Due Oct 12 beyond, Overdue N days), relative to the viewer's local today and the trip's day offsets.

**The checklist (Easier planning).** A `Subview` titled "Checklist" from the doors row; the meta reads "6 open · 1 done", or at zero "Nothing to do yet. Add what to book, bring or confirm.". Under it, a 56px outlined "Add a to-do" row with a `Plus` opens the add sheet; search from 8; then thin pills, Mine first (with the open count; picked on arrival, and left out when none of the to-dos are yours), All, then each category present. Rows are one list sorted by `compareByDue` (the same order Needs you uses): a 40px column with the box, then the words as a tertiary button with a chevron (title up to two lines, the row growing past 64px for it, 500; one muted line: who, "Only you" with a `Lock` for a private one, and the due words, amber when overdue, today or tomorrow; Mine leaves out "You" when there are due words; a linked event with no due day reads "For Dinner"). A row the viewer can't change has no chevron and its words open nothing. Ticking strikes the row through and keeps it in place for 1.5 s (`TICK_HOLD_MS`) before it folds into "Done · N" (a quiet fold at the end, closed by default, newest ticked first), with "Ticked …" and Undo in a toast; unticking in the fold puts it straight back. The add sheet ("Add to-dos") focuses the title ("What needs doing?") only with a mouse, so a phone's keyboard rises when the field is tapped, and gives it focus back after each add, Undo and "Type one instead"; its footer is Add while there is text and Done when empty, with no Cancel; it starts in the category the screen is showing (Documents from Mine or All); a one-line row kept under the field reads "Paste a list to add several at once" until the first add, then names that add and where it went, "Added Hat to Packing" (past three, the first two and "and N more"), cut to one line, with a quiet Undo button (`Undo2`) at its end, which takes back that add and then the one before, shown only when this person may delete it. A paste keeps its first 100 lines and says how many it left for the next paste. Pasting two or more lines swaps the field for "From what you pasted", one row per line, a duplicate muted with "Already on your list", "Type one instead" (a quiet button with `Keyboard`) under it, and the footer "Add 3 to-dos". Lists of 20 rows are mounted as they scroll (`LazyMount`). Closed gate: "Before the Road" is unchanged.

**Trip dates.** "Dates and time zone" (the trip menu, or Trip settings inside `easier-planning`) opens a `FormSheet` with the range calendar preset to the trip's days and the line under it ("Sun, Dec 6 to Wed, Dec 9 · 4 days"; "Tap the first and last day" until both; a second tap on one day is a one-day trip). For Admins inside `easier-planning`, a "These dates might change" switch sits under it (“Shows as ‘Dec 6 to Dec 9 · dates not final’”, following the picked days) and saves the moment it flips, without Save. When the new range moves days that have plans, "What happens to your plans?" offers two cards, "Move them with the trip" (everything slides and keeps its day number) and "Keep them on their dates" (what was on Dec 6 stays there, now before the first day), with the count of anything more than three days outside. Then the time zone pill and the footer "Save dates", off until both days are picked and something changed.

**A to-do's due day.** In a to-do's sheet, the "Complete by" chip opens "When does it need doing?" in place: thin pills "The day before the trip", "On the first day", "Before an event…" (shared to-dos on a trip with events) and "Pick a date…". Pick a date opens a month calendar under the pills, on the day already set, with today marked by a dot; a tap on any day folds it away and the pill reads that day ("Mon, Dec 28"), and tapping it again reopens the calendar. One muted line under the answers says where the day sits ("Day 1 of the trip", "7 days after the trip ends") and that it keeps that distance if the trip moves. "No due day" sits under an "or" divider and takes the field away. The pick is saved with the rest of the sheet.

**Due before an event (Easier planning).** In a shared to-do's sheet, once "Complete by" is added and the trip has events, "Before an event…" is one of its quick picks (see "A to-do's due day"): it opens a searchable pick (`AppSelect`) of the trip's events in trip order, "Pick an event" until chosen, each "ATV tour · Sat 7:45 AM", with "Due when you need to be there, or when it starts. It moves if the event does." under it; the Add or Save stays off until one is picked, and "Keep it private" drops the choice back to a day. The row's line reads "Anyone · Before ATV tour · Sat 7:45 AM" (Mine drops "You", as for any row), amber within 24 hours of the due time; a removed event reads "Event removed · Due Sat" (amber once overdue) and the to-do sorts as that day. On Overview the same words are the meta of the row that leads For you.

**To-dos on the route (Easier planning).** A stop with one of the viewer's open to-dos due before it (one they can tick: an Anyone to-do counts only for an Admin, or an Editor before the trip) shows "1 to do" with `ListChecks` in the phone card's bottom tab slot (beside "No expense yet") and at the end of the time line on desktop, in `--waypoint-warning-tint` with amber ink within 24 hours of the due time, muted otherwise; the old to-do badge is hidden under the gate, and the to-do block lives in the event's details at every width. The pill opens a `DetailSheet` "Before ATV tour": "Due by Wed 7:45 AM", one 64px row per to-do (the `AppCheckbox`, the title up to two lines, who it is for), then "Open ATV tour" as an `ActionRow`. A tick toasts "Done" with the title, or "All done for ATV tour" on the last (which closes the sheet), with Undo. Above a day's stops, a 44px row reads "1 to do before Wed’s events" ("today’s" on the current day) with "First by Wed 7:45 AM" or "1 was due by …" under it, quiet or a warning-tinted 48px row within 24 hours; it opens the same rows grouped under a `SectionDivider` per event. The day's pill in the date strip and its weather tile carry a 6px dot after the date, amber within 24 hours, with ", to-do due soon" in its name (", to-do due" when it is further off); the bottom nav's Overview icon carries a count of what is overdue ("Overview, 2 overdue"). An event's details open with a muted block, "To do first · 1" with the due chip in amber when urgent, the rows (others' to-dos muted, done ones under "Show done · N") and an "Add a to-do" chip, ahead of the time and place, when one of the viewer's open to-dos is due before it; with only done to-dos it is one row "To-dos · all 2 done" that unfolds them, and with none an "Add a to-do" row ("Something to do or bring before ATV tour") for anyone who may add one. Closed gate: the card keeps its to-do badge and nothing else changes.

**An event's mark (Easier planning).** Every route card leads with a 40px square mark (radius 12) left of its lines, and the card's wide cover photo is gone: the photo, cropped to fill, is the mark unless its "Show the photo on the route" is off; else the chosen emoji (22px, centred on the neutral tile); else the default line icon; a pencilled-in spot keeps its dashed tile. While selecting, the check draws over the mark's top corner. In the phone details the mark leads the title line, a button for anyone who may change the event ("Choose a mark for Camelback hike"); when the details open on the event's photo, the title line shows the mark only for a chosen emoji, and an editor reaches the sheet from a "Choose a mark" row (`SmilePlus`) instead. On desktop the card's mark is that button. "Choose a mark" is a `FormSheet` (a drawer on phones and short landscape screens, a modal from `sm`). With a photo, it leads with that photo's tile and an `AppToggle` "Show the photo on the route" ("Your mark shows when it’s off"), which saves at once and keeps the sheet open; without one, a line "Shows on the route and the Overview". Then a 64px "Use the default" row ("Picked from the title") with the default's tile, then thin pills that jump to the six categories over a scrolling list: the suggested row first ("hike": 🥾 ⛰️ 🌵), then each category as a `SectionDivider` over a grid of 44px cells (one scroll area on screens under 600px tall), the chosen one ringed inside in `primary`; it opens on the chosen emoji's category, else the event's kind's. A tap on an emoji or the default saves, closes and toasts "Changed the mark" with Undo, adding "The photo still shows on the route" while the photo is the mark. Closed gate: no marks, the card keeps its cover.

**Saved labels (Easier planning).** The checklist's pills run Mine, All, the preset categories present, every saved label with its open count (the Other mark, shown even at 0 so it can be renamed or removed), then Other for to-dos whose label isn't saved. The add and edit sheets' Category pills are the presets, the saved labels, then "New label" with a `Plus`, which shows "Name the label" ("Health & safety"); a typed name that matches a saved one takes its spelling. With a label pill picked, Admins (and Editors before the trip) see a quiet "Rename or remove Gifts" with a `Pencil` under the pills; it opens a small sheet titled "Label": a Name field, the line "A new name reaches every to-do with this label, private ones included." (or "There's already a label called …"), Rename in the footer and Remove on the left: a locked "Remove" while shared to-dos carry it ("Gifts is on 2 to-dos. Move them to another label first."), else a delete icon that confirms. The server's refusal shows in the sheet with debug details. A rename keeps the renamed pill picked; a remove goes back to All.

**Other options (Easier planning).** An event's details carry an "Other options" section, after the place and the to-dos, in the details sheet at every width. With none it is one 56px row, "Add another option". With some it is rows of 64: first "Keep {event}" (its time and place, not drawn on a pencilled-in spot, which has nothing to keep), then each option (its own time only when different, "7:30 PM" or "Sat · 7:30 PM", then its note, then "added by Sam"), then "Add another option" as a small secondary pill. Rows keep the order they had when the section opened (most votes first, then oldest), so a vote never moves a row under the finger; a new option joins at the end. Each row ends in a `ThumbsUp` button with a 40px hit area and the count (blank at zero), filled when it holds your vote; one vote per person across the event and its options, tapping yours takes it back, and a failed vote toasts the reason. The Keep row does nothing else; an option row opens its sheet: the place (left out when it is the title), its own time (left out when it keeps the event's), note, the votes and voters on one line ("No votes yet"), who added it and when, a tile strip (Vote for this, Move my vote here when your vote is elsewhere, or Take back my vote, and Change this option for its author), a red "Delete this option" row for its author and whoever may change the event (confirmed, naming the option), and the footer's primary "Swap in" with one line over it ("{event} moves to the options", or "Decides this spot" on a pencilled-in spot). For a member who can't swap, Swap in is a `LockedButton` that says who can (Admins and Editors before the trip, Admins once it starts) and to vote instead. Swapping in closes the sheet and toasts "Swapped in {option}" with Undo (none on a pencilled-in spot, where nothing moved to the options); a failure stays in the sheet. The form is a `FormSheet` (drawer on phones) titled "Add an option" or "Change this option": place or name (place search, free text becomes the title; a typed venue already on the option is kept), "Add a time" (a chip that reveals start and optional end), "Add a note"; leaving after typing asks Keep editing / Discard. A pending old suggestion shows as an option. The card carries a quiet "2 other options" line under its lines (muted text, no chip), and Needs you's For you has "Other options for {event}" · "4 choices to vote on" (the options and Keep) for each upcoming event you attend where you have not voted (never a travel event), after the to-dos; it opens a sheet holding the section. Closed gate: today's "Suggest a change" under each desktop card, its rows now options (Swap in with the same Undo, Remove).

**Pack for the weather.** Before the trip starts, a tinted card sits directly above "Before the road": it says what the forecast says ("Rain is in the forecast for Oct 31 and Nov 1."), counts the things to wear or bring with their kinds (🌧️ Rain · 🧥 Cold), and has "Choose items" and a quiet "Not for me". "Not for me" shrinks it to a quiet row (🧳 "N things left to wear or bring"), which still opens the sheet and can bring the card back. The sheet lists each reason with its items; each item has Add and a ✕ ("I don't need this"), skipped items wait under "N you skipped · Show" with Bring back, items already on your checklist read "On your list", and the footer adds the rest ("Add all to my list", then "Done"). Added items are private Packing to-dos, one per thing, with a short note ("Suggested for rain"). The card disappears once everything left is on your list or skipped.

**Slim timeline rows.** A day's check-ins, check-outs, rental pick-ups and returns, and its travel legs, are one-line tappable rows (a stay or rental opens read-only details, a travel leg its details with Modify), so the cards on the timeline are the plans people actually choose between.

**Your own thing and "I'm in".** Any member but a Viewer can add an event, whatever the trip's phase: when they couldn't add one to the shared plan, the form opens as their own thing, with the everyday kinds (Activity, Dining, Errand and Free time with Easier planning on; Activity, Dining, Free time and Other with it off), no Group or To-dos chips, and "Just you. Anyone on the trip can join with “I’m in.”" where Who's coming would be. Editing it later keeps its kind and reads "People join or leave it themselves with “I’m in.”". Its author can change or delete it, and the plan's stewards still can. With Easier planning on, the kind picker is Activity, Dining, Errand, Free time and Travel, and Other shows only on an older event that has it (with the switch off the picker is unchanged and has no Errand). Picking Errand in any form (a steward's too) makes it just yours unless people were already chosen. On any event for named people, the sheet's people line shows the faces and names ("Only Jamie", "Jamie and you", "Alex, Jamie and 2 more"; a card names only a single person), and the footer has a quiet secondary "I’m in" / "I’m out" beside Navigate; with a Modify there too, Modify becomes a pencil icon so the three fit at 320px. After a tap the line keeps naming who's on it ("Alex, Taylor and you") with a soft Undo chip beside it until the sheet closes. On a computer the card's own row carries the same button, with a person icon so it never reads as Navigate; a phone card carries none, since the sheet holds a row's actions. The last person on an event gets no "I’m out" (they remove it instead). The event's author sees "Alex Rivera is in for Sunrise kayak" in What's new, dismissed like any update. Desktop shows the same button in the card's row.

**The Timeline's date strip (Easier planning).** In place of the "View by day" row, the day picker and the day tabs, one line of thin pills: "All" pinned first, a hairline, then the days ("Sat 19", "Sun 20") scrolling sideways under a soft fade at the right edge, the picked one scrolled into view; a day with a to-do due carries its 6px dot inside the pill. At the line's right end, outside the scroll, a `SlidersHorizontal` button (40px hit area; on desktop "Copy as Markdown" sits before it) opens a drawer, "Show on the Timeline", with three switches of 64: "Only what I'm in" · "Hides what you're not part of", "Hide travel, stays and rentals" · "Keeps meals, activities and outings", and "Show archived"; a quiet "Reset" appears under them once any is on, and while one is on the button carries a 6px `primary` dot. The other five view options are gone inside the gate (who's coming always shows, covers are never drawn inside the gate, weather is compact on the full timeline and full on a single day); their saved choices are kept for the closed gate. "No expense yet" is not a Timeline filter any more: the Expenses Add flow already lists what has no expense yet. Search shows from 25 events (and stays while it holds text). A desktop event card has no buttons or inline note: like a phone's, a tap opens its details, which hold Navigate, Modify, the note, to-dos, Other options, archive and the rest; only the time-drag handle stays on the card from `md`. Closed gate: the View by day row, View options with its eight switches, the search and the desktop card's buttons are unchanged.

**Pencilled in (Easier planning).** Under quick add, a "Pencil something in" row ("A time now, the place later") opens a short flow: "What are you holding time for?" with Breakfast, Lunch, Dinner, Drinks, Something to do and Groceries pills (a tap moves on) and "Or say what it is"; then the day as weekday pills (up to six and "Another day…"). A meal is added on a day tap at its usual time ("Tap the day to hold dinner at its usual time"); anything else takes Morning, Afternoon or Evening, and "Pick a time" offers a time and "Hold 7:00 PM". The toast reads "Pencilled in dinner for Fri at 7:00 PM" with Undo. The missing-meals notice gains "Pencil in dinner", and quick add's preview "Pencil it in instead". On the route a pencilled-in spot is a hollow stop with a dashed edge, a dashed round icon, its title and "Evening · To decide". Its sheet is titled with the spot ("Dinner", "Fri, Dec 18 · evening · To decide"): "Pick the place" with "Search near downtown" (or the stop before) and "From your ideas" ("Tacos Chiwas and 2 more"), then "Change the day, time or details", which opens the event form (where delete lives). Picking a place or an idea decides it in place ("Decided Dinner: Canlis", Undo). Someone who can't change it reads "The time is held. Someone planning the trip will pick the place." Old views read "Dinner (to decide)", and an Admin's Waiting on shows "2 still to decide" ("Dinner Fri, Something to do Sat"), which opens the Timeline.

**Trip History (Easier planning).** "History" sits in the trip menu after Members and opens a full screen (an overlay `Subview`) titled History, with a bookmark icon in the header for Admins ("Save this version"). Changes are listed newest first under `SectionDivider` day headings, one row each with who, what and the item ("Taylor moved Flight DL 1190 to 12:30 PM", "Alex brought back Free time downtown"), the time under it and a chevron; one person's move of several items reads as one row ("Alex moved Discovery Park hike and 2 after it 30 min later"). A row opens a sheet titled the same, with "Alex · December 7 at 1:15 PM" and "What changed" in words ("Moved from Sat, Dec 19 · 2:30 PM to Sat, Dec 19 · 3:00 PM"). A saved version, "Before the trip started" and "Morning of Day 2" are tinted marker cards in the list; one opens "How the plan looked on December 7 at 10:51 AM", the plan day by day as it stood then. "Save this version" asks for a name ("Before we booked dinners", up to 80 characters) and toasts "Version saved". Empty: "No changes yet. Edits to the plan show up here." A week loads at a time and earlier weeks load as the list scrolls; a failed load says "We couldn't load History just now." with debug details. Members of every role can read it.

**Print the plan (Easier planning).** "Print the plan" sits in the trip menu after History, for any member, and opens a full screen (an overlay `Subview`) titled "Print the plan". At the top: a `SegmentedControl` **Whole trip** / **Just mine** and a switch **"Include booking codes"** ("Confirmation numbers for flights, stays and cars. Leave off for a copy you’ll share.", off) and "Tap anything below to see its details." Under them, the pages themselves on white paper, as they will print: the trip at a glance (title, dates, who's going, "Where everyone sleeps", "Arrivals", "Departures", "Getting around", and "Printed Dec 8. Plans can change: the latest is in Waypoint" with the trip's link), a page per day ("Day 2 · Sun, Dec 20 · Seattle", "Staying at Pike Place Suites", then each stop with its time, place, address, "Arrive by", who's coming when it isn't everyone and its notes in smaller type; a pencilled-in spot reads "Dinner · Evening · not decided yet", an outing its span with its stops indented, an empty day "Nothing planned yet"), and Bookings last. A row in the preview opens that thing's details, read only. The pinned footer's one button is **Print**, which opens the browser's print (and its Save as PDF). Paper stays white in dark mode; only the pages print, each day starting a new page. Money, to-dos, emails, ideas, votes, marks and History never print, and names past six read "and 4 more". Just mine keeps the stays and the rental (they belong to the trip), and the events and arrivals the person is in, and says under the title whose plan it is ("Alex’s plan: their own events and travel, with the trip’s stays and cars"). Who's going folds past six names too. Without codes a booking's link prints as its site and page only.

**Undo from History (Easier planning).** A row's sheet ends with what can be done about it, above a pinned footer: a line when needed and one secondary button, with what it does under it in muted type when the rows above don't already say it: one item, a reach past the row, or a removal ("Dinner goes back to Sat, Dec 19 at 7:30 PM"; "Free time downtown is archived, since the trip has started"; three, then "and 2 more"). Untouched since: "Undo this change", or "Undo these 3" for a batch. Changed again since: "Taylor moved Dinner to 8:00 PM at 3:10 PM, after this." and "Undo both" ("Undo all 4"), adding "Undoing this also undoes their changes to 2 other items." when it reaches further. Some of a batch changed: "Dinner changed since, so it stays as it is." and "Undo the 2 that haven't changed". No button, an info notice only: a delete ("… was deleted, so it can't be brought back from here. Add it again from the timeline."), an item deleted since, a change already back where it was, the trip's dates ("To undo this, change the trip's dates back."), and someone who may not change the items ("Ask a trip Admin to undo it."). After an undo the sheet closes and a toast says "Undone: Dinner" (or "Undone: 3 items") with Put it back for 10 seconds; a put-back toasts "Put back" with no further way back, since History holds the rest. An undo that deletes says "Removed Dinner" with Undo instead, and the items it only changes show their change at once under the same Undo. An undo row reads "Taylor undid: Alex renamed Dinner to Dinner at Pike Place"; its sheet offers "Put it back", or says "Changed since by Sam at 3:20 PM, so this can't be put back." or "Put back by Alex at 3:14 PM.", and the row's time line adds "· Put back by Alex". A failed write keeps the sheet open with its reason ("Someone changed Dinner just now. Look again and try once more.") and debug details.

**Change time (Easier planning).** An event's details (the phone's drawer rows, the wide modal's buttons) hold "Change time" for anyone who can edit the event, when it has a clock start. It opens a sheet (drawer on phones) titled Change time, with "ATV tour · 8:00 AM to 12:30 PM" under it, the quick pills ("Starting now · 10:55 AM" first, only when offered, with the shift under the pills once picked), "Pick a new time" with the phone's time input and the shift under it ("25 min later"), and "Also shift what's after it on Sat" as a switch, off each open, with the events and amount under it ("Exploring downtown, Dinner · 25 min later"); a tap on that line lists them with ticks, all ticked, and the line folds to "2 events after it · 25 min later" while the list is open. With nothing chosen the footer reads "Choose a new time", disabled. A quick shift that would cross midnight is left out, with one line under the pills: "Shifts that cross midnight aren’t offered: move it to another day instead."; a picked time that would cross it says "Runs past midnight: move it to another day instead" and can't be saved; a follower that would pass midnight stays and is named under the list. The footer is one filled button that says what it does (the sheet closes with its ✕ or a swipe) ("Move 30 min later", "Move to 8:25 AM", "Move 4 events 25 min later"). After saving the sheet closes and a toast says "ATV tour now 8:30 AM, and 3 after it" with Undo for 10 seconds; a failure stays in the sheet with debug details.

**When a time doesn't fit (Easier planning).** Under the event form's start time, under quick add's preview line and above the Change time sheet's footer, amber lines with a `Clock` say what the time runs into, overlap first, at most three: "Overlaps ATV tour (8:00 AM to 12:30 PM)", "Only 35 min at Snooze before Desert Botanical Garden", "That’s earlier than now" (a live trip, today, a new or changed time; Starting now never says it). They never block. In the form, a quiet block under them replaces the Before and After lines: the stop before and after as muted rows (time, then title), the new time in a dashed `primary` outline on `secondary` (amber while a line shows), and "Nothing else on Thu yet" when the day is empty. Editing an event that had a time adds a faint dashed ghost row "Was 7:30 PM" with a small down arrow when the new time follows it; a move to another day splits it into "Leaving Sat" (the old neighbours and the ghost, or "Sat is free after this") and "Moving to Fri". A stop in a zone other than the trip's shows the zone's abbreviation ("12:00 PM EST"). Outside the switch the form keeps its Before and After lines and shows no warnings.

**Outings.** Outings exist only on trips planned by day (never date-and-time trips, where Group and Stack stay as they were). An outing is one Timeline row: a `Route` tile, its name, "1:00 to 5:00 PM · 3 stops" (its own time, else the first and last timed stop's), the people's avatars and a chevron. Its sheet (`DetailSheet`) has the name with a pencil to rename, one muted line under it, "Tue · 1:00 to 5:00 PM · Alex, Taylor, you" ("Everyone" when it is everyone, long lists shortened with "and N more"), then the stops numbered in order with a grip each (hold to drag, or "Change the order" for Move up and Move down under the stop's name). A stop row is its name over two lines and a muted line "1:00 PM · Ediz Hook" (the place only where it differs from the name); anyone can open a stop. Then a quiet "Add a stop" row and one card of rows: Change time, Change the order (two or more stops), More (Split into events, with an Undo; Delete outing, confirmed); an outing with no stops shows Delete outing in the card and no Split. The footer is a full-width "Navigate to {the first stop with a place}", or "Add a stop" filled while no stop has one. A stop opens its editor over the timeline with the sheet closed. Easier planning adds "Make an outing" (`Route`, "A stretch of time with a few stops") under "Pencil something in": a drawer asks "What's it called?" and "When?" (day pills, From and To, both optional: "Leave the times out if you don't know them yet.") and opens the empty sheet; quick add reads "exploring downtown 1-5" as an outing when the person may add for everyone (whole words only, never beside a tour, show, ticket or a named place; "· an outing, add its stops next", a "Make it an outing" chip that fills to "An outing" when on, and no "Save as an idea" for it); and the selection bar offers "Outing" for two or more picks on one day, asking only the name, with an Undo toast that restores each pick's group and stack. A search or filter never splits an outing: its row shows when its parent or any stop matches, with every stop counted. Someone who may not add new items (an Editor once the trip has started) never sees "Make an outing", the selection bar's outing action, quick add's outing chip, Group or Stack, and opens an old group read as an outing read-only, its stops still tappable. Inside the gate Stack leaves non-travel events, an old non-travel stack shows as separate events, an old stack opens as a list with "These show as separate events now.", and an event form shows no Group field for an outing's stops or any non-travel event. The Now pill names the outing and the stop: "Exploring Port Angeles · at Ediz Hook".

**Moving and selecting (Easier planning).** An event's drawer lists "Move to another day" right after Change time; its sheet shows one pill per trip day ("Wed · Day 3", the current day marked "here"), "The time stays the same" and "Move to Wed", and the toast reads "Moved Lunch to Wed · overlaps Sunset at Rialto Beach" with Undo. The Timeline header has a "Select" chip (`ListChecks`) beside Add, reading "Done" while selecting; pressing and holding a row does the same (a scroll cancels the hold). Selected rows show a filled `primary` check circle at their leading edge, others a muted ring; quick add steps away; the pinned `SelectionBar` reads "N selected" with Earlier, Later, Move to day (primary), Archive once the trip has started and Delete (its icon alone on a phone) before. From `md` each event has a `GripVertical` handle: dragging shows the new start beside it in 15-minute steps, release moves it with an Undo toast, and the arrow keys move it 15 minutes. "Replan the rest of today" (`Route`, "Replan today" below 360px) sits on today's day header and Overview's "Rest of today" for Admins on a live trip while anything is left; it opens a full-screen view with "From now · 4 left today", one row per remaining event with a "Change time" chip, a tap opening See details, Move to another day and Archive, then quick add and "Find something nearby" · "Your ideas first, then places near the ATV tour", whose sheet lists today's ideas and then a search near that place, adding the pick at the next free half hour.

**Restore a version (Easier planning).** For an Admin, a marker's sheet ends in a pinned footer with a primary "Restore this version" and "Travel info, the checklist and money stay as they are." under it. A tap reads "Checking what changes…", then the footer says what the restore does in one short line ("This moves 1 item back, brings back 1 archived event, archives 1 event.") with what it leaves alone in muted type after it ("1 stay or rental added since stays as it is. Today’s plan is saved first."), a warning notice only when an event it archives has a to-do or expense linked ("The link stays, on the archived event."), then an outlined Cancel beside a primary Restore; a plan that already matches shows an info notice and "Got it". After a restore the sheet closes and a toast says "Restored Before moving Day 2" with Undo for 10 seconds (and a line when reminders didn't update). History then shows "Alex restored “Before moving Day 2”" above a "Before a restore" marker named "Before restoring “Before moving Day 2”"; the row's sheet lists each item's change and offers "Undo this restore", or, once the plan changed since, says "The plan changed since, so this can’t be undone here." with "Open the plan from before", which opens that exact saved version, or "Ask a trip Admin to undo this restore." to anyone else. A refusal (too many items, the trip gone, a change since) or a failure stays in the sheet with debug details.

**A paid expense is its payer's.** Once one person has paid an expense, only they can change it, edit its split, mark it unpaid or delete it, whatever their role (a Commenter who paid included). Everyone else sees a dashed "🔒 Modify" on the row from `sm` up, which opens "Only Alex Rivera can change this" with what they can still do (mark their own share repaid); in the phone drawer the same words sit under the details as a muted line, since no dialog opens over a drawer. An expense paid by each person, or still expected, stays with Admins and Editors, and an Admin takes over one whose payer has left the trip. Linking it to an event, stay or rental stays open to Admins and Editors, since it changes nothing about the money; deleting an event offers to delete only the linked expenses the person may delete.

**Personal expenses.** Above the Dues summary, "Just for me" (with a lock icon) lists what the signed-in person is covering themselves, with its own Add (the same short run of questions as the group form, never a second form: what it's for from the whole itinerary or "Something else" or "Fill from a receipt", "Yes, exactly" or "Roughly", the amount, "Paid yet?", then the review with Trip day and Note chips; every step carries the line "Only you can see this. It stays out of everyone's list, totals and dues.") and a search from 8 rows. Nobody else sees the list or the amounts. The totals cards keep the figures everyone sees and, for the owner, add a soft `+ $X personal` chip and a `= $Y` line beneath (only where that amount is above zero), with one muted line under the view hint saying the orange amount is theirs alone. A row and the chip show a range as "$40.00–$60.00" (a long one wraps before its dash); marking an estimate paid asks "What did it come to?" in the details, with "You expected $40.00–$60.00", Back and Mark paid, and its own error line. An estimate marked paid at add time first asks "What did it come to?". A closed estimate reads "$40.00–$60.00 expected". The heading's sum is left out when nothing open is left. Tapping a row opens its details (the figure, "Expected · Sat, Mar 13" or "Paid · Sat, Mar 13", the note) with a filled "Mark paid" (a range asks "What did it come to?" first) or "Mark as unpaid" (which asks first), and a card of two rows under the figure like a shared expense's, "Change it" · "Title, amount, day or note", which opens the same form with every answer open (Cancel or Save returns to these details), and "Delete" · "Removes it for good", which confirms; the form's trash deletes it too. Adding, marking paid or unpaid and deleting each toast one line. A receipt in another currency fills no amount and says "This receipt is in EUR. Enter the amount in dollars."; a date outside the trip says "The receipt’s date (Oct 3) is outside the trip, so no day was set."; a late reading never overwrites what the person did meanwhile. A closed one's prompt is always "What did it really cost?", prefilled with the expected amount when it was exact, and its two footer buttons stack.

**Add & split an expense**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Expenses tab] --> B[+ Add] --> Q[What's this expense for?]
    Q -->|An event, stay or rental| S[Linked to summary: title, category, day]
    Q -->|Something else| T[Title and category]
    S --> W[Who's this for? Everyone / Pick people / Just me]
    T --> W
    A --> J[Just for me: Add] --> Q2[What's this expense for? Itinerary item or Something else] --> P[Private form, no Who's this for?, filled in from the pick, saved to Just for me]
    W -->|Just me| P
    W --> C[How much is it? amount with Total / Per person, then optional chips: Trip day, Group, Note]
    C --> Y[Add, or Add as paid — Everyone means current members, split evenly]
    Y --> D[Later: Mark paid, with pills for who paid]
    D --> E[Optional: tap Split] --> F[Everyone / Pick people]
    F --> G[Auto-suggested even split] --> H[Adjust per person, or clear and redo]
    D --> I[List + Dues Summary update]
    H --> I
```
*Everyone-current and Everyone-including-future-members are kept as separate choices, not folded into one "Everyone" — they produce genuinely different outcomes once someone new joins after the expense exists.*
*Add and Split are genuinely two different actions now — creating the expense is the fast path with a sensible default, and Split is there for whenever the default doesn't match reality.*

**Live trip, day-of**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Any screen → Now / Up next pill] --> B[Tap for details] --> C[Tap map nav]
    A --> D[Post travel status]
    A --> E[Admin edits event time] --> F[ChangeBadge shown to everyone]
```

**End-of-day album reminder**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Day or trip nears its end] --> B[Reminder banner appears on Overview] --> C[Tap the album link] --> D[Opens external album to add today's photos]
```
*This was already designed at the TDD level (State Machine 7 — a plain visibility check, no push notification) but hadn't been captured as its own journey until now. Inside Easier planning the banner gives way to For you's album row and the Album door.*

**Remove a member**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Members, Admin] --> B[Select member] --> C[Remove] --> D[Confirm] --> E[Access revoked, history intact]
```

## Form Field Organization

*"Grouping: none" means a single flat form — it still uses DreamerUI's `Form` component per the Design Principles above, just without a `Disclosure`/Steps wrapper around it.*

| Entity | Initial (create) | Later (edit only) | Grouping |
|---|---|---|---|
| Trip Space | title, start/end dates (framed as estimates) | city (a search; sets the time zone when creating), destination labels, tags, currency, cover image | none |
| Timeline Event | **Step 1, what & when:** `eventType`, its sub-type (transit type; meal type, defaulted from the start time), day, departs/starts time, time zone, and for dining and activities an optional "Arrival time" chip (before the start, with an optional note on why). **Step 2, details:** a section per type — flight/train/ferry carrier + route (the departing place *is* the location), a drive/walk/bike/scooter's "going to" (the location), dining/activity location first | end/arrival time, title (derived when left out), address, travel time (only without an end time), notes, cuisines, indoor/outdoor, hours, link kind, group, reminder, attendees — as add-detail chips; a flight's **Next leg** button saves it and reopens the form with the same airline, booking, travelers and group, departing from where it landed | **Steps** |
| Stay | name, address, official check-in/out | confirmation code, notes¹ | none |
| Checklist Item | title, category (incl. a custom "Other" option with its own label), who's on it (Everyone, Pick people, or Just me, which assigns it to the author and stays visible to all), and a "Keep it private" switch when adding for just me, so only its owner sees it | an activity it is a to-do for ("For {event}", linked from the activity's badge, the post-save question or the event form) | none |
| Expense | an optional event, stay or rental it is linked to, who it is for first (everyone, picked people pre-selected from the event's attendees, or just me for a private personal expense) (fills the title, day and category, and marks that item as having an expense; an item can instead be marked "No expense needed" from the link sheet, which hides its reminder until undone from its details), title, amount (or a min-max range) with a "Price is" Total / Per person pick, currency (defaulted), day (or "Other" for none); saving an event, stay or rental offers this form, already filled in, along with a checklist item | target — Everyone (current), Everyone (incl. future), Just Me, or Specific — + auto-suggested even split, adjustable; status (paid vs. expected/upcoming) | none — Split is a distinct follow-up action, not a later *field* |
| Event to-do (activity, dining) | whether anything needs booking ahead (asked after saving an activity: Yes, something / Nope, all set), then one of Book, Reserve or Buy tickets, which adds that to-do at once (with an Undo); the full checklist form stays one row below | existing checklist items linked from the event form's To-dos chip or the card's tab | none |
| Comment/Proposal | text (+ proposal fields) | — | none |
| Idea — Restaurant | title, link, cuisines, suggested time block(s)³, suggested day(s)³ | notes | none |
| Idea — Activity | title, link, settings (indoor/outdoor, multi-select), suggested time block(s)³, suggested day(s)³ | notes | none |
| Idea — Stay | title, link, nights, price | place, sleeps, bedrooms, beds, bathrooms, notes; marks against what matters | none |
| Stay Criterion | text, tier (Must or Nice) | a limit (what, at most or at least, the amount) or a place and minutes | none |
| Live Travel Status | status, note | — | none² |
| Shared Album Link | url | — | none |

¹ `plannedArrivalAt`/`plannedDepartureAt` default to the official check-in/out and are never asked on create.
² Possible exception to the forms-in-modal default — see Design Principles.
³ Time blocks are Morning/Afternoon/Evening, multi-select — an idea can genuinely fit more than one (brunch is Morning *and* Afternoon). Suggested days are specific trip days (multi-select, empty = no preference — e.g. lunch works any day), for cases like "we just arrive that evening, so it fits day 1 specifically." Both are kept as two independent lists rather than paired day+time slots, since a clean way to encapsulate the paired version didn't fall out easily. Feeds the batch "Plan itinerary from ideas" journey above: the winning idea's suggestions pre-fill a starting day/time, which the user still confirms or adjusts, not auto-commits.