# A-List Tracker — UX & Interaction Design

_All names, dates and dollar amounts in the diagrams are illustrative._

## Design Principles

| Principle                                    | Means                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| One border, not nested ones                  | a card gets a single bordered shell with a flat interior — never border-in-a-border                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Phone first                                  | one narrow column with a three-item bottom bar — Dashboard · **Calendar** · Watchlist, Calendar in the middle and the most prominent; wider screens reflow the same components, no parallel desktop layout                                                                                                                                                                                                                                                                                                                                                                                             |
| Posters are the interface                    | movie art carries the calendar, the lists and the drawers; on the calendar a poster runs edge to edge in its cell, like a photo calendar                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Dreamer UI first                             | `Calendar` (with `renderCell`), `Form`, `Modal`, `Drawer`, `Tabs`, `Badge` — custom only where the catalog has nothing: the poster split and the star rating                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Log in a tap or two                          | defaults, chips and pickers over typing; anything optional waits behind a "+ Add X" link                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Never overlay on overlay                     | tapping a day opens nothing (its movies show in a panel under the grid); tapping a movie opens a `Drawer`; whatever continues inside an open drawer — the ticket form, Change day/time/theater, Add to calendar from the watchlist — swaps that drawer's content in place with a "‹ Back" link. Only a destructive confirm may sit on top                                                                                                                                                                                                                                                              |
| Drawers for movie flows, modals for the rest | Add to calendar, Add to watchlist, Add past movies, the viewing details and the Seen prompt are all `Drawer`s at every width; only Setup is a `Modal`. Adding a movie and Membership settings are full-page subviews with their own back button; Membership settings is a short page of one-line summary rows (Monthly cost, Start date, Goals open a sheet with Save; Ticket price and Release days open a small editor that saves as you pick). This is a deliberate exception to the usual "forms are modals" default: the movie flows are a search-then-fill sequence that reads better as a sheet |
| Never offer what can't be done               | "Mark seen" appears only once the showtime has ended; "Standard price" appears only for a premium format                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Honest, kind math                            | negative net savings reads "Not yet" in a plain tone, never an alarm                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 2
  block:Bad:1
    columns 1
    BadLabel["❌ Nested borders"]
    block:BadInner:1
      columns 1
      BadContent["Content"]
    end
  end
  block:Good:1
    columns 1
    GoodLabel["✅ One shell"]
    GoodContent["Content flows freely"]
  end
  style Bad fill:transparent,stroke:#888888,stroke-width:1px;
  style BadLabel fill:transparent,stroke:#888888,stroke-width:1px;
  style BadInner fill:transparent,stroke:#888888,stroke-width:1px;
  style BadContent fill:transparent,stroke:#888888,stroke-width:1px;
  style Good fill:transparent,stroke:#888888,stroke-width:1px;
  style GoodLabel fill:transparent,stroke:#888888,stroke-width:1px;
  style GoodContent fill:transparent,stroke:#888888,stroke-width:1px;
```

_Honest caveats, and what building it showed: (1) Dreamer UI's `Calendar` hands `renderCell` only the date (a local-midnight `Date`, confirmed in its source) and offers no month-change callback, so cell contents come from a day-keyed lookup the app builds up front, not a per-cell fetch. (2) Edge-to-edge posters work through `customStyles` alone: `cellClassName` clears the cell's padding, rounding and square size and sets `aspect-[3/4]`, `monthGridClassName` sets a hairline gap, and the cell content is absolutely positioned to fill the cell. No workaround was needed. The cost of taller cells is fewer rows on screen, which is why the day panel sits right under the grid._

## Sitemap

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart TD
    A[First launch] --> B["Setup modal · 4 steps"]
    B --> C{"Add movies you've already seen?"}
    C -->|Add past movies| P["Add drawer · past-movies mode: 'Add + another' loops back to pick"]
    P -->|Add & finish| D1["Calendar, filled in: posters, counters and savings so far"]
    C -->|Skip| D2["Calendar, empty: zeros and an 'Add your first movie' nudge"]
    D1 --> D
    D2 --> D
    subgraph Bar["Bottom bar"]
        F[Dashboard]
        D["Calendar · centre, prominent"]
        E[Watchlist]
    end
    F ~~~ D ~~~ E
    D -->|tap a day| DP["Day panel · inline, no overlay"]
    DP -->|tap a movie| H[Viewing drawer]
    H --> I["Add what you paid · swaps in place"]
    H --> J["Edit · swaps in place"]
    H --> K[Remove confirm]
    D -->|+ Add| G["Add drawer · pick, then details"]
    D -->|Share| SH["Shared calendars subview · up to 10 links; + New picks the dates and an optional PIN"]
    SH -.->|a friend opens the link, no sign-in| SV["Shared calendar page · PIN gate if locked"]
    D -.->|showtime ended| L[Seen prompt drawer]
    E -->|+ Add| M["Add drawer · pick, then details"]
    E -->|tap an item| N[Watchlist drawer]
    N -->|Add to calendar · swaps in place| G
    F -->|gear| O[Membership settings page]
    style Bar fill:transparent,stroke:#888888,stroke-width:1px;
```

_Past movies and skipping differ only in what the Calendar opens to: with them it's already populated and the savings tiles already have numbers; without them it's empty and every counter starts at zero. Nothing is lost by skipping — a movie on a past date can be added any time with "+ Add" and is saved as Seen the same way. The empty Calendar's nudge offers "Add your first movie" and, for anyone who skipped, "Add past movies" to start the same loop later (an addition)._

## Screens

_The persistent shell, shown once and left out of the screens below:_

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 4
  BarDash["📊 Dashboard"]:1
  BarCal["[ 🗓️ CALENDAR ]"]:2
  BarList["🎬 Watchlist"]:1
  style BarDash fill:transparent,stroke:#888888,stroke-width:1px;
  style BarCal fill:transparent,stroke:#888888,stroke-width:3px;
  style BarList fill:transparent,stroke:#888888,stroke-width:1px;
```

_Calendar sits in the middle, wider and filled or raised so it reads as home; the app opens to it. The active tab takes the accent colour._

**Setup — Cost & start date** (modal, step 2 of 3 shown; step 1 confirms the perks, step 3 sets the goals)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 2
  Steps["Step 2 of 3 · ● ● ○"]:2
  Cost["Monthly cost before tax<br/>$25.99"]:2
  Bill["Total on your bill, with tax (optional)<br/>$27.94"]:2
  Rate["That works out to about 7.5% tax — we'll suggest it on your tickets"]:2
  Start["When did your membership start?<br/>Oct 1, 2026"]:2
  Back["Back"]:1
  Next["Next"]:1
  style Steps fill:transparent,stroke:#888888,stroke-width:1px;
  style Cost fill:transparent,stroke:#888888,stroke-width:1px;
  style Bill fill:transparent,stroke:#888888,stroke-width:1px;
  style Rate fill:transparent,stroke:#888888,stroke-width:1px;
  style Start fill:transparent,stroke:#888888,stroke-width:1px;
  style Back fill:transparent,stroke:#888888,stroke-width:1px;
  style Next fill:transparent,stroke:#888888,stroke-width:1px;
```

| Bill total                 | What you see                                                       | What gets saved                                                                                                           |
| -------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| left blank                 | no rate line; Next still enables                                   | the monthly total equals the cost before tax, and no tax rate; ticket tax chips start empty and fill in from your tickets |
| entered, at least the cost | the rate it implies updates as you type                            | the bill total as your monthly total, and the implied rate (rounded to four decimals)                                     |
| entered, below the cost    | an inline note that a bill can't be lower than the cost before tax | nothing; Next stays disabled                                                                                              |

| Start date                 | What you see                                               | What gets saved                              |
| -------------------------- | ---------------------------------------------------------- | -------------------------------------------- |
| required; today or earlier | a date field defaulting to nothing, so it has to be chosen | the day itself, which fixes your billing day |

_The start date isn't optional: it fixes your billing day, so cost so far and break-even are counted from the right month, and it's the earliest date a past movie can be given. There's no free source for local tax rates, so the app gauges yours from your own bill instead and, from then on, follows what you actually use on tickets (see Ticket). Steps: Membership (confirm perks) → Cost & start date → Goals. A stepper earns its place here because it's first-run only and each step feeds the next._

