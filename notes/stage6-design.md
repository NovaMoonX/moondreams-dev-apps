# Stage 6: Ask Runway and the morning recap (design, decided)

Issues #1589 and #1683 (`gh api repos/novamoonx/moondreams-dev-apps/issues/<n> -q .body`). Pictures: docs/redesigns/runway/screens/ask-*.png.

## Part A: pure logic (buildable now; nothing here touches a screen)

Folder `src/apps/runway/ask/`. Values in, values out: no React, no Firebase, no store imports (a separate small hook reads the store, below).

### Facts
`AskFacts`: what the app already shows, as integer cents and UTC-midnight dates, each nullable where the app says "unknown". Level; today; Free to Spend; whether it comes from the bank; what it is made of (the same worked sum the Free to Spend page shows); total across accounts and per account (name, balance, as-of); next income days (date, name, amount or range, confirmed or not) up to three; bills (name, amount or range, due, set aside, short, autopay, paid) next 45 days plus overdue; envelopes (name, figure for the level, assigned/left, next fill, priority); goals (name, saved, target, by when, pace state); cards (name, owed, due, minimum left, warning); Horizon items; problems from the lookahead; purchases waiting for a home (count); spending this month per envelope at Track/Link. Built by one hook `useAskFacts()` that ONLY calls existing selectors/hooks the screens already use. Never work a figure out a second time: name, per fact, the selector it came from in the debug output. An envelope at its level's word: assigned (Plan), left (Track), safe to spend (Link).

### Topics
`ASK_TOPICS`: { id, screens (which tabs suggest it), levels, question (as a chip, first person: "What can I spend today?"), match (words/phrases for typed questions, using `createOptionMatcher` from `@/utils/optionMatchUtils` for the person's own item names), answer(facts, params) => AskAnswer | null }.
AskAnswer: { text (1 to 2 plain sentences, exact figures via formatCents / formatDateOrdinalUTC), figures (strings used, for `hasOnlyKnownNumbers`), door ({ label, target } to the screen that shows the figure, or null), missing (what is unknown, or null) }.
At least:
- Free to Spend: how much, why so low/what it is made of, until when, what changed it is NOT known unless facts hold it (say where to look: History).
- Can I afford X ("can I spend $80 on shoes"): compares the amount with Free to Spend only; never says yes/no as advice: "$80 fits: you'd have $232.00 of Free to Spend left until Jan 2nd." / "That's $40.00 more than what's free."
- Next pay: when, how much, what it covers.
- Bills: what is due next, before the next pay, this month; is <bill> covered; overdue.
- Envelope: how much is in <envelope>; which are over.
- Goal: how is <goal> going; when it is reached (only if the app says so).
- Cards: what do I owe; which is due next; is it covered.
- Accounts: how much altogether; how fresh.
- Short: is anything short, and what.
- Needs a home: how many (Track/Link).
- What does <word> mean: Free to Spend, Set aside, Must/Should/Want (use the app's current plain names from constants), Safe to spend, On its way.
- Can't: moving money, changing the plan, news/prices/advice/tax/investing: a plain line on what Ask can do and the door where they can do it themselves. Never investment, tax or debt advice.
Every topic has an answer for zero, unknown, overdue and none-of-that-kind states ("You haven't added a goal yet." with a door). Level rule: Plan never mentions a purchase or a card.
Tone: runway.md "Tone" and "Speak in the person's nouns". Never "line"/"draft". No model name in copy.

### Routing
`routeQuestion(text, facts, screen)` => { topicId, params, score } | null. Code first. Reads amounts ("$80", "80 bucks"), the person's item names (exact, fuzzy, singular/plural), "today/this week/before payday". When nothing scores, the hook may ask the model to choose ONE topic id from a closed list (prompt built by `buildRoutePrompt`, reply parsed by `readRoute`, anything not on the list is null). Null ends in "I can't answer that one" with three suggested questions.
`suggestQuestions(screen, facts, asked)`: 2 to 3, only those that have a real answer now, the most pressing first (something short, overdue or due soon leads), not the one just asked.

### Wording by the model
`buildAnswerPrompt(topic, answer, question)` => { system, prompt } holding only the prepared answer's sentence, its figures and the question (never the rest of the plan), and `acceptAnswer(modelText, answer)`: non-empty, at most 2 sentences and 240 characters, `hasOnlyKnownNumbers(text, figures)`, no name of an item that isn't in the prepared answer, every negation/short/over/late state kept (if the prepared answer says short, over, overdue, not or can't, the model's must too, and must not add one), else the prepared sentence is used. The prepared sentence is always right on its own: Ask is fully useful with no model.

### The morning recap
`src/apps/runway/recap/`: pure `buildRecap({ today, now, zoneHour, cards, figures, yesterday, purchases, level, areAmountsHidden })` => { isShown + why not, headline, needsYou[], numbers[], changed[], quiet, why[] }.
- `cards` is the `HomeCard[]` stage 2's `buildHomeCards` returns. It does not exist yet: declare a minimal structural type `RecapCard` { id, kind, need: 'act' | 'know', rank, title, line, door } in `recap/types.ts`.
- needsYou: act cards in order, at most 4 on the phone screen, then "and 2 more" that opens Home. Numbers: Free to Spend; All your money (Track, Link); next pay. Each with its change since yesterday when known.
- changed: compared with a snapshot of the previous calendar day in the person's time zone: Free to Spend from → to; new purchases (count, total, largest name) at Track/Link; money in; bills paid; an account or card balance moved; envelopes that went over. At most 4, biggest effect first, never two lines for one cause (a purchase and the Free to Spend fall it explains are one line). No snapshot for yesterday: say "Since Dec 19th" with the last one, up to 7 days old, else leave the section out.
- Shown only when: first open of the local day, local hour before 12, turned on, the plan has a starting day, not already seen today on any device (a sealed plan field `recapSeenOn` date-only; the write is stage 6 part B), figures loaded. Everything else is a named reason for the debug view.
- quiet: nothing needs the person and nothing changed: one line, "A quiet morning. Nothing needs you today."
- Look at `utils/figuresSnapshot.ts`, `engine/` money history and server-stored figures first: if a per-day history of Free to Spend/accounts already exists use it for "yesterday" and say so; only if none exists define `RecapSnapshot` (one sealed doc-field, last 8 days) and say what must write it.

### Checks
`scripts/checks/runwayAsk.ts` and `scripts/checks/runwayRecap.ts` with `check:runway-ask`, `check:runway-recap` in package.json: every topic at every level it names; each empty/zero/unknown/overdue state; routing for at least 60 typed questions including typos, item names that contain a topic word (a bill called "Goal gym"), an amount with no topic, and questions it must refuse; accept/reject cases for the model's text; suggestions per screen; recap at 11:59 and 12:00, two time zones, a DST day, no snapshot, 3-day-old snapshot, one cause one line, quiet, 6 act cards, hidden amounts (no figure and nothing that gives one away).

## Part B: screens (after stage 2 lands its header slot and cards)
Ask face in every tab's header with a dot until first opened; first-time sheet; ask sheet ("Looking at: Home", suggestions, answer as large text, door under it, box at the foot with DictationField's mic left out in v1); Settings row (`OnDeviceModelRow`); Home notice card; recap screen (one phone screen, closes in one tap, Settings switch "Morning recap"); debug: facts given with source, route, prompt, raw model text, accepted or why not; recap's why list. Amounts hidden: Ask answers are masked with the eye on the sheet.
With no model offered yet (`isAvailable: false`) Ask works with prepared answers and the download offer is not shown at all.
