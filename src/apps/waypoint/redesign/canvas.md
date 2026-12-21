# Waypoint redesign: canvas board specs


Board-by-board spec for the redesign. Read with `redesign/UX.md` (app rules, sitemap, components, journeys, form fields). The look: one job and one filled button per screen, hierarchy from size and space, few containers, tall rows, one line-icon set, photos for warmth, sheets for detail. It answers the owner's notes on the prototypes: each board a note touched is marked ``, and a new board says **New** in its title note. The design language below comes first and every board obeys it; a board that breaks a number in it is wrong, not an exception.

Every board is 390 x 844 and is drawn **twice, light and dark** (the owner reviews on a phone in dark mode). Heights: site header 56 (slides away on scroll), trip bar 48, bottom nav 64 plus 22 safe area; on a live trip the **trip strip** (56, Design language 11) docks on top of the nav on the live Overview only. A tab screen has about **654px** of content (**598** on the live Overview, with the trip strip); a `Subview` about 796; a drawer up to 92dvh (776). A board that overflows is clipped, and each board says what sits at the fold.


**Notes index, third set (the owner's later answers and the Dec 4 approval → board).** Each changed board says ``; nothing else was redrawn. 1 the warning dot above the date pill moves inside the pill, and the nav's warning dot moves to the icon's corner 3.11, 3.11b, Board 0 · 2 "Before you head out" leads the live morning by tone, containment and position L.1, L.1b · 3 the to-dos open an event's details, above the time 3.7 · 4 the setup card's filled button at natural width N.2 · 5 a default payer for a batch and a payer per row; one payer per expense (several payers on hold) E.3, E.4, E.7, E.10, E.1, E.5, E.9, A.1 · 6 new "From ideas to a plan": "Time to plan?", Start planning and what members see J.1 to J.3 · 7 AI planning help and several payers on hold: the "On hold (owner, Dec 4)" section lists every held board and part; the boards that leaned on it stand alone 1.1c, 3.1, 3.4, 3.5, 3.7, 3.9, 3.10, 3.11, I.3, I.4, I.5, I.9, L.2, L.3 · 8 the wallet card, product's one set of fields on Apple and Google W.1 to W.3 · aligned to product's text: Before you head out's urgent lines (never drawn empty), an event's done and empty to-dos at the bottom, Fill Sat's "From your ideas", the history facts (boards W.n, with a dot, are not the rules W-n). The 13 ALL guidelines are approved for every app (owner).


**Notes index, second set (the owner's notes → board).** Rules: every rule in Design language is tagged **ALL** (a guideline for every app, `docs/conventions/`) or **WAYPOINT** (the app's rules file), and the two lists are written out in "Rules: ALL and WAYPOINT" below; Waypoint's own screens carry no emoji (the sweep table maps every emoji in today's code to its icon). B1 watching a change 7.9, 7.9a, Design language 12 · B2 the day notice in warning tone 3.11, L.2, and every row that leads to a need 3.11b · B3 to-dos contained in an event's details 3.7 · B4 the trip so far 1.1c · B5 a member's first landing N.2 · B6 Ideas on Overview I.0, 1.1 · B7 the leg sheet contained, boat and flight legs, your own value 5.1, 5.1b, 5.1c, 3.15 · B8a close-out at 30 and 150 E.3, E.4 · B8b several payers E.7 · B8c the group and personal expense forms E.5, E.6 · B8d every other form "The form audit" and F.3 to F.14, E.8 to E.10. Builder's weak spots: floating "Add expense" over a row's amount E.1 · the photo shown twice 3.7 · the 7.0 doors jump 7.0, 3.1 · the dense pace screen 7.4 · "All" cut at 320 3.1 · "Beta from Google" on walk, bike and scooter legs 5.1 · "Pencil in" on 3.3 · the stark empty day 3.9.

**Notes index, first set (note → board):** 1 pace per day 7.4 · 2 members watch 7.9, 7.1 · 3 doors by intent 7.0 · 4 packing one row 1.1, 1.7 · 5 live Overview L.1, L.1b · 6 due before an event L.1, 1.1b, 3.11 · 7 stop indicator and day notice 3.1, 3.11 · 8 to-dos first in details 3.7 · 9 "The trip so far" 1.1, 1.1c · 10 rows open details L.1b, 4.3 · 11 scrubber S.1, S.2 · 12 album 1.8 · 13 Members M.1, M.2 · 14 trip start N.1 · 15 member's first landing N.2 · 16 drop sheet I.2 · 17 Food / Activities / Stays I.1 · 18 how compare is built I.4, I.5, I.9 · 19 empty day 3.9 · 20 travel modes 5.1 · 21 Change time 3.7b · 22 fit warning and moving preview 3.6, 3.12 · 23 links 3.14 · 24 emoji and image mark 3.13, Design language 10 · 25 action chips Design language 8 · 26 stray copy 3.12 · 27 undo honestly 3.10, 3.10a · 28 Expenses look E.1 · 29 expected expenses close out E.2. Builder's gaps: edit form 3.12, arrivals sheet 4.5, trip settings T.1, naming a version 3.10b, 82px stop row Design language 4, counts "Counts settled".

---

## Design language


Three kinds of thing live here, and each is tagged:
- **ALL**: a guideline that fits a strong majority of apps and produces good design without one app's taste (owner). It goes into `docs/conventions/design-ux.md` at the docs fold, written with the test a reviewer applies. The list is short on purpose.
- **WAYPOINT**: a rule the next agent on Waypoint, a cheaper model included, would otherwise get wrong, forget or not find in the code. It goes into `.claude/rules/waypoint.md`.
- **WAYPOINT spec**: Waypoint's numbers (type, spacing, rows, radii, tokens, the icon map, the route's drawing, motion). They live in `waypoint.css`, the shared components and these boards; a builder reads them here, so they go into **no** rules file.

Numbers are CSS pixels at 390px wide.

### Rules: ALL and WAYPOINT


**ALL** (each a guideline with its test; numbered for this plan):

| # | Guideline | The reviewer's test |
|---|---|---|
| ALL-1 | **Icons first; emoji only where they fit the app's character, used sparingly** to decorate or assist (Pinch's empty states and settings fit its warm feel). Never a blanket "no emoji". [A1] | Does each emoji the app draws add warmth or meaning a line icon could not, and is it rare on the screen? |
| ALL-1a | **Hard rule: an app where people choose their own emoji for their things uses no emoji of its own anywhere**, so the app's marks and the person's never mix. [A1] | Can a person pick an emoji anywhere in this app? Then grep the app for emoji literals outside person data: there are none. |
| ALL-2 | **Quiet actions look quiet.** A suggestion that already reads on its own (an empty slot, a missing meal) needs no bold or underlined link, and never two. When attention is really needed, give it an intentional treatment (a notice, a tone), never a louder button. The shape is the app's. [A2] | Cover the action: does the screen still say what is missing? Then the action must be the quietest control on it. Is anything both loud and optional? |
| ALL-3 | **One job per first screen.** A phone's first screen (nothing scrolled) has one title, at most one filled button and about five things; the rest is one tap down. | Count title, filled buttons and things on the 390 board. Over budget: what moves down a tap? |
| ALL-4 | **Cards are for things.** Lists and sections sit on the page; a card holds something a person would point at (a place, a stay, a photo) or something waiting on them, never a list of rows and never a card in a card. | For each card: can you name the one thing it is? A card around rows fails. |
| ALL-5 | **A person's thing shows its own mark**: its image, else the emoji they chose, else its kind's icon; nothing gets an emoji by default. (only for apps whose things carry a square mark.) | Is any mark shown that the person didn't add, other than the kind's icon? |
| ALL-6 | **A change someone is watching is animated.** An item that appears, a state that flips, a value someone else changed moves into place and is marked for a moment with who changed it, with a still fallback for reduced motion. [A6] | Glance away and back while a change lands: would a semi-distracted person catch that something changed, and what? With reduced motion on, is it still marked? |
| ALL-7 | **What leads to a warning carries the warning.** The row, pill, fold or tab that guides a person to something needing them carries the same tone as that thing, at a lower weight. Design from what the person sees on landing, what they need to see and how they get there. [A7] | Start on the landing view with one item overdue: is there a toned path to it without scrolling past calm rows? A "See all" hiding it says so. |
| ALL-8 | **Inserted content is contained.** A block that appears inside another thing's page (its to-dos, a sub-form for one choice) sits in a container, under a border or in a fold placed on purpose; it never reads as spilling into the page. [A8] | Blur the screenshot: can you see where the inserted block starts and ends? |
| ALL-9 | **A main view accounts for what the person already did.** A home surface that sends people somewhere to act shows what still needs them and leaves out what they already handled. [A9] | Do every action the screen asks for, then reload: does the screen ask less? |
| ALL-10 | **Guide, don't only present.** Where a screen lays out information and leaves the choice to the person, it says what we would do next, in one line, from the facts on screen. [A10] | Could a newcomer say what to do first on this screen without thinking? Is the suggestion true for this data? |
| ALL-11 | **A first-run ask cannot be missed.** The one or two things a newcomer must do are a raised, toned block at the top with their own buttons and progress, never a flat row on a flat surface; it never blocks the screen unless the app cannot work without the answer. [A11] | Show the screen for two seconds to someone who just joined: can they name what they're asked to do? |
| ALL-12 | **Quick picks always allow the person's own value**, on the same step, one tap away. [A12] | For each row of quick picks: where does a value not in the row go? Same step? |

Dropped from ALL (each is per app, already in the conventions, or visible on the boards): a type scale (per app, owner), a spacing scale and row heights (per app), the icon tile's tones (a shared component's API), "Dark is designed" (`app-look.md` already holds it), "Forms ask one question" (`CLAUDE.md` "a create form is a `QuestionFlow`"), "A count fits the first screen" (the design skill's "drawn at 5 and at 50"), "Every row that names a thing opens it" (folded into `CLAUDE.md`'s trailing-chevron rule at the fold: a row that names a record opens it).

**WAYPOINT** (the rules file; each a line a next agent would otherwise get wrong):