**Calendar** (home tab)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 14
  Watched["🎞️ 1<br/>Watched"]:7
  Week["📅 1/4<br/>Since Friday"]:7
  Goals["🎯 Weekly goal: not yet · Monthly goal: not yet"]:14
  Nav["‹   October 2026   ›"]:14
  Wd1["S"]:2
  Wd2["M"]:2
  Wd3["T"]:2
  Wd4["W"]:2
  Wd5["T"]:2
  Wd6["F"]:2
  Wd7["S"]:2
  D27["27"]:2
  D28["28"]:2
  D29["29"]:2
  D30["30"]:2
  D1["1"]:2
  D2["🖼️ 2"]:2
  D3["3"]:2
  D4["4"]:2
  D5["5"]:2
  D6["6"]:2
  D7["7"]:2
  D8["◤◢ 8"]:2
  D9["9"]:2
  D10["10"]:2
  DayTitle["Fri, Oct 2"]:12
  AddBtn["+ Add"]:2
  Row1["🖼️ Movie Title · 7:10 PM<br/>IMAX · ★4 · $22.50"]:14
  style Watched fill:transparent,stroke:#888888,stroke-width:1px;
  style Week fill:transparent,stroke:#888888,stroke-width:1px;
  style Goals fill:transparent,stroke:#888888,stroke-width:1px;
  style Nav fill:transparent,stroke:#888888,stroke-width:1px;
  style Wd1 fill:transparent,stroke:#888888,stroke-width:1px;
  style Wd2 fill:transparent,stroke:#888888,stroke-width:1px;
  style Wd3 fill:transparent,stroke:#888888,stroke-width:1px;
  style Wd4 fill:transparent,stroke:#888888,stroke-width:1px;
  style Wd5 fill:transparent,stroke:#888888,stroke-width:1px;
  style Wd6 fill:transparent,stroke:#888888,stroke-width:1px;
  style Wd7 fill:transparent,stroke:#888888,stroke-width:1px;
  style D27 fill:transparent,stroke:#888888,stroke-width:1px;
  style D28 fill:transparent,stroke:#888888,stroke-width:1px;
  style D29 fill:transparent,stroke:#888888,stroke-width:1px;
  style D30 fill:transparent,stroke:#888888,stroke-width:1px;
  style D1 fill:transparent,stroke:#888888,stroke-width:1px;
  style D2 fill:transparent,stroke:#888888,stroke-width:1px;
  style D3 fill:transparent,stroke:#888888,stroke-width:1px;
  style D4 fill:transparent,stroke:#888888,stroke-width:1px;
  style D5 fill:transparent,stroke:#888888,stroke-width:1px;
  style D6 fill:transparent,stroke:#888888,stroke-width:1px;
  style D7 fill:transparent,stroke:#888888,stroke-width:1px;
  style D8 fill:transparent,stroke:#888888,stroke-width:1px;
  style D9 fill:transparent,stroke:#888888,stroke-width:1px;
  style D10 fill:transparent,stroke:#888888,stroke-width:1px;
  style DayTitle fill:transparent,stroke:#888888,stroke-width:1px;
  style AddBtn fill:transparent,stroke:#888888,stroke-width:1px;
  style Row1 fill:transparent,stroke:#888888,stroke-width:1px;
```

_Month view only. In the real grid the posters fill their whole cell, with the date number small in a corner over a soft shade; a day with nothing on it is a plain cell. Selected is a ring, today an accent on its number. There is no "planned" badge: anything on a future date is planned by definition, and the counters count seen movies only. Tapping a day shows its movies in the panel under the grid (never an overlay); tapping a movie there opens its drawer. "+ Add" pre-fills the selected date._

| Viewing state            | Row in the day panel                                                 | Actions in its drawer                                                     |
| ------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Planned (future date)    | an ordinary row                                                      | Buy tickets, I already have a ticket, Change day, time or theater, Remove |
| Ended, not yet confirmed | a "Did you catch it?" chip; the Seen prompt also surfaces on its own | Mark as seen, Add what you paid, Change day, time or theater, Remove      |
| Seen                     | stars if rated                                                       | Add what you paid (or Ticket details), Change details or rating, Remove   |
| Backfilled (past date)   | created as Seen, no prompt                                           | same as Seen                                                              |

_A ticket (format, price) shows as a badge on any row._

**Poster splits** (what `renderCell` draws for a day; the poster always fills the whole cell)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 3
  block:One:1
    columns 1
    One1["A"]
  end
  block:Two:1
    columns 2
    Two1["A ◤"]
    Two2["B ◢"]
  end
  block:Four:1
    columns 2
    Fo1["A"]
    Fo2["B"]
    Fo3["C"]
    Fo4["D"]
  end
  L1["1 cover"]
  L2["2 · diagonal"]
  L4["4 · quadrants"]
  style One fill:transparent,stroke:none;
  style Two fill:transparent,stroke:none;
  style Four fill:transparent,stroke:none;
  style One1 fill:transparent,stroke:#888888,stroke-width:1px;
  style Two1 fill:transparent,stroke:#888888,stroke-width:1px;
  style Two2 fill:transparent,stroke:#888888,stroke-width:1px;
  style Fo1 fill:transparent,stroke:#888888,stroke-width:1px;
  style Fo2 fill:transparent,stroke:#888888,stroke-width:1px;
  style Fo3 fill:transparent,stroke:#888888,stroke-width:1px;
  style Fo4 fill:transparent,stroke:#888888,stroke-width:1px;
  style L1 fill:transparent,stroke:none;
  style L2 fill:transparent,stroke:none;
  style L4 fill:transparent,stroke:none;
```

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'pie1': 'transparent', 'pie2': 'transparent', 'pie3': 'transparent', 'pieStrokeColor': '#888888', 'pieStrokeWidth': '2px', 'pieOuterStrokeColor': '#888888', 'pieOuterStrokeWidth': '2px', 'pieSectionTextColor': '#333333', 'pieLegendTextColor': '#333333', 'pieTitleTextColor': '#333333'}}}%%
pie title 3 covers · cut like a pizza in thirds
    "A" : 1
    "B" : 1
    "C" : 1
```

_Three covers are cut like a pizza into thirds, three wedges meeting at the centre of the cell with one edge running straight up (A, then B, then C clockwise from the top), not three vertical strips. Two covers split corner to corner; four make quadrants. Each poster is scaled to fill the whole cell and clipped to its piece. `block-beta` is a grid and can't draw diagonals, so the two-cover picture is an approximation of the real cell. Covers go in showtime order; five or more show the first four with a "+N" corner badge (an addition — the spec stops at four)._

**Viewing drawer** (opens from tapping a movie in the day panel)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 1
  Head["🖼️ Movie Title<br/>Fri, Oct 2 · 7:10 PM"]
  Info["IMAX · ★4 · $18.50 + $1.50 fee + $1.39 tax"]
  A1["🎟️ Add what you paid (or Ticket details)"]
  A2["✅ Mark seen"]
  A3["✏️ Edit"]
  Remove["🗑️ Remove — last, in red"]
  style Head fill:transparent,stroke:#888888,stroke-width:1px;
  style Info fill:transparent,stroke:#888888,stroke-width:1px;
  style A1 fill:transparent,stroke:#888888,stroke-width:1px;
  style A2 fill:transparent,stroke:#888888,stroke-width:1px;
  style A3 fill:transparent,stroke:#888888,stroke-width:1px;
  style Remove fill:transparent,stroke:#888888,stroke-width:1px;
```

_The amounts are what a non-member would have paid; members pay no convenience fee, so the fee shown is one you skipped. Actions follow the state table above, so "Mark as seen" is absent once seen. Each row is named by its outcome with a one-line subtitle, and the ticket form and the change-details form swap this drawer's content in place (with "‹ Back to movie"), they don't open anything on top. Related actions sit in one tinted block; Remove stands apart and asks for a destructive confirm._

**Add to calendar — pick** (drawer, step 1)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 1
  Title["Movie"]
  Search["🔍 Search movies or your watchlist"]
  WLabel["ON YOUR WATCHLIST"]
  W1["🖼️ Title A · opens Oct 9 · Must See"]
  W2["🖼️ Title B · Released Sep 19 · Want to See"]
  SLabel["FROM SEARCH"]
  S1["🖼️ Title C · 2026"]
  Manual["＋ Can't find it? Add it by title"]
  style Title fill:transparent,stroke:#888888,stroke-width:1px;
  style Search fill:transparent,stroke:#888888,stroke-width:1px;
  style WLabel fill:transparent,stroke:none;
  style W1 fill:transparent,stroke:#888888,stroke-width:1px;
  style W2 fill:transparent,stroke:#888888,stroke-width:1px;
  style SLabel fill:transparent,stroke:none;
  style S1 fill:transparent,stroke:#888888,stroke-width:1px;
  style Manual fill:transparent,stroke:#888888,stroke-width:1px;
```

_An empty search shows your unseen watchlist (calendar adds), then "In theaters and coming soon": what is playing in US theaters and what opens soon, most popular first, each row saying "In theaters" or "Opens Oct 30" with an info icon beside the heading saying what is left out (films already on your watchlist, seen or not), the first 8 shown (and when everything is already on your list, one line says so), with "Show all N" (shown for watchlist adds and calendar plans, not when backfilling movies you've seen). Picking a film opens its details. For a suggested film on a watchlist add, those details are what the film is (release, runtime, rating, genres, a synopsis folded to four lines with "Read more") and "Watch trailer on YouTube", which opens in a new tab and loads nothing from YouTube until the tap; a tap on a suggestion is interest, not intent. "I want to see this" brings up "How badly do you want to see it?" and the format in place, under the same facts, and the primary becomes "Add"; Back returns to the facts. A suggested film with no synopsis, genres or trailer skips the facts view and keeps the plain form. A calendar plan from a suggestion shows the same facts above its form. A film found by typing opens on its form, since naming a film is intent, with its synopsis and trailer link above it (not when backfilling movies you've seen). Trailer picks save on the tap and have no details step, on purpose: the person is in the theater watching trailers. A film that is on the list and already seen is reachable by typing, for a rewatch. Typing searches your watchlist and the movie database together, watchlist matches first. The same picker opens Add to watchlist. Search results show a title and year only; the release date, runtime and rating arrive once a movie is picked. The movie database allows a limited number of lookups a day, shared across everyone using the app, so typing waits for a pause and repeat searches are remembered. If search is unavailable, or a movie isn't in the database, "Add it by title" asks for a title and, optionally, a release date; that movie has no poster, so its cover is a title tile._

**Add to calendar — details** (the same drawer, step 2; the content swaps in place)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 2
  Back["‹ Back to results"]:2
  Picked["🖼️ Movie Title · 2h 10m · PG-13<br/>↺ Seen once before — this will be a rewatch"]:2
  Date["Fri, Oct 2"]:1
  Time["7:10 PM"]:1
  Reveal["Already bought your ticket?"]:2
  Cancel["Cancel"]:1
  Add["Add"]:1
  style Back fill:transparent,stroke:#888888,stroke-width:1px;
  style Picked fill:transparent,stroke:#888888,stroke-width:1px;
  style Date fill:transparent,stroke:#888888,stroke-width:1px;
  style Time fill:transparent,stroke:#888888,stroke-width:1px;
  style Reveal fill:transparent,stroke:#888888,stroke-width:1px;
  style Cancel fill:transparent,stroke:#888888,stroke-width:1px;
  style Add fill:transparent,stroke:#888888,stroke-width:1px;
```

_A date in the past saves as Seen with no prompt; a future date saves as Planned. A movie not on your watchlist joins it automatically. "Already bought your ticket?" is a question in the form, answered with two pills; "Yes, I paid" reveals the Ticket fields in place, which suits backfilling and pre-bought tickets. Add past movies is this same drawer in a past-movies mode, shown next. From the watchlist drawer, "Add to calendar" skips the pick step because the movie is already chosen. The edit form is this same step, prefilled._

**Add past movies — details** (the same drawer in past-movies mode, from Setup or the empty Calendar)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 2
  Count["✓ Movie Title added · 2 so far"]:2
  Back["‹ Back to results"]:2
  Picked["🖼️ Another Title · 2h 10m · PG-13"]:2
  Date["Sat, Sep 6"]:1
  Time["4:30 PM"]:1
  Reveal["Already bought your ticket?"]:2
  Finish["Add & finish"]:1
  More["Add + another"]:1
  style Count fill:transparent,stroke:#888888,stroke-width:1px;
  style Back fill:transparent,stroke:#888888,stroke-width:1px;
  style Picked fill:transparent,stroke:#888888,stroke-width:1px;
  style Date fill:transparent,stroke:#888888,stroke-width:1px;
  style Time fill:transparent,stroke:#888888,stroke-width:1px;
  style Reveal fill:transparent,stroke:#888888,stroke-width:1px;
  style Finish fill:transparent,stroke:#888888,stroke-width:1px;
  style More fill:transparent,stroke:#888888,stroke-width:3px;
```

_Here the primary button is "Add + another": it saves, shows the "✓ added · N so far" strip (it appears after the first one), and drops back to the search with the form cleared, ready for the next movie. "Add & finish" saves and closes. Closing the drawer ends the loop and loses nothing, since each movie saves the moment it's added. The normal "+ Add" from the Calendar keeps a single Add button. A viewing can't be dated before your membership start date, so the date picker starts there._

_Revision: the Ticket form below no longer has the Itemized / All-in toggle or the tax-rate chips. It is one form: format, ticket price, the convenience fee (with past fees as one-tap chips) and the tax amount in dollars, matching what AMC shows on every ticket._

**Ticket** (swaps in place inside the viewing drawer; premium format shown, itemized)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 12
  Title["Ticket"]:12
  ModeA["[ Itemized ]"]:6
  ModeB["All-in total"]:6
  Format["Format ▾ IMAX"]:12
  Price["Ticket price (before tax)<br/>$18.50"]:6
  Std["Standard price for this showing<br/>$14.00"]:6
  FeeLabel["Convenience fee you skipped"]:12
  C0["$0"]:3
  C1["[ $1.50 ]"]:3
  C2["$2.00"]:3
  CO["Other"]:3
  TaxLabel["Tax rate"]:12
  T1["[ 7.5% ]"]:3
  T2["8.875%"]:3
  TO["Other"]:3
  TSp[" "]:3
  Total["What a non-member would pay · $21.39<br/>$18.50 + $1.50 fee + $1.39 tax"]:12
  Cancel["Cancel"]:6
  Save["Save"]:6
  style Title fill:transparent,stroke:#888888,stroke-width:1px;
  style ModeA fill:transparent,stroke:#888888,stroke-width:1px;
  style ModeB fill:transparent,stroke:#888888,stroke-width:1px;
  style Format fill:transparent,stroke:#888888,stroke-width:1px;
  style Price fill:transparent,stroke:#888888,stroke-width:1px;
  style Std fill:transparent,stroke:#888888,stroke-width:1px;
  style C0 fill:transparent,stroke:#888888,stroke-width:1px;
  style C1 fill:transparent,stroke:#888888,stroke-width:1px;
  style C2 fill:transparent,stroke:#888888,stroke-width:1px;
  style CO fill:transparent,stroke:#888888,stroke-width:1px;
  style T1 fill:transparent,stroke:#888888,stroke-width:1px;
  style T2 fill:transparent,stroke:#888888,stroke-width:1px;
  style TO fill:transparent,stroke:#888888,stroke-width:1px;
  style Total fill:transparent,stroke:#888888,stroke-width:1px;
  style Cancel fill:transparent,stroke:#888888,stroke-width:1px;
  style Save fill:transparent,stroke:#888888,stroke-width:1px;
  style FeeLabel fill:transparent,stroke:none;
  style TaxLabel fill:transparent,stroke:none;
  style TSp fill:transparent,stroke:none;
```

_Members pay no convenience fee — it's tracked so the app can count the fees your membership saves you. The fee is entered each time: chips are the fees you've entered before, plus $0, and "Other" opens a field (a fee estimate, a Stretch idea, would sit beside the chips). Tax works the same way: the chips are the rates you've used on past tickets plus the rate gauged from your membership bill, and the one you use most is preselected, so a rate you've moved to for movies replaces the membership's as the default; "Other" opens a rate field. Standard price appears only when the format isn't Standard — it's what makes premium savings countable. The format is always your pick from the fixed list; the app never tries to find out which formats a movie plays in. Editing a ticket adds a trash icon bottom-left of the footer._