| # | Rule | Why an agent would miss it |
|---|---|---|
| W-1 | **Waypoint draws no emoji of its own anywhere** (ALL-1a: people choose event marks). Kinds, meals, transit, parts of day, stay types, roles, checklist and expense categories, badges and form pills are lucide icons or plain words; emoji appear only as person data (an event's chosen mark, a typed title, a custom category the person wrote with one). Supersedes "Emoji carry meaning" and "A dining card's badge is its meal". | Today's `constants.ts` is full of `*_EMOJIS` maps, and `Pill` takes an `emoji` prop; the sweep table below is the mapping. |
| W-2 | **Quiet actions are rounded action chips with an icon** (`ActionChips`), never an underlined text link and never two links side by side. | `Button variant='link'` is everywhere in today's forms ("Switch to per person", "Change", "Remove link"). |
| W-3 | **Nothing floats over a row.** No `FloatingAction` in Waypoint (Expenses' add moved to its title row, E.1), no floating Now pill; a docked surface (the trip strip, a `SelectionBar`) ends the page's scroll above itself. | `FloatingAction` is the site pattern and today's Expenses uses it. |
| W-4 | **A to-do due before an event rides on its stop**, and the day carries one notice; the pill, the notice, the dot inside the date pill and the "See all" that hides one all turn warning tone together when the first is due within 24 hours or overdue (3.11b's table). A warning mark never sits where a selection mark sits: inside the date pill, and on the nav icon's top-right corner (the selected tab's dot is above the icon). | The tone rule spans five components that don't know about each other; the obvious place for a dot is the one the selection already uses. |
| W-5 | **A watched change marks itself**: a planning change or a pick landing while someone looks shows "Alex changed Sat to Easy" for 6 seconds and tints what changed, by Design language 12; reduced motion keeps the tint and the line, drops the movement. | Firestore listeners re-render silently; nothing animates unless built. |
| W-6 | **Overview shows what still needs the viewer**: ideas they haven't voted on, grouped Food, Activities, Stays, two each, said to be a sample ("Ones you haven't voted on yet" with "See all 10"). An idea they voted on folds out of the main view a second after the vote (I.0). | The obvious query is "top 3 by votes". |
| W-7 | **Every row of quick picks that sets a value ends with its own-value control on the same step**: an "Other…" pill, or a figure that is itself the picker (Change time, leg mode and minutes, reminders, a to-do's due, pace's "Say it in your words", "Not this" reasons, the tip, an early payment). Board 3.15 lists them. | Chip rows look complete without one. |
| W-8 | **Total or each person is its own question** when two or more share an expense: two answer cards with an example, nothing preselected (a stay or rental starts on one price), and every later amount is labelled by the answer ("Each person pays · Change"); the worked numbers are rows at body size. A personal expense can be a range like a group one (E.5, E.6). | Today's form hides it in a "Switch to per person" link and defaults to Total. |
| W-9 | **The day header's height never changes from day to day for one viewer**: the title row is 36 tall on every day whether or not it holds a door ( with AI planning help on hold, no day has one; when it returns, an Admin with the gate has one on every day, anyone else none) (3.1). "All" is pinned first in the date strip and never scrolls off. | Doors differ by day, so a header that shows them conditionally jumps. |
| W-10 | **A boat or flight between two stops is a real travel entry** (times, or a looked-up flight with who's on it), never typed minutes alone (5.1b, 5.1c). | The earlier sheet asked "About how long?". |
| W-11 | **"Plan" means the whole itinerary** (kept from today's rules file). | Copy drifts to "2 plans". |
| W-12 | **A first-run ask is the raised setup card** (N.2): tinted, a progress count, one filled next step, "Not now" folding it to one "Finish setting up" row; never a modal unless the trip can't work without the answer. | A plain row or a one-time modal is the easy build. |
| W-13 | **Overview's planning blocks guide**: "The trip so far" and an empty day lead with one guide line (`Signpost`, the next thing we'd do, product's order), and say nothing when there is nothing to suggest (1.1c, 3.9). | A list of days is the obvious build. |

**Rules for the next agent on Waypoint** (short; what a cheaper model gets wrong, forgets or can't find; goes at the top of the rewritten rules file):
1. Build every screen from its board's numbers; when a board and the code disagree, the board wins and the code changes.
2. A stop is 82px and every line is cut to one; test with the longest title in the scale seed, not "Grocery run".
3. Waypoint's tints mean one thing each: `secondary` yours or selected, warning ink and tint "check this" (always with words), `now` green only the live signal, accent "new or just changed" (the New badge, `FeatureOffer`, and the change marker of Design language 12). Never colour a kind.
4. Emoji: grep your diff for emoji literals before you finish; any outside person data is a finding (W-1).
5. Before adding a quick-pick row, add its "Other" (W-7); before adding a floating control, dock it (W-3); before adding a block inside another thing's sheet, give it a container (3.7's to-do block, 5.1's panel).
6. A to-do's tone, an expense's close-out and a leg's tightness are worked out on read from the trip's clock, never stored; reuse the one helper each has (tech names them), never re-derive in a component.
7. Every new list is checked on the scale seed (`BIGGROUP`) at 320 and in dark, and mounts lazily past a screen.
8. Copy: an expense is *linked to* an event; a pencilled-in stop is "to decide", never "hold a spot" or "decide later"; a closed expense is "closed", never "expired".
9. Motion uses the three durations of Design language 12 and always has its reduced-motion branch.
10. A status mark never takes a selection mark's place (W-4): the date pill's warning dot is inside the pill after the date, the nav's is a badge on the icon's corner. Check a new mark against the selected state of the same control.
11. Boards marked "On hold (owner, Dec 4)" are not built, not stubbed and get no issue; their gate, doors, chips and copy stay out of the code until the owner lifts the hold. One payer per expense: no `paidBy` map, no "Several of us".
12. A block that has nothing to say isn't drawn (Before you head out, an event's to-dos): never an empty heading or an all-clear row. Open to-dos lead an event's details; done or none, they sit at the bottom.
13. The wallet card is one set of fields (header, main line, two lines, details) mapped onto each wallet's own slots; never add a value one wallet can't show, and never money, codes, to-dos or the join code.

**The emoji sweep** (W-1): every emoji Waypoint draws today and what replaces it.

| Today (`constants.ts` or inline) | Replaced by |
|---|---|
| `EVENT_TYPE_EMOJIS` ✈️ 🍽️ 🎒 🌤️ 📌 | the kind icons of the icon map: `Navigation`, `UtensilsCrossed` (by meal), `Ticket`, `Armchair`, `Circle`; Errand `ShoppingBag` |
| `MEAL_TYPE_EMOJIS` and `MEAL_TYPE_BADGE_CLASSES` | `Coffee` breakfast, `Sandwich` lunch, `UtensilsCrossed` dinner, `Cookie` snack, in the neutral tile; the tints go |
| `TRANSIT_TYPE_EMOJIS`, `TRANSIT_ARRIVAL` 🛬 🚉 ⚓ | `Plane`, `Car`, `Ship`, `TrainFront`, `Footprints`, `Bike`, `Scooter`, `MoveRight` (other); `PlaneLanding`, `TrainFront`, `Ship` on the arrival question |
| `TIME_BLOCK_EMOJIS` 🌅 ☀️ 🌙 | words only ("Morning", "Afternoon", "Evening") |
| `IDEA_TYPE_EMOJIS` | `UtensilsCrossed` food, `Ticket` activity, `House` stay |
| `STAY_TYPE_EMOJIS` 🏨 🏡 🛋️ 🛏️ | `Hotel`, `House`, `Sofa`, `BedDouble` |
| `MEMBER_ROLE_EMOJIS` 👑 ✏️ 💬 👀 | none: the role is a word in the meta line |
| `CHECKLIST_CATEGORY_EMOJIS` 🛂 🧳 🎟️ 🗺️ 📌 | `IdCard` Documents, `Luggage` Packing, `CalendarCheck` Bookings, `Map` Logistics, `ListTodo` Other; a custom category shows the emoji its author typed, else `Tag` |
| `EXPENSE_CATEGORY_EMOJIS` 🍽️ 🚗 🏨 🎟️ 🛍️ 🧾 | `UtensilsCrossed` Food, `Car` Transport, `BedDouble` Lodging, `Ticket` Activities, `ShoppingBag` Shopping, `Receipt` Other; custom as for checklists |
| `WeatherEmoji` | `Sun`, `CloudSun`, `Cloud`, `CloudRain`, `CloudLightning`, `Snowflake`, `Wind` |
| Expense form pills 🧾 🔮 👥 🎯 🔒 | none on Exact or A range; `Users` Everyone, `UserCheck` Pick people, `Lock` Just me |
| Badges "💸 No expense yet", "📝 2 to do", "✅ All done" | `ReceiptText` 14, `ListChecks` 14, `CheckCheck` 14 |
| Labels "🔖 Already booked?", "🚗 Returning it somewhere else?", "🙋 Just me" | the words alone |
| The expense link picker's kind filters (✈️ 🎒 🍽️ 🏨 🚘) | the same icons as the kinds |

### 1. The screen budget [ALL-3; the counting rules are WAYPOINT spec]

- A first phone screen (390 x 844, nothing scrolled) shows **at most one display title, one filled button and about five things**. A thing is one row, one card, one block (a quiet block with two rows counts as its rows), one pill row or one hero. A fold control ("See all 6"), the trip bar, the bottom nav and the docked trip strip are not counted.
- A sideways row of tiles (the trip so far's days) counts as **one thing**, however many tiles it scrolls through.
- Everything else is one tap down: a sheet, a "See all", a door.
- Every board below ends with its count: **Count: title 1 · filled 1 · things 5**.
- A sheet obeys the same budget for its first view: one title, one filled button (in its footer), about five things.

### 2. Type scale [WAYPOINT spec]

The site's sans, three weights only (400, 500, 600). No uppercase eyebrows, no letter-spaced capitals, no italics, no bold inside sentences except one key phrase in help text. Times, money and counts are tabular.

| Role | Size / line | Weight | Tracking | Use |
|---|---|---|---|---|
| Display | 30 / 36 | 600 | -0.02em | The screen's one title: the trip's name on Overview, the day on Timeline ("Fri, Mar 12"), "Ideas", "Expenses", a `Subview`'s title. One per screen. |
| Title | 22 / 28 | 600 | -0.01em | A sheet's title, a hero card's name, a question in a one-question form step. |
| Section | 18 / 24 | 600 | 0 | A section heading on a page ("Needs you", "Before you head out", "Where to stay"). |
| Row title | 16 / 22 | 500 | 0 | A row's name, a stop's title on the route, a button label. |
| Body | 16 / 24 | 400 | 0 | Sentences, field text (16 keeps iOS from zooming a focused field). |
| Meta | 14 / 20 | 400 | 0 | The one muted line under a row title; a stop's time line; a sheet's subtitle. |
| Small | 13 / 18 | 500 | 0 | Route labels (drive, arrivals), chip and thin-pill labels, bottom-nav labels (12/16 500 there), "From Google Maps". |
| Figure | 34 / 40 | 600 | -0.02em | A value that is the screen's subject: the time in the time step, "$936" in Money owed to you. At most one per screen. |

Colour of text: display, title, section, row title and body in `foreground`; meta and small in `muted-foreground`; nothing in `primary` except real links (a URL, an address) and a filled button's label (existing rule, kept).

### 3. Spacing [WAYPOINT spec]

- Steps: **4, 8, 12, 16, 20, 24, 32, 48**. Nothing else.
- **Page gutter 20** (was 16). The site header's hamburger and avatar move to the same 20 edge in the same change, so every left edge on a screen is one line. (The header is shared, so this reaches every app as an implementation change; it is not a rule.)
- Display title: 24 below the trip bar, 4 to its meta line, **32** to the first section.
- **Section gap 32**: between any two sections on a page. A section heading sits 8 above its first row (the row's own padding gives the rest).
- **Inside a card or sheet: 16** between blocks, 20 at the sides (16 under 360px wide).
- **Rows have no dividers.** Rows separate by their own height. A `SectionDivider` (a labelled hairline) is the only line between groups on a page.

### 4. Row heights [WAYPOINT spec]


| Row | Height | Anatomy |
|---|---|---|
| Two-line row | 64 | 40 icon tile (or 40 checkbox column), 12 gap, row title over meta, trailing chevron 16 in `muted-foreground` pinned to the title line. |
| One-line row | 56 | Same, no meta. |
| Three-line row | **82** | 10 top + 20 (meta 500 line) + 22 (row title) + 20 (meta) + 10 bottom. **Every line is one line, cut with an ellipsis**; the full text is in what the row opens. (let the title and meta wrap: Camelback hike's stop grew to 100px and broke the rail's rhythm.) |
| Stop on the route [Waypoint] | **82**, fixed | A three-line row: time line (meta 500, with the to-do pill at its right end when there is one), title (row title), one meta line, chevron. The mark (Design language 10) is centred on the rail at the row's middle. An outing stop is the same 82. |
| Light marker on the route [Waypoint] | 36 (40 hit area) | 10px ring on the rail, one small (13/18) line: "Jordan lands · 5:05 PM", a 14 chevron at its end when it names a thing that opens (a stay, a rental, a person's travel). |
| Path segment on the route [Waypoint] | 48 (60 with a second label line) | The dashed curve and its label (below). |
| Day notice on the route [Waypoint] | 44 quiet; **48** in warning tone | 28 tile, one meta line, chevron (Board 3.1); within 24 hours or overdue, a warning-tint band (radius 12, 12 inside), `attention` tile, warning-ink words at 500 and a small second line naming the first due (Board 3.11). |
| Guide line [Waypoint] | 56 | 40 `Signpost` tile in `secondary`, one body (16/24) line saying what we'd do next, one action chip at its right or a chevron (ALL-10; Boards 1.1c, 3.9). |
| Setup card [Waypoint] | about 244 | The one raised thing on a page: `secondary` tint, radius 20, the raised shadow, 20 inside; a top line with the progress pill, a Title, two steps with their own 40-tall buttons at natural width under their words (the next one filled, never full width), "Not now" (Board N.2). |
| Before you head out [Waypoint] | about 334 morning | The live morning's lead block: radius 20, 20 inside, never raised; `warning-tint` fill while it holds an urgent line (product: an open to-do due before an event, "You won't be back at the stay", a storm), `secondary` while it holds only ordinary lines; never drawn empty; a 48 header (40 tile, Section title, one meta line), at most three 56 rows, "N more" (Board L.1). Steps down to the `muted` quiet block once the first event starts (L.1b). |
| Change line [Waypoint] | 32 | 20 avatar, small 13/18 500 "Alex changed Sat to Easy", accent tint pill, radius full (Design language 12). |
| Filled button | 52 | Full width in a footer on a phone; natural width from `sm`. |
| Answer pill | 40 | As today (`[data-pill]` min-height). |
| Thin pill / filter chip | 32 (40 hit area) | `isThin`. |
| Action chip | 32 (40 hit area) | `ActionChips` (existing, `src/components`): radius full, `muted` fill, 14 icon, small label 13/18 500 in `foreground`. Rule 8.4. |
| To-do pill on a stop [Waypoint] | 24 | Radius full, 14 `ListChecks`, small "2 to do". Rule 9. |
| Trip strip [Waypoint] | 56 | Docked on the nav, live Overview only; Design language 11. |
| Footer | 52 button + 12 above + 12 below + safe area | One filled button, at most one quiet button beside it. |

### 5. Radii [WAYPOINT spec]

| Shape | Radius | Token change in `waypoint.css` |
|---|---|---|
| Pill, chip, action chip, to-do pill, strip knob, change line, avatar | full | none |
| Field, button, icon tile | 12 | `--radius-md` 0.625rem → **0.75rem** |
| Card, photo, quiet block | 16 | `--radius-lg` 0.875rem → **1rem** |
| Sheet top corners, subview card | 24 | `--radius-xl` 1.125rem → **1.5rem** |
| Checkbox | 6 | unchanged (`--checkbox-radius: 0.375rem`) |

### 6. Icons and the icon tile [ALL-1 for emoji; the tile and the map are WAYPOINT spec]

- One set: **lucide**, stroke 1.75, 20px in a 40 tile, 16px in a 28 tile or inline in a meta line, 14px inline in a small line.
- **Icon tile** (`IconTile`, today in `src/ui`, gains a size and a tone): 40 x 40, radius 12; small 28 x 28, radius 9.
  - `neutral` (default): fill `muted`, icon `foreground`.
  - `selected` (yours, chosen, a vote you cast): fill `secondary`, icon `secondary-foreground`.
  - `attention` (too tight, closed, overdue): fill `warning-tint`, icon `warning-ink`. Always with words beside it.
  - `now`: neutral fill with a 2px `now` ring.
  - `isDashed` (not decided yet: a placeholder stop): no fill, 1.5px dashed `muted-foreground` edge, icon `muted-foreground`.
- **No emoji of Waypoint's own, anywhere** (W-1, from ALL-1a: people choose their event marks, so the app's marks never mix with theirs). Kinds, meals, weather, travel modes, parts of day, categories, roles, badges, form pills and section marks are icons or words (the sweep table above). Emoji appear only as person data: a custom checklist category "Desert gear" with the 🏜️ its author typed, an idea's title, **an event's chosen mark** (Design language 10). The app never puts an emoji on something by itself, not even as a default.
- **Icon tile tones** add an `accent` ring for "just changed" (Design language 12), shown for 4 seconds and never at rest.
- **Waypoint icon map** (never one icon for two meanings on one screen):

| Meaning | lucide |
|---|---|
| Activity | `Ticket` |
| Food & drink, by meal: breakfast or brunch / lunch / dinner / drinks or other | `Coffee` / `Sandwich` / `UtensilsCrossed` / `Wine` |
| Errand (grocery run, pharmacy, pick something up) | `ShoppingBag` |
| Free time | `Armchair` |
| Travel (an event of kind Travel, not a person's way there) | `Navigation` |
| Outing | `Compass` |
| Other (old events only; it leaves the picker) | `Circle` |
| Start of the day at the stay; check-in; check-out | `House`; `BedDouble`; `DoorOpen` |
| Rental pick-up / return | `CarFront` |
| Arrives by air / leaves by air | `PlaneLanding` / `PlaneTakeoff` |
| Arrives by car, train or bus | `Car` / `TrainFront` |
| A path's travel mode (14): drive / walk / bike / scooter / transit / boat / flight | `Car` / `Footprints` / `Bike` / `Scooter` / `TramFront` / `Ship` / `Plane` |
| Change time; starting now | `Clock`; `Play` |
| Before you head out: the block's header / what to wear / weather / not back at the stay | `Backpack` / `Shirt` / `CloudRain`, `Umbrella`, `ThermometerSnowflake`, `Sun` / `House` |
| Undo; put it back (redo) | `Undo2`; `Redo2` |
| Members; a join request | `Users`; `UserPlus` |
| Pace | `Gauge` |
| How we're planning (a member's view) | `Eye` |
| What matters to us (stay criteria) | `Scale` |
| Choose a mark (the emoji picker) | `SmilePlus` |
| Link (website, booking, menu…) | `Link2` (the trip bar's share icon becomes `Share2` so the two never meet) |
| Trip strip notch | none (a dot) |
| Vote, other options | `ThumbsUp` (filled when yours) |
| Money | `Wallet` |
| People, waiting on | `Users` |
| Idea; stay idea | `Lightbulb`; `House` |
| Milestone; named version | `Flag`; `Bookmark` |
| Packing | `Luggage` |
| Photo album | `Images` |
| Checklist | `ListChecks` |
| Getting there | `PlaneLanding` |
| Bookings | `BedDouble` |
| Wallet card | `WalletCards` |
| History | `History` |
| Print | `Printer` |
| Weather | `Sun`, `CloudSun`, `CloudRain`, `Wind` (weather contexts only) |
| Plan with me / Look into this / Find stays that fit | `Route` / `MessageCircleQuestion` / `SearchCheck` (no sparkle icons: an AI action is named by what it does) |
| Ground rule | `ShieldCheck` |
| Trip tag | `Tag` |
| A guide line (what we'd do next) | `Signpost` |
| Boat leg's departure and arrival; a between-stops flight | `Ship`; `Plane` (with `PlaneTakeoff` / `PlaneLanding` on its two times) |
| Several payers | (on hold) `Users` beside "Paid by" |
| Time to plan? and Start planning (J.1, J.2) | `CalendarRange` |
| A row's payer, changeable (E.3) | the payer's 16 `UserAvatar` and a 14 `ChevronDown` |
| Closed expense | `ReceiptText` (its category icon in the row; this one on the card and fold) |
| A first-run step done | `CircleCheck` in `primary` |

### 7. Surfaces, borders and tokens [ALL-4 for "cards are for things"; everything else WAYPOINT spec]

**Rules (the card bullet is ALL-4; the rest is how Waypoint draws it):**
- **The page is the surface.** Lists, routes and sections sit straight on the page, no card around them.
- **A card is only for a real object** that the person would point at: the "Next up" place, an idea with its photo, a stay being compared, the wallet card preview. A card is either photo-first with no border (the photo is its edge) or `card` fill with one hairline. Never a card inside a card, never a card around a list of rows.
- **A quiet block** (radius 16, `muted` fill, no border in light, a hairline in dark) groups a few rows that belong together on a busy page (an event's to-dos; "Before you head out" once the day is under way). At most one per screen. A **toned block** is the same shape at radius 20 in the tint of what it holds (warning or `secondary`), for the one block a screen leads with because it needs the person now (L.1's morning "Before you head out"); never raised, never two on a screen.
- **Raised surfaces** (sheets, drawers, popovers, the trip strip's preview card and the first-run setup card, the only raised thing ever placed on a page, N.2; no floating Add): light, white with a shadow `0 8px 28px -12px rgb(15 23 42 / 0.25)`; dark, the `surface` fill and a 1px top hairline, no shadow.
- **Borders exist on four things only:** fields, cards, the hairline under a sheet's header or over its footer once content scrolls beneath, and dark-mode quiet blocks. Rows, sections and screens never carry one.
- **Tints are three, each with one meaning:** `secondary` (yours, selected), warning (check this: amber, always with words), now (green, only the live signal). The marigold `accent` is kept for "new or just changed": the "New" badge, `FeatureOffer` and the change marker (Design language 12) and the first-run card's progress (N.2). Kind and meal colours are retired (every kind is the neutral tile with its icon).
- **Dark is designed, not inverted:** the page is the brand's night charcoal, raised surfaces one step lighter, text near white, meta at 6:1 or more. Surfaces separate by a lighter fill plus space, never by a border on every row.

**Waypoint tokens** (`waypoint.css`, `html.waypoint-theme` and `.dark`; contrast measured, WCAG ratio). The brand rows (primary, secondary, accent, muted, border) are Waypoint's Road sign palette, set by the brand and read from `waypoint.css`; where a row below and the file disagree, the file wins:

| Token | Light | Dark | Change from today | Measured |
|---|---|---|---|---|
| `--color-background` (page) | #FFFFFF | **#0E1217** | dark was the site's zinc-950 | fg on page 17.9 / 16.7 |
| `--color-foreground` | #0F172A | #EEF2F6 | new override (was the site's zinc) | |
| surface (`--color-popover`, sheets, cards in dark) | #FFFFFF | **#171C23** | dark was oklch(0.22 0.028 255) | fg on surface 15.2 (dark) |
| `--color-muted` (tile, quiet block) | #F2F5F8 | #1F2630 | light was sky-50, dark slate-900 | |
| `--color-muted-foreground` | #5B6675 | #9AA6B4 | light was slate-500, dark slate-400 | 5.8 / 5.3 on muted (light); 7.6 / 6.9 / 6.2 on page, surface, muted (dark) |
| `--color-border` (hairline) | #E3E8EE | #2A323D | was slate-200 / slate-800 | decorative |
| field edge (`--input-edge`, new) | #CBD3DD | #3A4350 | new | |
| `--color-primary` / foreground | #2E3236 / #FFFFFF | #E9ECEE / #121416 | the brand's road-sign charcoal; dark is its night pair | 12.9 / 15.6 |
| `--color-secondary` / foreground | stone-100 / stone-900 | stone-800 / stone-100 | warm stone neutrals | 16.0 / 13.9 |
| `--color-accent` / foreground | #FFF1C7 / #5C4300 | #3A2E0C / #F6D98A | the brand's marigold | 8.3 / 9.7 |
| warning ink / tint (new `--color-warning-ink`, `--color-warning-tint`) | #9A4B0B / #FDF1E1 | #F2B26B / #2E2213 | new tokens | ink on page 6.2 / 10.2; on tint 5.6 / 8.4 |
| now (new `--color-now`) | #0F7B55 | #34D399 | was emerald-500 inline | 5.3 / 9.8 on page |
| route rail (`--route-rail`) | #D5DCE5 | #3A4350 | new | decorative |
| route path (`--route-path`) | #5B6675 | #9AA6B4 | new (the muted ink) | 5.8 / 7.6 |
| `--subview-backdrop` | primary 8% into page | #080B0F | lighter mix in light | |

`npm run check:apps` keeps measuring the paired tokens; the new warning and now tokens join its list.

### 8. Affordances: one meaning each [WAYPOINT spec; 8.4's quietness is ALL-2, its chip shape W-2]

1. **A checkbox ticks.** On a row that has details (a to-do), the box ticks and the words open it; the row never ticks on a tap of its words. On a row with nothing behind it (a shopping line, a packing suggestion), the whole row ticks and there is no chevron. (This narrows `design-ux.md` "A checkbox in a list row…", which made the row tick and a chevron open.)
2. **A chevron opens** a sheet or a page. A row with nothing behind it has none; a row that does the thing itself has none.
3. **A filled button acts**, one per screen or sheet, at the bottom on a phone.
4. **Pills answer** a question (40 tall). **Thin pills filter** a list (32). **Dashed chips add a field** inside a form (`AddFieldChips`, `SuggestionChips`, `RevealChip`). **Action chips do one small thing where it is needed** (`ActionChips`, existing: a solid `muted` fill, an icon and a word, 32 tall, radius full): "Add dinner" under a meal notice, "Plan Sat with me" on an empty day, "Navigate" on the Next up card, "Change time" on an event. They replace every underlined text link that acted (the earlier "Add dinner · Hold the spot" read as text). The four never look alike.
5. **A time changes through one "Change time" control**, never a row of steps on the page: an action chip in the event's details that opens the Change time sheet (Board 3.7b) with quick shifts, any amount, "Also shift what follows" and Starting now. It saves on its button and leaves a toast with Undo. (the earlier −30 −15 +15 +30 row was too rigid and took a row of the budget.)
6. **A dashed outline means "not decided yet"**: a placeholder stop, an add card, a path that is only estimated.
7. **Amber means check this**, and always carries its words ("40 min drive · 30 min between").
8. **One way to add per screen.** Where adding is the screen's job (Timeline, Ideas), the add is a field at the top (quick add, the drop field) with a `+` at its end for the longer ways; on Expenses it is a small `secondary` button "Add expense" at the right of the display title, which moves into the trip bar as a `Plus` icon button once the title scrolls under it (E.1). Nothing floats (W-3): the earlier `FloatingAction` sat over a row's amount. Never two adds on one screen.
9. **Every quick-pick row ends with "Other"** (ALL-12, W-7): a thin pill "Other…" (or, for a time, the figure itself with its `Pencil`) that takes any value on the same step: a native time picker, a minutes field, a day calendar or a percent field. Board 3.15 lists every row.

### 9. The route [WAYPOINT spec; W-4 for the to-do tone]

How a day is drawn on the Timeline, on Overview's "Rest of today", inside an outing and in the form's "where it fits" preview. One component (`RouteRail`, shared, no trip words; see redesign/UX.md).


- **The rail column** is 48 wide at the page's left gutter (x 20 to 68); the rail is a 2px `--route-rail` line on its centre (x 44). Text starts at x 80.
- **A stop** (an event with a time): an **82** three-line row (Design language 4). Its 40 mark (Design language 10: the event's image, else its chosen emoji, else its kind's icon) is centred on the rail. Right of it: the time line (meta, weight 500: "7:30 PM", or "8:00 AM to 12:30 PM"), the title (row title, one line, cut), one meta line with the single most useful fact (the place's name, "Arrive by 6:15 AM", "Closed by 9 PM that night" in warning ink; cut, never wrapped), and a chevron. A stop the viewer isn't part of shows the people on its meta line ("Theo, Jordan").
- **The to-do pill.** A stop with open to-dos due before it that the viewer can tick (theirs, Anyone's, Everyone's) carries a 24 pill at the right end of its time line, before the chevron's column: 14 `ListChecks` and **"2 to do"**. It is the only filled shape on a stop, so it catches the eye while the route scrolls past. Tone: warning tint and ink when the first of them is due within 24 hours ("by 6:15 AM" tomorrow), `secondary` otherwise. A tap on the pill opens the stop's to-do sheet (Board 3.7c); a tap anywhere else on the row opens the event, whose details also list the open to-dos first. Done ones never count; at zero the pill goes.
- **The path between two stops**: where two consecutive stops both have a place, the rail between them is drawn as a **dashed curve** (2px, dash 4 gap 4, `--route-path`): it leaves the bottom of the first mark, bows 14px to the right over the segment's height, and returns to the top of the next mark, like a road on a map. Its label sits 8px right of the bow's widest point, small (13/18) with the **leg's travel mode** as a 14 icon and in its words: "18 min drive" (`Car`), "6 min walk" (`Footprints`), "14 min bike ride" (`Bike`), "9 min scooter ride" (`Scooter`), "25 min transit" (`TramFront`), "20 min boat" (`Ship`), "1 h 5 min flight" (`Plane`). **The mode defaults from the distance** (walk when the walk is under 15 minutes, drive otherwise; tech confirms which modes the routes service times) and **a person changes it on the leg** by tapping the path (Board 5.1); a mode someone chose is remembered on that leg. A transit leg with no service time asks for its minutes once in the leg sheet; a boat leg carries its departure and arrival ("Ferry 2:00 to 2:40 PM", `Ship`), and a flight leg is a real flight with its number ("AS 1240 · 1:15 to 2:20 PM", `Plane`) (Boards 5.1b, 5.1c). The rail's solid line resumes only where there is no path (between a stop and a light marker, or past a stop with no place).
- **Too tight**: when the travel time is longer than the gap between the first stop's end (its start plus 1 hour when it has no end) and the next stop's arrive-by or start, the curve and its label turn warning ink and the label reads **"40 min drive · 30 min between"**, always in that one form (mode words, a dot, the minutes between). An errand with no end counts as 30 minutes; any other stop with no end gets no warning on the route (the time step warns on more: Board 3.6). Never a block; never a sentence.
- **A long gap**: when the time left after the drive is 2 hours or more, a second small line under the label reads "Free until 4:00 PM". (This is the free-time connector rule, fixed: see "Free time on the route".)
- **Starting from the stay**: when the day's first stop has a place, the route opens with a small 28 tile (`House`) and the stay's name in small type ("Arcadia house"), and the first path's label is the drive from there ("12 min drive"). No start marker on a day whose first stop has no place.
- **A light marker** (arrival, departure, check-in, check-out, rental pick-up and return): a 10px ring (2px `--route-path`) on the solid rail, one small line with a 14px icon: "Jordan lands · 5:05 PM", "Check in · Arcadia house · 4:00 PM". 36 tall, lighter than a stop, never a path endpoint. **Every marker that names a thing opens it**: the whole line is a 40-tall hit area with a 14 chevron at its end; "Check in · Arcadia house" opens the stay's details, "Rental pick-up · Enterprise" the rental's (Board 5.6), "Jordan lands" Jordan's travel. Three or more arrivals on one day fold into one marker, "4 arriving · 3:40 to 6:00 PM", with a chevron-down: a tap opens the individual markers in place on the rail, and the last of them is a small "Arrivals details" link to the arrivals sheet (the logged fold, kept; the owner liked seeing arrivals on the route, so unfolding keeps them there; product's draft opens the sheet directly, raised under Needs). Status in the line on travel day: "Jordan lands · 5:40 PM · 35 min late" (warning ink).
- **A placeholder stop** (a **pencilled-in** stop, product's name: title, day, part of day or a time, no place: "Dinner · Sat evening"; the words "hold a spot" appear on no screen, see Board 3.3): the dashed (`isDashed`) icon tile with its kind's icon (or its chosen emoji); the time line reads the part of day or the meal ("Evening", "Lunch"), never a clock time it wasn't given; the title in row title; the meta line "To decide" in `muted-foreground`; a chevron. It sits where its part of day starts or where its meal usually sits (a dinner at 7:00 PM, the trip's dinner default). No path to or from it: the path from the stop before to the stop after is drawn past it, as a dashed curve that bows round the hollow tile, its label on that one curve.
- **A stop with no time** ("Not timed yet": the what is known, the when isn't) is not on the rail: such events sit in a short list at the top of the day, under the day's notice or "To do on" block and above the route, headed "Not timed yet" (section type at 16/22 600), as plain one-line rows with a 28 kind tile and a chevron.
- **An outing** on the rail is one stop with the `Compass` tile, "1:00 to 5:00 PM", the outing's name, and the meta line naming its first stops ("Heard Museum, Cartel Coffee Lab +1"). Its own stops are drawn as a smaller route (28 tiles, 36 rows) inside its sheet.
- **Free time on the route**: a free-time event is not a stop. It draws as a **span**: a 4px `secondary` band replacing the rail from its start to its end, labelled once at its top in small type ("Free afternoon · 1:00 to 5:00 PM"). Events that fall inside it (an outing, someone's own thing) are stops placed on the band in time order, side by side in time but never joined by a path to each other (they are parallel: different people). The path **into** a span runs from the last placed stop before it to the viewer's first stop inside it (or the earliest one when the viewer is in none), and its label names that stop when the span holds more than one ("40 min drive to Exploring downtown"). A free-time event never starts or ends a path.

- **To-dos are never on the rail, and a to-do due before an event never sits at the top of the day** (reverses the earlier "To do on Fri" block for these). It is shown by its stop's to-do pill. The day carries **at most one notice**, a 44 line under the quick add field (Board 3.11): 28 `ListChecks` tile, meta "3 things still to do before today's events" (in warning tone, a 48 warning-tint band with an `attention` tile and warning-ink words at 500, Board 3.11, whenever the first of them is due within 24 hours or overdue, exactly when a pill on that day is warning; quiet otherwise) (another day: "before Sat's events"; one: "1 thing still to do before today's events"), chevron, opening one sheet of the open to-dos grouped by their event (product's rule: any day that has them). **To-dos due that day with no event** keep a small block, headed "To do on Thu" (section 16/22 600, no quiet fill, at most three then "2 more"), above the route.
- **"Now"** on a live day: the current stop's mark takes the `now` ring and the rail above it is drawn in `--route-path` (done), below it in `--route-rail`. Past stops' titles stay `foreground` (no strike, no fade: a person reads back). The floating Now pill is gone (it covered rows). On the live Timeline, "now" is that ring plus a 1px `now` tick across the rail at this minute; when the current stop is scrolled out of view, the sticky day header (title row) shows one small action chip at its right, `Locate` 14 "Now", which scrolls the current stop to 120 from the top. Nothing floats over the route (Board L.2). The trip strip (Design language 11) is the live Overview's, not the Timeline's, whose date strip already moves through days.
- **An empty day** (nothing that counts: arrivals, stays, the rental and errands don't; a pencilled-in stop does) draws the rail from the stay with one hollow row, "Nothing on Sat yet", opening a small "Fill Sat" sheet, and under it a guide line and up to two ideas that would fit (Board 3.9), never a stack of buttons; consecutive empty days in the All view fold into one row ("Sat and Sun: nothing yet").

### 10. A thing's mark: image, else chosen emoji, else icon [ALL-5 for the order; WAYPOINT spec for the events and the set]


- **[ALL-5]** Where a person's own thing (an event, a project, a goal) is drawn with a square mark, the mark is, in this order: **its image** (a photo the thing has, cropped to fill the square with `object-cover`, radius 12 at 40, 9 at 28), else **the emoji the person chose** (centred, 22px in a 40 tile, 16px in a 28, on the `neutral` tile fill), else **its kind's icon** in the neutral tile. The tile's tones (selected, attention, now ring, dashed) wrap whichever of the three is shown. The app's own chrome (sections, rows the app makes, notices) stays icons only.
- **[WAYPOINT spec; the picker is shared]** A chosen emoji comes from a **curated picker** (`EmojiPicker`, new, shared: the caller supplies its categories, its suggested row and the title it reads; Board 3.13), with "Type your own" (the existing `EmojiField`) last. Nothing gets an emoji by default: the picker's suggested row is worked out from the kind and title, but nothing is saved until the person taps one.
- **[WAYPOINT spec]** An event's image is the cover from its website's link preview (decision) or a photo the person adds in the edit form. It shows on the route stop, the event's hero, the Next up card and the trip strip's preview. An event with an image and a chosen emoji shows the image on the route (unless its photo switch is off) and the emoji beside the title in its details (so the choice is never lost). **A photo shows once per screen**: where the event's hero is drawn, the title line carries no photo mark (prototype drew Barrio Café's photo as the hero and again beside the title); only a chosen emoji sits there, and with no emoji the title stands alone. A pencilled-in stop is always its dashed tile. Stops on a route with images: at most one image per stop, never a strip.
- **[WAYPOINT spec]** The curated set is product's (redesign/PRODUCT.md Step 3, "An event's mark": about 60 in six categories, Food & drink, Outdoors, Culture and fun, Getting around, Errands, Rest and celebrate, one emoji never in two). The picker is titled **"Choose a mark"**, opens on the event's kind's category, and leads with "Use the default" (the kind's line icon, refined by the title's words: product's word list, so "Camelback hike" is `Mountain` and "Exploring downtown" `Footprints` without anyone choosing). The suggested row (first, unlabeled) is worked out from the same words: "hike" 🥾 ⛰️ 🌵; "coffee", "brunch", "breakfast" ☕ 🥐 🥞; "taco" 🌮; "pizza" 🍕; "grocer", "market" 🛒; "game", "spring training" ⚾; else the category's first six. When the event has a photo, the sheet's last row is an `AppToggle` "Show the photo on the route" (on); off, the chosen emoji (or the default) shows instead.

### 11. The trip strip: a progress bar you can scrub [WAYPOINT spec]


Today's "Day 2 of 4" bar (`TripProgressBar`) stays and becomes interactive (product: "The trip scrubber"). Boards S.1 and S.2.
- **Where.** Docked on top of the bottom nav on the **live Overview only**, from the first day of the trip to the last (before the trip, Overview's "in 11 days" says it; after, the album does; not on the Timeline, whose date strip already moves through days). It shares the nav's surface (one raised surface 56 + 64 + safe area, the hairline on top in dark only), so it is always in reach while Overview scrolls and never floats over a row: the page's scroll ends 24 above it.
- **Anatomy (56).** Line 1 (20, at y +8): small "Day 3 of 4" in `foreground` 600 and, after a dot, "Sat" in `muted-foreground`; at its right small "Sun 14" with a 14 `Flag`. Line 2 (at y +36): the **track**, 4px, radius full, from the 20 gutter to the right gutter: done part `--color-now`, the rest `muted`. On it, the **notches**: a 4px dot per notch in `muted-foreground` (`foreground` once passed), with a 10px gap at each day boundary (the track breaks there, so days read as four short segments), and the **knob** (16 round, `now` fill, 2px page-coloured ring) at this minute. The whole strip is the hit area (the knob's own is 44).
- **How fine the notches are** (product's rule). One per event the viewer is in, plus their own arrival and departure; drag snaps event to event with a light haptic tick, a stronger one crossing a day. When notches would sit closer than 12px (about 23 at 320 wide, 26 at 390: a long trip), the notches become **days only** and the preview lists that day's first three events. A day with nothing for the viewer keeps one notch.
- **Scrubbing.** Drag anywhere on the track: the knob follows the finger and snaps; a preview card rises above the strip (S.2) and changes at each notch; the screen under it doesn't move. On release the card stays **4 seconds** and fades (200ms), and the knob glides back to now with it. A tap on the card opens that event's details; letting go never navigates.
- **What the preview holds** (S.2), four facts and no buttons: small "Sat, Mar 13 · Day 3"; the event at the knob as one route stop row (its mark, "1:00 PM · Exploring downtown", meta its first stop "Heard Museum"); one meta line "Then 7:00 PM Dinner at Tacos Chiwas" (the next that day); one meta line with a 14 `House` "Arcadia house · 81°" (that night's stay and the day's high). On a days-only notch: the day line, then its first three events as 36 one-line rows with 28 marks, then the stay line. A day with nothing for the viewer: "Sun, Mar 14 · nothing for you yet" and the stay line.
- **Keyboard and screen readers.** The strip is a `role=slider` whose value text is the preview's first two lines ("Sat, Mar 13, 1:00 PM, Exploring downtown"); arrows step event by event, Page Up and Down day by day, Escape returns to now.
- **Budget.** The strip is chrome and is not counted. Its preview is a raised card with no button.

### 12. Motion: how a watched change lands [WAYPOINT spec for ALL-6 and W-5]

Three durations and one curve, so every change in the app moves alike. Tokens in `waypoint.css`: `--motion-quick` **160ms**, `--motion-move` **240ms**, `--motion-settle` **320ms**; easing for things arriving `--ease-arrive: cubic-bezier(0.2, 0, 0, 1)` (fast out, soft landing), for things leaving `--ease-leave: cubic-bezier(0.4, 0, 1, 1)`.

 **With AI planning help on hold** (owner, Dec 4), the motion, the tint and the change line stand for every other watched change (an event added, moved or removed, a to-do ticked, a vote, an arrival, an expense marked paid); the planning-setting examples below ("Alex changed Sat to Easy", 7.9a) wait with the hold, and the builder's reference moment is "Sam ticked Sign the ATV waiver" landing on the ATV tour's pill and in its to-do sheet.

**What counts as a watched change:** something someone else did that lands on the screen the viewer has open (a listener update not caused by this device): a planning setting changed (days, pace, what to plan, food wishes, ground rules), picks added by Plan with me, an event added, moved or removed on the day shown, a to-do ticked by someone else, a vote count, an arrival's status, an expense marked paid. The viewer's own taps already move (their toast says what happened) and get no marker.

**The four motions:**

| Change | What moves | Timing |
|---|---|---|
| A value changes in place ("A mix" → "Easy", a time, a count) | The old words slide up 6px and fade out, the new slide in from 6px below and fade in; a `NotchedSlider` knob glides to its new notch; a number counts over (each digit rolls) | out `--motion-quick` leave, in `--motion-move` arrive, 40ms overlap |
| A row appears (a ground rule, a stop, an idea) | The space opens (height 0 → its height), then the row fades in and rises 8px; the rows below slide down with the space | height `--motion-move` arrive; content `--motion-quick` arrive, starting 80ms in |
| A row leaves | It fades out in place, then the space closes | fade `--motion-quick` leave; close `--motion-move` arrive |
| A row moves (an event to another time on the day shown) | It travels to its new place (a FLIP transform); the rows it passes make way | `--motion-settle` arrive |

**The mark, after it lands** (the part a half-attentive watcher catches):
- **Tint.** The changed row's background takes the `accent` tint (light #FFF1C7, dark #3A2E0C) under its full width at radius 12, fading in over `--motion-quick` the moment the motion starts, holding **4 seconds**, then fading out over 1200ms (ease-out). A stop's mark gets the 2px `accent` ring for the same 4 seconds instead of a background (the route has no row fills).
- **Who changed what.** A **change line** (32, Design language 4: 20 avatar, small 500 text in `accent-foreground`, the `accent` tint pill) appears at the top of the surface the change is on, saying it in the planner's words: **"Alex changed Sat to Easy"**, "Alex added a ground rule: No stairs", "Alex added 2 events with Plan with me", "Sam ticked Sign the ATV waiver". It stays **6 seconds** and fades over `--motion-quick`; it then leaves behind, in that surface's meta line, a quiet record: "Updated 9:47 PM · Alex changed Sat to Easy", until the next change. So someone who looked away for longer still reads what changed last.
- **Several at once.** Changes landing within 2 seconds of each other are one line ("Alex changed 3 things") and every changed row tints together; a tap on the line lists them in a small popover.
- **Off-screen.** A change below the fold tints its row when it scrolls into view (once, within 60 seconds), and the change line carries a 14 `ArrowDown` or `ArrowUp` pointing to it, which scrolls there (the line stays pinned under the surface's header while it shows; 7.9a).
- **Screen readers.** The change line is announced once through a polite live region; the tint is never the only signal.

**Reduced motion** (`prefers-reduced-motion: reduce`): nothing slides, grows, rolls or travels; new values and rows appear at once. The tint still appears (no fade in), holds 4 seconds and fades out over 200ms of opacity only; the change line still appears and stays 6 seconds. So the "what changed" survives with no movement.

**Never:** a bounce, a shake, a flash faster than 3 times a second, motion on the viewer's own change beyond the existing toast, a change line on a sheet the person is typing in (it waits until the field loses focus).

---

## How to use the canvas (sticky note)


The first board is clickable. Bottom bar: **Overview · Timeline · Expenses** (as today). Ideas is first-class by place, not by tab: it fills Overview's second block while the group is ideating, sits in Overview's doors row after that, and feeds placeholders, Other options and Plan with me. Two tweaks change the whole app:
- **Viewer:** Alex (the planner, Admin) / Jordan (a friend, Editor).
- **Phase:** New trip (Sun, Jan 17) / Joining (Wed, Jan 20) / Ideas (Sat, Jan 30) / Planning night (Wed, Feb 24, 9:40 PM) / Before the trip (Sun, Feb 28, 10:00 AM) / The night before (Fri, Mar 12, 9:00 PM, viewing Sat) / Arrivals day (Thu, Mar 11, 2:10 PM) / Live morning (Sat, Mar 13, 7:00 AM) / Live (Sat, Mar 13, 10:40 AM) / After (Mon, Mar 15, 9:00 AM).
- A **Light / Dark** switch.
- **Viewer** gains Theo (Editor) for the Expenses close-out (E.2).

The left panel lists the **Journeys** (each a button that jumps to its first screen) and, for the screen shown, **what it replaces** and **its gate**. Every static board after it names its viewer, phase and moment in its title note. Rows are grouped by journey, in the order the trip is lived: ideas, planning, before the trip, arrivals, live, after.

---

## The example trip (every board uses these facts)


Check every figure against this table before publishing. Times are MST (Arizona keeps no daylight saving).

| Fact | Value |
|---|---|
| Trip | **Phoenix Weekend**, Thu Mar 11 to Sun Mar 14, 2027 (Day 1 to Day 4), city Phoenix, Arizona. Tags: **Friends**, **Spring training** |
| People (5) | **Alex Rivera** (you on planner boards, Admin), **Sam Kim** (Editor), **Jordan Tate** (Editor; you on friend boards), **Priya Mehta** (Editor), **Theo Lopez** (Editor, lives in Phoenix) |
| Getting there | Alex and Sam: Alaska **AS 612**, SEA 12:55 PM to PHX 3:40 PM, Thu Mar 11 (booked Jan 25). Jordan: Southwest **WN 1477**, DEN 3:05 PM to PHX 5:05 PM (added Feb 18). Priya: driving from Los Angeles, about 6:00 PM (added Feb 20, 6:12 PM). Theo: lives here (Feb 10) |
| Going home | Alex and Sam: **AS 613**, PHX 2:15 PM, Sun Mar 14. Jordan: not added yet. Priya: driving, after brunch |
| Ideas (Sat Jan 30) | Food & drink: **Pizzeria Bianco** (Jordan, 4 votes), **Tacos Chiwas** (Sam, from an Instagram link, 3 votes), **Barrio Café** (Alex, 2 votes). Activities: **Camelback hike** (Alex, 4 votes), **Cubs spring training** (Theo, "Sat afternoon", 3 votes), **Desert Botanical Garden** (Priya, 2 votes), **Hole in the Rock** (Priya, 1 vote). 7 event ideas. On the plan already: none (the plan holds 0 events on Jan 30) |
| Stay ideas (3, for all 3 nights, Thu to Sun) | **Arcadia house** (Airbnb link, Sam): $1,560 total, **$104 a night each**, sleeps 8, 4 bedrooms, 5 beds, 3 baths, 15 min to downtown; shortlisted; 4 votes (Alex, Sam, Jordan, Priya). **Old Town casita** (Vrbo link, Priya): $1,320, **$88 a night each**, sleeps 6, 3 bedrooms and a sofa bed, 2 baths, 22 min; shortlisted; 1 vote. **Hotel Valley Ho** (hotel site, Jordan): 2 rooms, $1,890, **$126 a night each**, 18 min; 0 votes |
| Stay criteria (the group's, 6) | Must: **A bed each** · **Up to $110 a night each** · **Pool**. Nice: **Kitchen** · **Parking for 2 cars** · **At most 20 min to downtown**. Marks: Arcadia meets all 3 musts and 3 of 3 nice. Casita misses A bed each (the sofa bed), 2 of 3 nice (22 min). Valley Ho misses Up to $110 a night each, 1 of 3 nice (no kitchen, paid valet parking marked not met) |
| Stay | **Arcadia house** booked Feb 2: 4521 E Calle Ventura, Phoenix, AZ 85018, check-in Thu 4:00 PM, check-out Sun 11:00 AM, $1,560 paid by Alex, **$312 each** |
| Rental | Enterprise, PHX Sky Harbor Rental Car Center, **Toyota Sienna** (photo: a silver Sienna in a driveway), pick-up Thu 4:15 PM, return Sun 12:30 PM |
| Day 1 Thu | arrivals (above), check-in 4:00 PM, pick-up 4:15 PM, **5:15 PM Grocery run** (Errand) at Sprouts Farmers Market, 4 min from the stay, Alex and Sam; **7:30 PM Dinner at Pizzeria Bianco** (623 E Adams St), 16 min drive from Sprouts |
| Day 2 Fri | **6:30 AM Camelback hike**, Echo Canyon Trailhead, arrive by **6:15 AM** ("The lot fills by 6:30"), 12 min drive from the stay, What to wear: Active. **9:30 AM Brunch at Snooze**, 9 min drive from the trailhead. **4:00 PM Desert Botanical Garden**, 10 min drive from Snooze. **7:30 PM Dinner at Barrio Café**, 14 min drive from the garden, Smart casual, open until 10:00 PM |
| Day 3 Sat | **8:00 AM to 12:30 PM ATV tour**, Sonoran Trail Rides, Cave Creek, arrive by 7:45 AM, 42 min drive from the stay; Other options: **Desert Wolf Tours** ($165 a person, added by Sam Feb 26). **1:00 to 5:00 PM Free afternoon** (free time). Inside it: **Exploring downtown** outing 1:00 to 5:00 PM (Alex, Sam, Priya): Heard Museum 1:30 PM, Cartel Coffee Lab (no time), wander Roosevelt Row (no place); and Theo's **Cubs spring training**, Sloan Park, Mesa, 1:05 PM (Theo, Jordan). ATV tour to Exploring downtown's first stop: **40 min drive · 30 min between** (amber); to Sloan Park: **55 min drive · 35 min between** (amber). No dinner until the Live phase: at 10:45 AM Alex pencils in dinner, **"Dinner · Sat evening"** (placeholder), and at 10:50 AM picks **Tacos Chiwas** at 7:00 PM through Plan with me |
| Day 4 Sun | **9:00 AM Brunch at Matt's Big Breakfast**, check-out 11:00 AM, rental return 12:30 PM, AS 613 leaves 2:15 PM |
| Meal times | A dinner with no time said takes **7:00 PM** (the trip's dinner default); every dinner the group chose a time for is **7:30 PM** (Pizzeria Bianco, Barrio Café). Tacos Chiwas takes 7:00 PM because it came from a placeholder with no time |
| Checklist (12: 4 done, 8 open) | Open: Book the ATV tour (Bookings, Alex, due Mon Mar 1, for ATV tour); Reserve Barrio Café for 5 (Bookings, Sam, due Fri Mar 5); Buy Cubs tickets (Bookings, Theo and Jordan, due Mon Mar 8, for Cubs spring training); Check driver's license expiry (Documents, Alex and Sam, due Wed Mar 10); Pick up the pool key (Logistics, Priya, due Thu Mar 11); Download the trail map (Logistics, Anyone, **before Camelback hike: due Fri Mar 12, 6:15 AM**, its arrive-by); Bring a headlamp (Packing, Alex, private, no due day, linked to nothing: a private to-do never links to an event); Pack swimsuits (Packing, Everyone, no due day). Done: Book Arcadia house, Book the rental minivan, Ask Theo for the lockbox code, Make the dinner list. Saved custom category: **🏜️ Desert gear** (empty) |
| Alex's open to-dos (Feb 28) | 5: Book the ATV tour (due tomorrow), Check driver's license expiry, Download the trail map (Anyone), Bring a headlamp (private, Packing), Pack swimsuits (Everyone) |
| Jordan's Needs you (Feb 28) | **For you, 5 rows** in order: How are you getting home? · Download the trail map (Anyone, before Camelback hike: due before an event ranks above dated) · Buy Cubs tickets (due Mon, Mar 8) · Other options for ATV tour (1 option open; Jordan is on the ATV tour) · **Pack 3 things · swimsuit, sunscreen, hat** (one row: the Everyone to-do "Pack swimsuits" plus the two weather suggestions for sun and 84°). **Money, 1 row:** Pay Alex $312 · The stay |
| Alex's Needs you (Feb 28) | **For you, 6 rows:** Book the ATV tour (due tomorrow) · Download the trail map (before Camelback hike) · Check driver's license expiry (Wed, Mar 10) · Other options for ATV tour · Pack 3 things · swimsuit, sunscreen, hat · **Set up a shared album** (Admins, no album link yet). **Money, 1 row:** Owed to you · $936 from 3 people. **Waiting on, 1 row:** 2 people have things left |
| Waiting on (Alex, Feb 28) | **Jordan** · way home. **Sam** · Reserve Barrio Café for 5 · due Fri, Mar 5. Theo's and Jordan's Cubs tickets (due Mon, Mar 8) are 8 days out, past the 7-day window, so not counted; Priya's pool key (Mar 11) likewise. Money is not here: **Owed to you** is Jordan $312, Priya $312, Theo $312 = **$936** (Sam marked his repaid Feb 26) |
| Day 3 expenses | ATV tour deposit **$410**, paid by Alex. Cubs tickets **$232** expected (Theo, 2 x $116). Day total **$642**: paid $410, expected $232 |
| Ground rules (Plan with me, remembered on the trip) | "No stairs" (added by Alex Feb 24: Priya's knee), "Back at the house by 10 PM" (Feb 24), "Nothing over $40 a head for meals" (added Sat Mar 13 10:48 AM) |
| History log | Sat Feb 20 6:12 PM milestone **Everyone's travel is in** (product's name; Jordan's way home is not needed for it). Sun Feb 21: **7:10 PM Alex started planning and added 1 idea** (Dinner at Pizzeria Bianco, one entry, from Start planning), Brunch at Matt's Big Breakfast (7:12 PM), Grocery run (7:14 PM). Wed Feb 24: 9:40 PM Alex added Brunch at Snooze; 9:41 Sam added Camelback hike; 9:43 Alex added Dinner at Barrio Café (Sat 7:30 PM); **9:46 Alex added Desert Botanical Garden** (Fri 4:00 PM, from "Fill Fri" → From your ideas); **9:47 Alex added ATV tour** (Sat 8:00 AM to 12:30 PM, by quick add; Plan with me is on hold); 9:49 Alex added Exploring downtown; 9:52 Alex moved Dinner at Barrio Café to Fri; **9:58 PM version "After the group call"** (Alex); 10:02 PM Alex added Free afternoon. Thu Feb 25 7:02 PM Theo added Cubs spring training. So on Feb 28, "After the group call" has **2 changes since: 2 added** (Free afternoon, Cubs spring training). Milestones still to come: **Before the trip started** Thu Mar 11 12:00 AM; **Morning of Day 2, 3, 4** at 5:00 AM each day (listed only when something changed since the point before) |
| "Already set" on planning night | At Feb 24, 9:44 PM (Plan with me boards): Arcadia house, the rental, 4 ways there and **6 things** ("plan" is only the whole itinerary): Pizzeria Bianco, Grocery run, Matt's Big Breakfast, Brunch at Snooze, Camelback hike, Barrio Café (still on Sat at that moment). Alex switches meals off ("the dinners are set"); Plan with me returns 2 slots, **Sat morning** (main ATV tour) and **Fri afternoon** (main Desert Botanical Garden), Alex keeps both: "Add 2" at 9:46 |
| Plan with me run (Feb 24) | Sat morning, main **ATV tour · Sonoran Trail Rides**, why "Your group is up for adventure 4 · back by 12:30". Alternatives: **Hot air balloon · Rainbow Ryders** ("Sunrise, so starts 5:45 AM"), **Musical Instrument Museum** ("Indoors, 25 min"). Fri afternoon, main **Desert Botanical Garden**, why "10 min from Snooze · in your ideas, 2 votes". Alternatives: **Papago Park** ("Free, flat walks"), **Heard Museum** ("Indoors, downtown"). Left out · 1: **Hole in the Rock hike · you said no stairs** |
| Alex's earlier trips (for the trip start, N.1) | **Tahoe Cabin** (Jan 2026): Sam, Jordan, Priya, **Maya Chen**. **Austin for Dev's birthday** (Oct 2025): Sam, Theo, **Dev Patel**. Tags used before: Birthday, Family. So "People from your trips" offers, most trips together first: Sam (2 trips), Jordan, Priya, Theo, Maya, Dev |
| Trip start | Alex creates the trip **Sun Jan 17, 2027**: Phoenix, Arizona; dates Thu Mar 11 to Sun Mar 14 (marked "Still deciding" until the stay is booked Feb 2); picks Sam, Jordan, Priya, Theo; album "Later"; tags typed "Friends", "Spring training". Name defaults to "Phoenix trip"; Alex renames it "Phoenix Weekend" on the last step |
| Joining | Jordan accepts the invite **Wed Jan 20, 8:05 PM**. Ideas then: 2 (Camelback hike by Alex, Arcadia house by Sam). Nobody has entered his travel; he taps "Not now" (his flight comes Feb 18) |
| Album | No link until Alex adds a Google Photos link **Mon Mar 1** (prompted by his Feb 28 row). Live: "Add today's photos" from 6:00 PM each day. After: 3 of 5 have added theirs (Alex, Sam, Priya) |
| Members | **Maya Chen** asks to join **Mon Mar 1, 8:12 AM** (from the trip's share link; a Tahoe friend). Members board is Mon Mar 1, 9:00 AM, so Feb 28 boards are unchanged |
| Event marks | **Images** (website previews): Pizzeria Bianco, Dinner at Barrio Café, Desert Botanical Garden, ATV tour (Sonoran Trail Rides), Dinner at Tacos Chiwas. **Chosen emoji:** Camelback hike 🥾 (Sam), Brunch at Snooze ☕ (Alex; its website gave no preview), Grocery run 🛒 (Alex). **Icons:** Exploring downtown (`Compass`), Cubs spring training (`Ticket`), Brunch at Matt's Big Breakfast (`Coffee`), Free afternoon (band) |
| Links | Dinner at Barrio Café: **Website** barriocafe.com · **Reservation** opentable.com · **Menu** barriocafe.com/menu. Camelback hike: **Website** phoenix.gov · **Trail map** alltrails.com |
| Attire | Camelback hike: Active. ATV tour: Active, "closed-toe shoes". Exploring downtown: own words "Comfy shoes". Barrio Café: Smart casual |
| To-dos due before an event (added Mon Mar 1, after the Feb 28 boards, so their counts are unchanged) | **Sign the ATV waiver** (Logistics, Everyone on the ATV tour, each ticks their own; before ATV tour, **Sat 7:45 AM**; Sam and Priya signed Mar 2). **Print the ATV booking** (Bookings, Alex, before ATV tour). **Buy Heard Museum tickets** (Bookings, Alex, before Exploring downtown, **Sat 1:00 PM**). So on Fri Mar 12, 9:00 PM Alex has **3** open before Sat's events: ATV tour 2, Exploring downtown 1 |
| Sat weather | 64° at 7:00 AM, 81° high by 2:00 PM, sunny; **58° by 9:00 PM** |
| Travel modes | Defaults from distance. Heard Museum to Cartel Coffee Lab **6 min walk**. Cartel Coffee Lab to Dinner at Tacos Chiwas: **15 min drive** (walk 52 min, bike 18 min, transit 31 min shown in its leg sheet; scooter not offered in Phoenix by the service: tech to confirm). Everything else drive, as above |
| Shifting | **Sat 12:35 PM** (after every other live board): the ATV tour ran late. Alex opens Exploring downtown, Change time, picks **"30 min later"**, turns on "Also shift what's after it on Sat": Exploring downtown becomes 1:30 to 5:30 PM and **Dinner at Tacos Chiwas 7:30 PM** (it shares people with the outing); **Cubs spring training stays at 1:05 PM** (nobody on it is on the outing). One history entry (product's wording): "Alex moved Exploring downtown and 1 after it 30 min later". Board 3.7b shows the sheet before the tap; 3.10a shows the entry |
| Pace per day | Remembered per day (Feb 24): Thu **Easy** (travel day: Alex and Sam land 3:40 PM), Fri **A mix**, Sat **A mix**, Sun **Easy** (travel day: AS 613 leaves 2:15 PM) |
| Planning visible to members | Alex's switch "Show everyone how we're planning" is **on** (its default). Jordan sees "Alex is planning Fri and Sat" at 9:45 PM |
| Expected expense close-out | Cubs tickets **$232 expected** ($116 each, priced per person; added by Theo, Sat Mar 13) closes **Sun Mar 14, 12:00 AM** trip time. Theo's Expenses, Sun Mar 14, 9:00 AM: Paid **$1,970**, Expected **$0**, Total **$1,970**; one card asks him for the real cost |
| Alex's idea votes (Sat Jan 30) | Alex has voted on **Pizzeria Bianco, Barrio Café, Camelback hike, Desert Botanical Garden** and the stay **Arcadia house** (all within the vote counts above). Not yet: **Tacos Chiwas** (3), **Cubs spring training** (3), **Hole in the Rock** (1), **Old Town casita**, **Hotel Valley Ho**. So Overview's Ideas (I.0) shows Food: Tacos Chiwas; Activities: Cubs spring training, Hole in the Rock; Stays: "2 to vote on" |
| Jordan's idea votes (Feb 28) | Jordan voted on every idea by Feb 20 except **Hole in the Rock**. The 14-day vote window opens Feb 25, so his For you has "1 idea to vote on" behind See all (not drawn in the earlier five rows: it sorts after them) |
| Watching a change (Wed Feb 24) | Jordan has "How we're planning" open at **9:47 PM**. After the 9:46 run, Alex reopens the setup's pace step and drags **Sat** from A mix to **Easy** at 9:47 PM (the ATV tour starts early; the pace is remembered for the next run), then back to **A mix** at 9:48 PM. The 9:46 run and its Add are unchanged. Board 7.9a shows 9:47 PM. History doesn't record pace (not a plan change) |
| Guide lines | Planning night, Feb 24, 9:30 PM: Sat is empty → **"Sat is empty: start there"**. Feb 28: every day has things; Sat has no dinner (meals watched: lunch, dinner) and Sun has no lunch → **"Sat has no dinner yet"** (the nearest day with a missing meal; Sun's lunch is the second) |
| Brunch at Matt's, one payer (Sun Mar 14) | Several payers are on hold (owner, Dec 4), so the bill below is paid by **Sam alone, $142.50**, entered by Sam at **10:05 AM**, split among Everyone (5), **$28.50 each**: each of the other four owes Sam $28.50. So on Mon Mar 15 Alex's Money reads **"Owed to you · $936 from 3 people"** (Jordan $312, Priya $312, Theo $312: unchanged) and **"Pay Sam $28.50"** (A.1). The several-payers row below waits with the hold. |
| The moment to plan (Feb 2 to Feb 21) | Product's journey (step 3b). **Tue Feb 2**: Arcadia house booked and the dates set; four ideas have votes from at least 3 of the 5 (Pizzeria Bianco 4, Camelback hike 4, Tacos Chiwas 3, Cubs spring training 3) and the trip has 4 days, so Alex's Ideas block leads with "Time to plan? · 4 ideas have votes from most of you"; he taps "Not yet". **Thu Feb 18** (21 days out): the date sign is new since Feb 2, so the card is back, "3 weeks away · 4 ideas have votes from most of you". **Sun Feb 21, 7:08 PM**: Alex taps "Start planning", moves Pizzeria Bianco's chip to 7:30 PM, ticks "Add to Thu" and taps "Start planning with 1 idea" at **7:10 PM**; toast "Planning started · 1 idea added · Undo"; the trip is in planning for everyone from 7:10 PM. Jordan (whose idea it was) gets the one push and opens Overview at **7:11 PM** (J.3). Alex then types Matt's Big Breakfast on Sun (7:12) and the grocery run on Thu (7:14). The trip so far's meta reads "Alex started planning · Feb 21" to Wed Feb 24 |
| The offer per day (J.2) | Product's rule (no AI): at most two a day; most votes first; an idea that named a day on that day; food as a meal on a day with that meal not yet planned. **Thu 11**: Pizzeria Bianco (Jordan · 4) as dinner 7:00 PM, Desert Botanical Garden (Priya · 2; Fri and Sat are full, so an activity may go on a travel day). **Fri 12**: Camelback hike (Alex · 4), Tacos Chiwas (Sam · 3) as lunch 12:30 PM. **Sat 13**: Cubs spring training (Theo · 3, said Sat afternoon), Barrio Café (Alex · 2) as dinner 7:00 PM. **Sun 14**: Hole in the Rock (Priya · 1). Nothing left for "Still in Ideas" |
| The wallet card (W.1 to W.3) | Product's example is **Jordan's** card: **Mon Mar 8, 9:00 AM** (before: "In 3 days", "You land Thu 5:05 PM · WN 1477", "Arcadia house · check-in Thu 4:00 PM") and **Sat Mar 13, 10:52 AM** (during: "Day 3 of 4", next "1:05 PM · Cubs spring training", "Sloan Park · about 55 min from the ATV tour", "Arcadia house"; the 55 min is the leg's stored `typedMinutes`, which Alex typed on Feb 24; with none stored the line would read "Sloan Park" alone, since the card never asks the route service). Jordan's way there WN 1477 DEN 3:05 PM → PHX 5:05 PM Thu; home not added yet. Alex's way home AS 613 PHX 2:15 PM Sun (line 3 on the last day). Stay Arcadia house, 4521 E Calle Ventura, Phoenix, AZ 85018, check-in Thu 4:00 PM, check-out Sun 11:00 AM. Rental Enterprise, Toyota Sienna, PHX Sky Harbor Rental Car Center, pick-up Thu 4:15 PM, return Sun 12:30 PM |
| A bill paid by two (Sun Mar 14) | **Brunch at Matt's Big Breakfast, $142.50**, split among Everyone (5): **$28.50 each**. Paid at the table by **Sam $90.00** and **Priya $52.50** (Sam's card was declined for the full bill), entered by Sam at **10:05 AM**. Dues follow product's rule (each debtor owes the payers **in proportion to what each put in beyond their own share**): Sam is +$61.50, Priya +$24.00, so each of the other three owes **Sam $20.50** and **Priya $8.00** ($28.50 × 61.5/85.5 and × 24/85.5); Sam and Priya owe each other nothing. Netted with the stay, Priya owes Alex $312.00 − $8.00 = **$304.00**. So on Mon Mar 15 Alex's Money reads "Owed to you · $928 from 3 people" (Jordan $312, Priya $304, Theo $312) and "Pay Sam $20.50" (A.1). Drawn on Matt's brunch, not product's $300 Pizzeria Bianco example, because a $300 dinner on Thu would change E.1's and E.2's totals (Paid $1,970, Expected $232) and the Feb 28 Expected figure; the brunch is entered Sun 10:05 AM, after E.2's 9:00 AM board. Tech confirms against `computePairSettlements` |
| Closed-out batches | Expected expenses have no payer until paid, so nothing arrives with one. **At 30** (E.3): the **Coast road** trip (Sat Jun 5 to Mon Jun 14, 30 expected expenses), **Tue Jun 15, 9:00 AM**, Alex (Admin): **12 closed** on the trip and **1 of his own**. Batch 1 "Who paid these?": **9 exact · $1,400** (among them "Ferry to Friday Harbor · $212 total", "Ferry tickets · $164 total", "Whale watching deposit · $96 total", "Zip line · $45 each"; Alex picks Sam for the batch, then changes the deposit's row to himself). Batch 2 "What did these cost?": **3** estimates, $310–$470 ("Dinner at The Willows Inn · $180–$260 total", "Groceries in Friday Harbor · $80–$120 total", "Kayak rental · $25–$45 each"). "Just yours": **1** ("Friday Harbor souvenirs · $35", Alex's personal expense). Card: "What did 13 expenses cost?" · "$1,400 expected and 3 estimates, plus 1 of yours · not counted now". **At 150** (E.4, product's journey): **Big Group Reunion (scale test)**, `BIGGROUP`, 14 days, 150 expenses (half estimates), the morning after its last day, 9:00 AM, **Dana** (Admin): **75 closed** on the trip and **2 of her own**. Batch 1: **55 exact · $8,000** (she picks Lee for the batch, then sets 6 rows to herself and 3 to "Each paid their own": "Mark 55 paid", "46 by Lee, 6 by Dana, 3 each their own"). Batch 2: **20** estimates (she picks Lee for the section, enters 12, sets 2 of them to herself, puts back 2, leaves 6 closed). "Just yours": **2** (she enters both) |
| A boat and a flight between stops | Not on the Phoenix trip (it has neither). Drawn on the **Coast road** trip (Sat Jun 5 to Mon Jun 14, the 10-day scale board): Tue Jun 8, **Anacortes ferry terminal → Friday Harbor**, Washington State Ferries, leaves **10:25 AM**, arrives **11:30 AM**. Fri Jun 11, **Friday Harbor → Seattle**, Kenmore Air **M5 113**, leaves **3:15 PM**, lands **4:00 PM** at Lake Union, for **Alex and Sam** (Jordan and Priya take the ferry back) |

### Counts settled

- **"On the plan · 6" vs 5:** on Feb 28 the ideas on the plan are Pizzeria Bianco, Camelback hike, Desert Botanical Garden, Barrio Café, Cubs spring training: **5**. Tacos Chiwas joins on Sat Mar 13. Ideas still undecided on Feb 28: Tacos Chiwas, Hole in the Rock (2). I.1 reads "On the plan · 5".
- **"3 ground rules" before the third:** at 10:48 AM the trip has 2 rules until Alex adds "Nothing over $40 a head for meals"; 7.7's meta reads "2 ground rules" and becomes "3 ground rules" after the add. L.3 reads "your 2 ground rules" (10:40).
- **Where it fits "2 h 9 min":** the grocery run (5:15 PM, an errand with no end, so 30 minutes) plus the 16 min drive reaches Pizzeria Bianco at 6:01 PM, 1 h 29 min early. Under the 2-hour "Free until" rule, so the path reads only **"16 min drive"**. 3.6 is corrected.
- **Too tight said two ways:** always "40 min drive · 30 min between" (the table's "40 min drive, 30 min gap" and "55 min drive, 35 min gap" now read "40 min drive · 30 min between" and "55 min drive · 35 min between").
- **The outing's "4 min walk":** Wander Roosevelt Row has no place, so no path reaches it; 5.2 drops the label and draws the solid rail.
- **Stop row height:** 82 for a stop's three lines, each cut to one line (Design language 4). Every board's y positions below use 82.
- **"Thu · 2 plans":** "plan" is the whole itinerary only; the per-day block is "The trip so far" with "2 things" (1.1).

### Early contradictions, settled

- **History "8 changes since":** the version "After the group call" (Feb 24, 9:58 PM) now has exactly the rows drawn after it: 2 (Free afternoon, Cubs spring training).
- **"6 plans already set":** counted from the table at 9:44 PM: 6, named.
- **Day 3 $410 vs $312:** $410 is the ATV tour deposit (Day 3); $312 is each person's share of the stay (Day 1, and the Money rows). Day 3's total is $642.
- **Dinner 7:30 vs 7:00:** dinners the group timed are 7:30 PM; 7:00 PM is the trip's dinner default, used only where no time was said (a held dinner, "Add dinner", Tacos Chiwas).
- **"Before the trip" date:** Sun Feb 28, 10:00 AM, so the ATV booking due Mon Mar 1 reads "Due tomorrow".
- **Free-time connector:** a free span is never a path endpoint; the path into it ends at the viewer's own first stop inside it; parallel stops in it are never joined (Design language 9).
- **Arrive-by vs start:** a to-do due before an event is due at the event's arrive-by when it has one, else its start: "Before Camelback hike · by 6:15 AM".
- **Morning of Day N:** 5:00 AM trip time (product's), not 6:00.

---

## Board 0: the interactive shell


**Replaces:** nothing; the clickable frame for the boards below. Gate: the shell follows the easier-planning gate (inside it, these screens; outside it, today's app).

- **Trip bar** (48): back chevron (40 hit area) at the 20 gutter; on every tab but Overview the trip's name centred (row title 16/500); at the right a share icon (`Share2`; `Link2` means an event's link) and ⋯ (40 each, 8 apart). On Overview before and after the trip the bar shows no name: the display title below carries it, and it slides into the bar once scrolled past (`StickyAppBar`, existing). On the live Overview the display title is "Today", so the bar shows the trip's name.
- **Trip menu (⋯)**: Members · History · Print the plan · Add to Wallet · Trip settings. ("Copy for an assistant" is on hold, owner Dec 4; today's Copy as Markdown stays where it is.) Members moves here from a drawer and also stays a door on Overview.
- **Bottom nav** (64 + safe area): three tabs, icon 22 over label 12/16 500: **Overview** (`House`), **Timeline** (`Route`), **Expenses** (`Wallet`). Selected: icon and label `foreground`, a 4px dot above the icon in `primary`; others `muted-foreground`. No tinted pill behind the selected tab. The nav has a top hairline in dark only. **The warning mark is a badge, not a second dot above the icon** (prototype put an amber dot over `House` exactly where the selected tab's dot sits, so on Timeline the bar showed two dots that meant different things, owner): an 8px `warning-ink` dot with a 2px ring in the nav's surface colour, centred on the icon's top-right corner (x +9, y −9 from the icon's centre), the shape every phone uses for "something here", and the accessible name gains ", 1 overdue". The selected dot stays above the icon; the two never meet.
- **Adds:** Timeline's is the quick add field at the top of the day; Ideas' (a `Subview`) is the drop field at its top; Expenses' is a small `secondary` "Add expense" beside its display title that moves into the trip bar as a `Plus` once the title scrolls away (the `FloatingAction` sat over a row's amount; Design language 8.8, Board E.1). Overview has none (Overview asks; it doesn't add).
- **Trip strip** (from Day 1 to the last day, live Overview only): docked on the nav, 56 tall, "Day 3 of 4 · Sat" over a scrubbable track (Design language 11; boards S.1, S.2). The earlier floating Now pill, which covered the route's rows (owner), is gone everywhere: on the Timeline "now" is the stop's ring and a "Now" chip in the sticky day header (L.2). Not counted in the budget.
- **Phase states:** Overview shows N.2 (a member's first landing), I.0 (Ideas phase), J.1 (an Admin, when it's time to plan), J.3 (a member, once the plan has started), 1.1 (friend) or 1.1b (planner) on planning night and before the trip, 4.3 on arrivals day, L.1 on a live morning and L.1b later in a live day, A.1 after. Timeline shows 3.1 (Day 2 before the trip), 3.11 (the night before), 3.9 (an empty day) and L.2 (live, Day 3). Expenses is E.1 (look on today's layout), E.2 once an expected cost closes out.
- **The gate tweak:** a third switch, "Easier planning off", shows today's app for comparison.

---

## How the boards are written


Each board: a title note (viewer · phase · moment), **Replaces**, **Gate**, the layout top to bottom with y positions at 390 x 844 (site header 0 to 56, trip bar 56 to 104 on tab screens; a `Subview` has its own 56 header and no nav), **Fold** (what the bottom edge cuts), and **Count**. Dark is the same layout in the dark tokens; a board notes only what differs in dark. Copy in quotes is the copy on screen.

---

## Fixes (step 1, no gate)

### F.1 The meal notice

*Alex · Before the trip, Sun Feb 28 · Timeline, Day 4 has no lunch* · **Replaces** the tiny "+ No lunch planned" link.
- Inside the day, under the last stop of the morning (Matt's Big Breakfast 9:00 AM), a light line on the rail: a 10px dashed ring and small text "No lunch planned for Sun". Under the text, 8 below, **one action chip** (Design language 8.4): `UtensilsCrossed` 14 "Add lunch". The earlier underlined "Add lunch · Hold the spot" pair is gone.
- "Add lunch" in step 1 opens today's add form on Food & drink, Lunch, 12:30 PM. Once step 3 ships it opens the meal flow (Board 3.3): "Where for lunch?" with a place search, your ideas, and a quiet "Not sure yet? Pencil it in", which makes the "Lunch · Sun · To decide" stop. One chip covers both, so the word "hold" never appears.
- Two missing on one day: "No lunch or dinner planned for Sun" with two chips, "Add lunch" and "Add dinner", 8 apart.
- **Count:** adds 1 thing to the day; nothing filled.

### F.2 Expenses: a day's total on its own line

*Alex · Before the trip · Expenses, Total, Day 3.*
- `SectionDivider` "Sat, Mar 13 · Day 3" (label centred). Under it, right-aligned, small figure line "$642 · $410 paid · $232 expected" (13/18 500, tabular). Rows: "ATV tour deposit" · "Paid by Alex" · "$410"; "Cubs tickets" · "Expected · Theo" · "$232".
- The Paid filter shows the ATV row only and "$410"; Expected shows Cubs only and "$232"; a day left empty reads "Nothing paid yet this day".
- **Count:** title "Expenses" 1 · filled 0 ("Add expense" is a small `secondary` beside the title, not a floating filled button) · things 5 (filter pills, Day 1 divider, 3 rows).

---

## Ideas: the first phase (step 3b)

### I.0 Overview while ideating

*Alex · Ideas, Sat Jan 30, 11:00 AM · the plan has 0 events* · **Replaces** the album banner, Members and Checklist pills, Ideas card, Stays row. **Gate:** easier-planning.
- 104 to 188: display "Phoenix Weekend"; meta "Thu, Mar 11 to Sun, Mar 14 · in 40 days"; below it, small "Friends · Spring training" (the tags; tap opens trip settings for an Admin, nothing for others).
- 220: section "Needs you" is not drawn (nothing for Alex). Instead the phase block leads:
- 220: section "Ideas" with a trailing small link "See all 10".
- 252 to 308: the **drop field** (56, radius 12, field edge): placeholder "Drop an idea: a name, a link, or a few lines", a mic icon button inside its right end.
- **Grouped like Ideas, unvoted first, plainly a sample (B6, ALL-9, W-6).** Replaces the earlier "top 3 ideas" (mixed food and activities, and ideas Alex had already voted on). The section heading reads "Ideas" with the trailing link **"See all 10"**; under it, one small line in `muted-foreground`: **"Ones you haven't voted on yet"** (the sample said in words, so nobody reads three rows as the whole list).
- 300 to 340: **"Food"** as a small group label (13/18 600, `muted-foreground`, no divider: three groups of one or two rows don't need hairlines), then one 64 row: 40 photo (radius 10) · "Tacos Chiwas" · "Sam · 3 votes" · trailing vote button (`ThumbsUp` 20 hollow in a 40 hit area). At most **2 per group**.
- 412: **"Activities"**: "Cubs spring training" · "Theo · Sat afternoon · 3 votes"; "Hole in the Rock" · "Priya · 1 vote". Each vote button hollow.
- 556: **"Stays"**: one 64 row, not cards: three overlapping 40 thumbnails (Arcadia, casita, Valley Ho; 12 overlap) · **"3 stays to compare"** · meta **"2 to vote on · Arcadia house meets every must"** · chevron (opens I.4).
- **What leaves the main view:** a tap on a vote button fills it, the count rises ("4 votes"), and after 1 s the row folds out (240 ms, `--ease-leave`, Design language 12) with the next unvoted idea of that group, if any, sliding in under the label. A toast "Voted for Tacos Chiwas · Undo". A group with nothing left to vote on reads one quiet line in place of its rows: "You've voted on every food idea" (13/18, muted), and once every group reads so, the three groups give way to one 64 row "Ideas · 10" · "You've voted on all of them: see what's leading" · chevron.
- **What decides the two:** ideas the viewer hasn't voted on, in each group, most votes first then newest (product's rule); the drop field above is unchanged. Ideas already on the plan never show here.
- 684: the doors row, no heading: **five** doors (Bookings, Checklist, Ideas, Members, Album), each a 56 icon tile (radius 16) over a 13/18 label, 70 wide. At 320 the row scrolls sideways with the fifth peeking. Below the fold at 390. Album with no link yet opens the album sheet (Board 1.8) at "Set up a shared album".
- **Fold:** under the Stays row. **Count:** title 1 · filled 0 · things 4 (drop field, and the Food, Activities and Stays groups, one each). In dark the photos carry the only colour.
- The drop field here is the same field as Ideas' (I.2): a tap opens the drop sheet.

### I.1 The Ideas screen: Food, Activities, Stays

*Jordan · Ideas, Sat Jan 30* · `Subview` from the door or "See all". **Replaces** `IdeasSection` and its separate restaurant and activity views. **Gate:** easier-planning.
- 0 to 56: subview header, back chevron, no title (the display title follows).
- 80 to 116: display "Ideas"; meta "10 ideas · everyone can add and vote".
- 140 to 196: the drop field (56, one line; a tap opens the drop sheet, I.2). Placeholder follows the view: "Drop a place to eat: a name or a link" / "Drop something to do" / "Drop a stay: a listing link". What is dropped lands in the group it reads as, whatever the view (a pasted Airbnb link on the Food view lands in Stays, and the toast says "Added to Stays").
- 220 to 260: **three views of one thing, one bar** (`Tabs variant='pills'`, as today's separate views): "Food 3" · "Activities 4" · "Stays 3". No "All": food and activities are separate (owner). Opens on the view the person last used on this trip, Food the first time. An empty group's tab stays (so a drop target is visible) and reads "Stays" with no count.
- 284 onward, **Food** selected: rows 80 tall, a 56 photo at left (radius 12; no photo: a 56 neutral tile with the meal icon), title, meta "Fri evening · Jordan", vote at right (`ThumbsUp` 20 in a 40 hit area, count beside it). Order: most votes then newest: Pizzeria Bianco 4, Tacos Chiwas 3, Barrio Café 2. **Activities**: Camelback hike 4, Cubs spring training 3 ("Sat afternoon · Theo"), Desert Botanical Garden 2, Hole in the Rock 1. **Stays**: I.4.
- At the end of a view, once anything is on the plan, a closed fold counted per view. On Feb 28: Food "On the plan · 2" (Pizzeria Bianco "Thu 7:30 PM", Barrio Café "Fri 7:30 PM"), Activities "On the plan · 3" (Camelback hike, Desert Botanical Garden, Cubs spring training): **5 in all** (Counts settled).
- Press and hold a row (an Editor): selection, `SelectionBar` "Add 2 to the plan".
- **Fold:** under the third Food row with room to spare at 390 (Food 3); on Activities after the fourth row. **Count:** title 1 · filled 0 · things 5 (field, tabs, 3 rows).

### I.2 Dropping ideas: the drop sheet grows with what you paste

*Priya, Sat Jan 30, pastes a link and two lines from the group chat* · **Replaces** the earlier one-line field that scrolled sideways (owner). A tap on the drop field opens a `Drawer` grown from the field (the same move as quick add, 3.2), keyboard up.
- Drawer title "Drop ideas"; help line, small, under it: "Read on your device, no AI: names, links, or a few lines".
- **The text box** (`useGrowingTextarea`, existing): starts 3 lines (96) tall, **wraps every line, never scrolls sideways**, grows with its text to 8 lines (216), then scrolls inside. Body 16/24. A long link wraps at its slashes. A Clear `X` (40 hit area) at its top right once it has text; the mic beside it.
- Priya's text: "https://www.instagram.com/p/C9x… tacos chiwas!! / hole in the rock / desert botanical garden".
- **Preview under the box** (appears as soon as the text settles, `useLinkPreview` for the link): one 64 row per idea, `AppCheckbox` in the 40 column at the right (the whole row ticks: nothing behind it yet): the link's row with its 56 photo "Tacos Chiwas" · "Food · from Instagram · Already in Ideas" (unticked: Sam dropped it Jan 28); "Hole in the Rock" · "Activity · Papago Park"; "Desert Botanical Garden" · "Activity · Phoenix". A line with no usable title: "What's it called?" as an inline field in its row.
- Footer stuck to the keyboard: filled "Add 2 ideas". Toast "Added 2 ideas to Activities · Undo".
- A listing link reads "Stay idea · Airbnb · $1,560" and lands in Stays.
- **Count:** title 1 · filled 1 · things 4 (box, 3 rows).

### I.3 An idea's details

*Alex · Before the trip · Tacos Chiwas* · `DetailSheet`.
- Hero photo 390 x 220 (from the link's preview), radius 24 top. 16 below: title "Tacos Chiwas"; meta "Food & drink · added by Sam from Instagram".
- One line: "Open 11 AM to 9 PM" · small "From Google Maps".
- Votes row: `ThumbsUp` filled tile, "3 votes · Sam, Jordan, Priya", trailing "Vote" toggle (filled icon when yours).
- Footer: filled "Add to the plan"; beside it a quiet `⋯` with "Add to a pencilled-in stop" (was "Add to a held spot"), "Add as another option", "Edit", "Delete". ("Look into this" is on hold, owner Dec 4; the menu is four items.) (A friend sees "Suggest it for…" in place of the first two.)
- **Count:** title 1 · filled 1 · things 4 (photo, hours, votes, link row "instagram.com").

### I.4 Stays to compare (the Stays view)

*Alex · Ideas, Sat Jan 30* · Ideas with "Stays 3" selected.
- 140: drop field. 220: tabs with Stays selected.
- 284 to 348: **"What matters to us · 6"** as **one 64 row** (the earlier "What matters" heading with a separate "6 · Change" link read as two things): `Scale` tile · title "What matters to us · 6" · meta "A bed each, Up to $110 a night each, Pool + 3 nice" (cut) · chevron. The whole row opens I.6. With no criteria: "What matters to us" · "Add what you'd compare stays on" · chevron.
- 348 to 368: one small line under it, `muted-foreground`, the screen saying how the ranking is built: "Ranked by what matters to us, using each stay's facts." Tap "each stay's facts" opens a stay's details at its Facts (I.9).
- 392 onward, **stay cards** (real objects, so cards): photo-first, no border, 350 x 196 photo (radius 16), "Shortlisted" small label on the photo's corner in a `surface` pill. Under the photo: title "Arcadia house" (row title 600), meta "Meets all 3 musts · 3 of 3 nice · $104 a night each", second meta "Airbnb · 4 votes", vote button at right.
- The second card begins at 610 (Old Town casita); at the end, a `SectionDivider` "Misses a must · 2" over the casita and Valley Ho with their standing in words: "Misses: A bed each · $88 a night each".
- Hold a card to select; `SelectionBar` "Compare 2". With two or more stay ideas, a quiet action chip `Columns2` "Compare all 3" sits under the "Ranked by" line (so comparing is findable without knowing to hold).
- **Without "Find stays that fit"** (on hold, owner Dec 4; it would have been a 64 row under "What matters to us" for Admins): nothing takes its place. The "Ranked by" line and the "Compare all 3" chip move up 64, so Arcadia's card starts at 328 and its title and meta sit above the fold at 390. A stay is added the way every idea is: the drop field (a listing link reads "Stay idea · Airbnb · $1,560", I.2). With no stay ideas yet, the view's empty state says so in one line under the field: "Drop a listing link from Airbnb, Vrbo or a hotel to compare stays here."
- **Fold:** under Arcadia's meta line at 390. **Count:** title 1 · filled 0 · things 4 (field, tabs, What matters row, Arcadia card).

### I.5 Compare side by side, saying how it is built

*Alex · Arcadia house vs Old Town casita* · `Subview` (full page: comparing needs width).
- 80: display "Compare"; meta "2 stays · Thu to Sun, 3 nights".
- 128 to 176: **how the table is built**, two small lines (13/18, `muted-foreground`, no box), so nobody has to work it out (owner): "Each row is something on **What matters to us**. Each mark comes from the stay's facts: typed by whoever added it, or read from its listing." "What matters to us" is a link to I.6; a tap on any mark opens a small popover saying where that mark came from ("Sam typed 4 bedrooms, 5 beds · Feb 1", "Read from the listing · Jan 31", "Worked out: 15 min drive to downtown", "Nobody has said yet: tap to mark").
- 192: one switch row: `AppToggle` "Only where they differ" (on).
- 248: two columns, each 167 wide with a 16 gap; a third or fourth column scrolls sideways with the next one peeking 24px. Column head: photo 167 x 120 (radius 12), name (16/22 600), price "$104 a night each" (14/20 tabular), "$1,560 total".
- 440 onward: one row per criterion, 48 tall, the criterion's words as a small left-aligned label spanning both columns above the marks (so the columns stay wide): "A bed each · Must", then in each column an icon and a word: `Check` "Yes" in `foreground`, `X` "No: sofa bed" in warning ink, `CircleHelp` "Not known" in muted. Rows shown with the switch on: A bed each, At most 20 min to downtown ("15 min" / "22 min"), Votes ("4" / "1").
- A "Not known" mark in a yes-or-no row carries, for the stay's adder or an Editor, a quiet "Mark it" in its cell's popover. ("Read this listing" there is on hold, owner Dec 4; the popover holds "Mark it" alone.)
- Footer: filled "We booked one…" opens a two-pill question ("Arcadia house" / "Old Town casita") then the stay flow filled from it.
- **Fold:** after the second criterion row. **Count:** title 1 · filled 1 · things 5 (how-it's-built lines, switch, the two column heads as one block, 2 criterion rows).

### I.6 What matters to the group (criteria)

*Priya · Ideas* · `FormSheet` drawer.
- Title "What matters to us"; meta "Everyone can add. Stays are ranked by these, using each stay's facts."
- Section "Must" (16/22 600): rows "A bed each", "Up to $110 a night each", "Pool", each 56 with the author in meta ("Alex"), a chevron opening the criterion's sheet (tier, wording, Remove).
- Section "Nice": "Kitchen", "Parking for 2 cars", "At most 20 min to downtown".
- Add field at the top of the sheet: "Add something that matters", with `SuggestionChips` under it while empty: Free parking, A bed each, Pool, Kitchen, Walkable, Up to $__ a night each.
- After typing: a two-pill question in place "Must" / "Nice", which adds it (a choice advances by itself).
- **Count:** title 1 · filled 0 · things 5 (field, 2 section blocks with 3 rows each counted as 2 groups, plus the first row of each in view).

### I.7 Find stays that fit (AI gate)

*Alex · Ideas, Jan 30* · sheet from I.4. The results are reworked (owner: one of the three weakest screens: a box and an `X` on every row, and a grey "Done" that looked disabled).
- Step 1, confirm: title "Find stays that fit"; body "I'll send Phoenix, Thu Mar 11 to Sun Mar 14, 5 people and what matters to us (6). No names."; meta "Found by an AI on the web: check prices and details on the listing." Footer filled "Find stays".
- Step 2, results (swapped in place with `BackLink`): title "4 stays found"; meta "Tick the ones to add to your ideas."
- Each candidate an **82 row with one control**: the `AppCheckbox` in the 40 column at the **left** (the box ticks), then a 56 photo (radius 12), then three lines: title "Biltmore pool house" · meta "Meets every must · 12 min to downtown" · meta "About $98 a night each". A chevron at the right: **the words open** the candidate's sheet (photo, the six marks each with "From the listing", "Open listing" as an action chip `ExternalLink`, and "Add to ideas"). No `X`, no inline link: a candidate you don't tick is simply not added.
- Rows: Biltmore pool house ($98, 12 min), Arcadia ranch ($107, 16 min), Midtown bungalow ($92, 9 min), Encanto park house ($101, 11 min).
- Footer: filled "Add 2 to ideas" (counts the ticks). With nothing ticked the footer holds one quiet full-width "Close" (a `secondary` button, the same 52 as a filled one, never a small grey chip).
- Nothing found: "Nothing under $110 a night each with a bed each near downtown" with an action chip "Try without that one".
- **Count:** title 1 · filled 1 · things 4 (4 candidates).

### I.9 A stay idea's details: its facts and what fills them

*Alex · Ideas, Jan 30 · Old Town casita* · `DetailSheet` from a stay card.
- Hero photo 390 x 200 (the listing's preview). 16 below: title "Old Town casita"; meta "Vrbo · added by Priya · Shortlisted".
- One line, figure-free: "$1,320 for 3 nights · **$88 a night each** for 5".
- Section "Against what matters to us" (18/24): "Meets 2 of 3 musts · 2 of 3 nice". Rows (56) one per criterion with its mark as icon and word at the right: "A bed each" · `X` "No: sofa bed" (warning ink); "Up to $110 a night each" · `Check` "$88"; "Pool" · `Check` "Yes"; "Kitchen" · `Check`; "Parking for 2 cars" · `Check`; "At most 20 min to downtown" · `X` "22 min".
- Section "Facts": one line "Sleeps 6 · 3 bedrooms and a sofa bed · 2 baths"; under it, small: "Typed by Priya · Jan 30". Then a 56 row `PenLine` tile · **"Edit facts"** · chevron (anyone who may edit the idea). "Read this listing" (the earlier AI row) is **on hold** (owner, Dec 4).
- What fills the facts, said once in the Facts section's empty state: "Type what the listing says. Bedrooms, beds and baths fill in from an Airbnb link's preview." (The link preview's title already carries them, read in plain code: tech's `parseListingTitle`; shown "From the link".) No "have it read", no list of readable sites.
- Footer: filled "Vote" (a filled icon when yours, "Voted · 1"); `⋯` holds Shortlist, We booked this one, Edit, Delete.
- **Count:** title 1 · filled 1 · things 5 (hero, price line, standing line, 2 criterion rows above the fold).

### I.8 Trip tags

*Alex · My Trips and trip settings* · **Replaces** nothing (Issue 30).
- My Trips card: cover photo 350 x 160 (radius 16), title "Phoenix Weekend", meta "Mar 11 to 14, 2027", small line "Friends · Spring training" in `muted-foreground` with a 14 `Tag` icon. No chips.
- Trip settings (Admins): a row "Tags" · "Friends, Spring training" · chevron, opening a sheet: an add field "Add a tag", the current tags as removable rows (56, a trailing `X` 40 hit area), "Your other trips" chips under the field (Birthday, Family). Max three: at three the field hides and a meta line says "Up to three tags".
- New trip flow: an optional step "What kind of trip?" with the same chips and `SkipQuestionButton` (Board N.1, step 5).
- **Count (sheet):** title 1 · filled 1 ("Done") · things 4.

---

## Starting a trip and joining one


### N.1 Starting a trip: five short questions

*Alex · Sun Jan 17, 2027, 8:30 PM · My Trips, "New trip"* · a `QuestionFlow` in a `Subview` (a page-sized sequence). **Replaces** `CreateTripModal` and the empty trip it left (owner). **Gate:** easier-planning (outside it, today's modal).

Every step: subview header with Back and a close `X`; a thin progress line (5 segments, 2px); the question (Title 22/28); the answer; `SkipQuestionButton` under the answers on every step but the first ("Skip for now"); a footer with one button, "Next", and **"Create trip"** on the last step. A choice that is the whole answer advances by itself.

- **1. Where are you going?** `CitySelect` (56) focused, keyboard up. Alex types "Phoe", picks "Phoenix, Arizona". Under it, 16 below, the name field appears, filled: "Phoenix trip" (row title in a field, editable; meta "You can rename it any time"). Footer "Next". Count: title 1 · filled 1 · things 2.
- **2. When are you thinking?** Dreamer UI `Calendar mode='range'` for March 2027 (the rule for picking a range that is its own question). Alex taps Thu 11 and Sun 14. The line under it: "Thu, Mar 11 to Sun, Mar 14 · 4 days" (until both taps: "Tap the first and last day"). Under that, two answer pills, **"Still deciding"** (selected by default) / "These are set", meta under them "Still deciding shows as 'around Mar 11' until you set them". Skip: "We haven't picked dates" (the trip starts with no dates and Overview asks for them). Footer "Next". Count: title 1 · filled 1 · things 3.
- **3. Who's coming?** A section "From your trips" (16/22 600) with 64 rows, most trips together first, each an `AppCheckbox` in the 40 column (the whole row ticks: nothing to open), a `UserAvatar` 40, title "Sam Kim", meta "Tahoe Cabin, Austin for Dev's birthday": Sam (ticked), Jordan Tate "Tahoe Cabin" (ticked), Priya Mehta "Tahoe Cabin" (ticked), Theo Lopez "Austin for Dev's birthday" (ticked), Maya Chen "Tahoe Cabin", Dev Patel "Austin for Dev's birthday". Above the list an add field "Add by email" (56; Enter adds a row at the top, ticked, meta "Invite by email"). Footer "Next", with a small line above it "4 picked · invites go when you create the trip". Count: title 1 · filled 1 · things 5 (field, 4 rows above the fold).
- **4. A shared album?** Body 16/24: "One link where everyone adds their photos." A field "Paste a Google Photos or iCloud link" and, under it, an action chip `ExternalLink` "Make one in Google Photos" (opens Google Photos' new album page; come back and paste). Skip: "Later" (Alex's choice; the album then asks from For you, Board 1.8). Count: title 1 · filled 1 · things 3.
- **5. What kind of trip?** Tags (I.8): add field "Add a tag", chips from earlier trips "Birthday", "Family". Alex types "Friends", Enter, "Spring training", Enter: two removable rows. Then the name again as the step's last row, "Phoenix trip" · "Rename" (Alex renames it "Phoenix Weekend"). Footer **"Create trip"**. Count: title 1 · filled 1 · things 4.
- After: the trip opens on Overview in the Ideas phase with a toast "Phoenix Weekend is ready · invites sent to 4". Overview's first block: the drop field (I.0) with the line "Start with a few ideas, or wait for the group's".

### N.2 A member's first landing

*Jordan · Wed Jan 20, 8:05 PM · just accepted the invite* · Overview. **Replaces** landing on a full Overview with nothing addressed to him, and the earlier welcome card (owner: the two asks did not stand out).

**How production apps do first run, and the pattern chosen.** Three shapes recur. (1) A **setup checklist card** at the top of home with a progress count and one filled next step: Slack's "Get started" panel, Notion's "Getting started", Linear's onboarding checklist, Shopify's setup guide, Splitwise's "Add your first expense". It stays until done or dismissed and never blocks. (2) A **one-time sheet or modal** on first open: Airbnb's trip invite welcome, Partiful's RSVP prompt. Unmissable, but it stands between the person and the thing they came to see (the trip a friend just sent), and its asks are gone once closed. (3) A **notice strip** (`FeatureOffer`, `InlineNotice`): good for one optional thing, too small for two steps. **Chosen: the checklist card**, raised so it cannot be missed, because Jordan arrives from a link to look at the trip; a sheet would cover the very thing he opened, and these two asks are not urgent enough to gate the trip on (his flight comes Feb 18). The card is unmissable by four things a flat row lacks: a tinted surface, a progress count, a filled first step, and its place as the first thing under the title.

- 104 to 188: display "Phoenix Weekend"; meta "Around Thu, Mar 11 to Sun, Mar 14 · Alex invited you".
- 212 to 456: **the setup card**, raised: `secondary` tint fill (the "yours" token, Design language 7), no hairline, radius 20, the raised-surface shadow (Design language 7; the only raised thing ever placed on a page), 20 inside. Top line: small 600 "Welcome, Jordan" at left, at right an accent count pill **"0 of 2"** (accent = new or just changed). Title 22/28: **"Two things only you can tell us"**.
- Inside, two steps as 64 rows on the tint, each with a 40 round step mark at left (a hairline ring holding `PlaneLanding` / `Lightbulb` 20 in `foreground`):
  - **Step 1, the next one, carries the card's one filled button:** "How are you getting there?" · "So we know when you land", and under the words, 12 below, a filled **"Add how I'm getting there"**. Opens the travel flow (4.2).
  - **The button sits with the card, not across it** (owner: the earlier 48-tall bar ran the full text width, 256 at 390, and read heavier than the card's title). Now: `Button` filled, **size md, 40 tall, natural width** (16 padding each side, the label in row title 16/22 500: about 214 wide at 390), left-aligned on the step's text column (x 92, under "How are you getting there?"), radius 12. It stays the card's one filled control, so its fill, not its size, says "start here". At 320 the label stays whole (the card's text column is 196 wide there; the button is 214, so it starts at the card's inner edge, x 36, under the ring rather than overflowing; nothing wraps).
  - Step 2: "Drop an idea" · "2 so far · Camelback hike, Arcadia house" · and under its words, the same 40-tall natural-width shape in `secondary`, "Drop an idea" (opens Ideas with the drop sheet open). Both steps end the same way (words, then a 40 button under them), and only the fill differs. When step 1 is done, step 2's button turns filled in place (the "filled moves to the next step" of Progress below), with no change of size.
- Bottom of the card, right-aligned, a quiet text button **"Not now"** (40).
- **Progress:** a step done turns its ring into a filled `CircleCheck` in `primary`, its words go `muted-foreground`, its button leaves, the count reads "1 of 2", and the filled button moves to the next step (240 ms, Design language 12). Both done: the card says "You're all set" for 2 s, then folds (240 ms) and Overview closes the gap.
- **Not now:** the card folds to one 56 row in the same tint at the top of For you: **"Finish setting up · 1 of 2"** (or "0 of 2") · chevron, which reopens the card. It stays until both are done or Jordan swipes the row away (then the travel question becomes an ordinary For you row and the idea ask goes, the earlier rule).
- Rules kept: the travel step shows only when nobody has entered his travel (if Alex had added "Jordan · WN 1477" for him, step 1 reads "Alex added your flight · WN 1477" · "Is that right?" with filled "Check it"). **Nothing blocks the trip**: everything below the card works.
- Dark: the tint is the dark `secondary`; the shadow drops and a hairline in `border` takes its place.
- 488: section "Ideas" (I.0's block) as for everyone.
- **Why not the others, for the owner's record:** a one-time sheet (option 2) would be the right call only if the trip could not work without the answer (a required RSVP); `FeatureOffer` (option 3) is for one optional feature, and its "Not now" folding a single ask into a row is exactly what the card does at its fold, so the card reuses that behaviour rather than inventing one.
- **Fold:** under the Ideas heading. **Count:** title 1 · filled 1 ("Add how I'm getting there") · things 3 (the card as one, Ideas' drop field, the Food group).

---

## From ideas to a plan

How a trip moves from collecting ideas to a plan: what tells the Admin it's time, what he taps, and what the group sees after. **Product's rule** ("From ideas to a plan", redesign/PRODUCT.md) sets the two signs (the trip starts within 21 days; as many ideas as the trip has days each have votes from at least half the joined members who can vote, never more than 5; both wait for set dates), which idea is offered on which day, and the push; **no AI anywhere in it**. These boards draw it with the journey's facts (step 3b): the card on Tue Feb 2 and Thu Feb 18, the start on Sun Feb 21 at 7:08 to 7:10 PM. **Gate:** easier-planning. **Replaces** the silent slide to planning at the third event (which still happens for an Editor adding by hand, with no card and no push).

### J.1 Overview: "Time to plan?" and the quiet way in

*Alex (Admin) · Thu Feb 18, 9:00 AM · Overview, Ideas phase (0 events)* · inside I.0's Ideas block, at its top.
- 104 to 188: display "Phoenix Weekend"; meta "Thu, Mar 11 to Sun, Mar 14 · in 3 weeks"; tags line.
- 220: section "Ideas" (I.0's heading, unchanged). 260 to 420: **the "Time to plan?" card**, a thing waiting on the person, so a card that carries its next step (`app-look.md` "The site's own screens"; ALL-4): `card` fill, one hairline, radius 16, 20 inside, **not raised** (the setup card is the only raised thing a page holds; this one is an Admin's and never meets a joiner's).
  - Top: `CalendarRange` 20 in a 40 `secondary` tile · title **"Time to plan?"** (Title 22/28, one line at 320 too).
  - Under it, the sign's line as meta, both signs when both hold: **"3 weeks away · 4 ideas have votes from most of you"** (two lines at 320, never cut: the reason is the point; ALL-10).
  - 16 below: filled **"Start planning"** (`Button` md, 40 tall, natural width, left on the text column like N.2's), and 12 beside it a quiet text button **"Not yet"**; its toast says it comes back: "We'll ask again when there's a new reason" (the card returns only when a sign shows that wasn't showing at the tap; no timer).
- 444 on: the drop field and the Food and Activities groups, as I.0.
- **On Tue Feb 2** the same card reads "4 ideas have votes from most of you" alone (six weeks out, only the votes sign holds). Alex taps "Not yet"; the card folds away with the 240 ms collapse and Ideas closes up. It stays away while only the votes sign holds; on Thu Feb 18 the date sign is new, so the card is back (the board above).
- **No sign showing** (before a sign, after "Not yet", or while "These dates might change" is on): the card is absent and **the Admin's call is a quiet row at the end of the Ideas block**, after the last group: `CalendarRange` 16 in `muted-foreground` · **"Start planning"** · "Put the group's favourite ideas on days" · chevron, 56 tall, no fill (a row, not a card; nothing is waiting on him). It is there any time before the trip, and absent while the card shows (one way in at a time).
- Members (Sam, Jordan, Priya, Theo) see neither: their Ideas block stays about voting (I.0 unchanged).
- Once planning starts, the card and the row leave with the Ideas block (J.3).
- **Fold:** under Food's first idea. **Count:** title 1 · filled 1 ("Start planning") · things 4 (the card, drop field, Food, Activities).
- Dark: `card` #171C23 with the hairline #2A323D; the tile is the dark `secondary`.

### J.2 Start planning: the group's favourites, a day at a time

*Alex · Sun Feb 21, 7:08 PM · "Start planning"* · a `Subview` (a page-sized task, like Settle what closed). Every offer is an idea the group added and voted on; **nothing is written until the footer** (each "Add" is staged, and the footer writes them as one).
- 0 to 56: subview header, back chevron. 80: display **"Start planning"**; meta "The group's favourite ideas, a day at a time. Add what you like; the rest stay in Ideas." (two lines).
- 160 onward, **one group per trip day** under a `SectionDivider` with the date ("Thu, Mar 11 · travel day"), and right under the divider one muted line (13/18) of what is already on that day: "Alex and Sam land 3:40 PM · check-in 4:00 PM"; a day with nothing on it says "Nothing on it yet". Then at most two offered ideas (product's cap), each a thing the person would point at, so its photo leads.
- **A row** (activity 106 tall; food 146, for its time chip): 12 · 56 photo (radius 12; none: the kind's neutral tile) at left · title "Pizzeria Bianco" (row title, one line, cut) · meta "Jordan · 4 votes" (who suggested it, then votes; one line, cut) · trailing `EllipsisDropdown` top right · 8 · on a food row, a time chip "Dinner · 7:00 PM" with `ChevronDown` (the trip's default meal time; it opens the time step, 3.6d); an idea that named a part of day shows it as plain meta instead ("Sat afternoon") · 8 · the action chips · 12.
  - Action chips (8.4, W-2), 8 apart: **"Add to Thu"** (`Plus`) first, then **"Other day"** (`CalendarRange`; it opens the trip's days as pills in a small sheet, and the row moves under the day picked, already ticked). At 320 the chip line starts at the row's left edge under the photo and stays one line.
  - **Staged:** a tap on "Add to Thu" turns the chip into `Check` **"Adding to Thu"** in the `secondary` tint (yours) with `transition-none`, and the row's photo takes a 2px `primary` ring; a second tap unstages it. Nothing else on the row moves.
  - **The `⋯` menu** holds the rarer two: **"Not this time"** · "Moves it to the bottom list" (the row leaves the day and joins "Still in Ideas"), and on a food row **"Pencil it in"** · "Pizzeria Bianco and Tacos Chiwas as options to vote on" (this idea and the next food idea by votes; staged too, the chip line then reads `CircleDashed` "Pencilling in Dinner · Thu"). A rare choice behind one menu keeps the row to one or two small yeses.
- The offers drawn (product's journey): **Thu** Pizzeria Bianco (Jordan · 4 votes · Dinner 7:00 PM) and Desert Botanical Garden (Priya · 2 votes); **Fri** Camelback hike (Alex · 4 votes) and Tacos Chiwas (Sam · 3 votes · Lunch 12:30 PM); **Sat** Cubs spring training (Theo · 3 votes · Sat afternoon) and Barrio Café (Alex · 2 votes · Dinner 7:00 PM); **Sun** Hole in the Rock (Priya · 1 vote).
- Alex moves Pizzeria Bianco's chip to 7:30 PM and taps "Add to Thu"; everything else stays untouched for the group call.
- At the end: `SectionDivider` **"Still in Ideas · N"**, each a 56 row with an "Add to a day" chip (it opens the same day pills). Here nothing is left, so the section is not drawn.
- **Footer** (pinned, `form-footer`): one filled full-width button that says what it will do: **"Start planning"** with nothing ticked (it only starts the phase), **"Start planning with 1 idea"** once Pizzeria Bianco is ticked, "…with 3 ideas" for three. It is the screen's one filled control.
- **After the tap** (7:10 PM): back on Overview, now the trip so far (J.3 without the line), and the toast **"Planning started · 1 idea added · Undo"** (Undo puts the idea back and the phase back to ideas).
- **Zero ideas:** under the title, "No ideas to place yet. You can start with an empty plan." and the footer "Start planning". **The scale trip** (60 ideas, 14 days): still two offers a day, "Still in Ideas · 32" with `SearchInput` from 8, the days under `LazyMount`.
- Back without the footer: `useDiscardGuard` asks Keep going / Leave once anything is ticked.
- **Fold:** under Fri's divider line (Thu divider 160, its line 188, Pizzeria Bianco 212 to 358, Garden 358 to 464, Fri divider 480, its line 508 "Nothing on it yet", Camelback hike from 532 peeking above the 88 footer). **Count:** title 1 · filled 1 (the footer) · things 3 (Thu's two rows, Fri's first).

### J.3 What a member sees

*Jordan (Editor) · Sun Feb 21, 7:11 PM · Overview, opened from the push* · the trip is in planning for everyone since 7:10 PM (product: Overview flips for everyone).
- **The push** (one, to every member but Alex, only because an idea was added; it counts ideas, so a pencilled-in spot with two options would read "Dinner on Thu: Pizzeria Bianco or Tacos Chiwas"): "Alex started planning Phoenix Weekend: Pizzeria Bianco is on Thu". Opens Overview; a member outside easier-planning lands on the Timeline at Thu, the first day with something placed. Never a push per idea.
- 104 to 188: title block as 1.1.
- 220: section "For you" with whatever is his (here "How are you getting home?").
- The phase block is now **"The trip so far"** (1.1c), its meta reading **"Alex started planning · Feb 21"** for three days (to Wed Feb 24), then its usual meta. No row or card of its own: the meta says who and when, and the day line says where his idea went (ALL-6, ALL-9).
- Then the guide line as always, **"Fri is empty: start there"** (chevron); then the day lines: **"Thu, Mar 11 · travel day · Dinner at Pizzeria Bianco"**; "Fri, Mar 12" · "Nothing yet"; "Sat, Mar 13" · "Nothing yet"; "Sun, Mar 14 · travel day" · "Nothing yet".
- **What carries over:** Ideas is now a door in the doors row, meta "3 to vote on". In Ideas, Pizzeria Bianco reads **"On the plan · Thu 7:30 PM"** in Food's "On the plan · 1" fold, its votes kept. Nothing else moved.
- Alex's own Overview is the same (the meta line included; his change also got the toast).
- **Count:** title 1 · filled 0 · things 4 (For you row, the guide line, 2 day lines at the fold).

---

## Overview and Needs you (step 2)

### 1.1 Overview, the friend

*Jordan · Before the trip, Sun Feb 28, 10:00 AM* · **Replaces** the seven pre-trip surfaces. **Gate:** easier-planning.
- 104 to 188: display "Phoenix Weekend"; meta "Thu, Mar 11 to Sun, Mar 14 · in 11 days".
- 220: section "For you".
- 252 to 508, four 64 rows (order: a to-do due before an event ranks above a dated one):
  - `PlaneTakeoff` tile · "How are you getting home?" · "Sun, Mar 14" · chevron.
  - `AppCheckbox` (in the 40 column) · "Download the trail map" · "Anyone · Before Camelback hike, Fri 6:15 AM" · words open the to-do.
  - `AppCheckbox` · "Buy Cubs tickets" · "You and Theo · Due Mon, Mar 8".
  - `ThumbsUp` tile · "Other options for ATV tour" · "1 option to vote on" · chevron.
- 508 to 548: quiet text button "See all 5" (left-aligned at the text column, 40 tall). Behind it, the fifth row: `Luggage` tile · **"Pack 3 things"** · "swimsuit, sunscreen, hat" (cut with an ellipsis) · chevron, opening the packing sheet (1.7). **Packing is always one row** (owner: a row per item misleads); it never sits among the first four unless something in it is due before an event within 24 hours.
- 580: section "Money". 612 to 676: `Wallet` tile · "Pay Alex $312" · "The stay" · chevron.
- 708: section **"The trip so far"** (never "plans": the rules file keeps "plan" for the whole itinerary). Below the fold; drawn in full on 1.1c.
- **Fold:** under the Money row. **Count:** title 1 · filled 0 · things 5.

### 1.1b Overview, the planner

*Alex · Before the trip, Feb 28, 10:00 AM.*
- Title block as 1.1.
- "For you", four rows then "See all 6": `AppCheckbox` · "Book the ATV tour" · "Due tomorrow · for ATV tour" (the due in warning ink: tomorrow); "Download the trail map" · "Anyone · Before Camelback hike, Fri 6:15 AM"; "Check driver's license expiry" · "You and Sam · Due Wed, Mar 10"; `ThumbsUp` · "Other options for ATV tour" · "1 option to vote on". Behind See all: Pack 4 things (the headlamp, private, counts here and is never named to anyone else);  `Images` · "Set up a shared album" · "One link for everyone's photos" (Admins, no album yet; Board 1.8).
- "Money": `Wallet` · "Owed to you · $936" · "From Jordan, Priya and Theo" · chevron (opens 1.3).
- "Waiting on": `Users` · "2 people have things left" · "Jordan and Sam" · chevron (opens 1.2).
- **Fold:** under Waiting on (ends 740). **Count:** title 1 · filled 0 · things 5.

### 1.1c "The trip so far", and at 10 days

*Jordan · Feb 28 · Overview scrolled to the block* · **Replaces** the earlier "The plan so far" list ("Thu · 2 plans") and the earlier first draft of day tiles (product's line-a-day rule reads better on a short trip).
- Section heading **"The trip so far"** (18/24), a plain `SectionHeader` with no action for anyone: the earlier "Plan the trip with me" door is on hold (owner, Dec 4). The heading keeps its height; the guide line below it is the block's one way forward.
- **Three answers.** *Entry point:* the block is a door to the Timeline. A day line opens the Timeline on that day (its date strip on that date, scrolled to the top of the day); the guide line's chip does the thing it names; the heading itself is not a link (a heading that navigates is invisible). *Days apart at a glance:* each line leads with a **date tile** (`DateChip`, existing: 40 x 40, radius 12, `muted` fill, the weekday 11/14 600 caps over the date 16/20 600), so four lines read as Thu 11, Fri 12, Sat 13, Sun 14 down the left edge before a word is read; the meta names the day's first two things, not a bare count, so two "4 things" days no longer look alike. *Guide:* one **guide line** first in the block (Design language 4, "Guide line"), the one thing we would do next.
- **The guide line** (56, above the day lines): `Signpost` 20 in a 40 `secondary` tile · one line in body 16/24 · a trailing action chip (8.4) when the next step is one tap, else a chevron. Feb 28, Jordan and Alex alike: **"Sat has no dinner yet"** with chip `UtensilsCrossed` "Add dinner" (opens the meal flow, 3.3, on Sat dinner). Feb 24 at 9:30 PM: **"Sat is empty: start there"** with chevron (opens Sat on the Timeline, where the empty day offers the ideas that fit it, 3.9). The same for everyone: the earlier "Plan Sat with me" chip for Admins is on hold, and a chevron is right here because the next step is a screen (the day), not one tap. What it picks, in order (product's rule, redesign/PRODUCT.md "The trip so far"): an empty day, soonest first; a day with something to decide; a watched meal missing, soonest; otherwise no guide line (never "Looks good!": nothing to say is said by saying nothing). Never more than one.
- **Up to 5 days: one line a day** (product's rule), 64 rows, the date tile in the 40 column, chevron; each opens that day on the Timeline:
  - Thu 11 · "Thu, Mar 11" · "Grocery run, Pizzeria Bianco"
  - Fri 12 · "Fri, Mar 12" · "Camelback hike, Brunch at Snooze +2"
  - Sat 13 · "Sat, Mar 13" · "ATV tour, Free afternoon +2"
  - Sun 14 · "Sun, Mar 14" · "Brunch at Matt's Big Breakfast"
  - The meta names things (events: an outing once, errands and free time included; arrivals, stays and the rental never), first two by time then "+N" (bare "4 things" is retired here; the number stays in the Timeline's All view). Other states, same row: "Sat, Mar 13" · "ATV tour, Free afternoon · 1 to decide" (the "1 to decide" in `muted-foreground`, never amber: nothing is wrong); "Sun, Mar 14" · "Nothing yet" (the date tile dashed, the same mark as the 10-day strip's empty tile); "Thu, Mar 11" · "Grocery run, nothing else yet". A day with a to-do due within 24 hours shows the to-do tone on its line (W-4): a 24 warning pill "1 to do" before the chevron.
- **At 10 days** (the scale check: Sat Jun 5 to Mon Jun 14, 23 things):
  - a summary line, small: "10 days · 6 with things, 1 to decide, 3 open";
  - **a strip of the days**, one row of 10 tiles across the content width (each 30 x 40, radius 9, 4 apart at 390; at 320, 24 wide): the weekday initial over the date, filled `muted` with `foreground` text when the day has things, dashed edge when it has something to decide, no fill and a hairline when it has nothing. A tile opens its day (each a 40 hit area: the strip's height and its neighbours' gaps). One thing in the budget;
  - the guide line above the strip: "Tue, Jun 8 is empty: start there" (chevron);
  - then **at most three lines for days that need something**, soonest first, each with its date tile: "Tue, Jun 8" · "Nothing yet"; "Wed, Jun 9" · "1 to decide"; "Fri, Jun 11" · "Nothing yet";
  - then the fold control "See all 10 days" (the Timeline's All view).
  - At 14 days the strip's tiles narrow (21 wide at 390) and wrap never: past 14 it becomes two rows of seven. The block stays under 280 tall at any length.
- **Zero events** (still ideating): the block isn't drawn; Ideas leads (I.0), and for an Admin, the "Time to plan?" card at its top once a sign holds, else a quiet "Start planning" row at its end (J.1). **Every day full**: the summary line, the strip and "See all".
- Then the doors row (Bookings, Checklist, Ideas, Members, Album).
- **Count (when scrolled to):** the guide line, 4 day lines and the heading (Phoenix); at 10 days, the guide line, the summary, the strip and 3 lines.

### 1.2 Waiting on (sheet, money separate)

*Alex · Feb 28* · `DetailSheet` from 1.1b. **Replaces** the earlier mixed list.
- Title "Waiting on"; meta "Things left that are due within a week".
- Rows (64): `UserAvatar` 40 · "Jordan" · "Way home" · chevron; `UserAvatar` · "Sam" · "Reserve Barrio Café for 5 · due Fri, Mar 5" · chevron.
- A person's sheet (swapped in place, `BackLink` "Waiting on"): title "Jordan"; rows "Way home · not added"; footer filled "Remind Jordan" (after: "Reminded today", quiet).
- **No money in this sheet.** Its last line, small, muted: "Money owed to you is under Money."
- **Count:** title 1 · filled 0 (1 in the person sheet) · things 2.

### 1.3 Owed to you

*Alex · Feb 28* · the Dues summary on "To collect".
- Figure "$936" (34/40); meta "from 3 people".
- Rows: avatar · "Jordan" · "The stay" · trailing "$312" (tabular, 16/22 500) · chevron; Priya $312; Theo $312.
- `SectionDivider` "Settled": "Sam · marked repaid Feb 26 · $312".
- A person's pair sheet: "Mark received" (filled), "Remind Jordan" (quiet).
- **Count:** title 1 (the figure stands in for it) · filled 0 · things 4.

### 1.4 The checklist

*Alex · Feb 28* · `Subview` from the doors row. **Replaces** the checklist card.
- 80: display "Checklist"; meta "8 open · 4 done".
- 136: the add field "Add a to-do" (56; pasting several lines offers "Add 6 to-dos").
- 216: thin pills: "Mine 5" (selected), "All", "Bookings", "Documents", "Logistics", "Packing", "🏜️ Desert gear".
- 272 onward, 64 rows, soonest first: box · "Book the ATV tour" · "Due tomorrow" (warning ink); "Check driver's license expiry" · "You and Sam · Due Wed, Mar 10"; "Download the trail map" · "Anyone · Before Camelback hike, Fri 6:15 AM"; "Bring a headlamp" · `Lock` 14 "Only you"; "Pack swimsuits" · "Everyone".
- At the end, closed fold "Done · 4".
- **The box ticks; the words open** (rule 8.1). A ticked row stays in place for a moment, struck through once, then folds into Done; toast "Ticked Book the ATV tour · Undo".
- **Count:** title 1 · filled 0 · things 5 (field, pills, 3 rows above the fold).

### 1.5 A to-do's sheet

*Alex · Download the trail map* · `FormSheet`, opens editable.
- Title field (22/28 600 as text, editable in place). Rows (56, label left, value right, chevron): "Who" · "Anyone"; "Due" · "Before Camelback hike · Fri 6:15 AM" (the hike's arrive-by: a to-do due before an event is due at its arrive-by, else its start); "Category" · "Logistics"; "Note" · "AllTrails, offline".
- Footer: filled "Done"; the delete is `DeleteIconButton` in the header.
- **Count:** title 1 · filled 1 · things 4.

### 1.7 Packing: one row, one sheet

*Jordan · Feb 28 · from "Pack 3 things"* · `DetailSheet`. **Replaces** the earlier packing rows in For you and the separate "Pack for sun and 84°" offer row.
- Title "Pack 3 things"; meta "For Phoenix · sun and 84°, a hike, an ATV tour".
- Section "On your list" (16/22 600): `AppCheckbox` · "Pack swimsuits" · "Everyone" (the box ticks, the words open the to-do).
- Section "Worth bringing" (the existing packing suggestions, plain code from the weather and the events' attire): rows that tick as a whole (nothing behind them): "Sunscreen" · "84° and sunny"; "Hat" · "84° and sunny". Ticking one marks it packed for Jordan only and counts it off the row ("Pack 2 things").
- Quiet row at the end: `Plus` "Add something to pack" (adds a private Packing to-do).
- The row's count is everything left to tick here; its words are the first three names. At zero the row leaves For you.
- **Count:** title 1 · filled 0 (a sheet with nothing to submit) · things 4.

### 1.8 The shared album: before, during and after

*Alex* · `DetailSheet` from the Album door or its For you row. **Replaces** the album banner, whose state nobody noticed (owner: the album should be visible).
- **Before, no link (Admins):** For you row `Images` · "Set up a shared album" · "One link for everyone's photos". Its sheet: title "Shared album"; body "Make an album in Google Photos or iCloud, then paste its link here. Everyone on the trip sees it."; field "Paste the album's link"; action chip `ExternalLink` "Make one in Google Photos". Footer filled "Save link". A non-Admin sees no row; the Album door reads "No album yet · Alex can add one".
- **Before, with a link (Mon Mar 1 on):** the Album door's sheet shows the link's preview (`LinkPreviewCard`: the album's cover and title "Phoenix Weekend 2027"), "Open album" (filled), and for Admins `⋯` Change link, Remove.
- **During:** from 6:00 PM each trip day, a For you row for everyone, `Images` · "Add today's photos" · "Sat · to Phoenix Weekend 2027" · chevron (opens the album); ticking "I've added mine" in its sheet clears it for that day. It is also the last line of the live Overview after the day's last event.
- **After:** A.1's row "Add your photos · 3 of 5 have added theirs", and the trip's cover card opens the album.
- **Count (the set-up sheet):** title 1 · filled 1 · things 3.

### 1.6 Adding several to-dos

*Alex adds three in a row.*
- Drawer: title field focused, "What needs doing?"; under it one 40 row "Who · You", "Due · No day", "Category · Packing" as three thin pills that open pickers.
- After "Sunscreen" Enter: the field clears and keeps focus; a line under it "Added: Sunscreen · Undo". Footer filled "Add" while the field has text, else "Done".
- **Count:** title 1 · filled 1 · things 3.

### M.1 Members, a full screen

*Alex (Admin) · Mon Mar 1, 9:00 AM* · `Subview` from the Members door or the trip menu. **Replaces** the Members drawer and `PendingMembersPanel` (owner: a full screen, with pending requests on it).
- 0 to 56: subview header, back chevron.
- 80 to 136: display "Members"; meta "5 people · 1 asking to join".
- 168: section **"Asking to join · 1"** (Admins only; not drawn at zero). 200 to 264: `UserAvatar` 40 · "Maya Chen" · "Asked today at 8:12 AM · was on Tahoe Cabin with you" · chevron (opens M.2). It is also a Waiting on row on Overview ("Maya Chen wants to join").
- 296: section "On this trip". 64 rows, Admins first then by name: `UserAvatar` · "Alex Rivera" · "Admin · you"; "Jordan Tate" · "Editor"; "Priya Mehta" · "Editor"; "Sam Kim" · "Editor"; "Theo Lopez" · "Editor · lives in Phoenix". Each opens the person's sheet: their travel (one line, opens it), role (`SegmentedControl` Viewer · Commenter · Editor · Admin for an Admin; a change asks `confirm` naming what the role can do), "Remind" when Waiting on lists them, and "Remove from the trip" (destructive, `confirm` naming their name and that their expenses stay).
- Under the list: "Invited, not joined yet" fold when someone has an open email invite ("dev@… · invited Jan 17 · Remind").
- 680: a 56 row `UserPlus` · "Invite people" · chevron: a sheet with "From your trips" (N.1's ticked rows, those already here left out) and "Add by email", footer "Invite 1", plus "Copy the trip's join link" (`CopyTextButton`).
- A non-Admin sees the same screen without the join requests, the role control or Remove; the invite row reads "Invite people" only if the trip lets Editors invite (today's rule, unchanged).
- **Fold:** after Sam. **Count:** title 1 · filled 0 · things 5 (request row, 4 member rows above the fold).

### M.2 A join request

*Alex · Maya Chen's request* · `FormSheet`.
- `UserAvatar` 56, title "Maya Chen"; meta "maya@… · asked today at 8:12 AM"; one line "Was on Tahoe Cabin with you, Sam, Jordan and Priya".
- Question "What can Maya do?" as answer pills: Viewer ("Sees the plan"), Commenter ("Can vote and comment"), **Editor** ("Can change the plan", selected by default for someone from an earlier trip; Viewer otherwise, as today).
- Footer: filled "Let Maya join"; quiet "Decline" beside it (a `confirm`: "Decline Maya's request? She can ask again from the link.").
- **Count:** title 1 · filled 1 · things 3.

### T.1 Trip settings

*Alex · Feb 28 · trip menu "Trip settings"* · `Subview`. **Replaces** the separate edit modals (title, dates, city, cover, meals) as entry points; each row opens today's small form.
- Display "Trip settings"; meta "Admins can change these".
- Section "The trip": 64 rows, label over value, chevron: "Name" · "Phoenix Weekend"; "Dates" · "Thu, Mar 11 to Sun, Mar 14" (a "Still deciding" trip reads "Around Thu, Mar 11 · still deciding"); "City" · "Phoenix, Arizona"; "Cover photo" · a 40 thumbnail in place of the tile; "Tags" · "Friends, Spring training" (I.8).
- Section "Planning": "Meals to watch" · "Lunch, Dinner"; "Shared album" · "Phoenix Weekend 2027" (1.8); with the AI gate: an `AppToggle` row "Show everyone how we're planning" · "Everyone sees the days, pace, food wishes and ground rules you set. Never the picks before you add them." (immediate, on by default; the same switch as 7.1).
- Section "Getting around": `AppToggle` rows "Avoid tolls", "Avoid highways" (both off); a row "Directions open in" · "Apple Maps · this phone" (device-only, says so).
- **Fold:** after "Tags". **Count:** title 1 · filled 0 · things 5.

---

## Timeline (step 3)

### 3.1 A day on the route

*Alex · Sun Feb 28 · Timeline, Fri Mar 12 (Day 2)* · **Replaces** the stacked mixed rows. **Gate:** easier-planning (outside it, today's timeline in the new tokens). No to-do block at the top (its two to-dos are due before the hike, so the hike's stop carries them and the day has one quiet notice), 82 stops, marks.
- 104 to 140: display "Fri, Mar 12", alone on its 36 title row for everyone: the earlier "Plan Fri with me" door at the row's right is on hold (owner, Dec 4). The row keeps its 36 height (the display line's own), so nothing below moves when the hold lifts. On the live day the row's right end is still where the sticky "Now" chip appears once scrolled (L.2). 144: meta "Day 2 · 84° and sunny · Arcadia house".
- 172 to 204: date strip, thin pills: **"All" pinned first**, outside the scroll, then a 1px hairline, then the days that scroll: "All" · | · "Thu 11", "Fri 12" (selected), "Sat 13", "Sun 14". The earlier prototype put "All" last, where 320 cut it to "Al" (owner). Pinned at the left it is always whole at every width, and a trip of any length scrolls only its days; the selected day scrolls into view (centred where it can be). The view options icon (F.14) is pinned at the right end the same way. Measured at 320: All (44), gap and hairline (9), Thu 11 and Fri 12 whole, Sat 13 peeking, the 40 icon; at 390 all four days whole.
- **The header never changes height between days**: every day's header is the same three lines (title row with its door, meta, date strip), so swiping or tapping from Fri to Sat moves nothing on screen but the words. The earlier empty day dropped its door (3.9) and the past day had none, so the strip and the field jumped 0 to 36 between days. Now: no day has a door while AI planning help is on hold, so every header is the same by construction. When the hold lifts, the earlier rule returns: an Admin with the gate sees a door on **every** day and on All, anyone else none, and the title row is the same 36 tall either way.
- 224 to 280: **quick add field** (56): placeholder "Add to Fri: 'brunch 9:30' or 'dinner'", mic inside, and a 40 `+` at its end opening the add menu (3.5). Help line appears only when the field is focused.
- 300 to 344: **the day's one notice** (Design language 9, product's rule: any day with such to-dos): `ListChecks` 28 tile · meta "1 thing still to do before Fri's events" · chevron (Download the trail map, before the hike). Quiet here (it is due in 12 days, so neither the notice nor the hike's pill is warning; 3.11 draws the warning tone). No "To do on Fri" block (no to-do is due Fri without an event).
- 356: the route.
  - 356 to 384: start marker: 28 `House` tile on the rail, small "Arcadia house".
  - 384 to 432: dashed path, `Car` "12 min drive".
  - 432 to 514: stop, mark **🥾** (Sam's emoji on the neutral tile): time line "6:30 AM" with, at its right end, the to-do pill **"1 to do"** in `secondary` (due in 12 days); title "Camelback hike"; meta "Arrive by 6:15 AM · Echo Canyon Trailhead" (cut at "Echo Canyon Tr…" at 320); chevron.
  - 514 to 562: path "9 min drive".
  - 562 to 644: stop, mark **☕** (Alex's emoji): "9:30 AM" · "Brunch at Snooze" · "Snooze, an A.M. Eatery".
  - 644 to 704: path "10 min drive" with second line "Free until 4:00 PM".
  - 704 to 786: stop, the garden's **photo** as its mark: "4:00 PM" · "Desert Botanical Garden" · "Open until 8 PM".
  - Then path "14 min drive"; stop with Barrio Café's photo: "7:30 PM" · "Dinner at Barrio Café" · "Smart casual · open until 10 PM".
- **Fold** (758): through the garden's stop (its time line and title show). **Count:** title 1 · filled 0 · things 5 (date strip, quick add, the notice, the hike, Snooze).

### 3.2 Quick add

*Alex types "dinner sat 7:30 barrio cafe"* · in place, the field becomes the top of a drawer (the keyboard pushes it).
- Drawer title "Add to the plan". The field holds the text. Help line, small, always shown here: "Read on your device, no AI: try 'dinner Fri 7' or 'lunch Sat'".
- Preview row (64): `UtensilsCrossed` tile · "Dinner at Barrio Café" · and under it chips as small text buttons separated by dots, each opening its own picker: "Sat, Mar 13 · 7:30 PM · Barrio Café · Everyone".
- Under it two action chips (rule 8.4): `CircleDashed` "Pencil it in instead", `Lightbulb` "Save as an idea instead".
- Footer filled "Add". Toast "Added Dinner to Sat · Undo · Open". Several lines: one preview row each, a match marked "Already on Sat", unticked.
- **Count:** title 1 · filled 1 · things 4.

### 3.3 Pencil in (was "Hold a spot")

*Alex · Live, Sat Mar 13, 10:45 AM* · **Replaces** the earlier "Hold a spot", which the owner didn't understand. **The words "hold a spot" leave every screen.** Product's name is **"Pencil in"**, and wherever it first appears in a flow its meaning sits beside it: "A time now, the place later". The thing it makes is described by what the person knows ("Dinner · Sat evening") and what's missing ("To decide"). Three ways in:
- **The meal notice's chip** ("Add dinner", F.1) opens the meal flow: step 1 "Where for dinner?" (title 22/28): a place search (56) "Search a place near Exploring downtown"; under it "From your ideas" as three 64 rows (Tacos Chiwas · 3 votes, Pizzeria Bianco · "You're there Thu", Barrio Café · "You're there Fri"); at the bottom, `SkipQuestionButton`-styled centred pill **"Not sure yet? Pencil it in"** with the line "A time now, the place later" under it. Picking a place goes on to the time step; the pill makes the pencilled-in stop at the trip's dinner time (7:00 PM) and closes. Count: title 1 · filled 0 · things 5.
- **The add menu's row** "Pencil something in" (3.5), also in a day's sheet and the empty day's "Fill Sat" sheet (3.9), opens the two-question flow: Step 1 "What?": a field "Dinner, something fun…", answer pills under it: Breakfast, Lunch, Dinner, Drinks, Something to do, Groceries. Tapping "Dinner" advances. Step 2 "When?": the day as pills ("Today", "Sun 14"); a meal skips part of day and shows only the day and a quiet "Pick a time"; "Something to do" offers Morning / Afternoon / Evening and "Pick a time". The last tap adds it. Count: title 1 · filled 0 · things 2.
- **Quick add**: "dinner tonight" with no place found previews as "Dinner · Sat evening · to decide" with the hollow mark; the chip "Pencil it in instead" turns any line into one.
- On the route it lands as the hollow stop: dashed `UtensilsCrossed` mark · "Evening" · "Dinner" · "To decide" · chevron. Toast "Pencilled in Dinner for Sat evening · Undo".
- **One name, everywhere.** The meal flow no longer ends on a pill "Decide later" (owner). It reads **"Not sure yet? Pencil it in"** with "A time now, the place later" under it, and no screen, toast or history row says "Decide later", "hold" or "TBD". The stop's meta stays "To decide" (it describes the stop, not the action). Copy check for the builder: grep the prototype and the app for "Decide later" and "hold a spot" before calling it done.
- Step 2's day pills end with **"Another day…"** (opens the day calendar) and the part-of-day pills with "Pick a time" (the phone's time picker), so the quick picks never trap the answer.

### 3.4 A pencilled-in stop's sheet: Find a place

*Alex · Sat 10:46 AM · "Dinner · Sat evening"* · `DetailSheet`.
- Title "Dinner"; meta "Sat, Mar 13 · evening · To decide".
- Section "Find a place", two rows (64), side by side in meaning, stacked on a phone:
  - `Search` tile · "Search near Exploring downtown" · "Ends 5:00 PM at Roosevelt Row" · chevron.
  - `Lightbulb` tile · "From your ideas" · "Tacos Chiwas and 2 more" · chevron.
  - The earlier third row, "Find a place for this" (Plan with me picks 3), is **on hold** (owner, Dec 4); nothing replaces it. The live example's Tacos Chiwas is picked from "From your ideas" at 10:50 AM (history "Alex decided Dinner: Tacos Chiwas", unchanged).
- Quiet row under: "Let the group pick" (holds several as Other options).
- Footer: none filled (the ways are the job); `⋯` has Edit, Delete.
- **Count:** title 1 · filled 0 · things 3 (the sheet is 64 shorter; nothing else moves).

### 3.5 The add menu and the kind picker

*Alex taps `+` at the end of quick add* · a small `Drawer`.
- Rows (64, each with a one-line subtitle naming its outcome): `Plus` "Add something" · "A step at a time: what, when, who"; `CircleDashed` "Pencil something in" · "A time now, the place later"; `Compass` "Make an outing" · "Several stops in one afternoon"; `PlaneLanding` "Add someone's travel" · "A flight, a drive, a train". Four rows: the earlier fifth, "Plan Fri with me", is on hold (owner, Dec 4).
- **The kind picker** (the form's first step, 3.6a) is answer pills with an icon each, two columns of 40-tall pills: Activity (`Ticket`), Food & drink (`UtensilsCrossed`), Errand (`ShoppingBag`), Free time (`Armchair`), Travel (`Navigation`). Under them, meta: "Several stops? Make it an outing." Other is not offered.
- **Count:** title 1 · filled 0 · things 4.

### 3.6 The event form: one question, one button

*Alex adds "Grocery run" on Sun Feb 21, 7:14 PM, by hand* · a `QuestionFlow` in a drawer (92dvh). **Replaces** the long form for adding (edits keep the `FormScreen`).

Every step: a thin progress line at the top (4 segments of 2px, done in `primary`), the question (22/28 600), the answer area, and a footer with **one** button: "Next" (or nothing, when a choice advances by itself), "Add" only on the last step. `Back` sits in the footer, left of the primary (the header arrow leaves the form). Never a disabled Add beside Next.

- **a. What kind?** the kind pills (3.5). Tap "Errand": advances.
- **b. What is it?** a 40 mark button at the field's left (the kind's icon, `ShoppingBag`, in a neutral tile with a small `SmilePlus` 14 badge at its corner: tap opens the emoji picker, 3.13) and the field "Grocery run" beside it; a place search under it, "Search a place (optional)": "Sprouts Farmers Market · 4 min from the stay" picked fills hours and the website (meta "From Google Maps"). Alex taps the mark and picks 🛒 from the suggested row. Footer "Next".
- **c. Which day?** day pills "Thu 11", "Fri 12", "Sat 13", "Sun 14". Tap advances.
- **d. What time?** Figure "5:15 PM" (34/40 tabular) as a button that opens **the phone's own time picker** (a native `input type=time` under it, any minute). Under it quick chips (thin pills): "Morning", "Afternoon", "Evening", "No time yet", and on a Food & drink kind the meal's default ("Dinner · 7:00 PM"). Then a quiet "Add an end time" and "Arrive by". Below, the **where it fits** preview (next bullet). Footer "Next".
- **Where it fits** (replaces the Before/After lines): a 3-row slice of that day's route in the route's own drawing at 0.85 scale, 20 inside a quiet block: the stop before ("Rental pick-up · 4:15 PM" as a light marker; "Check in · Arcadia house · 4:00 PM" above it), the path "4 min drive" from the stay, the **new stop** drawn with a `secondary` tile and a 1.5px `primary` dashed outline (it isn't saved yet) "5:15 PM · Grocery run", then the path **"16 min drive"** to "7:30 PM · Dinner at Pizzeria Bianco" (fix: the errand counts 30 minutes, so the group reaches dinner 1 h 29 min early, under the 2-hour "Free until" line). It redraws as the time changes. On a day with nothing: "Nothing else on Thu yet".
- **The fit warning**: when the chosen time doesn't fit, **one line under the figure** says why in warning ink with a 16 `Clock`, and the preview's path or stop turns amber with it. At most one line; the most serious wins. The three cases, Phoenix examples:
  - *Not enough time to get there:* Alex tries Desert Botanical Garden at 10:30 AM on Fri: "Brunch at Snooze runs to about 10:30, then a 9 min drive: you'd get there at 10:39". (Snooze has no end, so it counts as an hour, as on the route; the path into the new stop amber, "9 min drive · 0 min between".)
  - *Not enough time to get to the next one:* the garden at 7:00 PM: "14 min drive to Dinner at Barrio Café at 7:30 PM leaves 16 min at the garden". (The path out amber.)
  - *Not enough time at the place:* the garden at 7:30 PM: "The garden closes at 8:00 PM: 30 min there". (From the place's hours, or the event's own end time when it has one.)
  - The threshold for "not enough time there" (product owns it; drawn here as under 45 minutes for an Activity or Food & drink, 15 for an Errand) and the travel time come from the same numbers the route uses. The warning never blocks Next.
- **e. Who's going?** defaults for an Errand to "Just you"; pills "Just you", "Everyone", "Pick people" (opens avatars). Tap advances to the last step.
- **f. Anything else?** optional rows as `AddFieldChips`: "Note", "Links" (several: 3.14), "What to wear" (Activity and Food & drink only), "Cost", "Photo" (the event's image; a website's preview fills it on its own). Footer **"Add"**.
- After Add: toast "Added Grocery run to Thu · Undo · Open". For an Activity, the booking question follows as one sheet.
- **Count (step d, the busiest):** title 1 · filled 1 · things 5 (the time, the warning line when shown, chips, end/arrive line, the preview).

### 3.7 An event's details

*Alex · Sun Feb 28 · Camelback hike* · `DetailSheet` (92dvh). **Replaces** the long details card with Call and Suggest a change. Reworked (owner: one of the three weakest screens: the −30 −15 +15 +30 row took the first block, and to-dos sat under Other options).
- 0 to 180: hero, only when the event has an image (the hike has none, so no hero: the sheet opens on its title and is shorter). Barrio Café shows its photo 390 x 180, radius 24 top. **Never above open to-dos** (product's order): an event with a photo and open to-dos opens on its title, then the to-do block, then the photo in the page (350 x 160, radius 16, 24 under the block), then the time row; with no open to-dos the hero stays at the top. The photo still shows once.
- 24 to 64: **the mark and title on one line**: the 40 mark (🥾, a tap opens the emoji picker for an Editor, 3.13) and title "Camelback hike" (Title 22/28, two lines then cut). 72: meta **"Fri, Mar 12 · 6:30 AM · Everyone"** (adds the start time, so the when is still read in the first two lines now that the to-dos sit above the time row).
- **The photo shows once** (Design language 10): with a hero, the title line carries **no 40 mark** unless the event has a chosen emoji; Barrio Café (photo, no emoji) opens as hero then "Dinner at Barrio Café" alone at the text column. The earlier prototype drew the photo again as the 40 mark beside the title (owner). An Editor changes the photo or adds an emoji from `⋯` "Choose a mark" (3.13), so the mark button isn't needed on the title line.
- **The order: what you still have to do, then when, then where** (owner: the to-dos container moves to the top, above the time; product's "An event's details: what comes first": title, open to-dos, time with Change time, place, links, Other options, who's coming, notes). The to-dos are the one part of the sheet that asks something of the person, so they lead (ALL-7: the sheet a pill leads to opens on what the pill was about). Only **open** to-dos lead: done or none, the to-dos sit at the bottom. Three states, drawn on the hike:

**A. Open to-dos of the viewer's** (the hike on Feb 28: 1 open, 1 done)
- 104 to 328: **the to-dos, contained**, in **one quiet block** (Design language 7: radius 16, `muted` fill in light, a hairline in dark, 16 inside, the sheet's one quiet block), its own little list (drew a heading and rows straight on the sheet, which bled into the facts below, owner):
  - Block header (40): `ListChecks` 16 · small 600 **"Before the hike · 1 to do"** at left; at right the block's tone mark when due within 24 hours (the same warning pill as the stop's, "by 6:15 AM tomorrow"; here 12 days out, so none). When it is warning, the block's fill stays `muted` and only the pill and the rows' due words turn warning ink: the tone at the leader's weight (3.11b), not a second band.
  - Rows (56 inside the block, no hairlines between), each meta naming **who it is for** first, then when (product): `AppCheckbox` · "Download the trail map" · "Anyone · by 6:15 AM" (no row here ever says "Only you": a private to-do never links to an event); on the ATV tour, "Sign the ATV waiver" · "Jordan, Sam · by 7:45 AM" (named people cut at two, then "and 2 more"). The box ticks, the words open the to-do (1.5).
  - Block footer (40): quiet text button "Show done · 1" when any are done (hidden at zero), and `Plus` "Add a to-do" as an action chip (8.4) at its right (product: "Add a to-do" at the end), for Admins and Editors only; Commenters and Viewers see the footer without it, never a greyed chip.
- 24 of page under the block, so the block's edge, not a heading, says where the to-dos end.
- 352 to 416: **the time row** (64): `Clock` tile · "6:30 AM" (row title, tabular) · "Arrive by 6:15 AM · The lot fills by 6:30" · and at its right end the action chip **`Clock` "Change time"** (Editors before the trip, Admins live; hidden for others, never greyed). It opens 3.7b. The earlier step row is gone from the page.
- 432: a two-line row `MapPin` · "Echo Canyon Trailhead" · "12 min drive from the stay" · chevron (Navigate choices).
- 496: one line `Shirt` "Active".
- 536: **one quiet Links row** (56, product's rule, 3.14): `Link2` tile · labels as one line of tappable words "Website · Trail map", each opening its link. (One link: no row; the footer is it.)
- 592: section "Other options": one 56 row `Plus` "Add another option" (for an event with none; with options, 5.3's rows); then who's coming ("Everyone · 5", `AvatarStack`, "I'm in" for an own thing); then notes (product's order).
- **Fold:** under the Links row. **Count:** title 1 · filled 1 · things 5 (the to-do block as one, time row, place, attire, links).

**B. Every to-do done** (the hike once the trail map is ticked: 2 of 2)
- The sheet is the earlier order from the top: the time row at 104, then place, attire, links, Other options, who's coming, notes.
- At the bottom, after notes and 24 under them: **one quiet 56 row, no fill**: `CircleCheck` 20 in `primary` in a 40 `muted` tile · row title **"To-dos · all 2 done"** · chevron. It opens the block in a small sheet: the done rows keep their words, unstruck, in `muted-foreground` beside a ticked box (a person can read back and untick), and `Plus` "Add a to-do" at its end.
- **When the last box is ticked with the sheet open:** the ticked row stays 600 ms so the tick is seen, then the block folds (240 ms, `--ease-leave`) and everything under it glides up together by the block's height (Design language 12, "A row leaves"), so the move reads as the block leaving, not the page jumping; the done row fades in at the bottom off-screen. Toast "All done for Camelback hike · Undo" (Undo unticks and brings the block back on top).
- **Count:** title 1 · filled 1 · things 5 (time, place, attire, links, the done row below the fold not counted).

**C. No to-dos** (Brunch at Snooze)
- No block: the time row sits at 104, right under the title's meta, and the sheet is the earlier order.
- At the bottom, after notes: **a quiet 56 "Add a to-do" row**, no fill: `Plus` 20 in a 40 `muted` tile · row title "Add a to-do" · meta "Something to do or bring before brunch" · chevron (opens the to-do form with the event filled, 1.5). The same row, in the same place, for Admins and Editors; Commenters and Viewers see nothing (a Commenter's to-dos are private, and a private to-do never links to an event).
- **Count:** title 1 · filled 1 · things 4 (time, place, links, who's coming).

**D. Open to-dos, none of them the viewer's** (Priya opens the ATV tour, Fri Mar 12, 9:00 PM: she signed the waiver Mar 2; "Print the ATV booking" is Alex's)
- No block at the top: the time row sits at 104, as in C. The block leads, and takes the attention tone, only when the viewer has an open to-do due before the event.
- At the bottom, after notes: the same quiet block, every row in neutral ink (no warning pill and no warning due words, though it is inside 24 hours): "Print the ATV booking" · "Alex · by 7:45 AM"; then "Show done · 1" (her signed waiver). A to-do linked to the event but due on a day (`DAY`, like "Book the ATV tour", due Mon Mar 1) is listed in the block the same way in every state, and never makes it lead.
- **Count:** title 1 · filled 1 · things 4 (time, place, links, who's coming; the block below the fold not counted).

- Footer (every state): filled **"Website"** (product's rule: the first Reservation, Tickets or Booking link, else the Website; with no links, Navigate). **On the event's own day** the footer becomes "Navigate" and the link stays in the Links row (raised to product: on the day, getting there beats the website). Header right: `⋯` with "Edit every detail" (3.12), "Choose a mark", "Move to another day", "Archive", "Delete" (product's list; "Add a to-do" leaves the menu, since the page always holds it: in the block, or as the bottom row). ("Look into this" is on hold, owner Dec 4.)
- A stop's pill (3.7c) still opens the small to-do sheet, not this one; a tap on the stop's row opens this sheet on its to-dos, now at the top.

### 3.7b Change time: quick shifts, any time, what's after it, starting now

*Alex · Sat Mar 13, 12:35 PM · Exploring downtown's details, "Change time"* · `Drawer` (fits its content, about 520). **Replaces** the nudge row (owner: ±15/30 was too rigid). Product's sheet ("Change time: shifting an event"); Move to another day stays in the details' `⋯`.
- Title "Change time"; meta "Exploring downtown · 1:00 to 5:00 PM".
- **Starting now** (a live trip, today's next or current event, its start within 2 hours of now either way): a 64 row at the top, `Play` tile · "Starting now" · "12:35 PM · 25 min earlier", no chevron (a tap fills the figure below; nothing saves yet). Drawn for completeness; Alex doesn't use it.
- **The new time** (Figure 34/40, tabular): "1:30 PM", meta under it "30 min later · until 5:30 PM". The figure is the "Pick a new time" control: a tap opens the phone's own time picker, any minute, and the meta says the difference ("25 min later"). A 14 `Pencil` beside the figure says it is tappable.
- **Quick shifts**, thin pills in two rows of two (at every width, so the words stay whole): "15 min earlier", "15 min later", **"30 min later"** (selected), "1 hour later". A shift that would run past midnight prints its reason in place of its label ("Runs past midnight: move it to another day instead"), never greyed.
- **"Also shift what's after it on Sat"** (staged until the button, so an `AppCheckbox` row, not a switch: CLAUDE.md's rule for form-staged values), 64, the whole row ticks, unticked each time the sheet opens. Ticked here. Under it, meta worked out live: "Dinner at Tacos Chiwas · 30 min later"; a tap on the meta unfolds the list with a tick each, all ticked, so one can stay put. Cubs spring training is not listed (nobody on it is on the outing).
- **Fit check** (the time step's amber line, 3.6), shown above the footer only when the new times don't fit ("Only 35 min at Snooze before Desert Botanical Garden"); here everything fits, so nothing shows.
- Footer: filled **"Move 2 events 30 min later"** (one event: "Move 30 min later"; a picked time: "Move to 1:30 PM"). After: the sheet closes; toast "Exploring downtown now 1:30 PM, and 1 after it · Undo"; one history entry, "Alex moved Exploring downtown and 1 after it 30 min later" (3.10a).
- **Count:** title 1 · filled 1 · things 4 (figure, quick pills, what's after it, Starting now when shown; the fit line is a fifth only when it shows).

### 3.7c A stop's to-dos (from its pill)

*Alex · Fri Mar 12, 9:00 PM · taps "2 to do" on the ATV tour's stop* · small `Drawer`.
- Title "Before ATV tour"; meta "Sat · by 7:45 AM (arrive by)".
- Rows (64): `AppCheckbox` · "Sign the ATV waiver" · "Everyone on it · Sam and Priya have" · words open; `AppCheckbox` · "Print the ATV booking" · "You".
- Ticking the last one closes the sheet after a beat, and the pill leaves the stop; toast "All done for ATV tour · Undo".
- Quiet row: "Open ATV tour" (the event's details).
- **Count:** title 1 · filled 0 · things 3.

### 3.8 Press and hold to select

*Alex · Feb 28 · Fri Mar 12.*
- Holding "Brunch at Snooze" selects it: its tile becomes a `primary` filled circle with a check, rows gain a 24 check column, the quick add field slides away, and a pinned `SelectionBar` at the bottom (above the nav) reads "1 selected" with Earlier, Later, Move to day, Make an outing, Delete as icon-over-label buttons.
- **Count:** title 1 · filled 0 · things 5.

### 3.9 An empty day: one quiet row, and what would fit


*Alex · Planning night, Feb 24, 9:30 PM · Sat Mar 13 before anything was added.* **Replaces** the earlier three buttons on every empty day (owner: noisy, and "Hold a spot" wasn't understood). Product's rule ("The empty day").
- 104 to 172: display "Sat, Mar 13"; meta "Day 3 · Arcadia house". No door, like every other day (3.1: AI planning help is on hold); the header is the same three lines as Fri's, so nothing jumps.
- 172 to 204: date strip. 224 to 280: quick add, placeholder **"Add to Sat: 'ATV tour 8am' or 'dinner'"**: the field is the main way in.
- **The day still looks like a day.** 304 to 340: the route's start marker, 28 `House` tile on the rail and small "Arcadia house · you wake up here" (the night's stay: a day is never truly blank). The rail runs on, `--route-rail`, to the end of the block.
- 340 to 404: **one quiet row** on the rail (64, no fill): the dashed 40 tile (`CalendarPlus`) · row title "Nothing on Sat yet" · meta "Add something above, or see ways to fill it" · chevron (opens "Fill Sat").
- 420 to 476: **a guide line** (Design language 4, ALL-10), on the rail's text column: `Signpost` 20 in the 40 `secondary` tile · "Two ideas would fit Sat" (body 16/24).
- 476 to 620: **up to two ideas that would fit**, as 64 rows on the rail with their 40 photos (an idea not yet on the plan, a vote-leader first, product's "fits the day" rule: open that day, not already elsewhere): "Cubs spring training" · "Theo · Sat afternoon · 3 votes" (it names Sat, so it leads) · trailing action chip `Plus` "Add to Sat"; "Camelback hike" · "Alex · 4 votes" · "Add to Sat". "Add to Sat" opens the add flow on its time step (3.6d) with the idea filled. No ideas left: the guide line reads "Add a meal or something to do" and no rows follow.
- The block ends 24 above the fold; the page below it is empty (it is an empty day), and nothing else is added: three quiet things, one of them a row, never a stack of buttons.
- **"Fill Sat"**, the small `Drawer` the row opens (product's order): title "Fill Sat"; first, under a small label "From your ideas", **at most three idea rows** (64, 40 photo; those that named Sat first, then votes, never one that named another day): "Cubs spring training" · "Theo · Sat afternoon · 3 votes"; "Camelback hike" · "Alex · 4 votes"; "Tacos Chiwas" · "Sam · 3 votes", each with a trailing action chip `Plus` **"Add to Sat"** (it opens the add flow on its time step, 3.6d, with the idea filled), then a quiet "See all ideas" row (opens Ideas); the group is left out when no idea fits. Then the two ways, 64 rows with outcome lines: `CircleDashed` "Pencil something in" · "A time now, the place later: dinner Sat evening"; `Armchair` "Keep it free" · "Marks Sat as free time, so nobody fills it". The same sheet opens for the trip so far's "Fill Thu" and "Fill Fri", its pencil-in preset to the gap ("Fri afternoon") and Keep it free marking only the stretch ("Free afternoon"). The earlier "Plan Sat with me" is on hold and never returns to this sheet. Last, muted small: "Arrivals, stays and errands don't count toward a planned day." Count: title 1 · filled 0 · things 3 (the ideas group, the two ways).
- People who can't add (a friend on a live trip, a Viewer) see the stay marker and "Nothing on Sat yet" alone: no meta, no chevron, no guide line or ideas.
- **All days view**: an empty day is one row under its `SectionDivider`; two or more empty days in a row fold into one ("Sat and Sun: nothing yet"), opening "Fill Sat" for the first. So the row is never repeated down a page. (The guide line and ideas are the single day's only.)
- **Count:** title 1 · filled 0 · things 5 (date strip, quick add, the row, the guide line with its two ideas counted as one block; the stay marker is light and not counted). Facts check: at Feb 24, 9:30 PM the plan holds Pizzeria Bianco, Matt's Big Breakfast and the grocery run, so 6 of the 7 event ideas are not on it; an idea that names a day leads on that day, then most votes (product to confirm).

### 3.10 History: milestones stand out

*Alex · Feb 28* · `Subview` from the trip menu. **Replaces** nothing (new).
- 80: display "History"; meta "Edits to the plan, newest first".
- 136: `SectionDivider` "Thu, Feb 25". Row (56, quiet: no tile, 14/20 text): "Theo added Cubs spring training" · trailing small "7:02 PM" · chevron.
- `SectionDivider` "Wed, Feb 24". Row "Alex added Free afternoon" · "10:02 PM".
- **Version marker** (a different object): full-width, 72 tall, `secondary` fill, radius 16, a 40 `Bookmark` tile in `primary`, title "After the group call" (16/22 600), meta "Saved by Alex · Wed, Feb 24, 9:58 PM · 2 changes since", chevron. Opens "How the plan looked" with "Restore this version" (Admins).
- Rows: "Alex moved Dinner at Barrio Café to Fri" 9:52 PM; "Alex added Exploring downtown" 9:49 PM; "Alex added ATV tour" 9:47 PM; "Alex added Desert Botanical Garden" 9:46 PM (the earlier "with Plan with me" row is on hold); …
- Further down, Sun Feb 21: "Alex started planning and added 1 idea" · "7:10 PM" (one row, as Start planning writes one entry; its sheet names Pizzeria Bianco and undoes both).
- **Milestone marker** (further down, Sat Feb 20): same 72 shape but no fill, a 1px `border` edge and a `Flag` tile: "Everyone's travel is in" · "Sat, Feb 20, 6:12 PM".
- A row's sheet: 3.10a (four honest states).
- Top of the list, for Admins: a 56 row `Bookmark` · "Save this version" · "Name how the plan looks now" · chevron (3.10b). A row that was undone stays in place, reads "Alex undid this · 9:20 PM" in its meta, with a 14 `Undo2` before the time.
- **Fold:** after the version marker and one row. **Count:** title 1 · filled 0 · things 5 (save row, 2 rows, version marker, 1 row).

### 3.10a Undo, honestly: what can be undone, what can't and why

*Alex · a history row's sheet* · small `Drawer`, one per state. **Replaces** the earlier single "Undo this change" with a one-line exception. Title is the row's sentence; meta its time; one body line says what undo would do or why it can't; footer holds at most one filled button.
- **Can undo** ("Theo added Cubs spring training", Thu Feb 25, 7:02 PM): body "Undo removes Cubs spring training from Sat. It goes to the archive, so its to-dos and the $232 expected stay linked." Footer filled `Undo2` "Undo this".
- **Undone, can put back** (right after): the sheet stays open and swaps to body "Undone. Cubs spring training is off Sat." Footer filled `Redo2` **"Put it back"**. The toast says the same: "Undid Theo's change · Put it back". "Put it back" stays offered, in the row's sheet, **while nothing has touched the item since the undo**; then it reads as the next state.
- **Can't undo: changed again since** ("Alex added Dinner at Barrio Café", Wed Feb 24, 9:43 PM): body, in `foreground` with a 16 `Info`: "Can't undo this on its own: Alex moved it to Fri at 9:52 PM. Undo that first, or restore a version." An action chip "See the later change" scrolls History to it. No filled button.
- **Can't undo: deleted since**: "Can't undo: Brunch at Snooze was deleted at 3:10 PM by Sam. Restore it from the archive first." (Drawn as text only in the Phoenix trip; nothing was deleted.)
- **A shift of several** ("Alex moved Exploring downtown and 1 after it 30 min later", Sat 12:35 PM, from 3.7b): body "Puts Exploring downtown and 1 after it back 30 min earlier: Exploring downtown to 1:00 PM, Dinner at Tacos Chiwas to 7:00 PM." Footer filled "Undo this change".
- **A stacked change** (product's wording): when an item was changed again since, the body says by whom and what, and offers both: "Sam moved Dinner at Tacos Chiwas to 8:00 PM at 1:10 PM, after this. Undo both?" with filled **"Undo both"** (the later change first; one history entry, "Alex undid 2 changes"). When the later change was itself a shift of several, the body names how many more it touches ("Undoing this also undoes Sam's shift of Dinner and 2 after it."). A batch with some items changed since: filled "Undo the 1 that hasn't changed", and a line naming the one it leaves.
- **Count (per sheet):** title 1 · filled ≤1 · things ≤3.

### 3.10b Naming a version

*Alex · Wed Feb 24, 9:58 PM · History's "Save this version" (also in the trip menu's History row, and offered once after a Plan with me "Add")* · small `Drawer`. **Fills a gap in the prototype:** where a version is named.
- Title "Save this version"; meta "So you can see or bring back the plan as it is now".
- Field (focused) "Name it", placeholder "After the group call"; under it `SuggestionChips` worked out from the moment: "Planning night, Feb 24", "Before booking", "After the group call".
- One small line: "9 things on the plan · 4 ways there · Arcadia house" (what the version holds, so the name means something later).
- Footer filled "Save version". Toast "Saved After the group call". It appears in History as the marker in 3.10.
- **Count:** title 1 · filled 1 · things 3.

### 3.11 The night before: the stop pills and the day's one notice

*Alex · Fri Mar 12, 9:00 PM · Timeline, Sat Mar 13 (tomorrow)* · **Replaces** the earlier "To do on Sat" block for to-dos due before an event (owner: they don't belong at the top of the day).
- 104 to 172: display "Sat, Mar 13"; meta "Day 3 · tomorrow · 81° and sunny". No header door (AI planning help on hold, 3.1).
- 172 to 204: date strip. **The urgent day's mark is inside its pill.** Not a 6px warning dot floating 4px above the "Sat 13" pill (owner: odd placement; it reads as stray, and it sits where the bottom nav puts its selected-tab dot, so the screen had two dots meaning two things). Three carriers were weighed:
  - *The pill's own tint* (warning-tint fill on "Sat 13"): rejected. A pill's fill is the strip's selection channel (`secondary` = the day shown); a tinted unselected pill reads as a second selection, and when the urgent day is also the day shown the pill can carry only one of the two.
  - *Drop it and rely on the band and the nav*: rejected. The band shows only on Sat itself, and the nav's badge only for overdue on Overview; from Fri's view on Fri evening nothing on the Timeline would say that tomorrow has something due by 7:45 AM, the ALL-7 path the dot exists for.
  - **Chosen: a dot inside the pill**, after the date: "Sat 13" then 6 of space and a 6px `warning-ink` dot centred on the label's x-height, inside the pill's own padding (the pill grows by 12; at 390 the four days still fit whole, at 320 "Sat 13" still peeks with its dot hidden until scrolled, the selected day being the one scrolled into view). It reads as part of the day ("Sat has something"), works on the selected `secondary` fill (warning ink #9A4B0B on #E6EEF7, 5.3:1; dark #F2B26B on #1C2A3B, 7.9:1; a graphic needs 3:1) and unselected, and moves with the pill when the strip scrolls. The pill's accessible name gains ", to-do due soon". "All" never carries it (it is a view, not a day).
- 224 to 280: quick add.
- 304 to 352: **the day's one notice**, **in warning tone** (owner: the earlier grey meta line was too subtle beside the stop's amber "2 to do" pill). 48 tall, a `warning-tint` band (radius 12, inset to the content width, 12 inside), its 28 `ListChecks` tile in the `attention` tone (warning ink icon on a warning-tint tile with a warning-ink hairline), the words in **warning ink at 14/20 500**: "3 things still to do before Sat's events", then small under them in warning ink at 400: "First by 7:45 AM tomorrow"; chevron in warning ink. Same tone as the pill, not the same weight: a tinted band with words, not a filled button or a bold title (ALL-2), no icon larger than the pill's family. Product's words; on the day itself, "before today's events". Opens a sheet of the three grouped under their events ("ATV tour · 2", "Exploring downtown · 1"), the same rows as 3.7c, its title "Before Sat's events" and the same warning line under it.
- When the first of them is more than 24 hours out (3.1, Fri on Feb 28) the notice stays the earlier quiet 44 line (no band, muted words, neutral tile), exactly as the pills stay `secondary`. Overdue: the band, and the small line reads "1 was due by 6:15 AM".
- 372: the route.
  - Start "Arcadia house"; path "42 min drive".
  - Stop (ATV tour's **photo** as its mark): time line "8:00 AM to 12:30 PM" and the pill **"2 to do"** in **warning tint and ink** (the waiver is due by 7:45 AM tomorrow, within 24 hours); title "ATV tour"; meta "Arrive by 7:45 AM · Sonoran Trail Rides".
  - Amber path "40 min drive · 30 min between" with its second line "to Exploring downtown".
  - Band label "Free afternoon · 1:00 to 5:00 PM"; stop `Compass`: "1:00 to 5:00 PM" with pill **"1 to do"** (warning: the museum tickets are due by 1:00 PM tomorrow); "Exploring downtown"; "Heard Museum, Cartel Coffee Lab +1".
  - Stop `Ticket`: "1:05 PM" · "Cubs spring training" · "Theo, Jordan · Sloan Park" (no pill: none of Alex's).
  - Meal notice "No dinner planned for Sat" with the action chip `UtensilsCrossed` "Add dinner" (it offers "Not sure yet? Pencil it in" inside, 3.3).
- Priya's view of Thu (for the record): "Pick up the pool key" has no event, so Thu shows the small "To do on Thu" block above the route with that one row; her stops carry no pills.
- **Fold:** after Exploring downtown. **Count:** title 1 · filled 0 · things 5 (date strip, quick add, notice, ATV tour, Exploring downtown). In dark the band is the dark warning tint (#2E2213) with warning ink #F2B26B (8.4 on the tint).

### 3.11b Everything that leads to something needing you carries its tone

*Every surface, Fri Mar 12, 9:00 PM unless named* · **The sweep the owner asked for**: each place a row, line or mark leads a person to something that needs them, what it leads to, and the tone it carries. Rule: the leader takes the **tone** of what it leads to (warning tint and ink when that thing is due within 24 hours or overdue; `secondary` for yours but not urgent; neutral otherwise), never the leader's own louder **weight** (no filled button, no bigger type).

| Leader (where) | Leads to | Tone when urgent (example) | Otherwise | Before |
|---|---|---|---|---|
| Stop's to-do pill (Timeline) | 3.7c | warning pill "2 to do" (ATV tour, waiver by 7:45 AM tomorrow) | `secondary` pill | same (the reference) |
| **Day notice** (Timeline, 3.11; live L.2) | the day's to-do sheet | **warning band**, ink words "3 things still to do before Sat's events · First by 7:45 AM tomorrow" | quiet line | muted line (the fault) |
| **Date strip pill** (Timeline) | a day with an urgent to-do | a 6px warning-ink dot **inside the pill, after the date** ("Sat 13 •" on Fri night; the earlier dot above the pill read as stray, 3.11) | no dot | nothing |
| **"The trip so far" day line** (Overview, 1.1c) | that day | warning pill "1 to do" before the chevron | no pill | nothing |
| **For you row** (Overview) | a to-do | due words in warning ink ("Due tomorrow") | muted meta | same (kept) |
| **"See all 6"** (Overview, For you) | the rows past four | when a row behind it is urgent, a 6px warning dot before the words and "See all 6 · 1 due soon" | plain text button | plain (a missed warning) |
| **Before you head out** (live Overview, L.1) | the morning's urgent lines | **the whole block in warning tint**, first on the screen, its header meta in warning ink ("Leave by 7:03 AM · 2 to do first"), each urgent line's icon and due words in warning ink (owner: it read as ordinary rows) | `secondary` block (only ordinary lines); nothing at all when it has no line; after the first event starts, the `muted` quiet block with only the rows' due words toned (L.1b) | quiet block (the fault) |
| **"Finish setting up"** (Overview, N.2 folded) | the setup card | `secondary` tint row (yours, never urgent) | | flat row |
| **Waiting on** (Overview, planner) | 1.2 | warning ink on the count when someone's thing is due within 24 hours ("1 due tomorrow") | muted meta | muted |
| **Money row** "Pay Alex $312" (Overview) | Dues | neutral: money is never warning-toned unless the trip ended and it is still open after 7 days (product: "3 weeks since the trip" in warning ink) | neutral | neutral |
| **Close-out card** (Expenses, E.2, E.3) | the review | `secondary` (yours; a close-out is not a fault) | | `secondary` |
| **Arrival marker** "35 min late" (Timeline) | the travel | warning ink words | muted | same |
| **Trip strip notch** (live Overview) | the event | none: the strip shows time, not needs | | none |
| **Bottom nav "Overview"** | For you | an 8px warning-ink badge on `House`'s **top-right corner** (2px surface ring) when something on For you is overdue (never for merely due soon); never above the icon, where the selected tab's dot sits (Board 0) | none | none |
| **Event details' to-do block** (3.7) | the event's to-dos | first under the title; the block's pill and the rows' due words in warning ink, the block's fill stays `muted` | `muted` block | under the time row |

- The test for a builder or reviewer: open the landing view in the moment, find the thing that needs the person, and trace the tap path back to the landing view. Every step on that path carries the tone at its own weight; a step without it is the bug.
- **Count:** none (a reference board; the cells are drawn on their own boards).

### 3.12 Editing an event: the full form and the moving preview

*Alex · Wed Feb 24, 9:52 PM · Dinner at Barrio Café, `⋯` "Edit every detail"* · `FormScreen` (full page, `useDiscardGuard`, `useFormDraft`). **Fills a gap in the prototype** (the prototype's placeholder text "It keeps today's long form" is removed: this board is what opens).
- Header: back chevron, title "Edit Dinner at Barrio Café" (cut), no other control. Footer: filled "Save changes" (never disabled; with nothing changed it reads "Done"), quiet "Cancel" beside it.
- Fields in the add flow's order, each a block 24 apart, labels as Section 16/22 600 above:
  1. **Kind**: the kind pills in one wrapped row, Food & drink selected.
  2. **What**: the 40 mark button (Barrio Café's photo; a tap opens 3.13, whose photo switch is on) and the title field "Dinner at Barrio Café"; the place row under it "Barrio Café · 2814 N 16th St" with "Change place".
  3. **When**: a 64 row "Day" · "Sat, Mar 13" (opens day pills); a 64 row "Time" · "7:30 PM" (opens the phone's picker); `AddFieldChips` "End time", "Arrive by" (once added, rows with Remove in each row's sheet).
  4. **The moving preview** (shown whenever the day or time differs from the saved one): Alex has changed the day to Fri. A quiet block (radius 16) with two slices of route at 0.85 scale, each headed by a small line:
     - "**Leaving Sat**" (product's words): the ATV tour stop (the free afternoon isn't added until 10:02 PM), and in Barrio Café's old place a **ghost stop** (the mark at 40% opacity, dashed edge, meta "Was 7:30 PM"); under it, small: "Sat evening is free after this".
     - "**Moving to Fri**": the Desert Botanical Garden stop, the path "14 min drive", and the **new stop** outlined in `primary` dashed with a `secondary` fill, "7:30 PM · Dinner at Barrio Café". A fit warning, when it applies, sits under this slice.
     - Same-day move: one slice with the ghost at its old time and the outlined stop at its new one, a small `ArrowDown` beside the rail between them, and the line "Was 7:30 PM, now 8:00 PM".
  5. **Who**: the people pills; "Everyone" selected.
  6. **More**: rows for what is filled, `AddFieldChips` for what isn't: "Links · 3" (3.14), "What to wear · Smart casual", "Note", "Cost", "Photo".
- **Fold:** under the "Leaving Sat" slice. **Count:** title 1 · filled 1 · things 5 (kind, what, day, time, the preview).

### 3.13 Choosing an event's mark

*Sam · Feb 24 · taps the mark on Camelback hike* · `Drawer` (about 520). Design language 10.
- Title "Choose a mark"; meta "Shows on the route when there's no photo".
- First row (64): the default's tile (`Mountain`, from "hike") · **"Use the default"** · "Picked from the title" (choosing it clears the emoji).
- Then, unlabeled, the **suggested row** for "hike": 🥾 ⛰️ 🌵.
- Then product's six categories, each a `SectionDivider` label and a grid of 44 cells (7 a row at 390, 6 at 320), radius 12, the chosen one with a 2px `primary` ring: "Food & drink", "Outdoors" (open first: the kind is Activity and the words say hike), "Culture and fun", "Getting around", "Errands", "Rest and celebrate". The sheet scrolls; the category names also sit as thin pills under the title that jump to their section.
- Last: "Type your own" with `EmojiField`.
- An event with a photo (Barrio Café): the last row is an `AppToggle` "Show the photo on the route" (on). Picking an emoji with it on keeps the photo on the route and shows the emoji beside the title in the details; off, the route shows the emoji (Design language 10).
- A tap chooses and closes; toast "Changed the mark · Undo". Editors before the trip, Admins live, and an event's own author.
- **Count:** title 1 · filled 0 · things 5 (default row, suggested row, category pills, 2 grids above the fold).

### 3.14 Several links on an event

*Alex · Dinner at Barrio Café* · in the details (3.7) and the edit form (3.12). **Replaces** the website plus one booking link.
- **In the details** (product's shape): one quiet 56 row, `Link2` tile, the labels as one line of tappable words, "Reservation · Website · Menu" (each an `ExternalLinkText`; a line that runs out ends "+2", opening a small sheet of every link with its host). The footer's filled button is the first Reservation, Tickets or Booking link: **"Reservation"** (opentable.com). The hero photo comes from the first Website link, else the first link that has one.
- **In the form**: the "Links" block lists each as a 56 row: label field (with chips under the first empty one: Website, Reservation, Tickets, Menu, Map, or type your own) and the URL; Remove in the row's sheet. An action chip `Plus` "Add a link" under the list. Pasting a URL anywhere in the block adds a row with the label guessed from the host by product's list (OpenTable, Resy, Tock → Reservation; ticket sites → Tickets; "menu" in the address → Menu; Airbnb, Vrbo, Booking.com → Booking; the first other link → Website; any further one → its site's name). Up to 10; held and dragged to reorder. Typed labels stay ("Trail map").
- The footer's filled button is the one link that is the next step (above); every other link stays quiet. On the event's own day the footer is Navigate (3.7).
- **Count (details section):** one row.

### 3.15 Every quick pick takes your own value

*Every place a person picks a value from a short row* · a reference board, drawn as a strip of before | after cells. The rule: the person's own value is **in the same control, one tap away**, never behind a different screen. Two shapes only:
- **A figure that is itself the picker** (a time, an amount): the big figure with a 14 `Pencil` beside it opens the phone's own picker; the quick picks under it fill the figure. Used where the value has one obvious form.
- **A last thin pill "Other…"** (32, same look as its neighbours, `Pencil` 14 before the word) that turns, in place, into a small field with its unit ("min", a day calendar, a time) and a `Check` to accept. Used where the picks are words or durations.

| Place (board) | Quick picks | Own value, drawn as | Before |
|---|---|---|---|
| Change time (3.7b) | 15 min earlier, 15 min later, 30 min later, 1 hour later, Starting now | the figure "1:30 PM" with `Pencil` (any minute) | same (kept) |
| Running late, a driver (4.x) | +30 min, +1 h | last pill "Other time…" → phone time picker | missing |
| Pace per day (7.4) | Easy · A mix · Packed (`NotchedSlider`) | under each day a quiet text button **"Say it in your words"** → a one-line field; the row's meta then shows it ("A mix · only the morning") | missing |
| Leg mode (5.1) | Drive, Walk, Bike, Transit, Scooter, Boat, Flight | Boat and Flight open their own trip (5.1b, 5.1c); last pill **"Other…"** → a name ("Gondola") and minutes | typed minutes for boat and flight |
| Leg minutes, transit with no service time (5.1) | 10, 20, 30 min | last pill "Other…" → minutes field | a field only |
| Event reminder (3.12, More) | 15 min, 30 min, 1 hour before | last pill "Other…" → hours and minutes (5 min to 3 h) | two selects |
| A to-do's due (F.6) | The day before, On the day, Before an event | last pill "Pick a date…" → `Calendar` sheet | a date field only |
| Pencil in "When?" (3.3) | Today, Sun 14 · Morning, Afternoon, Evening | "Another day…" and "Pick a time" | "Pick a time" only |
| The event form's time (3.6d) | Morning, Afternoon, Evening, No time yet | the figure with `Pencil` (native picker) | same (kept) |
| What to wear (3.12) | Casual, Smart casual, Dressy, Formal, Active | last pill "Other…" → own words ("Comfy shoes") | own words field below |
| Food wishes (7.3) | Mexican, Sushi, Pizza, Local favourite, Something nice, Quick and casual | the field is the value; chips only fill it | same (kept) |
| "Not this" reasons (7.6) | Not this place, Too far, Too pricey, Not our thing, Wrong time | last pill "Something else…" → one line ("too touristy"), used for that redo only | missing |
| Receipt tip (E.10) | 15%, 18%, 20%, 22% | last pill "Other…" → percent or amount (`SegmentedControl isCompact` "%" / "$" beside the field) | "Other amount" link |
| Split a receipt tip between (E.10) | Everyone, By what they ordered | the split editor (kept) | same |

- **Check for the builder:** every row of pills that sets a value ends with its own-value pill or sits under a figure that is the picker; a row of pills that only filters a list (thin pills on a list) is not a quick pick and needs none.
- **Count:** none (a reference board).

---

## Travel (step 4)

### 4.1 Getting there and home

*Alex · Feb 28* · `Subview` from Overview's plan or Bookings. 
- Display "Getting there"; segmented control "There" / "Home" (`SegmentedControl`).
- Rows (64), one per way: `PlaneLanding` · "Alex and Sam" · "AS 612 · lands Thu 3:40 PM"; "Jordan" · "WN 1477 · lands Thu 5:05 PM"; `Car` · "Priya" · "Driving from Los Angeles · around 6:00 PM"; `House` · "Theo" · "Lives here".
- On Home: "Jordan" · "Not added yet" in warning ink with "Remind" in his row's sheet.
- **Count:** title 1 · filled 0 · things 5.

### 4.2 The travel flow

*Jordan · Feb 18 · How are you getting there?* · `QuestionFlow`.
- "How are you getting there?" pills: Flying, Driving, Train or bus, I live there, Not sure yet (advance on tap).
- "Same flight as someone?" pills "Alex and Sam · AS 612", "No, my own".
- "Flight number" field "WN 1477", date preset "Thu, Mar 11"; Next.
- The answer to confirm: a card (a real object): "Southwest 1477 · Denver to Phoenix · leaves 3:05 PM · lands 5:05 PM". Footer "Next"; "Couldn't find that flight. Type the times instead" on a miss.
- "And home?" pills; footer "Add" on the last.
- **Count (per step):** title 1 · filled ≤1 · things ≤3.

### 4.3 Arrivals day

*Alex · Thu Mar 11, 2:10 PM (in the air)* · Overview.
- Display "Phoenix Weekend"; meta "Day 1 · today".
- Section "Arriving today" (no card; rows): `PlaneLanding` · "Alex and Sam" · "AS 612 · on time · lands 3:40 PM"; "Jordan" · "WN 1477 · leaves Denver 3:05 PM · on time"; `Car` · "Priya" · "Around 6:00 PM"; small meta under the list "Checked 10 min ago".
- Section "Rest of today" (a route slice): light markers "Check in · Arcadia house · 4:00 PM" and "Rental pick-up · Enterprise · 4:15 PM", **each with a 14 chevron and a 40 hit area** (every row that names a thing opens it; check-in opens the stay's details, pick-up the rental's, 5.6); stop with the 🛒 mark "5:15 PM · Grocery run"; path "16 min drive"; stop with Pizzeria Bianco's photo "7:30 PM · Dinner at Pizzeria Bianco".
- The arrivals rows each open that person's travel; "Arriving today" has a trailing small link "All arrivals" (4.5).
- **Fold:** after the grocery stop. **Count:** title 1 · filled 0 · things 5.

### 4.5 The arrivals sheet

*Alex · Thu Mar 11, 2:10 PM · "All arrivals" or the route's "Arrivals details"* · `DetailSheet`. **Fills a gap in the prototype.**
- Title "Arriving Thu, Mar 11"; meta "4 ways in · checked 10 min ago".
- Rows (64), in arrival order, each opening that travel: `PlaneLanding` tile · "Alex and Sam" · "AS 612 · on time · lands 3:40 PM PHX"; `PlaneLanding` · "Jordan" · "WN 1477 · leaves Denver 3:05 PM · on time · lands 5:05 PM"; `Car` · "Priya" · "Driving from Los Angeles · around 6:00 PM"; `House` · "Theo" · "Lives here". A delay reads in warning ink: "lands 5:40 PM · 35 min late".
- With step 5: each landing row has a second meta "25 min to the stay".
- Quiet row at the end (Admins): `Plus` "Add travel for someone".
- A `SegmentedControl` "Arriving" / "Leaving" at the top once departures exist (from the day before departures: "Leaving Sun, Mar 14").
- **Count:** title 1 · filled 0 · things 5.

### 4.4 Going home

*Alex · Sat Mar 13 (the day before departures)* · a row on Overview: `PlaneTakeoff` · "Going home · Sun" · "AS 613 leaves 2:15 PM · Jordan not added" · chevron to 4.1 on Home.

---

## Places and the rest of the plan (step 5)

### 5.1 A leg's sheet: how you're getting there

*Alex · Sat 10:50 AM · taps the path "15 min drive" between Exploring downtown and Dinner at Tacos Chiwas* · a small `Drawer`. **Replaces** the drive sheet; every path opens this.
- Title "Exploring downtown to Tacos Chiwas"; meta "From Cartel Coffee Lab · 2.9 mi".
- Question (16/22 600) "How are you getting there?"; answer pills with an icon and the time each takes, two rows that wrap (a choice saves at once and redraws the path; nothing to submit): **`Car` "Drive · 15 min"** (selected), `Footprints` "Walk · 52 min", `Bike` "Bike · 18 min", `TramFront` "Transit · 31 min", `Scooter` "Scooter · 18 min" (the bike route's time: settled), `Ship` "Boat", `Plane` "Flight", and last **"Other…"** (`Pencil` 14: a name and minutes, "Gondola · 12 min"; 3.15).
- **The chosen mode's panel, contained.** The mode's extra rows (stop at the stay, change time, "About how long?") never run straight under the pills, which read as one long spill (owner). Everything about the chosen mode sits in **one panel** under the pills: radius 16, `muted` fill (a hairline in dark), 16 inside, joined to its pill by a 10px notch on its top edge under the selected pill (so it reads as that pill's contents, and moves with the selection: 160 ms cross-fade, Design language 12). Inside, for Drive:
  - one line (meta, 500): "15 min drive · leave Cartel Coffee Lab by 6:45 PM"; under it small "Chosen for the distance" (only while nobody chose it).
  - 56 row `House` "Stop at the stay first" · "Adds 18 min" · `AppToggle` (immediate, drive only).
  - Walk, Bike and Scooter: the line "52 min walk · leave by 6:08 PM", and under it the quiet note **"Beta from Google"** (small, `muted-foreground`, with a 14 `FlaskConical`; a tap opens a `HelpTip`: "Walking, bike and scooter times come from Google's routes, which are still in beta and may miss paths."). Walk under 15 minutes (estimated from the distance, no lookup) reads "Estimated from the distance" instead (decisions log).
  - Transit: the time, or, with no service time, "How long?" with thin pills 10 · 20 · 30 min and "Other…".
  - Boat and Flight: the panel holds their short flows (5.1b, 5.1c).
- Below the panel, on the sheet (not inside it: it is about the next stop, not the leg): one 56 row `Clock` "Change Dinner at Tacos Chiwas's time" · chevron (3.7b).
- On a tight leg the panel's first line turns warning ink: "15 min drive · 30 min between · leave by 12:20 PM".
- Footer filled "Navigate" (opens the maps app in the leg's mode: walking, cycling, transit or driving directions).
- The choice is remembered on that leg for everyone; changing a stop's place resets the leg to the distance default. History doesn't record a walk, drive, bike, scooter or transit choice (it isn't a change to the plan); a boat or flight is recorded (product).
- **Count:** title 1 · filled 1 · things 3 (mode pills, the panel as one, change time).

### 5.1b A boat between stops

*Alex · Coast road, Mon Jun 7, 8:00 PM · Tue Jun 8's leg from "Breakfast at Anacortes Cafe" to "Lime Kiln lighthouse walk"* · the leg sheet with "Boat" picked. **Replaces** the earlier "About how long?" minutes for a boat.
- The pills as 5.1 with `Ship` "Boat" selected. **The panel** (5.1's container) holds a two-step flow, its progress as two 2px segments at the panel's top:
  - **Step 1 "When does it leave and get in?"** (16/22 600): two figures side by side, each a tappable time with `Pencil` (the phone's own picker; no quick picks, since a ferry's times are its own): "Leaves **10:25 AM**" · "Gets in **11:30 AM**". Under them two 56 field rows (optional, a place search each, filled from the stops' nearest terminals when the search finds one): "From · Anacortes ferry terminal", "To · Friday Harbor ferry terminal". A quiet `AddFieldChips` "Which boat?" ("Washington State Ferries"). Panel footer: `secondary` "Next" (the sheet's filled button stays Navigate).
  - **Step 2 "Who's on it?"**: people pills, everyone on both stops preselected ("Alex", "Sam", "Jordan", "Priya", all on). Panel footer `secondary` "Save the ferry".
- Saved, the panel reads as a summary: `Ship` 20 · "Ferry · 10:25 to 11:30 AM" (row title) · "Anacortes to Friday Harbor · 4 people" · trailing action chip `Pencil` "Change".
- **On the route:** the path from the café is a drive to the dock, "8 min drive to the terminal"; a light marker "Ferry leaves · 10:25 AM"; the path (dashed, `Ship` 14) "Ferry · 10:25 to 11:30 AM"; a light marker "Ferry gets in · Friday Harbor · 11:30 AM"; then "12 min drive" to the lighthouse walk. Tight: "Leaves at 10:25: 5 min after you'd reach the dock" in warning ink on the drive into it.
- **Count:** title 1 · filled 1 (Navigate) · things 3 (pills, panel, change time).

### 5.1c A flight between stops

*Alex · Coast road, Thu Jun 10, 9:00 PM · Fri Jun 11's leg from "Lunch at Duck Soup Inn" to "Dinner at Canlis"* · the leg sheet with "Flight" picked. A real flight, reusing step 4's flight lookup and travel shape (4.2).
- **The panel**, three steps:
  - **Step 1 "Which flight?"**: field "Flight number" (56) "M5 113"; the date as a row "Fri, Jun 11" (preset to the stop before's day; a tap opens the calendar). Panel footer `secondary` "Look it up".
  - **The answer to confirm** (step 4's card, inside the panel: a `card` fill one step lighter than the panel, radius 12): "Kenmore Air 113 · Friday Harbor to Seattle Lake Union · leaves 3:15 PM · lands 4:00 PM". Panel footer `secondary` "That's it" and quiet "Not this one". On a miss: "Couldn't find that flight. Type the times instead" (two time figures and two airport searches, like 5.1b).
  - **Step 2 "Who's on it?"**: pills, everyone on both stops preselected; Alex unpicks Jordan and Priya. Under the pills small: "Jordan and Priya keep their own way: the ferry back" (a person not on it keeps their own leg).
- Saved, the panel's summary: `Plane` 20 · "M5 113 · 3:15 to 4:00 PM" · "Friday Harbor to Lake Union · Alex and Sam" · action chip "Change". Flight status follows step 4's schedule: on the day, "On time" in the summary's meta, or "Lands 4:35 PM · 35 min late" in warning ink.
- **On the route (Alex's view):** "6 min walk to the seaplane dock" · light marker "Leaves Friday Harbor · 3:15 PM" · path (dashed, `Plane` 14) "M5 113 · 3:15 to 4:00 PM" · light marker "Lands Lake Union · 4:00 PM" · "11 min drive" to Canlis. Jordan's view shows his own ferry leg instead. Tight (product's numbers: the stop before's end plus the way there plus 90 minutes before a domestic departure; tech to say whether a seaplane counts): drawn as text only, "1 h 40 min from Duck Soup Inn to departure: tight for a flight" in warning ink (lunch here ends 1:00 PM, so this leg is not tight).
- **Count:** title 1 · filled 1 · things 3.

### 5.2 An outing

*Alex · Exploring downtown* · `DetailSheet`.
- Title "Exploring downtown" (tap to rename); meta "Sat · 1:00 to 5:00 PM · Alex, Sam, Priya".
- A small route (28 marks, 36 rows): "1:30 PM · Heard Museum"; path "6 min walk" (`Footprints`, the default from the distance); "Cartel Coffee Lab" (no time: mark on the rail, time line empty); then the **solid rail** to "Wander Roosevelt Row" (no place: no path to or from it; the earlier "4 min walk" here was a mistake).
- Quiet row "Add a stop". Footer filled "Navigate to Heard Museum".
- **Count:** title 1 · filled 1 · things 4.

### 5.3 Other options

*Jordan · ATV tour's details, section "Other options".*
- Rows (64) with a vote control each (filled `ThumbsUp` when yours, count): "Keep Sonoran Trail Rides" · "8:00 AM · $410 deposit paid" · 3; "Desert Wolf Tours" · "$165 a person · added by Sam" · 1.
- Quiet "Add another option". An Admin sees "Swap in" in the option's sheet, never on the row.

### 5.4 I'm in

*Jordan · Exploring downtown (he's not on it).* The sheet's footer has a quiet "I'm in" beside "Navigate"; after the tap the people line names him with the others and a soft Undo chip, button reads "I'm out".

### 5.5 Bookings

*Alex · Feb 28* · `Subview` from the doors row.
- Display "Bookings".
- Section "Where you're staying": a card (real object) photo 350 x 180, "Arcadia house", "Thu to Sun · check in 4:00 PM", chevron.
- Section "Getting around": row with the car's photo as a **56 x 42 thumbnail** (radius 8) in place of the icon tile: "Toyota Sienna" · "Enterprise · pick up Thu 4:15 PM" · chevron. No photo: the `CarFront` tile.
- **Count:** title 1 · filled 0 · things 2.

### 5.6 The rental's details (the subtle photo)

- Title "Toyota Sienna"; meta "Enterprise · PHX Sky Harbor Rental Car Center".
- To the right of the title block, the photo 96 x 72 (radius 12): a real silver Sienna in a driveway, small caption below it "Looks like this". Not a hero.
- Rows: "Pick up · Thu, Mar 11 · 4:15 PM"; "Return · Sun, Mar 14 · 12:30 PM"; "About 240 miles · about $35 of gas".
- **Count:** title 1 · filled 1 ("Navigate to pick-up") · things 4.

---

## Live (during the trip)

### L.1 Today: the live Overview, morning, with "Before you head out"

*Alex · Sat Mar 13, 7:00 AM, at the house* · **Replaces** today's live Overview stack and the earlier L.1, which looked like the planning Overview with a photo (owner: the live screen must feel different). **Gate:** easier-planning.
- What makes it a different screen: the display title is **"Today"**, not the trip's name (which moves into the trip bar); it leads with what the morning needs, then next; the trip strip is docked under it; Needs you, the trip so far and the doors move below the fold.
- **Why it changed** (owner: "Before you head out" is important and its UI must show it; a heading and plain rows under the Next up photo read as ordinary rows and sat half under the fold). It now gets its weight from ALL-7's three means, **position, containment and tone**, never from a louder button or bigger type:
  - *Position:* it is the **first thing under the title** from the morning until the viewer's first event of the day starts; Next up comes after it.
  - *Containment:* one **toned block** (Design language 7: radius 20, 20 inside, never raised) with its own header, so it reads as one thing to deal with, not rows of the page.
  - *Tone:* the tint of what it holds, by product's urgent rule: **warning** while it holds an urgent line (an open to-do due before an event, "You won't be back at the stay", a storm), `secondary` while it holds only ordinary lines (rain, cold, heat, what to wear). Urgent lines come first and each carries the warning tone on its icon; the header's tile takes the attention tone. Never drawn empty. The same rule as every leader (3.11b), at block weight because the block is the thing itself.
- 56 to 104: trip bar with "Phoenix Weekend" centred.
- 128 to 164: display "Today"; 168 meta "Sat, Mar 13 · Day 3 of 4 · 64° now, 81° by 2 PM".

**A. Morning, with to-dos (warning)**, Sat 7:00 AM:
- 200 to 512: **the block**, `warning-tint` fill (#FDF1E1; dark #2E2213 with a hairline in warning ink at 30%), radius 20, 20 inside.
  - 220 to 268, header (48): `Backpack` 20 in a 40 `attention` tile · Section 18/24 **"Before you head out"** in `foreground` · under it meta 14/20 **500 in warning ink: "Leave by 7:03 AM · 2 to do first"** (the leave-by is the ATV tour's: 42 min drive, arrive by 7:45). At the right, the `HelpTip` (20 `CircleHelp`, 40 hit area): "From the weather, what to wear, to-dos due before your events, and today's route. Worked out on your phone, no AI."
  - 276 to 388: the to-dos, product's order first, 56 rows on the tint: `AppCheckbox` · **"Sign the ATV waiver"** · "Before ATV tour · by 7:45 AM" (warning ink); `AppCheckbox` · "Print the ATV booking" · "Before ATV tour · by 7:45 AM" (warning ink). The box ticks; the words open the to-do with its link.
  - 396 to 452: the third line, still urgent (product's order: to-dos, then "won't be back", then storms): `House` 16 in warning ink in a 28 tile on the `surface` fill · **"You won't be back at Arcadia house before Exploring downtown"** (cut to one line) · "Bring comfy shoes for it, 1:00 PM". *(From the route: the ATV tour runs to 12:30 and the 40 min drive leads straight into the outing; its What to wear is "Comfy shoes".)*
  - 452 to 492: quiet text button **"1 more"** (40; product's "N more · N urgent", here none of it urgent so the count stands alone; with an urgent one hidden it reads "2 more · 1 urgent"): opens the sheet with the rest, `Shirt` tile in `muted-foreground` · "Active for ATV tour, 8:00 AM" · "Closed-toe shoes". At most three lines show on the block.
  - Product: a line says a thing once (a jacket the house line asks for doesn't repeat as a cold line). On a rainy day the rain line is ordinary and sits after the urgent ones (here it would join "1 more"): `Umbrella` · "Rain likely around 3 PM: bring an umbrella". (Sat is sunny, 81° high and 58° by 9 PM: none of product's thresholds is met.)
- 536 to 600: **Next up, compact while the block leads**: one 64 row, no card (the morning's job is getting ready; the photo card returns once the block steps down, L.1b): the ATV tour's photo as a 40 mark · "8:00 AM · ATV tour" (row title) · "42 min drive · arrive by 7:45 AM" · at the right the action chip `Navigation` **"Navigate"** (the row's words open the event).
- 632: section "Rest of today" with the route slice from now (below the fold); then "For you" (anything not already in the block), "Money", the doors.
- Trip strip docked on the nav: "Day 3 of 4 · Sat" over the track, knob at 7:00 AM just past Sat's day notch.
- **Ticking:** a ticked to-do folds out of the block (240 ms, Design language 12) with a toast "Signed the ATV waiver · Undo". The line leaves and the next one moves up out of "1 more". When the last urgent line goes (here the house line stays urgent until the outing, so on Sat the block stays warning), the block's fill cross-fades from warning to `secondary` over 240 ms, the tile from `attention` to `selected`, and the header meta reads "Leave by 7:03 AM · nothing left to do" in `secondary-foreground`: the block says the morning got easier (ALL-9). When its last line of any kind goes, the block folds away (240 ms) and Next up takes back its photo card.
- **Fold:** under "Rest of today"'s heading. **Count:** title 1 · filled 0 · things 4 (the block's 3 lines, Next up; "1 more" is a fold control). The strip is chrome.

**B. Only ordinary lines (`secondary`)**, Fri Mar 12, 5:45 AM (Alex ticked the trail map the night before):
- 200 to 388: the block in `secondary` fill (dark #1C2A3B), the `Backpack` tile `selected`; header meta in `secondary-foreground` 500: "Leave by 6:03 AM · nothing left to do" (Camelback hike: arrive by 6:15, 12 min drive). No to-do rows, no "Take with you" label (it has nothing to sit apart from); rows: `Shirt` · "Active for Camelback hike, 6:30 AM"; any weather or house line by product's rules (none on Fri).
- 412: Next up stays compact (the block still leads until 6:30 AM).
- **Count:** title 1 · filled 0 · things 3.

**C. Nothing to bring**, Sun Mar 14, 7:30 AM: product's rule, never drawn empty. No block and no all-clear row: under the title, **Next up** as its photo card (L.1b's shape), "9:00 AM · Brunch at Matt's Big Breakfast", then Rest of today. The screen stays as calm as the morning is.
- **Count:** title 1 · filled 0 · things 3 (Next up, Rest of today's first two stops).
- **The evening before** (product's "For tomorrow": from 8 PM once nothing is left today; the evening before Day 1, from 6 PM): the same block titled "For tomorrow", under Now and Next up ("Nothing else today"), unless it holds an urgent line, which brings it back to the top in the warning tint. Not drawn as its own board: the same parts.

**D. Stepping down once the day is under way** (drawn on L.1b): the moment the viewer's first event of the day starts (8:00 AM, the ATV tour), the block loses its lead: it moves under Now and Next up (which takes back its photo card), its fill becomes the `muted` quiet block (radius 16), its header becomes a plain Section heading on the page, and only the rows that are still true stay, each due word keeping its warning ink when it is due within 24 hours, and an urgent line keeping its warning icon and ink. The move is one `--motion-settle` travel when the screen is open at 8:00 AM, with no marker (it is the clock, not someone's change). Once its last row goes later in the day, the block goes.
- Rows clear as they stop being true: ticked, or their event started. The house line stays until the event it names starts (product's rule: "between now and its start", the viewer has no stop at the stay).
- **Plain code, no AI**: the help says so (above).

### L.1b Today, later: the Now card and what's left

*Alex · Sat Mar 13, 10:52 AM, at the ATV tour (after Tacos Chiwas is picked)*.
- 128: display "Today"; meta "Sat, Mar 13 · Day 3 of 4 · 76°, 81° by 2 PM".
- 200 to 264: **Now** row (64, no card: the place is around them): mark (the ATV tour's photo) with the `now` ring · small `now`-coloured "Now · until 12:30 PM" over row title "ATV tour" · chevron.
- 288 to 472: **Next up** card: Heard Museum's photo 350 x 120; "1:00 PM · Exploring downtown"; meta in warning ink "Leave by 12:20 PM · 40 min drive · 30 min between"; chips `Navigation` "Navigate" and `Clock` "Change time" (3.7b).
- 504: "Before you head out", **stepped down** (L.1, D): a Section heading on the page and two rows in the `muted` quiet block (radius 16), no tint, no header tile, each urgent line's icon and due words still in warning ink: `AppCheckbox` · "Buy Heard Museum tickets" · "Before Exploring downtown · by 1:00 PM" (the due words in warning ink: within 24 hours). The house line follows it, still true until 1:00 PM: `House` in warning ink · "You won't be back at Arcadia house before Exploring downtown" · "Bring comfy shoes for it, 1:00 PM". (The waiver and the booking went when the tour started; Tacos Chiwas asks for nothing.) It sits third, under Now and Next up, because the day's own clock now leads.
- 656: "Rest of today" (at the fold): the band label, Exploring downtown (pill "1 to do"), Cubs spring training, path "15 min drive", Dinner at Tacos Chiwas 7:00 PM. **Every row opens its thing**: a check-in or rental marker here would open the stay or rental (as on 4.3).
- Trip strip: "Day 3 of 4 · Sat", knob at 10:52.
- **Count:** title 1 · filled 0 · things 5 (Now, Next up, the stepped-down block, the band label and Exploring downtown at the fold).

### L.2 Timeline, live (the free span), without a floating pill

*Alex · Sat Mar 13, 10:52 AM, after Tacos Chiwas is picked.* Reworked (owner: one of the three weakest screens; the Now pill covered the rows: "Exploring downtown" sat under it in the prototype).
- 104 to 172: display "Sat, Mar 13" with, for Admins, the header action "Replan the rest of today" (`Route`, `tertiary` sm; below 360 the icon alone with its name): it stays, since product keeps Replan today as plain code (L.3); only its "Ask Plan with me" is on hold; meta "Day 3 · 76° · Arcadia house". 172: date strip. 224: quick add.
- 300 to 348: the day's notice, **in warning tone** (3.11's band: due by 1:00 PM today): "1 thing still to do before today's events" · small "By 1:00 PM · Buy Heard Museum tickets" (one to-do: its name, so the person needn't open the sheet to know). No "To do on Sat" block. The route below starts 4 lower (352).
- Route, 82 stops:
  - 356: start "Arcadia house" (rail done); path "42 min drive" (done).
  - 424 to 506: **stop with the `now` ring** around the ATV tour's photo: "8:00 AM to 12:30 PM" · "ATV tour" · "Sonoran Trail Rides".
  - 506 to 566: amber path "40 min drive · 30 min between" / "to Exploring downtown".
  - 566 to 590: band label "Free afternoon · 1:00 to 5:00 PM".
  - 590 to 672: stop `Compass` on the band: "1:00 to 5:00 PM" with the pill **"1 to do"** (warning: due by 1:00 PM today) · "Exploring downtown" · "Heard Museum, Cartel Coffee Lab +1".
  - 672 to 754: stop `Ticket` on the band: "1:05 PM" · "Cubs spring training" · "Theo, Jordan · Sloan Park". No path between the two (parallel).
  - Then path "15 min drive" from Cartel Coffee Lab to Tacos Chiwas' photo stop "7:00 PM" · "Dinner at Tacos Chiwas" · "Open until 9 PM".
- **No floating control and no strip on the Timeline**: the page runs to the nav (734), so **no row is ever under a pill**. "Now" is the ATV tour's ring and a 1px `now` tick across the rail beside "10:52". Scrolled down until the ATV tour leaves the screen, the sticky title row keeps "Sat, Mar 13" and gains, at its right, one action chip `Locate` 14 **"Now"** (32, 40 hit area); a tap scrolls the ATV tour to 120 from the top and the chip goes. (On the live Overview the trip strip carries the day; S.1.)
- **Fold** (734): through Cubs spring training's first two lines. **Count:** title 1 · filled 0 · things 5 (date strip, quick add, the notice, ATV tour, the band with Exploring downtown).

### L.3 Replan the rest of today

*Alex · Sat 10:40 AM* · `Subview` from "Replan the rest of today" on today's Timeline header or the live Overview's "Rest of today" (Admins, while anything is left today). **Replaces** "Plan with me" on a live day.
- Display "Replan the rest of today"; meta "From now · 4 left today" (the earlier "your 2 ground rules" is on hold with the rules).
- Each remaining event as an 82 stop with a "Change time" action chip at its right (3.7b; one sheet at a time); its opened row also holds Move to day and Archive (product).
- Quick add at the bottom, then a quiet row "Find something nearby" · "Your ideas within 20 min first, then places near the ATV tour" (no AI: ideas near the group, then a place search biased to the current event's place, else the stay).
- No footer: the earlier filled "Suggest the rest of today" is **on hold** (owner, Dec 4). Each change saves as it is made, with its own toast and Undo.
- **Count:** title 1 · filled 0 · things 4.

### S.1 The trip strip at rest

*Alex · Sat Mar 13, 10:52 AM · the live Overview (L.1b)* · docked on the nav (Design language 11). **Replaces** `TripProgressBar`.
- 702 to 758, one raised surface with the nav below it (758 to 844):
  - Line 1 (710 to 730): small "Day 3 of 4" (600) · "Sat" (`muted-foreground`); at the right gutter small "Sun 14" with a 14 `Flag`.
  - Line 2 (742, the track): 4px from x 20 to 370 in four segments, one a day, with a 10px break at each midnight (each segment about 80 wide). Notches, one per event Alex is in plus his arrival and departure: Thu 3 (AS 612 lands, Grocery run, Pizzeria Bianco), Fri 4, Sat 4 (ATV tour, Free afternoon, Exploring downtown, Tacos Chiwas; Cubs spring training is Theo's and Jordan's own, so no notch), Sun 2 (Matt's Big Breakfast, AS 613 leaves): 13 notches, never closer than 12px. Done part to the knob in `now` green, the rest `muted`; the knob, 16 round, at 10:52 AM Sat, between the ATV tour's notch and the Free afternoon's.
- On the Timeline and Expenses the strip is not shown.
- **Dark:** the strip shares the nav's `surface` fill and its one top hairline; the done part is the dark `now` (#34D399) at 9.8:1 on the page, the notches `muted-foreground`.

### S.2 Scrubbing: the preview

*Alex drags the knob right from now, at 10:52 AM* · a raised card above the strip; the Overview under it stays where it was.
- The finger moves right: the knob snaps from notch to notch with a light haptic tick on each (a stronger one crossing into Sun). At **Sat 1:00 PM · Exploring downtown** the card (350 x 148, radius 24, 20 inside, raised surface, 8 above the strip) shows product's four facts:
  - small "Sat, Mar 13 · Day 3" (`muted-foreground`);
  - the stop row as on the route (64 here, one line each): `Compass` mark · "1:00 PM · Exploring downtown" · meta "Heard Museum";
  - meta "Then 7:00 PM Dinner at Tacos Chiwas";
  - meta with a 14 `House`: "Arcadia house · 81°".
- Dragging on to **Sun 9:00 AM**: "Sun, Mar 14 · Day 4"; Matt's Big Breakfast's mark · "9:00 AM · Brunch at Matt's Big Breakfast"; "Then 2:15 PM AS 613 leaves"; "Arcadia house until 11:00 AM".
- **Release:** the card stays 4 seconds and fades; the knob glides back to now with it. A tap on the card opens that event's details (the one way it navigates).
- **At 10 days** (the scale check): about 34 notches over 330px sit under 12px apart, so the notches become days only (10, about 33 apart). At a day's notch the card shows "Tue, Jun 8 · Day 4", that day's first three events as 36 one-line rows with 28 marks, and the stay line.
- **Count:** the card is a preview, not a screen: no title, no button.

---

## Wallet card (step 6, wallet-card gate)

### 6.1 The offer

*Jordan · Mon Mar 8* · Needs you row: `WalletCards` · "Keep what's next on your lock screen" · "Add to Wallet" · chevron; its sheet has the platform's own Add to Wallet button and "Not now". The row leaves for this trip once Jordan has a card or taps Not now; "Add to Wallet" stays in the trip menu. The sheet's preview card (prototype drew a dark navy card of its own design) is a faithful drawing of the pass the person's phone will add: W.1's front on an iPhone, W.3's on Android, in the pass's colours and field layout, with the line under it "Shown as it would look today". The badges are Apple's and Google's own artwork (their brand rules: unaltered, black or the official colours), never restyled in Waypoint's tokens; on a phone only the matching one shows; on a computer, "Add it from your phone".

### 6.2 and 6.3

- The earlier front: Waypoint mark, "Phoenix Weekend"; primary "1:00 PM · Exploring downtown"; secondary "About 40 min from the ATV tour"; auxiliary "Arcadia house". Back: rest of today, tomorrow, the stay's address, the album link, "Open in Waypoint". Google: the same fields, no back face.

### What the card holds and the limits it is drawn within

**Content** (product's step 6, no AI): **one set of fields every wallet can show**: a header (the trip's name, its dates or the day), one main line (what's next for you), two short lines under it, and the details list (rest of today and tomorrow's first thing, your way there and home, where you sleep with its address, the rental, the album, "Open in Waypoint"). One card per person per trip, from that person's own trip. **Never on it:** money, confirmation codes, door and lockbox codes, stay notes, emails, other people's private things, to-dos, ideas and votes, event marks, the join code.

**The limits** <!-- verified Dec 4 -->: redesign/TECHNICAL.md has no wallet section beyond "unchanged" (its line on step 6 says only that the pass keeps the way there and home), so the limits below were read at the sources on Dec 4 and tech confirms them at build:
- **Apple Wallet**, a **generic** pass (Apple's type for passes that fit no other category). Read in Apple's Wallet Passes reference: the colours are three pass-level values, `backgroundColor`, `foregroundColor` (values) and `labelColor` (labels), each an `rgb()` string; the front holds a logo with optional `logoText`, header fields beside it, one primary field, a row of secondary fields and a row of auxiliary fields, plus an optional square thumbnail; the back holds any number of back fields, where addresses, phone numbers and links become tappable. From Apple's design guidance (not re-read on Dec 4, tech confirms): Apple sets the type, sizes and truncation; a generic pass has no strip image; values longer than their slot are cut, so every front value is drawn at 20 characters or fewer.
- **Google Wallet**, a **generic** pass. Read in Google's "Generic Pass Template" page: the card's title section is fixed (the logo, `cardTitle` and the `header`, on one `hexBackgroundColor`); positions can't be changed; below it, card rows defined per class, **at least one, at most two recommended**, each of one, two or three items with their labels; Google chooses the text colour for contrast against the background (we set only the background); a wide hero image may close the front; the details screen holds text modules and a links module in the order given. There is no back face.
- **Colours from Waypoint's tokens, within those limits**: background **#2E3236** (Waypoint `primary`, the brand's road-sign charcoal and the colour of its filled buttons), values **#FFFFFF** (12.9:1 on it), labels **#F2A900** (the marigold of the brand's sign; 6.4:1 on the background). Google takes the same background and draws white text itself. A pass has no dark mode, so this one pair serves both. The logo is Waypoint's signpost mark in its night colours (a light post and sign, the marigold sign) on a transparent ground, and the lock-screen icon is the same mark on a charcoal square; no emoji anywhere (W-1; an event's chosen emoji never reaches the card, product).

### W.1 Apple Wallet: the front, before and during the trip

*Jordan · Mon Mar 8, 9:00 AM (before) and Sat Mar 13, 10:52 AM (during)* · an iPhone's Wallet, the pass at full size (about 340 x 220 points of front in Apple's own layout). Drawn as the fields Waypoint sends; Apple draws them. **Product's one set of fields** (header, main line, line 2, line 3, details) maps onto Apple's slots one for one, so no wallet leans on a slot the others lack:
- **Logo row** = product's header: the signpost logo · `logoText` **"Phoenix Weekend"**; header field at the right (label over value): before "DATES" / **"Mar 11 to 14"**; during "TODAY" / **"Day 3 of 4"**; after the trip, none. (Apple renders labels small; the case shown is Apple's.)
- **Primary field** = the main line: before, label "PHOENIX WEEKEND" / value **"In 3 days"**; during, "NEXT FOR YOU" / **"1:05 PM · Cubs spring training"** (while it's on, "NOW" / "Cubs spring training").
- **Secondary row** = line 2, **one field across the card** (one field gives a long line its room): before "YOUR WAY THERE" / "You land Thu 5:05 PM · WN 1477"; during "WHERE" / "Sloan Park · about 55 min from the ATV tour".
- **Auxiliary row** = line 3, one field: before "WHERE YOU SLEEP" / "Arcadia house · check-in Thu 4:00 PM"; during "TONIGHT" / "Arcadia house" (on the last day, the way home once added: "AS 613 · leaves 2:15 PM" on Alex's).
- **Thumbnail:** none. Product's fields carry no picture and Google's front has no matching slot, so the card stays the same on both.
- Product's other moments fill the same four slots: **travel day, until you arrive** "YOUR WAY THERE" / "WN 1477 · lands 5:05 PM", line 2 "DEN 3:05 PM → PHX"; **nothing left today** "TODAY" / "Nothing else today", line 2 "Tomorrow 9:00 AM · Brunch at Matt's Big Breakfast"; **after the trip** "PHOENIX WEEKEND" / "Thanks for coming", line 2 "Add your photos", line 3 empty (the row closes up). A pencilled-in spot next reads "Dinner · this evening · place not decided yet".
- No barcode (nothing to scan; a barcode would also shrink the rows).
- **Never on it** (product): money, confirmation codes, door or lockbox codes, to-dos, emails, the join code.
- **Fold and count:** not a screen. Each value is checked against its slot at the longest the facts give ("Sloan Park · about 55 min from the ATV tour", 43 characters, fits one full-width field at Apple's size; tech confirms the cut point at build).

### W.2 Apple Wallet: the back

*Jordan · Sat Mar 13, 10:52 AM* · the pass's back (the `…` button, then "Pass Details"), Apple's list of label-and-value rows in Apple's colours. Product's details, in its order, one field each:
1. **"Rest of today"** · "1:05 PM Cubs spring training · Theo, Jordan" and "7:00 PM Dinner at Tacos Chiwas" (only the person's own things; first names only where it isn't everyone), then **"Tomorrow"** · "9:00 AM Brunch at Matt's Big Breakfast".
2. **"Your way there"** · "WN 1477 · DEN 3:05 PM → PHX 5:05 PM, Thu Mar 11" (with the flight's status line when the lookup has one, "Delayed 25 min · lands 5:30 PM"); **"Your way home"** · "Not added yet".
3. **"Arcadia house"** · "4521 E Calle Ventura, Phoenix, AZ 85018" (Apple makes the address a tap to Maps) · "Check-in Thu 4:00 PM · check-out Sun 11:00 AM".
4. **"Rental"** · "Enterprise · PHX Sky Harbor Rental Car Center · pick-up Thu 4:15 PM · return Sun 12:30 PM · Toyota Sienna".
5. **"Photos"** · the album link (when set).
6. **"Open in Waypoint"** · the trip's link (signed in, it opens the trip; signed out, sign-in first). Not the join code.
- Last, small, Apple's own "Updated" time.

### W.3 Google Wallet: the card and its details

*Jordan · Sat Mar 13, 10:52 AM* · an Android phone's Google Wallet. The same four fields in Google's fixed shape.
- **Card title** (fixed by Google) = header and main line: the round logo (the signpost on #2E3236) · `cardTitle` **"Phoenix Weekend · Day 3 of 4"** (before: "Phoenix Weekend · Mar 11 to 14") · `header`, the big line, **"1:05 PM · Cubs spring training"** (before: "In 3 days").
- **Row 1**, one item = line 2: "Where" / "Sloan Park · about 55 min from the ATV tour".
- **Row 2**, one item = line 3: "Tonight" / "Arcadia house". Two rows, Google's recommended most; each row's label is the same word as Apple's.
- No hero image (as W.1's thumbnail). Background #2E3236; Google draws the text white for contrast.
- **Details** (Google's screen under the card; there is no back): text modules in W.2's order and words, then a links module: "Arcadia house · 4521 E Calle Ventura" (opens Google Maps: Google doesn't make a text module's address tappable, so the address is also a link), "Photos" (album), "Open in Waypoint".
- Other moments use the same title, header and rows (W.1's list).

### Samsung Wallet (note only)

Same content and the same order as W.1 to W.3, in Samsung's own pass layout and Waypoint's background colour where Samsung allows one. Not drawn: tech is verifying Samsung Wallet's pass types, API, cost and review at the source (owner, Dec 4: it ships in the same step only if its docs can be read online and it fits without changing the card; otherwise it is a later add). If Samsung takes product's four fields and details as they are (a header, a main line, two lines, a details list), W.3's mapping carries over one for one; if not, the card waits.

---

## On hold (owner, Dec 4)

The owner holds all AI help with planning the trip (he is weighing whether Google Maps' own trip planning makes it redundant) and several payers per expense (issue 103). **Held boards are not built, not stubbed and get no issue**; nothing is deleted, so each stays drawn for when the hold lifts. Product's plain-code features (Start planning, Fill Sat's "From your ideas", Find a place's ideas and search, Replan today without its AI footer) are not held.

**Held, whole boards**
- 7.0 to 7.9a, Plan with me: the doors, setup (days, what to plan, food, pace, ground rules), results, Not this and the offered rule, Find a place for this, Look into this, How we're planning and watching a change land.
- I.7 Find stays that fit.

**Held, a part of a board that stays**
- 1.1c: "Plan the trip with me" as the trip so far's heading action, and "Plan Fri with me" as the guide line's tap (it is "Fill Fri" now).
- 3.1 and 3.9: "Plan Sat with me" in a later day's header and in Fill Sat.
- 3.4: the third row, "Find a place for this" (Plan with me picks 3).
- 3.7 and I.3: "Look into this" in `⋯`.
- 3.10: the "Alex added 2 events with Plan with me" row (the facts now add the garden from Fill Fri and the ATV tour by quick add).
- I.4: the "Find stays that fit" row. I.5 and I.9: "Read this listing".
- L.3: the filled "Suggest the rest of today" and the ground-rules meta.
- Board 0's trip menu: "Copy for an assistant".
- E.7: "Several of us" (a row and amount per payer, the running line, the six-payer cap, the proportional split); E.3's "Several of us" pill; E.5's "Several of us paid"; E.9's several-payers line; E.1's "Paid by Sam and Priya"; the facts row "a bill paid by two".

**Redrawn to stand alone** (each marked): 1.1c, 3.1, 3.4, 3.5, 3.7, 3.9 and its Fill Sat sheet, 3.10, 3.11, I.3, I.4, I.5, I.9, L.2, L.3, E.1, E.3, E.4, E.5, E.7, E.9, E.10, A.1. None of them leaves a gap where the held part was: the row, chip or door is simply not drawn.

---

## Plan with me (step 7, plan-with-me gate)

 **On hold (owner, Dec 4): every board in this section, 7.0 to 7.9a.** Not built, not stubbed, no issues; kept as drawn for when the owner lifts the hold (he is weighing whether Google Maps' own trip planning makes it redundant). See "On hold (owner, Dec 4)" for the boards elsewhere that belonged to it and the ones redrawn to stand alone (it sits just above this section).

### 7.0 Three doors, named by what they do (On hold, owner Dec 4)

*Where Plan with me starts* · **Replaces** one "Plan with me" button for two different jobs (owner). Where the person enters decides the flow; each door is named by its outcome (product's table, Step 7 "Where it starts"). AI gate, **Admins only** (owner).

| Door | Where | Label on screen | Opens |
|---|---|---|---|
| Replan the rest of today | A live day's Timeline header, today only; the live Overview's "Rest of today" heading | "Replan the rest of today" (`Route`, `tertiary` small; below 360 wide it drops to "Replan today", the screen's title saying the rest) | L.3: today from now, no setup |
| Plan one day | A later day's Timeline header (every later day, empty or not, 3.9); the empty day's guide line chip for an Admin; the add menu on a day | "Plan Sat with me" | 7.2 directly: that day is picked, so step 1 is skipped |
| Plan the trip | The Timeline's All view header; Overview's "The trip so far" heading; the add menu on All | "Plan the trip with me" before the trip; "Plan the rest of the trip" live | 7.1 with every day that has free time picked; live, only days after today offered |
| Find a place for one thing | A pencilled-in stop's sheet (3.4) | "Find a place for this" | 7.7, no setup |

- One screen never shows two doors: a live day's Timeline shows "Replan the rest of today" on today and "Plan Sun with me" on Sun's own view; the All view shows "Plan the rest of the trip" only.
- **Nothing jumps.** the earlier prototype had two jumps: (1) the door sat in the day header on some days and not others (none on an empty day, none on a past day), so the date strip and quick add moved down and up by 36 as the person swiped days; (2) the one-day door skipped to "What should I plan?" while the progress line still showed step 1 of 5 filled, so the flow appeared to leap forward. Fixes: the header keeps one height on every day, and a past day carries "Plan the trip with me" (3.1); a door opens its flow in a `Subview` that slides in from the right (240 ms, `--ease-arrive`), and **its progress line counts only the steps that door will show** (the one-day door: 4 segments, What · Food (when meals are on) · Pace · Ground rules; never a pre-filled first segment). Back from the flow's first step closes it, returning to the same day with the header untouched.

### 7.1 Setup: which days, and who can follow along (On hold, owner Dec 4)

*Alex · Wed Feb 24, 9:44 PM · from "Plan the trip with me" (Overview)* · `QuestionFlow` in a `Subview`. (From "Plan Sat with me" this step is skipped.) **Replaces** the earlier single prompt.
- Display "Plan with me"; meta "Already set: Arcadia house, the rental, 4 ways there and 6 things".
- Question "Which days?"; day pills (multi): "Fri 12 · afternoon free" and "Sat 13 · morning free" (both picked by default: days with free stretches), "Thu 11", "Sun 14".
- At the bottom of the step, above the footer, a 64 `AppToggle` row (immediate; the same switch as in trip settings, Admins only): `Eye` tile · **"Show everyone how we're planning"** · "Everyone sees the days, pace, food wishes and ground rules you set. Never the picks before you add them." On by default (product's default). Drawn on.
- Footer "Next".
- **Count:** title 1 · filled 1 · things 3.

### 7.2 Setup: what to plan (On hold, owner Dec 4)

- Question "What should I plan?"; rows with `AppToggle`: "Activities" (on), "Breakfast" (off), "Lunch" (on), "Dinner" (on).
- In this run Alex turns Lunch and Dinner off ("the dinners are set"), so step 3 is skipped.
- **Count:** title 1 · filled 1 · things 4.

### 7.3 Setup: what people want to eat (On hold, owner Dec 4)

*Shown with Lunch left on.*
- Question "What do people want to eat?"; one 56 field per day and meal: "Fri lunch", "Sat lunch", each with `SuggestionChips` (Mexican, Sushi, Pizza, Local favourite, Something nice, Quick and casual) under the focused one; "Any day" last.
- **Count:** title 1 · filled 1 · things 3.

### 7.4 Setup: pace per day, and ground rules (On hold, owner Dec 4)

*Shown with all four days picked, so the travel days show; the Feb 24 run picked Fri and Sat only, so it shows "Every day" and two folded rows ("Set days one by one").*
- **Step "Pace"** (title 22/28 "How full should each day be?"; meta "Around what's already set and the meals"), product's scale as a small **`NotchedSlider`** (three round notches Easy · A mix · Packed, dragged with a snap; the pattern index's control for a less-to-more scale, never a segmented track):
  - **"Every day"** at the top (64): label "Every day" over its slider, 220 wide at the right; under it one meta line for the notch it rests on ("Two things around the meals"). It sets every day not set on its own.
  - **Day by day, calmer.** the earlier prototype drew each day with a date tile, a two-line wrapped meta naming flights, a slider and a "Use Every day" chip: four things a row, wrapping at 390. Now each day is **one 64 row of two parts**: at left the day as row title "Thu 11" with **one** short meta (at most 3 words, never wrapping): "Travel day", "Afternoon free", "Morning free", "Travel day"; at right the small slider (160 wide, notches only, its value word above the knob). No date tile (the title is the date), no flight times (they live in "Already set"), no chip:
    - "Thu 11" · "Travel day" · Easy
    - "Fri 12" · "Afternoon free" · A mix
    - "Sat 13" · "Morning free" · A mix
    - "Sun 14" · "Travel day" · Easy
  - A travel day counts as set on its own, so dragging "Every day" leaves it Easy; the step's one meta line under the title says so once: "Travel days start easy." A day dragged by hand shows a 6px `secondary` dot after its title ("set by you"); to follow Every day again, drag it to match (the earlier "Use Every day" chip goes: one more control on every row for a rare need). "These two full, this one easy" is two drags.
  - **"Say it in your words"** (3.15, ALL-12): one quiet text button under the day list, not per row (so rows stay two parts): it opens a small sheet with a field per picked day ("Sat · only the morning"). A day with words shows them as its meta in place of the default ("Sat 13" · "Only the morning" · A mix).
  - With no travel day among the picks and every day the same, the rows fold under a 44 line "Set days one by one". With one picked day: no "Every day" row, just that day's slider.
  - Remembered per day for the trip (the next run, and a "Plan Sat with me" door, start from them).
  - Footer "Next". **Count:** title 1 · filled 1 · things 5 (Every day, 4 day rows; "Say it in your words" sits under the fold at 390).
- **Step "Ground rules":** the trip's remembered list as 56 rows with `ShieldCheck` tile: "No stairs" · "Alex · Feb 24"; "Back at the house by 10 PM" · "Alex · Feb 24"; each with an `X` (40 hit area) that removes with Undo in the toast. Add field "Add a ground rule"; help line "The AI reads this as written, so leave names out." Then "Anything else?" field. Footer **"Plan 2 days"**.
- **Count:** title 1 · filled 1 · things 4.

### 7.5 Results: main pick, alternatives, why (On hold, owner Dec 4)

*9:45 PM.*
- Display "2 days, 2 picks"; one line `ShieldCheck` "2 ground rules · Change".
- `SectionDivider` "Fri, Mar 12 · afternoon".
- **Main pick card** (a real object): photo 350 x 160 (Desert Botanical Garden), title "Desert Botanical Garden", meta "4:00 PM · 10 min drive from Snooze", why line (14/20, `foreground`, with a 14 `Info` icon): "10 min from Snooze · in your ideas, 2 votes".
- Under it, **two alternatives** as 56 rows (no photo, a 40 tile): "Papago Park" · "Free, flat walks"; "Heard Museum" · "Indoors, downtown". Tapping one makes it the main (the cards swap).
- Three choices under the slot, as quiet buttons in a row: "Keep" (selected state: filled `Check`), "Let the group pick", "Not this".
- `SectionDivider` "Sat, Mar 13 · morning": main "ATV tour · Sonoran Trail Rides", why "Your group is up for adventure 4 · back by 12:30"; alternatives Hot air balloon ("Sunrise, starts 5:45 AM"), Musical Instrument Museum ("Indoors, 25 min").
- At the end, closed fold "Left out · 1": "Hole in the Rock hike · you said no stairs".
- Footer filled **"Add 2"** (counts; "Add 1 · hold 1 for a vote" when one is held).
- Label under the title, small: "Suggestions from an AI".
- **Fold:** after the first alternative. **Count:** title 1 · filled 1 · things 4.

### 7.6 Not this, and the offered rule (On hold, owner Dec 4)

- "Not this" on a slot opens a one-line question in place: chips "Not this place", "Too far", "Too pricey", "Not our thing", "Wrong time".
- "Not our thing" on an escape room: a line under the slot "No escape rooms?" with "Add rule" and "Just this once" (nothing is added without the tap); the slot redoes itself with a small spinner on its card only.

### 7.7 Find a place for this (live) (On hold, owner Dec 4)

*Alex · Sat 10:48 AM · from "Dinner · Sat evening".*
- Title "Dinner tonight"; meta "Near Roosevelt Row · after 5:00 PM · 2 ground rules". Alex adds "Nothing over $40 a head for meals" from the rules line first; the meta then reads "3 ground rules" (Counts settled).
- Main card "Tacos Chiwas" · "7:00 PM · 15 min drive from Exploring downtown" · why "In your ideas, 3 votes · about $20 a head". Alternatives "Pizzeria Bianco" ("You're there Thu"), "The Larder + The Delta" ("$35 a head").
- Footer filled "Keep Tacos Chiwas"; quiet "Let the group pick". At 10:50 the placeholder becomes the event in place; history "Alex decided Dinner: Tacos Chiwas".
- **Count:** title 1 · filled 1 · things 4.

### 7.8 Look into this (On hold, owner Dec 4)

- On an event or idea: a field "Ask about Camelback hike", then the answer with its source links and "Found by an AI on the web: check before relying on it"; quiet "Add to notes".

### 7.9 Following along: "How we're planning", read-only (On hold, owner Dec 4)

*Jordan (Editor, not running it) · Wed Feb 24, 9:45 PM* · **Replaces** nothing (kept ground rules inside Plan with me; the owner wants members to watch when the Admin allows it).
- **On Jordan's Overview**: the first row of "The trip so far" (above the day lines), 64: `Eye` tile · **"Alex is planning Fri and Sat"** · "Updated 9:45 PM · See what's set so far" · chevron. On Fri's and Sat's Timeline the day's meta gains "· Being planned". Nothing else changes; Jordan can still add and edit as usual.
- **"How we're planning"** (product's read-only sheet, a `DetailSheet`, also in the trip menu whenever a setup exists): title "How we're planning"; meta "Alex · Fri and Sat · updated 9:45 PM" (it updates when Alex moves past a step, never as he types).
  - "Days and pace": two 56 rows, no controls: "Fri 12" · "A mix"; "Sat 13" · "A mix".
  - "What to plan": one row "Activities" (meals off: "the dinners are set"). With meals on, the food wishes as rows: "Sat dinner · something nice", "For breakfast we're thinking somewhere with coffee and pastries".
  - "Ground rules": `ShieldCheck` rows "No stairs" · "Alex · Feb 24"; "Back at the house by 10 PM" · "Alex · Feb 24". No remove control. Then "Not again" places when there are any.
  - One small line at the end: "You'll see the picks once Alex adds them."
  - No footer but the sheet's close.
- When Alex taps "Add 2", the row reads "Alex planned Fri and Sat · added 2 events at 9:46 PM" until the end of the day, then goes. With the switch off: no row, no "Being planned", and the trip menu item shows for Admins only.
- **While Jordan has it open, changes land as they happen** (Design language 12): each setting Alex moves past a step with arrives in place with its motion, its tint and a change line at the sheet's top under the title. The sheet's meta keeps the last one ("Updated 9:47 PM · Alex changed Sat to Easy"). On Jordan's Overview the `Eye` row's meta does the same, and its tile takes the accent ring for 4 s. Board 7.9a draws the moment.
- **Count:** title 1 · filled 0 · things 5 (2 pace rows, the plan row, 2 rules).

### 7.9a Watching a change land (On hold, owner Dec 4)

*Jordan · Wed Feb 24, 9:47 PM · "How we're planning" open* · three frames of one sheet, as the prototype animates them. Alex has just dragged Sat to **Easy** on his pace step and moved on.
- **Frame 0 (9:46:58, before):** as 7.9. Meta "Alex · Fri and Sat · updated 9:45 PM". "Days and pace": "Fri 12" · "A mix"; "Sat 13" · "A mix".
- **Frame 1 (0 to 240 ms, the change arrives):**
  - Under the title, 16 below the meta, the **change line** opens its space (32 tall, height grows over 240 ms `--ease-arrive`, the rows below slide down 40) and fades in: a pill in the `accent` tint, radius full, 8 by 12 inside, a 20 `UserAvatar` (Alex) then small 500 in `accent-foreground`: **"Alex changed Sat to Easy"**.
  - In the Sat row, "A mix" slides up 6px and fades (160 ms `--ease-leave`) while **"Easy"** rises from 6px below and fades in (240 ms `--ease-arrive`, 40 ms overlap). The whole Sat row takes the `accent` tint (radius 12, full width inside the 20 gutters) over 160 ms.
  - The polite live region says "Alex changed Sat to Easy".
- **Frame 2 (240 ms to 4 s, the hold):** still. The tint holds on Sat and the line holds at the top. This is the frame a half-attentive watcher sees: one warm row, one sentence above it naming who and what. Nothing else on the sheet moves.
- **Frame 3 (4 s to 6 s, settling):** the Sat row's tint fades over 1200 ms; at 6 s the change line fades (160 ms) and its space closes (240 ms); the meta now reads **"Alex · Fri and Sat · updated 9:47 PM · Alex changed Sat to Easy"** (cut at "Alex changed…" at 320, the full sentence on a tap).
- **At 9:48 PM** Alex drags Sat back to A mix: the same three frames with "Alex changed Sat to A mix". Two changes inside 2 s (Alex dragging Fri and Sat together): one line "Alex changed 2 things", both rows tint, a tap on the line opens a popover listing "Fri to Packed", "Sat to Easy".
- **A ground rule added** ("Nothing over $40 a head", for the record): the row grows in at the end of "Ground rules" (space 240 ms, content 160 ms starting at 80), tints, and the line reads "Alex added a ground rule: Nothing over $40 a head".
- **Jordan scrolled down** to Ground rules when Sat changes: the line still appears at the sheet's top edge (sticky under the sheet's header while it shows) with a 14 `ArrowUp`; a tap scrolls up to Sat, which tints when it enters view.
- **Reduced motion:** frame 1 is instant (no slide, no grow), the tint appears at once, holds 4 s and fades over 200 ms; the line appears at once and stays 6 s.
- **Dark:** the tint is #3A2414 with `accent-foreground` #FBD9B8 (10.9:1).
- **Count:** title 1 · filled 0 · things 5 (as 7.9; the change line is a status, not a thing, and is gone in 6 s).

---

## The printed plan

### P.1 Print preview

*Priya · trip menu "Print the plan".* `Subview`.
- Display "Print the plan"; segmented "Whole trip" / "Just mine" (product's words, never "plans"); `AppToggle` row "Include confirmation codes" (off).
- A scaled preview of page 1 (the page's own look, 70% wide, a hairline edge). Footer filled "Print".
- **Count:** title 1 · filled 1 · things 3.

### P.2 The pages

Letter, portrait, black on white, the site's sans at 11pt body, 18pt day headings, no colour needed.
- **Page 1, the trip at a glance:** "Phoenix Weekend" (24pt), "Thu, Mar 11 to Sun, Mar 14, 2027 · Phoenix, Arizona"; "Going: Alex, Sam, Jordan, Priya, Theo". A two-column block "Where everyone sleeps": "Arcadia house · Thu to Sun · 4521 E Calle Ventura, Phoenix, AZ 85018". "Arrivals": "Alex and Sam · land Thu 3:40 PM · Alaska 612 into PHX"; "Jordan · lands Thu 5:05 PM · Southwest 1477"; "Priya · driving, arrives around 6:00 PM"; "Theo · lives here". "Departures": "Alex and Sam · leave Sun 2:15 PM · Alaska 613"; "Priya · driving, after brunch"; "Jordan · not added yet". "Car: Enterprise Toyota Sienna, PHX Sky Harbor, Thu 4:15 PM to Sun 12:30 PM." Footer "Printed Mar 10. Plans can change: the latest is in Waypoint · apps.moondreams.dev/…".
- **Each day from page 2:** heading "Day 2 · Fri, Mar 12 · Phoenix", one line "Staying at Arcadia house · 84° sunny". Then a two-column table without rules: time column 22% ("6:30 AM", "Evening", "Not timed yet"), then title in 12pt semibold, place and street address, "Arrive by 6:15 AM", "12 min drive from the stay", notes in 9.5pt. A pencilled-in stop (wording): "Evening · Dinner · not decided yet". An outing: its name and span with stops indented. A day stays on one page.
- **Last page, Bookings:** the stay and the rental with address, times and link; codes only with the switch.
- Never printed: money, emails, private to-dos, ideas, votes, history.

---

## Expenses: the same layout in the new language


### E.1 The Expenses tab

*Jordan · Before the trip, Sun Feb 28* · the third tab. **Replaces** nothing in layout (owner: keep it mostly as it is); it changes only what makes the three tabs look like one app. **Gate:** none for the look (step 1 ships the tokens); this board is the screen inside easier-planning and outside it alike.
- What stays exactly where it is today: the totals view switch, the three totals, the Dues summary, search, sort and filters, the list by day, the expense sheet. (the forms are redrawn, E.5 to E.10, and the floating add goes.)
- What changes, top to bottom:
  - 104 to 168: display "Expenses" (30/36, the same title as "Today", "Fri, Mar 12", "Ideas"); meta "$2,202 across 2 days". **"Add expense"** sits at the right of the title line: `Button` `secondary` size sm, `Plus` 16 and the words, its hit area 40 by a pseudo-element; at 320 it drops to the `Plus` with "Add expense" as its name. Once the title scrolls under the trip bar, the button leaves and a 40 `Plus` icon button takes the trip bar's right slot before ⋯ (160 ms cross-fade). Today's `FloatingAction` sat over the last visible row's amount ("$1,560", owner). Nothing floats on Expenses now, so every amount is readable at every scroll.
  - 192 to 224: the totals view as thin pills "Per person" · "Group" (selected) · "Mine", the hint line under it in meta ("What the whole trip costs, added up").
  - 248 to 312: **the three totals as one row of three figures, no cards**: each column a small label over a figure 22/28 600 tabular: "Paid" "$1,970" · "Expected" "$232" · "Total" "$2,202". Columns separated by space (24), not borders. Today's three bordered stat cards go.
  - 344: section "Dues" (18/24) with the summary's rows as 64 rows: avatar · "You owe Alex" · "The stay" · "$312" · chevron (the pair sheet). Today's Show/Hide toggle stays as a quiet text button at the section's right. For Alex the rows are 1.3's.
  - 440: a row of thin pills for the list ("Total" · "Paid" · "Expected") with `SearchInput` and `SortControl` as 40 icon buttons at its right; filters behind the existing `ViewOptions` sheet.
  - 496 onward: the list by day under `SectionDivider`s ("Thu, Mar 11 · Day 1") with the day's figure line under the divider at the right (F.2); rows **64**, a 40 neutral tile with the category's icon (`BedDouble` stay, `Ticket` activity, `UtensilsCrossed` food, `Car` transport, `ShoppingBag` other) where today's rows had none, title, meta "Paid by Alex" or "Expected · Theo", amount right in row title 500 tabular, chevron. Expected amounts in `muted-foreground`, never amber (amber means check this).
  - No floating add. The list's last row ends 24 above the nav. Category icons (the emoji sweep): stay `BedDouble`, activities `Ticket`, food `UtensilsCrossed`, transport `Car`, shopping `ShoppingBag`, other `Receipt`; a custom category shows the emoji its person typed, else `Tag`. Every row names one payer ("Paid by Sam") or "Each paid their own"; the earlier "Paid by Sam and Priya" is on hold with several payers.
- Dark: the same tokens as the other tabs; the old stat cards' borders are gone, so the page is one surface.
- **Fold:** after the Dues row. **Count:** title 1 · filled 0 (the add is `secondary`) · things 5 (view pills, totals row, Dues row, list pills, first row at the fold).

### E.2 An expected expense closes out

*Theo · Sun Mar 14, 9:00 AM · Expenses* · **Replaces** an estimate that stayed in the totals forever (owner).
- When the day of an expected expense (an amount or a range) has passed, it **closes out** (product's states and copy, Step 1 "Expected expenses close out"): it leaves Paid, Expected and Total in every view, and the people who may change it are asked what it cost. One with no day or event closes when the trip ends.
- 168 meta "$1,970 across 2 days". The totals row: "Paid" "$1,970" · "Expected" "$0" · "Total" "$1,970".
- 248 to 400, above Dues, **one card** (a thing waiting on the person, so a card that carries its next step: `docs/conventions/app-look.md` "The site's own screens"): `card` fill, hairline, radius 16, 20 inside:
  - `Ticket` 40 tile · title **"What did Cubs tickets cost?"** (row title 600) · meta "Expected $232 · Sat, Mar 13 · not counted now".
  - Buttons in a row: filled **"Enter what it really cost"** (with the floating add gone, the card's next step is the screen's one filled button) (today's Mark paid sheet, who paid and the amount; the amount box names its basis from the expense, so Cubs tickets starts filled with **$116** labelled "each" ("$232 total" under it), a whole-bill price is labelled "total"; a range starts empty with "You expected $120–$180" as its hint; saving makes it Paid) and quiet **"Put it back"** (Expected again, counted again, for a cost still coming; put back after the trip has ended, it never closes again on its own).
  - Two or three closed: the card reads "What did 2 expenses cost?" with the titles in its meta ("Cubs tickets, Groceries") and one button, "Go through them", opening the Closed fold. From 4: "Go through them" opens "Settle what closed" (E.3, E.4).
- In the list, product's folds: in its day, one quiet 44 line "1 closed · Show"; at the end of the list a fold "Closed · 1" with the help line "These were expected on days that have passed. Enter what they cost, or put one back if it's still coming." A closed row: `muted-foreground` title, meta "Closed · its day passed without a final amount", the amount in meta weight; it opens the same two choices. An early payment toward it shows in its meta ("Jordan paid you $40 early").
- On Theo's Overview, Money's row is the same question: `Wallet` · "What did Cubs tickets cost?" · "Expected $232 · Sat" · chevron, until he answers.
- **Count:** title 1 · filled 1 (the card's "Enter what it really cost") · things 4 (totals, card, Dues row, list pills).

### E.3 Settle what closed: 13 at once (the 30-expense trip)

*Alex · Coast road, Tue Jun 15, 9:00 AM · Expenses, "Go through them"* · `Subview` (a page-sized task). Product's batches, "least typing first". **Replaces** opening 13 sheets one at a time.
- On Expenses first: the card (E.2's shape) reads **"What did 13 expenses cost?"** · "$1,400 expected and 3 estimates, plus 1 of yours · not counted now" · filled **"Go through them"**. (The count is Alex's own: the 12 trip expenses he is asked about and his 1 closed personal one.)
- 0 to 56: subview header, back chevron. 80: display **"Settle what closed"**; meta "13 from Jun 5 to Jun 14". 128: one body line: "These days have passed. Answer what you can; anything you leave stays closed and out of the totals."
- 176 to 184: progress, a 4px track across the content width, `primary` fill for answered; small right-aligned over it **"0 of 13 answered"**.
- **Every amount names its basis** (product "The basis is always named"): a shown amount reads "$164 total" or "$45 each" in the row's meta, and an amount box carries a small trailing suffix inside the field, "total" or "each", from the expense. Saving keeps that basis.
- 208: **section 1, "Who paid these 9?"** (18/24) with meta "9 · $1,400 · exact amounts". (Product's batch 1: an expected expense has no payer yet, so the section asks.)
  - Under the heading, **the batch's payer** as answer pills with 20 avatars (wrapping to a second line at 320): "Alex" (you), "Sam", "Jordan", "Priya", "Each paid their own". **Nothing is picked to start**; a small line over them reads **"Pick who paid"**. No "Several of us" (on hold).
  - Rows (64, a tick each, all ticked) inside **a quiet block** (the screen's one): `AppCheckbox` · "Ferry to Friday Harbor" · "$212 total · Tue, Jun 8" · at the row's end its **payer chip**: 32 tall with a 40 hit area (`Button` `tertiary` sm), reading **"Pick"** with `ChevronDown` 14 while the row has no payer, then 20 `UserAvatar` · first name ("Each paid their own" shows `Users` and "Each"). Four rows show ("Ferry tickets · $164 total · Mon, Jun 7", "Whale watching deposit · $96 total", "Zip line · $45 each · Wed, Jun 9"), then "5 more" (quiet, 40). A tap on a chip opens a small `Drawer` "Who paid Ferry tickets?" with the same pills, for that row only. **A row set this way keeps its payer when the batch pick changes**, and its chip takes the `secondary` tint (yours: chosen by hand) so it reads apart from the rows that follow the batch.
  - **Saving:** while no row has a payer, the full-width button is a `LockedButton` "Mark paid" whose tap says "Pick who paid first". Alex taps "Sam" at the top: every chip changes to Sam (160 ms cross-fade). He taps the deposit's chip and picks "Alex": that chip turns `secondary` and reads "Alex". One line right above the button, small 500 in `muted-foreground`, says how they split: **"8 by Sam, 1 by Alex"**; the filled full-width button **"Mark 9 paid"** under it (the screen's one filled button while this section stands). (Product's one-button wording, "Mark 5 paid · 3 by Theo, 1 by Sam, 1 each their own", runs past one line at 390 and 320, and a button's label never wraps; so the count stays on the button and the split sits on the line above it, read together as one.) The button counts only ticked rows that have a payer: had Alex set one row's chip and nothing at the top, it would read "Mark 1 paid" and the other 8 would stay closed. Unticking a row drops it from both.
  - Tap: the rows tick off in turn (40 ms apart, each folding 240 ms `--ease-leave`), the section collapses to a 48 line `CircleCheck` 16 "9 marked paid · $1,400 · Undo" (Undo for 10 s, then the line folds away), the progress reads "9 of 13 answered" (the number rolls, Design language 12) and the next section rises.
- **Section 2, "3 were estimates. What did each cost, and who paid?"** (product's batch 2: amount and payer side by side): the same "Pick who paid" pills at its top (this section's own batch payer, nothing picked to start), then one row each, 96 tall: line 1 the title at full width ("Dinner at The Willows Inn"); line 2 a `MoneyInput` (flexible, 44 tall) with the range as its hint "$180–$260" and its basis suffix "total", and beside it, 8 apart, the same **payer chip** ("Pick" until the section's pick or its own tap sets it). The number keyboard's Next moves down the amounts. "Groceries in Friday Harbor" [$80–$120 · total] · "Pick"; "Kayak rental" [$25–$45 · each] · "Pick". Alex types $238 and $104 for the first two and taps "Alex" at the top. Filled **"Save 2"** counts rows with both an amount and a payer, each saved with its own payer; the rest stay closed.
- **Section 3, "Just yours · 1"** (product's batch 3: Alex's own closed personal expenses, which nobody else sees): one 64 row, "Friday Harbor souvenirs" · "Sat, Jun 12" with a `MoneyInput` [$35 · total] and **no payer chip**; a `Lock` 14 line under the heading, "Only you can see these." Filled **"Save 1"**. Answering it changes his own personal figures, never the trip's.
- **Select instead** (any section): press and hold a row, or the section's `⋯` "Select": a pinned `SelectionBar` with **"Put back"** (Expected again, counted again: still coming) and **"Delete"** (one confirm naming them: "Delete Kayak rental? Nobody owes anything for it."; Undo in the toast).
- **Not in a batch:** a closed expense with an early payment not yet returned never sits in a section; it stays in Expenses' Closed fold, and its row opens its own Mark paid sheet (E.7) with the early-payment sentence that sheet already shows. (None on Coast road.)
- **At the bottom** (below the last section, always reachable): quiet full-width `secondary` **"Leave the rest closed"** with small under it "They stay out of the totals. You can still enter them from Expenses." Ends the card and the Money row until something new closes.
- All done: the screen says "All 13 answered" with a `CircleCheck` 40 in `primary` and closes itself after 1.5 s to Expenses, whose totals roll to their new figures.
- **Fold:** under section 1's button. **Count:** title 1 · filled 1 · things 4 (progress, section 1's pills, its block, its button).

### E.4 Settle what closed: 77 at once (the 150-expense trip)

*Dana · Big Group Reunion (BIGGROUP), the morning after day 14, 9:00 AM* · the same screen at scale. What changes with size, and only that:
- Card on Expenses: "What did 77 expenses cost?" · "$8,000 expected and 20 estimates, plus 2 of yours · not counted now" · "Go through them" (75 trip expenses and 2 of her own).
- Meta "77 from 14 days"; progress "0 of 77 answered".
- **Each section folds by default past 8 rows**: section 1, "Who paid these 55?", shows its "Pick who paid" pills, then its sum and count as a 64 summary row in the quiet block, **"55 with an exact amount · $8,000"**, with "Show the 55" (opens the list in place, mounted lazily, a `SearchInput` at its top from 8 rows, grouped by day under `SectionDivider`s "Day 3 · Mon, Jul 7 · 5", each row with its basis and payer chip) and the button under it. So the first screen at 77 is the same height as at 13: the section's question and verdict, not its rows.
- Dana picks "Lee" at the top (he booked most of it), opens "Show the 55", sets 6 rows' chips to herself and 3 to "Each paid their own". The line above the button reads "46 by Lee, 6 by Dana, 3 each their own"; filled "Mark 55 paid". One tap saves all 55.
- **Section 2, "20 were estimates. What did each cost, and who paid?"**: E.3's 96 rows with amount and payer side by side, shown 8 at a time with "Next 8" (so the keyboard's Next never runs far); she picks "Lee" in the section's pills, types twelve amounts, sets 2 of those rows to herself, and "Save 12"; she selects 2 and taps "Put back 2"; 6 remain, and the section reads "6 left · leave them or come back".
- **Section 3, "Just yours · 2"**: two amount boxes, no payer; she fills both, "Save 2".
- The `SelectionBar` adds **"Select a day"** in a section's `⋯` (ticks one day's rows: on a long trip whole days were skipped).
- "Leave the rest closed" ends it: progress "71 of 77 answered", toast "6 left closed · you can enter them from Expenses".
- About thirty taps and fourteen amounts in all (product's journey).
- **Count (first screen):** title 1 · filled 1 · things 4 (progress, section 1's pills, its summary row, its button).

### E.5 The group expense flow, question by question

*Theo · Thu Feb 25, 7:10 PM (just after adding Cubs spring training) · Expenses, "Add expense"* · a `QuestionFlow` in the `FormSheet` drawer (92dvh on a phone, modal from `sm`). Product's seven steps; **Replaces** `ExpenseFormModal`'s single long form, where "Switch to per person" was a small link at the label's right and the worked line was 12px muted (owner: total vs per person is easy to miss). Every step: a 2px progress line (segments for the steps this expense will show), the question Title 22/28, the answers, Back in the footer (the header arrow leaves), one footer button named for what it does. A choice that is the whole answer advances by itself.
1. **"What's it for?"** Thin filter pills with icons (All `LayoutGrid`, Activities `Ticket`, Food & drink `UtensilsCrossed`, Stays `BedDouble`, Rentals `CarFront`, Travel `Plane`, Errands `ShoppingBag`; empty ones hidden). Under them the itinerary items with no expense as answer pills in two rows with their icon or mark (40 tall): "Cubs spring training · Sat", "Desert Botanical Garden · Fri", "Dinner at Barrio Café · Fri" … and a quiet "Show all" (the count is every item without an expense, worked at build time from the seed). Then two 64 rows, side by side in meaning: `PenLine` **"Something else"** · "Type a title"; `ScanLine` **"Split a receipt"** · "Take a photo; an AI reads the items" (Admins, Editors). Theo taps "Cubs spring training": a "Linked to" summary forms at the top of later steps (40 mark, its own title, "Sat, Mar 13", Change).
2. **"Who's it for?"** answer pills with icons: `Users` "Everyone · 5", `UserCheck` "Some of us", `Lock` "Just me". "Some of us" opens people pills under it (Theo, Jordan picked) and a "Next" button. ("Just me" continues as E.6 from its step 4, keeping what was typed, with the line "Only you can see this…" heading the step.)
3. **"How is it priced?"** <!-- the owner's bug --> **two big answer cards, not pills**, each 88 tall, full width, radius 16, hairline, 16 inside, nothing preselected:
   - `Receipt` 24 · **"One price for all of us"** (row title 600) · "Like one bill for the table" (product's examples, worded for this expense's kind: a Food & drink pick reads "Like the dinner bill").
   - `Ticket` 24 · **"A price for each person"** · "Like a ticket each, for Theo and Jordan".
   - A linked stay or rental starts on "One price for all of us" (shown selected, Next to confirm). Tap advances. From here on the step titles carry it: a small `secondary` pill under each later question "Each person pays · Change" (a tap returns here).
4. **"Do you know the amount yet?"** pills `Check` "Yes, exactly" / `Waves` "Roughly". (Food & drink starts on Roughly.) Theo: "Yes, exactly".
5. **"How much?"** `AmountHero` with `MoneyInput` labelled **"Each person pays"** (or "Total for everyone"); Theo types 116. Under it, the worked numbers **as rows at body size** (16/24, tabular, right-aligned figures; `product.md` "Lay numbers out"):
   - "$116 each"
   - "× 2 people · Theo, Jordan"
   - a hairline, then **"= $232 total"** (600).
   - Roughly: "From" and "To" side by side; rows "$250–$350 total" · "÷ 5 people" · "= $50–$70 each".
   - The footer "Next" sits in `ClearOfFooter` above the keyboard.
6. **"Paid yet?"** pills `Clock` "Not yet" · `Check` "I paid it" · `User` "Someone else paid" (the earlier "Several of us paid" is on hold). Theo: "Not yet". (Roughly + any paid answer first asks "What did it come to?", one `MoneyInput`, range as hint.) Replaces "Add and mark paid" and its "Recorded as paid by you." line.
7. **Last step, "Anything else?"**: the summary as 56 rows, each tappable back to its step: "Cubs spring training · Sat, Mar 13", "Theo and Jordan", "$116 each · $232 total", "Not paid yet". Under them `AddFieldChips` "Add to this expense": Trip day (hidden: the link has one), Group, Note. Footer filled **"Add"** ("Add as paid" when step 6 said paid). Toast "Added Cubs tickets · $232 expected · Undo".
- **Editing** opens a `FormScreen` with every answered field as a block in this order (what for, who for, how priced as the two cards side by side at `sm` and stacked on a phone, the amount with its worked rows, the chips); payment never in it. `⋯` holds "Make it just mine" (author, Expected, no early payments).
- `useFormDraft` keeps the flow through the phone closing the app (`DraftRestoredNotice` on reopen).
- **Count (step 5, the busiest):** title 1 · filled 1 · things 3 (the linked summary, the amount, the worked rows).

### E.6 The personal expense flow: the same flow, with a range

*Jordan · Sat Mar 13, 6:40 PM · "Just me" (or Add in "Just for me")* · the same `QuestionFlow` and look as E.5; **Replaces** `PersonalExpenseFormModal` (a second form with no range, its paid bar at the top) and the "Just me" switch that turned a range into one amount.
- Every step carries one line under the question, small with a `Lock` 14: "Only you can see this. It stays out of everyone's list, totals and dues."
- Steps shown: **1 "What's it for?"** (every itinerary item, not only those with no expense; a pick fills title, day, category, "Filled in from Exploring downtown"; rows "Something else" and **"Fill from a receipt"** · "An AI reads the total and the date. The photo isn't kept."), **4 "Do you know the amount yet?"** "Yes, exactly" / **"Roughly"** (new: a personal estimate), **5 "How much?"** (`MoneyInput` "Amount", or "From" / "To": Jordan types $25 to $40 for museum souvenirs), **6 "Paid yet?"** "Not yet" / "I paid it", **7** summary and chips (Trip day, Note). Progress shows 5 segments.
- Its row opens **details** (a `DetailSheet`, like a shared one): figure "$25–$40" · "Expected · Sat, Mar 13" · "Filled in from Exploring downtown"; footer filled "Mark paid" (an estimate asks "What did it come to?" first); `⋯` Modify, **"Share it with the trip"**, Delete. Closed out, the details carry E.2's two offers.
- **The gaps closed** (product's table, by number): 1 range (yes), 3 a link in the editor ("Filled in from" kept, Change), 4 paid moves to the details, 5 "Share it with the trip" / "Make it just mine", 6 trip day as a chip, 8 a receipt fills it, 9 Food & drink starts on Roughly, 10 drafts for both, 11 `MoneyInput` for both, 12 the row opens details, 13 the close-out offers in the details, 14 no emoji (icons on every pill). Gap 7 (groups) stays: groups are shared.
- **Count (step 5):** title 1 · filled 1 · things 3 (the private line, the two amount fields, the worked "Mine" line "Counts in Mine as $25–$40").

### E.7 Who paid: one payer

*Sam · Sun Mar 14, 10:05 AM · Brunch at Matt's Big Breakfast, $142.50 expected, "Mark paid"* · `FormSheet` drawer. **Replaces** `MarkExpensePaidModal`'s single "Paid by" select. Also what "Enter what it really cost" opens.
- Title **"Who paid for Brunch at Matt's Big Breakfast?"**; meta "$142.50 · split among 5 · $28.50 each".
- (An estimate first: "What did it come to?", one `MoneyInput` with its basis suffix from the expense, "total" or "each", and "You expected $120–$160 total" as its hint; this one was exact. Saving keeps the expense's basis: a per-person estimate is entered and saved as each person's amount.)
- **"Who paid?"** answer pills with 20 avatars, one choice: **"I paid it"** (preselected for the one marking it), "Alex", "Jordan", "Priya", "Theo", "Each paid their own". Sam keeps "I paid it".
- **What it means**, one line at body size under the pills: **"Everyone else owes Sam $28.50."** ("Each paid their own": "Nobody owes anyone for this.")
- An early payment toward it is said here before saving (product's sentence).
- Footer filled **"Mark paid"**. Below it, small: "Once it's marked paid by Sam, only Sam can change or delete it."
- After: row meta "Paid by Sam"; Dues for Alex gain "Pay Sam $28.50" (A.1).
- The earlier "Several of us" (a row and `MoneyInput` per payer, the running line, the six-payer cap, the proportional "what it means") is **on hold** with issue 103 and waits in "On hold (owner, Dec 4)"; a bill two people split is entered as one payer and settled between them outside the app (product).
- **Count:** title 1 · filled 1 · things 2 (the payer pills, the meaning line).

### E.8 Edit split (restyle)

*Alex · Feb 28 · ATV tour deposit, "Edit split"* · `ExpenseSplitModal` restyled, same two answers and presets.
- Title "Who's sharing ATV tour deposit?"; meta "$410 · paid by Alex".
- Two answer pills "Evenly" / "Set amounts" (icons `Equal`, `SlidersHorizontal`; emoji gone). People as `AppCheckbox` rows (64, avatar, whole row ticks).
- **Set amounts**: a `MoneyInput` per row and a running line under the rows (16/24 tabular): "$410 of $410" with the green check, or "$20 still to place" in warning ink and "Split the rest evenly between them".
- Presets stay as `SuggestionChips` under the question ("Everyone on ATV tour", "Everyone"). Footer filled "Save split".
- **Count:** title 1 · filled 1 · things 4.

### E.9 Paid early (restyle)

*Jordan · Feb 28 · Cubs tickets, "Pay Theo early"* · `EarlyPaymentModal` restyled.
- Title "Pay Theo early for Cubs tickets"; meta "Your share · $116".
- `AmountHero` with `MoneyInput` preset $116; under it, thin pills "Your share · $116", "Half · $58", **"Other…"** (ALL-12; the field is the value).
- One line: "Theo holds it until Cubs tickets is paid. If someone else pays it, Theo still owes it back to you."
- Footer filled "Mark $116 sent to Theo".
- **Count:** title 1 · filled 1 · things 3.

### E.10 Split a receipt: the tip takes any value (restyle)

*Alex · Coast road, Wed Jun 9, 9:10 PM · a dinner receipt read* (on the Coast road so the Phoenix totals stay as the table says) · `ReceiptSplitEditor` restyled; only the extras block and its end change.
- Items as rows (each person's initials as `AvatarStack` chips to assign), as today.
- Extras: "Tax · $18.60" (row); **Tip**: thin pills "15%", "18%", "20%" (selected), "22%", and **"Other…"** which opens a field with a `SegmentedControl isCompact` "%" | "$" beside it (had a link "Other amount"). "Split the tip" `AppToggle` "By what they ordered" (off: evenly). Fees and Discount as `AddFieldChips`.
- It ends on E.7's **"Who paid?"** (product: a receipt split ends there), one payer, not a separate paid toggle.
- **Count:** title 1 · filled 1 ("Next: who paid") · things 4.

---

## The form audit (B8d)

Every form, picker and editing sheet in `src/apps/waypoint/components` and `hooks/` (the 103 files read; read-only sheets such as weather, place details and a logistics row's details are not forms and follow the boards). Verdicts agree with product's table (redesign/PRODUCT.md "Every other form"); the "why" here is the look and flow. **Every** form, including those kept, loses its emoji (W-1) and takes the theme's controls; "Keep" means no board is needed beyond that. Each form's board is named.

| Form (code) | Verdict | Why (design) | Board |
|---|---|---|---|
| Create trip (`CreateTripModal`) | Redesign | One modal then an empty trip; becomes the start flow | N.1 |
| Trip name (`EditTripTitleModal`) | Restyle | One field; becomes a row in trip settings opening a small sheet | F.13 |
| Trip dates (`EditTripDatesModal`) | Restyle + one row | Two date boxes where the range is the question; becomes the range calendar with "What happens to your plans?" and the "These dates might change" switch | F.3 |
| Trip city (`EditTripCityModal`) | Restyle | Works; a trip settings sheet | F.13 |
| Trip cover (`EditTripCoverModal`) | Restyle | Works; a trip settings sheet with a 16:9 preview | F.13 |
| Meals to watch (`EditTripMealsModal`) | Restyle | Meal emoji pills become icon rows; it now feeds the guide line | F.13 |
| Announcement (`AnnouncementFormModal`) | Restyle | Short and clear; title and body, one filled "Post" | F.5 |
| Add member by email (`AddMemberByEmailModal`) | Redesign | Folds into Members' "Add people" | M.1 |
| Join with code (`JoinWithCodeModal`) | Keep | One field, already short | none |
| Join request (`JoinTripModal`) | Restyle | Role emoji and a bare form; a trip preview card and one button | F.4 |
| Invitation (`EmailInviteJoinModal`, `MyEmailInvites`, `MyPendingTrips`) | Restyle | Same as a join, from My Trips | F.4 |
| Let someone in (`PendingMembersPanel`) | Redesign | The "Let in" card on Members | M.2 |
| A member's role (`MembersSection` drawer) | Redesign | The member's sheet on Members | M.1 |
| Checklist item (`ChecklistItemFormModal`) | Redesign | Long modal; becomes the to-do sheet with Complete by quick picks and "Pick a date…" | 1.5, F.6 |
| Several to-dos | (new) | Paste a list | 1.6 |
| Event (`EventFormModal`, `useEventEditor`) | Redesign | Quick add, the question flow, the full edit form | 3.2, 3.6, 3.12 |
| Travel leg fields (`TransitDetailsFields`) | Redesign | A person's travel and a flight or boat between stops | 4.2, 5.1b, 5.1c |
| Group (`EventGroupModal`) | Redesign | An outing | F.12 (with 5.2) |
| Stack (`EventStackModal`) | Fold | No new stacks; an old one opens read-only | none |
| Suggest a change (`EventSuggestionFormModal`) | Redesign | "Add another option" | 5.3 |
| Idea (`IdeaFormModal`) | Restyle + Stay kind | Kind emoji pills become icon pills; Stay joins | F.7 |
| Idea to event (`IdeaToEventModal`) | Redesign | A second form retyping the idea; becomes quick add's preview, filled | F.8 |
| Start planning | (new) | The group's favourite ideas, a day at a time, staged and written as one | J.2 |
| Settle what closed | (new) | A batch payer that starts unset ("Pick who paid"), a payer per row, amount and payer side by side for estimates, each amount labelled "each" or "total", "Just yours" with no payer | E.3, E.4 |
| Stay (`StayFormModal`, `useStayEditor`) | Redesign | One long panel with type emoji; becomes a question flow | F.9 |
| Rental (`RentalFormModal`, `useRentalEditor`) | Redesign | Same; adds the car's photo and size | F.10 |
| Shared album link (`SharedAlbumLinkModal`) | Restyle | Works; leads with "Open album" | F.11 |
| Expense (`ExpenseFormModal`) | Redesign | Total vs each easy to miss; long form | E.5 |
| Personal expense (`PersonalExpenseFormModal`) | Redesign | No range, paid bar on top, a second form | E.6 |
| Split (`ExpenseSplitModal`) | Restyle | Running "still to place" line | E.8 |
| Mark paid (`MarkExpensePaidModal`) | Redesign | A select becomes payer pills and one line of what it means; one payer (several payers on hold) | E.7 |
| Paid early (`EarlyPaymentModal`) | Restyle | Quick picks gain Other (several-payers line is on hold) | E.9 |
| Who's paid you back (`PaidBackSheet`) | Keep | Owner-designed; lists each payer's own debtors | none |
| Receipt split (`ReceiptSplitScreen`, `ReceiptPhotoStep`, `ReceiptSplitEditor`) | Restyle | Tip "Other…"; ends on a one-payer "Who paid?" | E.10 |
| Link an expense / a to-do (`LinkExpenseSheet`, `LinkChecklistSheet`) | Keep | Pickers that work; icons for kinds | none |
| Saved: add the rest (`AddRelatedFlow`) | Keep | Never after a quick add | none |
| Delete an event (`DeleteEventChoices`) | Keep | Says what goes with it | none |
| View options (`TimelineViewOptions`) | Redesign | 8 switches down to 3 and Reset | F.14 |
| Packing suggestions (`PackingSuggestionsEntry`) | Restyle | One row, one sheet | 1.7 |
| Fill from a confirmation (`UploadAutofill`) | Keep | Inside the travel, stay and rental flows (a `FilePickCard`) | none |
| Day sheet (`DayDetailHost`) | Restyle | Gains quick add at its top; same rows as the route | 3.1 (its header and field) |
| `StepThroughModal` | None | No caller found; tech confirms | none |

### F.3 Trip dates

*Alex · trip settings, "Dates"* · `FormSheet`. Dreamer UI `Calendar mode='range'` (the range is the question), preset to Mar 11 to 14 drawn in `renderCell` (CLAUDE.md's rule for a preset range); the line under it "Thu, Mar 11 to Sun, Mar 14 · 4 days" ("Tap the first and last day" until both).
- Under it a 64 `AppToggle` row (it saves at once: a fact about the trip, not part of the range being picked) `CalendarClock` "These dates might change" · "Shows as 'Mar 11 to 14 · dates not final'".
- When the new range drops days that have things: "What happens to your plans?" as today's two answer cards ("Move them with the trip" / "Keep them on their dates; they'll sit outside the trip"), restyled as 88 cards like E.5's step 3.
- Footer filled "Save dates". **Count:** title 1 · filled 1 · things 3.

### F.4 Joining: a request, an invitation

*Maya · Mon Mar 1, 8:10 AM · opens the share link* · `FormSheet`.
- A trip card (a real object): cover 350 x 140, "Phoenix Weekend", "Thu, Mar 11 to Sun, Mar 14 · Phoenix", `AvatarStack` "Alex, Sam and 3 others".
- One line: "Alex will be asked to let you in." Footer filled **"Ask to join"**. After: "Asked · Alex will let you in" with quiet "Cancel request".
- An invitation on My Trips (`MyEmailInvites`): the same card in the list with filled "Join" and quiet "Not for me"; "Alex invited you" in its meta. The role is never shown as an emoji (had 👑 ✏️ 👀): an Editor is just joined; the role is in Members.
- **Count:** title 1 · filled 1 · things 2.

### F.5 An announcement

*Alex · Thu Mar 11 · trip menu, "Post an announcement"* · `FormSheet`. Title "Tell everyone"; field "What's it about?" ("Lockbox code is 4521"); body `useGrowingTextarea` "Anything else?". A 64 `AppToggle` row "Send a push too" (on). Footer filled "Post". It shows at the top of each person's Needs you until dismissed. **Count:** title 1 · filled 1 · things 3.

### F.6 A to-do's due: quick picks and any day

*Alex · Feb 28 · "Check driver's license expiry" sheet, "Complete by"* · inside the to-do sheet (1.5), the due row opens this step in place.
- Question "When does it need doing?"; thin pills: "The day before the trip", "On the first day", `CalendarCheck` "Before an event…" (opens a searchable event list past 12), and **"Pick a date…"** (`Calendar` sheet, any day; ALL-12). Selected: "Pick a date…" now reads "Wed, Mar 10".
- `SkipQuestionButton` "No due day". Saves on the pick; toast with Undo. **Count:** title 1 · filled 0 · things 2.

### F.7 Adding an idea by hand

*Priya · Ideas · `+` at the drop field's end, "Add by hand"* · `FormSheet`. Kind as icon pills (emoji gone): `UtensilsCrossed` "Food & drink", `Ticket` "Activity", `BedDouble` "Stay" (new). Name field; `LinkAttachField` with its preview; for a Stay, the price question (one `MoneyInput` with "Total" | "A night" as a `SegmentedControl isCompact` above the figure, and the worked line as rows: "$1,320 for 3 nights · $440 a night · $88 a night each for 5"). Footer filled "Add idea". **Count:** title 1 · filled 1 · things 4.

### F.8 An idea onto the plan

*Alex · Tacos Chiwas' details, "Add to the plan"* · **Replaces** `IdeaToEventModal` (a second form retyping the idea). Opens quick add's drawer (3.2) with the preview row filled: `UtensilsCrossed` · "Dinner at Tacos Chiwas" · "Pick a day · 7:00 PM · Tacos Chiwas · Everyone", the day chip pulsing once (accent ring, 4 s) because it is the one missing answer. Under it the action chip "Pencil it in instead". Footer filled "Add". The idea moves to "On the plan" with "Thu 7:00 PM". **Count:** title 1 · filled 1 · things 3.

### F.9 A stay: a short question flow

*Alex · Tue Feb 2 · Arcadia house, "We booked this one"* · `QuestionFlow` in a `FormSheet`, filled from the idea where it can be (name, address, link, nights, price). **Replaces** `StayFormModal`'s long panel ("Stay type" emoji pills, two time selects, booking block). Steps, each skipped when the idea answered it:
1. **"What kind of place?"** icon pills `House` "A house or flat", `Hotel` "Hotel", `Tent` "Camping", `BedDouble` "Somewhere else". (Filled: house; skipped.)
2. **"Which nights?"** the range calendar, preset to every night of the trip ("Thu to Sun · 3 nights").
3. **"Check in and out?"** two time figures with `Pencil` (native pickers), "Check in 4:00 PM" · "Check out 11:00 AM", thin pills under each ("3 PM", "4 PM", "Other…").
4. **"Already booked?"** "Yes, I have the details" (a confirmation code field and `UploadAutofill`'s `FilePickCard` "Fill from the confirmation") / "Not yet".
5. The summary and `AddFieldChips` (Time zone when the trip's zones differ, Planned arrival, Note). Footer **"Add the stay"**. The price lands as an expected expense when given ("$1,560 · Alex · expected") with a line saying so.
- Editing: the same steps as one `FormScreen`. **Count (step 3):** title 1 · filled 1 · things 2.

### F.10 A rental: the car you'll see

*Alex · Feb 3 · Bookings, "Add a rental"* · `QuestionFlow`, as F.9. **Replaces** `RentalFormModal`.
1. **"Who's it with?"** a company field ("Enterprise") and the pick-up place search ("PHX Sky Harbor Rental Car Center").
2. **"When?"** two rows: "Pick up · Thu, Mar 11 · 4:15 PM", "Return · Sun, Mar 14 · 12:30 PM" (day pills and the time figure); "Return somewhere else?" as a quiet chip.
3. **"What car?"** a field "Toyota Sienna or similar"; under it, once matched, the photo (5.6's subtle 96 x 72) with "Looks like this · Change", and its size as pills `Car` "Compact", "Mid-size", **"Minivan"**, "SUV", "Other…" (for the gas estimate). Skip: "Not sure yet".
4. **"Already booked?"** as F.9.
- Footer **"Add the rental"**. **Count (step 3):** title 1 · filled 1 · things 3.

### F.11 The shared album link

*Alex · Mon Mar 1 · album sheet (1.8), "Add the link"* · `FormSheet`. Field "Paste a Google Photos or iCloud link" with `LinkPreviewCard` once read; action chip `ExternalLink` "Make one in Google Photos". Footer filled "Save link". Once saved, the album sheet leads with filled "Open album" and "Change link" sits in `⋯`. **Count:** title 1 · filled 1 · things 2.

### F.12 Making an outing

*Alex · Feb 24, 9:49 PM · add menu, "Make an outing"* · **Replaces** `EventGroupModal`. Two questions in a drawer: **"What's it called?"** ("Exploring downtown") and **"When?"** (day pills, then "From 1:00 PM" and "To 5:00 PM" figures); then the outing's sheet (5.2) opens empty with "Add a stop" as its one filled button. From a selection (3.8, "Make an outing"), only the name is asked. **Count:** title 1 · filled 1 · things 2.

### F.13 Trip name, city, cover and meals (trip settings)

*Alex · trip settings (T.1)* · each a row in trip settings opening a small `FormSheet`: **Name** (one field, "Save"); **City** (`CitySelect`, the time zone shown under it as a line "Times in Phoenix time (MST)", changeable through a quiet "Change time zone"); **Cover** (a 16:9 preview, `PhotoPicker` with "Use a photo from the album" when an album exists, "Remove cover"); **Meals to watch** (three 64 `AppToggle` rows with icons, no emoji: `Coffee` "Breakfast", `Sandwich` "Lunch", `UtensilsCrossed` "Dinner"; meta under the title "The trip so far suggests a missing one, and each day says so"). Toggles save at once; the others save on their button. **Count (meals):** title 1 · filled 0 · things 3.

### F.14 Timeline view options

*Jordan · Timeline, the date strip's `SlidersHorizontal` icon at its right end (pinned outside the scroll like "All", a 40 hit area; at 320 the scrolling days then show Thu 11 and Fri 12 whole with Sat peeking)* · `Drawer`. **Replaces** 8 switches. Title "Show on the Timeline"; three 64 `AppToggle` rows (immediate): `UserCheck` "Only what I'm in" · "Hides what you're not part of"; `EyeOff` "Hide travel, stays and rentals" · "Just the things to do"; `Archive` "Show archived". Under them a quiet "Reset" once any is on. "No expense yet" moves to Expenses (product). A switch that is on shows as a 6px `primary` dot on the strip's icon. **Count:** title 1 · filled 0 · things 3.

---

## After the trip

### A.1 Overview, after

*Alex · Mon Mar 15, 9:00 AM.*
- Display "Phoenix Weekend"; meta "Mar 11 to 14 · thanks for coming".
- Section "For you": `Images` · "Add your photos" · "3 of 5 have added theirs" · chevron (1.8).
- Section "Money": "Owed to you · $936" · "From Jordan, Priya and Theo"; under it `Wallet` · "Pay Sam $28.50" · "Brunch at Matt's Big Breakfast" (Sam paid it, E.7). Until marked.
- The trip's cover photo card linking to the album ("Phoenix Weekend 2027 · Open album").
- **Count:** title 1 · filled 0 · things 4 (the second Money row).