**Ticket — all-in total** (the same form after switching the toggle at the top)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 12
  Title["Ticket"]:12
  ModeA["Itemized"]:6
  ModeB["[ All-in total ]"]:6
  Format["Format ▾ IMAX"]:12
  Total["Total with tax and fee<br/>$21.39"]:6
  Std["Standard price for this showing (before tax)<br/>$14.00"]:6
  FeeLabel["Convenience fee you skipped"]:12
  C0["$0"]:3
  C1["[ $1.50 ]"]:3
  C2["$2.00"]:3
  CO["Other"]:3
  TaxLabel["Tax rate"]:12
  T1["[ 7.5% ]"]:3
  T2["8.875%"]:3
  TO["Other"]:3
  TSp[" "]:3
  Split["Estimated split · $18.50 price + $1.50 fee + $1.39 tax"]:12
  Cancel["Cancel"]:6
  Save["Save"]:6
  style Title fill:transparent,stroke:#888888,stroke-width:1px;
  style ModeA fill:transparent,stroke:#888888,stroke-width:1px;
  style ModeB fill:transparent,stroke:#888888,stroke-width:1px;
  style Format fill:transparent,stroke:#888888,stroke-width:1px;
  style Total fill:transparent,stroke:#888888,stroke-width:1px;
  style Std fill:transparent,stroke:#888888,stroke-width:1px;
  style C0 fill:transparent,stroke:#888888,stroke-width:1px;
  style C1 fill:transparent,stroke:#888888,stroke-width:1px;
  style C2 fill:transparent,stroke:#888888,stroke-width:1px;
  style CO fill:transparent,stroke:#888888,stroke-width:1px;
  style T1 fill:transparent,stroke:#888888,stroke-width:1px;
  style T2 fill:transparent,stroke:#888888,stroke-width:1px;
  style TO fill:transparent,stroke:#888888,stroke-width:1px;
  style Split fill:transparent,stroke:#888888,stroke-width:1px;
  style Cancel fill:transparent,stroke:#888888,stroke-width:1px;
  style Save fill:transparent,stroke:#888888,stroke-width:1px;
  style FeeLabel fill:transparent,stroke:none;
  style TaxLabel fill:transparent,stroke:none;
  style TSp fill:transparent,stroke:none;
```

_For when all you have is the one number on a receipt or checkout screen. The total is saved exactly; the price and tax are estimated from it by taking off the fee and the chosen rate, and the split line shows what that came to. With no rate chosen the whole remainder counts as price and tax is zero. Total savings and fees avoided don't depend on the estimate; premium savings do, so a premium ticket is better entered itemized. Opening an all-in ticket to edit it reopens it in this mode._

**Seen prompt** (a drawer that surfaces by itself)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 3
  Q["🎬 Did you catch it?"]:3
  M["🖼️ Movie Title · Fri, 7:10 PM"]:3
  Stars["☆ ☆ ☆ ☆ ☆ · half stars, optional"]:3
  Later["Later"]:1
  NoGo["Didn't go"]:1
  Seen["Seen it"]:1
  style Q fill:transparent,stroke:#888888,stroke-width:1px;
  style M fill:transparent,stroke:#888888,stroke-width:1px;
  style Stars fill:transparent,stroke:#888888,stroke-width:1px;
  style Later fill:transparent,stroke:#888888,stroke-width:1px;
  style NoGo fill:transparent,stroke:#888888,stroke-width:1px;
  style Seen fill:transparent,stroke:#888888,stroke-width:1px;
```

_Surfaces by itself the next time the app is open after a planned showtime ends; several pending prompts queue one at a time, and if another drawer is open it waits until that one closes. "Later" dismisses until the next open. "Didn't go" removes the planned viewing after a destructive confirm. "Seen it" marks the movie seen on your watchlist. "Later" and "Didn't go" are additions to the spec's single prompt._

**Watchlist — Opening** (the default tab)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 12
  Title["Watchlist"]:10
  Add["+ Add"]:2
  TabOpen["[ Opening · 2 ]"]:2
  TabAll["All"]:2
  TabMust["Must See"]:2
  TabWant["Want to See"]:2
  TabTime["If I Have Time"]:2
  TabSeen["Seen"]:2
  O1["🖼️ Title X · Fri, Oct 9 · in 6 days<br/>IMAX · Must See"]:12
  O2["🖼️ Title Y · Thu, Oct 8 · in 5 days<br/>no preference · Want to See"]:12
  style Title fill:transparent,stroke:#888888,stroke-width:1px;
  style Add fill:transparent,stroke:#888888,stroke-width:1px;
  style TabOpen fill:transparent,stroke:#888888,stroke-width:3px;
  style TabAll fill:transparent,stroke:#888888,stroke-width:1px;
  style TabMust fill:transparent,stroke:#888888,stroke-width:1px;
  style TabWant fill:transparent,stroke:#888888,stroke-width:1px;
  style TabTime fill:transparent,stroke:#888888,stroke-width:1px;
  style TabSeen fill:transparent,stroke:#888888,stroke-width:1px;
  style O1 fill:transparent,stroke:#888888,stroke-width:1px;
  style O2 fill:transparent,stroke:#888888,stroke-width:1px;
```

_Five filter pills sit right under the header: Opening, Must See, Want to See, If I Have Time, Seen. None on shows every unseen movie; each pill narrows the list (priorities combine with "or", Opening and Seen with "and"). Seen movies show only under the Seen pill, so rows carry no "Seen" badge, just the "🍿 Seen Sep 28" date. A sort icon button sits to the right of the search field once the list has two movies (a drawer of large options on phones, a dropdown from `sm` up; the icon tints once something other than Default is picked). When nothing shows, a centered empty state says why in warm words (an empty list, no title match, nothing watched yet, nothing opening soon, everything seen) with a Reset button when something is changed. A "Reset" button joins the filter strip whenever the search, a filter or the sort is changed, and puts all of them back at once. Sort options: Default, Release date, Title, Date added; the last three can be flipped (Newest first / Oldest first, A to Z / Z to A) by an Order row of pills under the options in the drawer, or two more items in the dropdown, and choosing a different sort goes back to its natural direction. Default keeps the priority order, and Release date and Date added put the newest first. Opening carries a count whenever something opens in the next seven days and sorts soonest first with "in N days" on each row. On a phone the strip scrolls sideways with the full names._

**Watchlist — All**

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 12
  Title["Watchlist"]:10
  Add["+ Add"]:2
  TabOpen["Opening · 2"]:2
  TabAll["[ All ]"]:2
  TabMust["Must See"]:2
  TabWant["Want to See"]:2
  TabTime["If I Have Time"]:2
  TabSeen["Seen"]:2
  R1["🖼️ Title A · Oct 16 · Dolby Cinema<br/>Must See · 📅 Planned Oct 17"]:12
  R2["🖼️ Title B · Released Sep 19 · no preference<br/>Want to See"]:12
  R3["🖼️ Title C · Released Aug 8 · Laser<br/>If I Have Time"]:12
  style Title fill:transparent,stroke:#888888,stroke-width:1px;
  style Add fill:transparent,stroke:#888888,stroke-width:1px;
  style TabOpen fill:transparent,stroke:#888888,stroke-width:1px;
  style TabAll fill:transparent,stroke:#888888,stroke-width:3px;
  style TabMust fill:transparent,stroke:#888888,stroke-width:1px;
  style TabWant fill:transparent,stroke:#888888,stroke-width:1px;
  style TabTime fill:transparent,stroke:#888888,stroke-width:1px;
  style TabSeen fill:transparent,stroke:#888888,stroke-width:1px;
  style R1 fill:transparent,stroke:#888888,stroke-width:1px;
  style R2 fill:transparent,stroke:#888888,stroke-width:1px;
  style R3 fill:transparent,stroke:#888888,stroke-width:1px;
```

_Each row is a card with a full-height poster, release date, preferred format, a Must See / Want to See badge in the top-right corner, a tear-off date chip when a showing is planned, and, under Seen, the latest watched date with "×2" for rewatches. Tapping a row opens a drawer: Add to calendar (swaps in place), Edit (swaps in place), Remove._

**Add to watchlist — details** (drawer, step 2; step 1 is the picker shown above; a suggested film first shows its genres, synopsis and trailer and asks for the priority below only after "I want to see this")

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 3
  Back["‹ Back to results"]:3
  Picked["🖼️ Movie Title<br/>Opens Fri, Oct 9 · 2h 10m · PG-13"]:3
  P1["Must See"]:1
  P2["[ Want to See ]"]:1
  P3["If I Have Time"]:1
  Format["Preferred format ▾ No preference"]:3
  Cancel["Cancel"]:1
  Spacer[" "]:1
  Add["Add"]:1
  style Back fill:transparent,stroke:#888888,stroke-width:1px;
  style Picked fill:transparent,stroke:#888888,stroke-width:1px;
  style P1 fill:transparent,stroke:#888888,stroke-width:1px;
  style P2 fill:transparent,stroke:#888888,stroke-width:1px;
  style P3 fill:transparent,stroke:#888888,stroke-width:1px;
  style Format fill:transparent,stroke:#888888,stroke-width:1px;
  style Cancel fill:transparent,stroke:#888888,stroke-width:1px;
  style Spacer fill:transparent,stroke:none;
  style Add fill:transparent,stroke:#888888,stroke-width:1px;
```

_Shows what the movie database knows (release date, runtime, rating; for a suggested film also genres, a synopsis and the trailer). Priority defaults to Want to See; preferred format is optional and defaults to no preference. The app never tries to find out which AMC formats a movie plays in; the preferred format is always a plain pick from the fixed list (Standard and the five premium formats), or none._

**Dashboard**

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
block-beta
  columns 6
  Title["Dashboard"]:5
  Gear["⚙️"]:1
  T1["Monthly cost<br/>$27.94 · tax included<br/>1 month billed since Oct 1"]:3
  T2["Ticket savings<br/>$16.82"]:3
  T3["Net savings<br/>-$11.12"]:3
  T4["Break-even<br/>Not yet"]:3
  Prem["Premium format savings · $0.00"]:3
  Fees["Convenience fees avoided · $0.00"]:3
  NLabel["NEXT STEPS"]:6
  N1["By format · count and %"]:6
  N2["Watched over time"]:6
  N3["Ratings and spend"]:6
  N4["Premium insights"]:6
  style Title fill:transparent,stroke:#888888,stroke-width:1px;
  style Gear fill:transparent,stroke:#888888,stroke-width:1px;
  style T1 fill:transparent,stroke:#888888,stroke-width:1px;
  style T2 fill:transparent,stroke:#888888,stroke-width:1px;
  style T3 fill:transparent,stroke:#888888,stroke-width:1px;
  style T4 fill:transparent,stroke:#888888,stroke-width:1px;
  style Prem fill:transparent,stroke:#888888,stroke-width:1px;
  style Fees fill:transparent,stroke:#888888,stroke-width:1px;
  style NLabel fill:transparent,stroke:none;
  style N1 fill:transparent,stroke:#888888,stroke-width:1px;
  style N2 fill:transparent,stroke:#888888,stroke-width:1px;
  style N3 fill:transparent,stroke:#888888,stroke-width:1px;
  style N4 fill:transparent,stroke:#888888,stroke-width:1px;
```

_Ticket savings count everything a non-member would have paid — price, the convenience fee you skipped, and tax — and the fees tile shows the fee part on its own. The money tiles are the MVP dashboard; the four chart sections below them arrive in Next Steps. Movies watched and movies since Friday stay on the Calendar's counters rather than repeating here. The gear opens Membership settings — the Setup fields again, as a short page of summary rows that each open their own editor._

### Shared calendars (owner) and the shared page (visitor)

- **Entry:** a "Share" button beside "+ Add" in the Calendar header (an icon alone below 360px), shown when there is a movie on the calendar or an existing link. It opens the full-page "Shared calendars" subview.
- **List:** "N of 10 links", "+ New", and a flat row per link: date range, movie count and when it was made, "Copy link", "Preview", a trash icon, and a panel with the PIN toggle ("🔒 PIN on · Send them ••••. Turning it off and on again makes a new one.", with "Show PIN"/"Hide PIN" and "Copy PIN" under it; the PIN is hidden until shown). At 10 links "+ New" gives way to "Delete one to make another". Empty: one muted line.
- **New link:** pills (This month, Next month, This week, Next week, Pick dates; a week pill adds "Weeks run Friday to Thursday, like AMC's." under the pills; "Pick dates" opens a range calendar where you tap the first and last day, with the range tinted in between), a live line ("🎬 22 movies from October 1 – October 31", or why Create is off), "Lock it with a PIN?" pills, a note on what a friend sees, Cancel and Create link. A link is a snapshot and has no name.
- **Delete:** a destructive confirm naming the dates, PIN and time it was made, and saying everyone with the link loses access at once.
- **Visitor, no sign-in:** `/a-list/shared/<id>` shows "🎬 Movie calendar", the range and count, days with a divider each, and rows with poster, time, runtime, rating, theater and badges (format, Seen). States: loading, PIN gate (4 characters, masked until the eye button beside the box is tapped, which never submits; pasting a PIN, even inside a message, works; "That PIN didn't match" until they type again), "This calendar isn't available" (deleted or mistyped), and "We couldn't open this calendar" with Try again.

## Reusable Components

| Component                                                                                                                      | Used in                                                                                                                     | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PosterCover                                                                                                                    | cells, rows, drawers, picker                                                                                                | a poster with a tinted title-initials fallback; the repo's `FallbackImage` renders nothing on error, which would leave a hole in a full-bleed cell                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| PosterSplit                                                                                                                    | Calendar `renderCell`                                                                                                       | fills the whole cell with one to four covers (full, corner-to-corner, pizza thirds, quadrants), "+N" past four; date number in a corner over a shade; ring for selected, accent for today                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| StatTile                                                                                                                       | Dashboard, Calendar counters                                                                                                | one number and a label; the only card allowed inside a screen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| StatTile                                                                                                                       | Calendar, Dashboard                                                                                                         | one number and a label (a help icon sits beside the label, or in the tile's top-right corner on a phone so a wrapping label never strands it); a long label wraps, and a tile whose longest word (number, label or detail) doesn't fit beside the icon puts all three under it; Calendar's week and month tiles carry a goal progress bar and turn green with "🏆 Goal met" once reached ("🏆 Met" on a phone); with no goal set, a tile turns dashed and muted with a "🎯 Set a goal" button ("🎯 Set" on a phone) that opens Membership settings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| MoviePicker                                                                                                                    | Add to calendar, Add to watchlist, Add past movies                                                                          | one search over the watchlist and the movie database, watchlist first, with the rewatch note                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| AddFlow / AddSubview                                                                                                           | Calendar, Watchlist, Setup's past movies                                                                                    | the two-step pick-then-details flow for either destination, shown as a full-page subview that brings its own back button (inside the watchlist drawer for "Add to calendar"); past-movies mode makes "Add + another" the primary action and keeps a running count                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ViewingRow                                                                                                                     | day drawer                                                                                                                  | poster thumb, title, time, format badge, stars, price, state                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Release badge                                                                                                                  | calendar cell, its whole edge                                                                                               | a dashed gold outline, tinted gold when nothing is planned that day (no count, no glyph; hidden with the rest when Membership settings' "Show release days on your calendar?" is Hide them) for active, unseen watchlist movies with no planned showing, opening today or later; it never covers the date chip or a split's "+N"; the day drawer shows them in a tinted "🎬 Opening this day" card of small poster tiles: folded behind a centred "Show N movies opening this day" chip on a day with plans, shown straight away (with no empty line) when nothing is planned, and a tile tap opens the plan form for that day in place; the hover peek adds one "Opening:" line (three titles, then "+N more"); never in a shared calendar                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ViewingDrawer                                                                                                                  | day drawer (swaps in place from the day's list)                                                                             | `Drawer` at every width; grouped actions, Remove last in red; the ticket form and Change details swap in place                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| SeenPrompt                                                                                                                     | auto, after a showtime                                                                                                      | `Drawer` with stars plus Seen it / Didn't go / Later; queues one at a time                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| PreviewsNudge                                                                                                                  | above the Calendar icon in the bottom nav (so on every tab), from 10 min before a planned showing to 30 min after it starts | a small bubble: the showing and a line that follows the phase (a countdown before the start, "Trailers are rolling" for the first 20 minutes, then a gentle "caught one?" nudge), an "Add from trailers" pill and a fold-away ✕. Folded, it becomes a small 📽️ chip in the same spot that brings the bubble back. It never opens anything by itself; the button opens the add screen in "Trailer picks" mode, where a tap on a result opens `TrailerPickSheet` at once (a drawer over the add screen, owner-approved: poster, the year then the release day, and under it "Getting details…" with a small spinner until the running time and rating land in its place, genres, the synopsis folded to four lines, and "How badly do you want to see it?" with the three priority pills); on a new pick a pill saves the film with that priority, closes the drawer and clears the search (never locked, so the next title can be tapped straight away), and closing without a pill saves nothing. Above the search, picks are rows showing their priority (or a "Saving…" spinner), the latest three then "Show all N"; a tap on one opens the same drawer with its priority lit (a pill now changes it in place) and "Take it off my watchlist" (which closes it and offers Undo in a toast) |
| FormatBadge, PriorityBadge                                                                                                     | rows, drawers, Watchlist                                                                                                    | pills built on Dreamer UI `Badge`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| SuggestionNote                                                                                                                 | Ticket, welcome-back question                                                                                               | one line saying the fee and tax were filled in from past tickets at this theater, until either is changed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| TaxChoiceChips                                                                                                                 | Ticket, welcome-back question                                                                                               | AMC's tax and the usual rate's as two named pills under Tax when they disagree, with one line asking for the one on the checkout; while they show, `SuggestionNote` speaks only for the fee                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| DiscountDayNotice                                                                                                              | Showtimes, ticket, welcome-back question                                                                                    | A quiet tappable line after an info icon, "Discount day: you may pay less" (`HelpTip infoLabel`, muted text with no fill) ("Some showings may cost less" on a showtimes list where only some carry the flag), for a showing AMC marks as a discount day; it opens a `HelpTip` modal saying AMC lists the regular price, checkout may come to less (often for Stubs members) and other deals can lower it, and what to do on that screen (enter the checkout's price and tax; tap Change where the price is folded)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| FeeChips, TaxChips                                                                                                             | Ticket                                                                                                                      | past fees (and $0) or past tax rates (and the one gauged from your bill) as chips, each plus an "Other" field; the most-used rate is preselected                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ManualMovieForm                                                                                                                | MoviePicker                                                                                                                 | "Add it by title": a title and an optional release date, for when search is unavailable or a movie isn't found                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| TheaterFinder, TheaterNameForm, TheaterList (a typed row carries "Not linked to AMC" and a "Link to AMC" button), TheaterPills | Theaters subview and Setup's last step; the add and edit forms                                                              | a "Use my current location" button (the only thing that asks for a position) and a zip/city search over AMC's nearest theaters (with a "Can't find it? Add it by name" link that reveals one input); the saved list with a favorite star and a remove button; and one `Pill` per saved theater on the forms, the favorite preselected                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ShowtimePicker, BuyTicketsPanel, PurchaseReturnPrompt                                                                          | the add form and the showing drawer's "Buy tickets"; the welcome-back prompt                                                | upcoming AMC showtimes as thin pills grouped by format (premium first, Standard last; sold-out times muted at the end of their group) with time and list price, in the theater's own time zone, flagged under the heading (and, when it isn't the viewer's, what the picked time is for them), collapsed to the first six with Waypoint's "Show N more" / "Show fewer" link; a theater typed by hand gets a nudge to link it to AMC (a button that opens the add/link theater modal); "Buy tickets" only on a planned showing with no ticket that hasn't started, and the welcome-back question only until the showing ends, on its own line ("Did you get your ticket to Starlight Harbor?"); the heads-up about the fee and tax with a "Continue to AMC" button; and the drawer that asks for the fee and tax once the member is back, with the price filled in                                                                                                                                                                                                                                                                                                                                                                                                                             |
| StarRating                                                                                                                     | Seen prompt, edit viewing, rows (read-only)                                                                                 | half stars from 0.5 to 5: tap a star's left or right half, or slide a finger or the mouse across the row; hovering with a mouse previews the value in a lighter tint until it is clicked; arrow keys step by a half (and work while hovering); a visible Clear button removes the rating (tapping the current rating does nothing); custom, since Dreamer UI has none                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| HelpTip                                                                                                                        | Calendar's "Since Friday" tile, Dashboard's Premium formats tile, Membership settings' Goals, the standard-price field      | a small help icon: a hover or keyboard-focus tooltip (with its arrow) with a mouse, a modal on a phone or any touch screen, inside a drawer, modal or subview too; or a text link that opens the same explanation in a modal at every size                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| OpeningTab                                                                                                                     | Watchlist                                                                                                                   | the first and default tab; carries an accent and a count when something opens in the next seven days; its empty state links to All                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Projection button                                                                                                              | Dashboard                                                                                                                   | a trend-line icon button in the top-right corner of the net savings tile, like the gear in the header, that opens `ProjectionSubview`: a 3-month-minimum line, one captioned `PillGroup` asking "How many more movies will you watch?" (None / Everything planned / A set pace) with a one-line meaning of the chosen answer, and for a set pace a `Stepper` with an "a week / a month" unit switch and date pills, one result card in the net-savings look; nothing is saved; the result card ends in the shared `TrendLineChart` (a set pace pins the axis for the fastest pace, the line starts in the past with a Today divider, the break-even day is a small dot with an always-visible callout and arrow, a "Watch my N planned showings first" switch adds the planned showings before the pace (a hollow dot with a callout at the last planned day, a shaded section after it, a "Planned only" comparison line from there, a sentence for what the pace adds, and the same cancel date as "Everything planned"; the "Planned only" line and the shaded section are dropped when the gap is too narrow to read), and a line under the counter says what one more adds) (net savings by week and bill, a dotted "no more movies" line, a break-even guide)                           |
| BottomNav                                                                                                                      | shell                                                                                                                       | Dashboard · Calendar · Watchlist with Calendar centred and prominent; new, because Waypoint's `TripBottomNav` is trip-specific                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| SetupStepper                                                                                                                   | Setup                                                                                                                       | a local step index, not a library component; `StepThroughModal` pages through dismissable items and doesn't fit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `SectionHeader`, `ModalFooterActions`, `DeleteIconButton`                                                                      | every tab and form                                                                                                          | the phone-shell basics. Today they live in Waypoint's folder; a second app using them means moving them to central `src/components`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Chart blocks                                                                                                                   | Dashboard (Next Steps)                                                                                                      | built on `recharts` (already installed); Nine Lives' `TrendLineChart` is app-scoped and line-only, so bars and share charts are new                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Empty state                                                                                                                    | each list, and the empty Calendar                                                                                           | an icon, one muted line, and the CTA in the header                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## User Journeys

**First launch: setup and past movies**

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Open app] --> B[Confirm perks] --> C["Cost, bill total and start date"] --> D[Goals] --> T["Theaters · skippable"]
    T --> G{Add movies you've already seen?}
    G -->|Yes| H[Pick a movie and fill details] --> I{Which button?}
    I -->|"Add + another" · primary| H
    I -->|Add & finish| J[Calendar, filled in]
    G -->|Skip| K[Calendar, empty]
```

**Add to watchlist**

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Watchlist] --> B[+ Add] --> C[Search] --> D[Pick a movie] --> E[See release date, runtime, rating, and for a suggestion genres, synopsis, trailer] --> E2[I want to see this] --> F[Set priority and preferred format] --> G[Add] --> H[Appears in All and its priority tab, and in Opening if it releases within a week]
```

**Add to calendar**

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Pick a day] --> B[+ Add opens the drawer] --> C[Search or choose from watchlist] --> D{Seen before?}
    D -->|Yes| E[Rewatch note] --> F[Date and showtime]
    D -->|No| F
    F --> G{Date in the past?}
    G -->|Yes| H[Saved as Seen]
    G -->|No| I[Saved as Planned]
    H --> J{On watchlist?}
    I --> J
    J -->|No| K[Added to watchlist]
    J -->|Yes| L[Poster fills that day's cell]
    K --> L
```

**Add what you paid**

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Tap a day] --> B[Tap the movie] --> C[Add what you paid] --> D[Pick format] --> M{Itemized or all-in total?}
    M -->|Itemized| P[Ticket price] --> E{Premium format?}
    M -->|All-in total| T[Total with tax and fee] --> E
    E -->|Yes| F[Standard price for the showing] --> H
    E -->|No| H[Fee: tap a chip or enter one]
    H --> I[Tax rate: tap a chip or enter one] --> J[Save]
    J --> K[Back to the movie, savings and dashboard update]
```

**Mark seen**

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Showtime ends] --> B[App opens: Seen prompt surfaces] --> C{Your answer}
    C -->|Seen it| D[Optional stars] --> E[Watchlist shows Seen, counters update]
    C -->|Didn't go| F[Confirm remove] --> G[Viewing removed, movie stays on watchlist]
    C -->|Later| H[Dismissed until next open]
```

**Find and save theaters**

```mermaid
flowchart LR
    A["Dashboard · Your theaters, or the Calendar nudge, or Setup's last step"] --> B[Theaters subview]
    B --> C["+ Add"] --> D{How?}
    D -->|"Use my current location (asks the browser on tap)"| E[Nearest AMC theaters]
    D -->|"Zip code (5 digits)"| E
    D -->|"City or state"| P["Did you mean… (confirm the place)"] --> E
    D -->|"Part of a theater's name"| E
    D -->|"Can't find it? Add it by name"| F
    B --> L["A typed theater says so · Link to AMC"] --> E2["Pick it in AMC's list"] --> M["Its showings and star switch over; nothing is re-tagged"]
    E --> F["Add"] --> G["Saved; the first one becomes the favorite"]
    B --> H["Star = favorite (preselected on new showings) · Trash = remove, the star moves to another theater"]
```

**Buy tickets (prototype)**

```mermaid
flowchart LR
    A["Add form: pick a theater, then a showtime (upcoming days)"] --> B["Format, price and standard price prefilled"]
    C["Showing drawer · Buy tickets"] --> D["Pick a showtime"] --> E["Heads-up: the convenience fee and the tax"] --> F["Continue to AMC (new tab)"]
    F --> G["Back in the app: Did you get your tickets?"]
    G -->|"Add fee and tax"| H["Ticket saved, savings count"]
    G -->|Ask me later| I["Asked again whenever the member comes back to the tab or reopens the app; the drawer says Add the fee and tax"]
    G -->|"I changed my mind"| J["Plan cleared, asking stops"]
```

**Edit or remove a viewing**

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'clusterBkg': 'transparent', 'primaryBorderColor': '#888888', 'clusterBorder': '#888888', 'lineColor': '#888888', 'primaryTextColor': '#333333'}}}%%
flowchart LR
    A[Tap a day] --> B[Day panel lists its movies] --> C[Tap a movie] --> D[Viewing drawer] --> E{Action}
    E -->|Edit| F[Same form, prefilled, in the drawer] --> G[Save] --> J
    E -->|Remove| H[Destructive confirm] --> I[Viewing removed] --> J[Calendar, watchlist and savings recompute]
```

_Removing a movie's only viewing leaves it on the watchlist as unseen._

## Form Field Organization

_"Grouping: none" means one flat form — still Dreamer UI's `Form`, just without a `Disclosure` or steps wrapper._

| Entity         | Initial (create)                                                                                                                                                                   | Later (edit only)           | Later-set entry point                                                                                                        | Grouping                                                            | "Other" option?                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------- |
| Membership     | perks (confirm, read-only), monthly cost before tax, start date (required), total on your bill with tax (optional), weekly goal, monthly goal                                      | —                           | later edits through the Dashboard gear (catch-all edit)                                                                      | **Steps** (3), for first-run; Membership settings uses summary rows | none                                               |
| Watchlist item | movie (picked), priority (defaults to Want to See), preferred format (optional, defaults to no preference)¹                                                                        | —                           | later edits through the watchlist drawer (catch-all edit)                                                                    | none                                                                | none: priority is closed; format is a closed list¹ |
| Viewing        | movie (picked), date (defaults to the selected day), showtime                                                                                                                      | ticket details, star rating | ticket: contextual Mark paid inside the viewing drawer, and an inline reveal on the add form; rating: contextual Seen prompt | none                                                                | none                                               |
| Ticket         | entry mode (itemized or all-in total), format¹, ticket price before tax or the all-in total, standard price (only when format isn't Standard), convenience fee skipped², tax rate³ | —                           | edits through the viewing drawer's Edit ticket                                                                               | none                                                                | none                                               |
| Star rating    | half stars, 0.5 to 5 (optional)                                                                                                                                                    | —                           | Seen prompt, or edit viewing                                                                                                 | none                                                                | none                                               |

¹ Formats: Standard, Dolby Cinema, IMAX, PRIME at AMC, RealD 3D, and Laser. A watchlist item's preferred format can be empty, meaning no preference. This is a closed list that only the developer extends; nothing for users to add.
² The fee chips are the distinct fees from your past tickets, most recent first, plus $0; "Other" opens a field.
³ The tax chips are the distinct rates from your past tickets plus the rate gauged from your membership bill, the most-used one preselected; "Other" opens a rate field.

**Flagged for the TDD** (none of these change the screens above, but each shapes the data):

- **Fee in the savings math** — settled: members pay no convenience fee, so the fee on a ticket is one skipped and counts toward ticket savings, with its own "fees avoided" total. Still open: whether a fee is taxed (assumed not).
- **Tax** — no source exists, so the rate is gauged from the membership bill (total ÷ cost − 1) and then follows ticket history; each ticket stores its own rate and tax amount so an edit sticks.
- **All-in total** — a ticket can be entered as one number; its price and tax are then estimates, so a ticket needs to remember which way it was entered.
- **Start date** — required at setup; fixes the billing day and the earliest viewing date.
- **Showtime end** — the Seen prompt fires at showtime plus runtime, so a viewing needs a showtime and the movie's runtime, with a fallback when runtime is missing.
- **Time values** — a viewing's date and showtime is an instant (keyed by local day on the calendar), not a date-only value; the Watchlist release date is date-only.
- **Watchlist "Seen"** — stored or derived from "any viewing is Seen" (derived keeps it from drifting when viewings are edited or removed).
- **Calendar cells** — prove that `customStyles` can clear padding and border and make cells taller than square before committing to the layout.
- **Tabs** — the Watchlist now has six (Opening, All, Must See, Want to See, If I Have Time, Seen), up from the five first asked for; confirm Dreamer UI's `Tabs` can scroll sideways on a phone.
- **Opening window** — today through seven days out, judged against the viewer's local today; a release date is date-only (UTC midnight), so it follows the repo's date-only rules, not a plain timestamp comparison.
- **Movie database** — TMDB when its key is set, otherwise OMDb. OMDb has a limited number of lookups a day shared by every member, so search is debounced and cached, and a manual "add by title" path exists; results are the newest 20, and the credits (TMDB's notice and logo, plus OMDb) sit in Membership settings.
- **Formats** — settled: the app never looks up which formats a movie plays in; the member picks from the fixed list.
- **Perks copy** — the exact A-List perk wording for the confirm step needs to come from AMC's own page.
- **Membership cost over time** — not modelled yet: one monthly cost applies to the whole history. Supporting price changes is a planned future goal.

- **Ticket price:** showtimes show Adult prices unless the member picks Senior or Child under Membership settings → Ticket prices.
- **Archive:** a watchlist movie can be archived with a reason (suggestions such as "No longer in theaters", or their own words) from its drawer; archived movies live under the Archived pill and can be put back. Someone the admin keeps out of archiving sees no Archive action and no Archived pill, their archived movies back on the list, and one quiet line at the bottom of Membership settings: "Some features are turned off for you. Ask Nova if you'd like them on."
- **Release days on the calendar:** someone the admin keeps out of them sees only what they planned on the calendar and no "Show release days" question in Membership settings, with the same quiet line at the bottom.
- **Discount days:** a showing AMC marks as a discount day is listed at the regular price and may be charged less at checkout, so the showtimes, the welcome-back question and the ticket form each show one quiet line after an info icon, "Discount day: you may pay less", that opens the details. The copy never names the days or the size of the discount, since AMC sets and changes both (it added Wednesdays in 2025) and only its flag is read.
- **Tax from AMC:** when AMC lists the tax on a showing and it disagrees with the member's usual rate, both show as named chips under Tax ("Usual 8.25% · $1.07" and "AMC · $1.20") with a line asking for the one on the checkout; the field starts with the usual rate, or with AMC's at a theater where the member has kept AMC's more often.

## The openings notification

- **Turning it on:** a one-line row above the Watchlist's search, "Hear when your movies open", with Learn more; it leaves while a search or filter is on and on an empty list. Its sheet says when it comes and what it leaves out and offers Turn on and No thanks; Turn on asks the browser and ends on "You're set". No thanks saves "no", also on a device that can't get notifications; the row never returns, and a message says it can be turned on in Membership, under Notifications, with Show me to go there. Membership settings' "Opening soon" row (which says when this device is the one that's off) opens one switch, "Tell me when my movies are about to open".
- **Words:** one opening day says it, "Opening Friday" over "Movie A and Movie B". Several days say "Opening soon" over "Movie A, Movie B". Two names at most, then "and N more".
- **The tap:** one movie opens its sheet over the Watchlist. Several open the Watchlist showing only those, under "‹ Whole watchlist" and "From your notification"; each opens its sheet, and Back returns to them. Whole watchlist, another tab or a reload ends the narrowing, and Back never brings it back. The row and the sheet both say what is true now ("Planned 7:00 PM", "Moved to Jan 1, 2027", "No release date any more"), a planned movie's sheet has "See your plan", which swaps the showing in with "‹ Back to movie" (Back returns there too), and a last line counts the ones no longer on the list. The "How was it?" question waits until the narrowed list is left.
- **Already here:** with the site in front it arrives as a toast with the same tap. When something would be lost (half-typed words, a cooking timer, a listing being made), the tap asks "Open “Opening soon”?" with Open it and Keep working.
- **Without it:** the Watchlist's Opening filter and "Opening soon" group hold the same movies.
- **Debug viewers** see Behind the scenes in the settings sheet: whether the last one went out and why, and every movie it weighed.

## Tickets from your AMC emails

For members the `amc-emails` switch is on for. Membership settings gets one row, "Tickets from your AMC emails", whose line says where they are ("Not set up yet", "No emails yet", "Working · last email 2 hours ago"); it opens a full-page subview (`EmailTicketsSubview`) and nothing shows while the switch is closed.

- **Setting up** is one screen (the shared `EmailSetupView`, like Runway's): "Forward your AMC reservation and cancellation emails here, by hand or with your email’s own rules, and your calendar keeps up. Anything else is skipped.", then Get your address, the address, then the steps, each ticking itself from what the app sees: 1 Copy your address; 2 Turn on forwarding in your email ("Use your email’s own settings to forward these emails to your address." a "Not sure how?" row, "Your email’s own guide, and what to paste", and the footer's "I’ve turned it on" for the person to tick it before any email arrives); 3 Confirm, if your email asks ("Some email services send a confirmation to your address first. If yours does, it shows here.", with the footer's "My email didn’t ask" to skip to step 4, the confirmation itself whenever one arrives, even after a skip, or "Nothing left to confirm"); only the current step is open, each title opens its step on a tap, and a finished step reopens with what happened and its Undo ("You said it’s on." with "I haven’t turned it on yet"; "You said your email didn’t ask. If a confirmation comes in anyway, it opens here." with "Undo skip"), a skipped step 3 wears a quiet outlined dash rather than the filled tick, and a confirmation that arrives opens step 3 wherever the person is; the waiting line after Confirm never names the service ("Once you’ve confirmed it, this clears when your next forwarded email comes in."); 4 Your first email comes in (a spinner and "Waiting for it. This updates on its own once one arrives.", then the working line), and once all four are done a success notice, "You’re all set" / "Nothing else to do. New emails come in on their own." "Not sure how?" opens the "Set up forwarding" sheet: "Which email do you use?" over pills for Gmail, Outlook, iCloud, Yahoo · Paid, Proton Mail · Paid (40px pills, each mark on a white disc with room around it, so it reads on the solid selected pill) and Other; a pick shows its steps, each marked with an icon rather than a number so they never read as the screen's steps: open that service's own help article ("Open Gmail’s guide", with the paid plan named where one is needed; for Other, search your email's help for "automatic forwarding"), paste the address (with Copy address again, since copying the search replaces it), "If it asks which emails to forward, use this search." (emails from noreply@email.amctheatres.com that contain “order number”, with Copy search and "It’s a suggestion: search it first and check that every result is an email you want to send here.") (the sheet closes by itself if a confirmation arrives while it is open). The links are the shared list in `@/lib/emailForwarding/providerGuides`, so every app with forwarding changes together; no click-by-click how-to for anyone's mail settings. The footer's one solid button is always the current step's action: Copy address, I’ve turned it on, then Confirm with Gmail (Copy code for a code) or My email didn’t ask, and Done once the person has acted on the confirmation (opened its link or copied its code) or nothing is left but waiting; the confirmation's notice then carries only its title ("Gmail asked to confirm forwarding"), since the footer is its button The header arrow leaves at any point. A Gmail or Yahoo forwarding confirmation is accepted on the server, and only when it couldn't be does step 3 show the provider's link or code to act on.
- **Once it works** the subview opens on a status line, "Recent emails" (one row per email, its own emoji per outcome, a chevron, a sparkle on one an AI read), then "Your address" (opens the setup screen again, with Copy) and "Get a new address", which asks first. The newest 5 show, with "See all N ›" on the divider's line opening the full list in an overlay with a search; each list ends "Emails are kept here for 30 days." Before any mail, the divider is not drawn and the status line is followed by "Forward your latest AMC booking to see it land here."; once mail has come and gone, "Nothing in the last 30 days." The header says "AMC emails"; the settings row keeps the long name.
- **Rows say what happened:** 🎬 "Added Focker In-Law · Wed, Nov 25, 4:15 PM", 🎟️ "Ticket added to …", 🚫 "Took … off your calendar", ✂️ "Part of the … order was refunded" (the showing stays, with fewer tickets on record), ♻️ "Already on your calendar", 🔍 "Couldn’t find … on your calendar", 📬 "Asked to confirm forwarding" (never "confirmed": the email only asks, and the confirm notice above says whether it went through), 📭 "Not an AMC ticket email", 🤔 "Couldn’t read this AMC email". A row opens the email as a sheet: a card with a small 🍿 chip with the outcome in words on the same line, then what it read (Movie, Showtime in the theater's zone, Theater, and the Confirmation as a copy chip), the ticket's price, waived fee and tax, "This order had 2 tickets; the showing records yours." when it was more than one, then "View the email" (the kept lines on their own screen, laid out as a mail app opens an email: the subject as the heading, the sender with an initial on a disc and when it came, then the text on the page with styling code gone, links tappable and line breaks kept; under it, apart from the text, the app's own info notice that only the start is kept), on a cancellation that matched nothing "Take Avengers: Doomsday off your calendar" over "Is it this one? Sat, Dec 20, 12:45 PM · AMC Town Center 20" when a planned showing of that movie was nearby (confirm, then removed), "Open the showing", "Undo" (with what it will do) and a red "Remove from this list". Undo only reverses a showing the email left as it was (an attached ticket goes back to the planned showing as it was; an added showing takes the watchlist entry it created with it); if the member has changed it since, the sheet says "You’ve changed this showing since, so it was left as it is." and Undo goes away. A part-refunded order has no Undo.
- **The Calendar tab** opens with a small card when AMC emails changed showings since the member last looked: 📬 in a round chip (the same mark as the Membership settings row), "2 showings changed" over "From your AMC emails" and a chevron: the whole card opens the email screen, which clears it (no separate dismiss); nothing while the switch is closed or there is no address yet. When an email couldn't be read or a cancellation found nothing to take off, the same card turns warning-toned: 🔍, "1 AMC email needs a look" over "Your calendar may be off", and stays until it is fixed (opening the screen doesn't clear it): the showing it likely meant is taken off, or the unread email is removed from the list. The email screen lists those emails first under "🔍 Needs a look", above "📨 Recent emails", and the email's sheet draws its outcome card in the same warning tone, with "Take {movie} off your calendar" first in its actions, saying when the showing is at another theater than the email names.
- **A showing that came from an email** carries one quiet line in its drawer, "Added from your AMC email · Confirmation 0195443676" ("Ticket from your AMC email" when it went onto a planned showing), the number copyable.
