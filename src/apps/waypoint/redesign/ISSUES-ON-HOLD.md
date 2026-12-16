
# Waypoint redesign: issues on hold (owner, Dec 4)

**Not filed.** These issues are held until the owner lifts the hold (`redesign/DECISIONS.md`, "Dec 4: plan approved"). They live in this separate file because `scripts/createGithubIssues.ts` files every `### Issue N:` heading it finds under any `##` tier, so a held section inside `ISSUES.md` would have been created. Here each heading is demoted to `#### Held issue N:`, which the script's pattern (`^### Issue (\d+): (.*)$`) never matches, so even a run pointed at this file creates nothing (proved with `--dry-run`: 0 issues).

**Numbers stay reserved.** 94 to 101 and 103 keep their numbers. When the hold lifts, each heading goes back to `### Issue N:` and moves into `ISSUES.md` (or the app's `ISSUES.md`) under Beyond; the merge workflow's `--base-file` then files only those.

**What is held** (owner, Dec 4):
- **All AI help with planning a trip** (the `plan-with-me` gate, which is not registered until then): 94 (setup, results, the shared AI limits), 95 (pace), 96 (ground rules, Not again), 97 (members watching), 98 (redo a slot, Find a place for this), 99 (Replan today with the assistant), 100 (Find stays that fit, Read this listing), 101 (Look into this, Copy for an assistant, What I'm up for). Doors by intent and the planning-status doc live inside 94 and 97.
- **Several payers on one bill:** 103, and everything that exists only for it (`paidBy`, `repaidTo`, `readPayers`, `allocateDues`, the pair-wise repaid marks, the multi-payer `canChangeExpense` rule, the balances port and its ledger rows, E.7's "Several of us", the receipt split's several payers). Its technical design is kept in `redesign/TECHNICAL.md` "On hold (owner, Dec 4)".
- **Shared and personal expenses turned into each other** ("Make it just mine", "Share it with the trip"): no issue carried it as its own; it is removed from 106 and 107 and listed here so it is not rebuilt by accident. Today's delete and retype stays.
- **Not held, kept unchanged:** the existing receipt reader (`@/lib/receipts`) and confirmation reader (`UploadAutofill`), which are AI but not planning help.

**What to re-check when the hold lifts** (the code moves; these were written against Nov 15's tree):
- 94: `functions/src/apps/helm/aiLimits.ts` may have changed; `functions/src/ai/models.ts` prices; register `plan-with-me` with the full `FeatureGateEntry` shape (`label`, `description`, `defaultRollout: 'testing'`, `isServerEnforced: false`, `warning`). Its Undo for added picks is `deferAction`-free (one batch the person sees confirmed) with history kind `PLAN_WITH_ME`, which returns to the `HistoryBatchKind` union then.
- 97: the setup save goes through `runHeldTransaction`, not a bare `runTransaction`.
- 100: re-read every listing site's terms; `src/lib/compare/assist.ts` is created here, not in 75.
- 101: "Copy for an assistant" is plain code and could ship alone if the owner wants it before the AI work.
- 103: `scripts/checks/waypointBalances.ts`, `functions/src/apps/waypoint/share/balances.ts` and the close-out batch (105) and receipt split (106) that now write one `payerUid`; 103 would widen them to `paidBy`.

---

#### Held issue 103: An expense paid by more than one person


**Prerequisites:** Issue 41 (both change `balances.ts`, `splitCalculators.ts` and `expenseActions.ts`)
**Target PR Size:** ~450 lines (the client, the rules and the server port must agree in one PR)
**Files:**
- `src/apps/waypoint/types.ts` (`paidBy`, `repaidTo`; `payerUid` and `paidMemberStatus` `@deprecated`)
- `src/apps/waypoint/utils/payers.ts` (new: `readPayers`), `utils/repaidStatus.ts`, `utils/splitCalculators.ts` (`allocateDues`), `utils/roleGuards.ts` (`canChangeExpense`)
- `src/apps/waypoint/store/actions/expenseActions.ts` (`createExpense`, `markExpensePaid`, `markExpenseUnpaid`, `toggleExpenseRepaid`, `updateExpense`)
- `src/apps/waypoint/components/MarkExpensePaidModal.tsx`, `ExpensesSection.tsx`, `PaidBackSheet.tsx`, `DuesSummary.tsx`, `EarlyPaymentModal.tsx`, `ReceiptSplitScreen.tsx`, `ExpenseSplitModal.tsx`
- `firestore.rules`
- `functions/src/apps/waypoint/share/balances.ts`, `functions/src/apps/waypoint/share/adapter.ts`, `src/apps/waypoint/share/fields.ts`, `scripts/connections/adapterMatrix.ts`
- `scripts/checks/waypointBalances.ts`
- `scripts/seeds/waypoint.ts`, `scripts/seeds/waypointScale.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`, `.claude/rules/waypoint.md`

**Context:** TECHNICAL "Data shapes: several payers on one expense" (shape, readers, `allocateDues` with its two worked examples, the rules, old documents); PRODUCT "Expenses" (several payers); the Mark paid board (B8b).

### Description
Mark paid can say a bill was paid by two to six people, and how much each paid; the parts add up to what it cost. Dues follow from who paid more than their share: each person who owes is asked for their share split across the people who paid more, to the cent, and pays each of them back separately ("Paid back" is marked per person paid). Any of the payers may change the expense afterwards; an Admin takes over only once none of them is on the trip. A single payer and "Each person" work as today, and every older expense and paid-back mark reads as before. Ungated: everyone's Dues summary must read these expenses correctly.

### Possible Approach
1. Add `paidBy` and `repaidTo` and the two readers exactly as TECHNICAL states. `readPayers` is new, Waypoint-only (it carries expense words), in the app's `utils/`.
2. Write `allocateDues(expense, members)` as TECHNICAL's steps 1 to 6: rescale the parts to the total, take balances, divide debts in proportion to surpluses by largest remainder, then the balancing pass. Unit-test it on both worked examples in the check script.
3. Route `groupOwedByDirection`, `groupEarlyItems` (applied = min(early amount, owed to its recipient on this expense)), `computeMemberTotals.paidByMe` and `computePairSettlements`' pair keys through it.
4. Actions: `markExpensePaid({ paidBy })` checks in cents that the parts add up to the total read inside the transaction and aborts with "The parts add up to $X; the bill was $Y." Unpaid clears `paidBy` and resets `repaidTo` as it does `paidMemberStatus`. `toggleExpenseRepaid` takes the payer and writes `repaidTo.{debtor}.{payer}`. `updateExpense` rescales `paidBy` to a new total and the form says so first. "Add and mark paid" and the receipt split write `paidBy: { [me]: total }`.
5. Mark paid: "Paid by" gains "Several people", with the members as picks and an amount each, an "Even" quick fill and the person's own values, and a line that keeps the remainder in view ("$40.00 left to assign").
6. Rules exactly as TECHNICAL: `payersOf`, `noPayerLeft` (six guarded clauses), the `paidBy` shape, and the debtor's own-key branch for `repaidTo`.
7. Server: port `allocateDues` and the readers into `balances.ts` line for line; the adapter selects the new fields; `transformVersion` bump.

### CRUD & Entry-Point Requirements
- [ ] **Create:** "Add and mark paid" (one payer) and the receipt split write `paidBy`.
- [ ] **Read:** "Paid by Alex and Bea" on the row and in the drawer, each payer's part in the drawer, the Dues pairs, the pair sheet's breakdown, and "Who's paid you back" listing only what is owed to the viewer.
- [ ] **Update:** Mark paid with several payers from the expense's details; Mark as unpaid; a debtor's "Mark repaid" per payer and a payer's "Mark received" per debtor; editing the amount rescales the parts.
- [ ] **Delete:** any payer deletes it (existing confirm), refused while early payments exist (unchanged).

### Success Criteria
- [ ] Worked examples 1 and 2 show exactly TECHNICAL's figures in the Dues summary and the pair sheets, and the check script asserts them.
- [ ] `check:waypoint-balances` passes with the new rows (two payers, a payer below their share, an early payment to a non-payer and to a payer, three payers on a custom split, a grown per-person headcount, one pair repaid, a legacy document), and fails when the copies differ by a cent.
- [ ] Old documents: a legacy `payerUid` expense with `paidMemberStatus` marks reads identically before and after (compared on the scale seed's 100 paid expenses).
- [ ] `firestore.rules`: the rows listed in TECHNICAL (each payer allowed, a debtor's own key allowed and another's refused, an Editor refused on a paid expense, an Admin refused with one payer left and allowed with none, a seventh payer refused, Viewer, non-member, signed out), each run against the base rules too, and only the intended outcomes differ.
- [ ] Seed: example 1 and example 2 on the main seed; 20 multi-payer expenses with `repaidTo` marks on the scale seed. The Expenses tab and the Dues summary stay quick on the scale trip at 390px.
- [ ] Every new field and rules clause is used by this issue. `fields.ts`: `paidBy`, `repaidTo` `filter`. `transformVersion` bumped.
- [ ] The rules file's "A paid expense is its payer's" bullet becomes "a paid expense belongs to the people who paid it"; TECHNICAL's dues section documents `allocateDues`. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.


#### Held issue 94: Plan with me: the shared AI limits, setup, results and adding them

**Prerequisites:** Issue 58, Issue 59, Issue 79
**Target PR Size:** ~400 lines (split setup and results if it grows)
**Files:**
- `functions/src/ai/aiLimits.ts` (new, general; Helm moved onto it unchanged)
- `functions/src/apps/helm/` (import change only)
- `functions/src/apps/waypoint/planWithMe/planWaypointDays.ts` (new), `prompt.ts`, `schema.ts`
- `functions/src/ai/models.ts` (Sonnet cache-hit price corrected to $0.10)
- `functions/src/index.ts`
- `src/lib/gates/gates.registry.ts` (`plan-with-me`)
- `src/apps/waypoint/types.ts` (`PlanningSetup`)
- `src/apps/waypoint/components/planWithMe/` (new: `PlanWithMeFlow.tsx`, `PlanResults.tsx`)
- `firestore.rules` (`planning/setup`)
- `scripts/seeds/waypoint.ts`, `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Plan with me"; TECHNICAL "Plan with me setup memory…", "Plan with me price and caps", "Server surface"; decisions on the $5 stop and Admin-only; boards 7.0 "The doors", 7.1 "Setup", 7.2 "Results", 7.3 "Add to the plan", 7.5 "From an empty day".

### Description
An Admin plans the trip, a day or an empty day with the assistant: setup steps (meals, what we're thinking, the area), then results per slot, added as one batch (`historyBatchKind: 'PLAN_WITH_ME'`) with Undo. Doors are named by outcome. Setup is remembered on the trip.

### Possible Approach
1. `aiLimits`: per person 40 a day and 10 per 10 minutes, per trip 60 a day, the Waypoint $5 daily stop; Helm keeps its own numbers.
2. The AI gets counts, never names; the gate is asserted on the server.
3. Rules for `planning/setup`: read by Admins, or members while `showPlanningToMembers != false`; write by Admins.

### CRUD & Entry-Point Requirements
- [ ] **Create:** setup and results; events from results.
- [ ] **Read:** doors on the Overview, an empty day and the trip menu.
- [ ] **Update:** setup steps.

### Success Criteria
- [ ] Helm's limits behave exactly as before (its checks pass).
- [ ] A closed gate refuses the callable.
- [ ] Caps refuse in words; the stop holds in an emulator test.
- [ ] Rules rows: Admin, member with the switch on and off, non-member.
- [ ] Seed: a saved setup. `fields.ts`: `never`. TECHNICAL updated. `docs/conventions/cloud-functions.md` names `aiLimits` as the one AI limiter.
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

#### Held issue 95: Pace per day, travel days easy

**Prerequisites:** Issue 94
**Target PR Size:** ~250 lines
**Files:**
- `src/apps/waypoint/components/planWithMe/PaceStep.tsx` (new)
- `src/apps/waypoint/utils/pace.ts` (new; `effectivePace`, travel days from travel info)
- `functions/src/apps/waypoint/planWithMe/prompt.ts`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Pace"; TECHNICAL "Plan with me setup memory, pace…"; board 7.4 "Pace".

### Description
A `NotchedSlider` "Every day" plus day rows; picking a few days and setting them together. A day someone arrives or leaves shows Easy as a default the planner can change.

### Possible Approach
1. `effectivePace = paceByDay[day] ?? (isTravelDay ? EASY : everyDayPace ?? MIX)`, pure, with cases.

### CRUD & Entry-Point Requirements
- [ ] **Update:** pace in setup. **Read:** in the members' summary.

### Success Criteria
- [ ] Travel-day defaults follow travel info changes without a write. No new rules (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

#### Held issue 96: Ground rules, "Not again", and names kept out

**Prerequisites:** Issue 94
**Target PR Size:** ~250 lines
**Files:**
- `src/apps/waypoint/components/planWithMe/GroundRules.tsx` (new), `PlanResults.tsx`
- `functions/src/apps/waypoint/planWithMe/prompt.ts`, `scrubNames.ts` (new)
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Ground rules"; board 7.4, board 7.6 "Not again".

### Description
Typed ground rules ("no chains", "nothing before 9") go to every run. "Not again" on a result adds it to the trip's avoid list. Member names in typed text are replaced before sending.

### Possible Approach
1. `scrubNames` replaces members' display names with "a friend", with cases.

### CRUD & Entry-Point Requirements
- [ ] **Create/Update/Delete:** ground rules. **Update:** Not again.

### Success Criteria
- [ ] No member name reaches the prompt in a logged test run. No new rules (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

#### Held issue 97: Members can watch the planning


**Prerequisites:** Issue 95, Issue 96
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/types.ts` (`TripSpace.showPlanningToMembers`)
- `src/apps/waypoint/components/planWithMe/PlanningSummary.tsx` (new), `OverviewSection.tsx`, trip settings
- `src/apps/waypoint/types.ts` (`TripPlanningSetup.lastChange`, `PlanningChange`), `src/apps/waypoint/utils/planningDiff.ts` (new), the setup's save action from Issue 94 (becomes a transaction that merges one step and writes `lastChange`)
- `firestore.rules` (`lastChange` shape inside the Admin write rule)
- `scripts/seeds/waypoint.ts`, `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Members can watch" item 2; TECHNICAL "Data shapes: Plan with me" ("What changed and by whom"); board 7.1, board 7.9 "What members see".

### Description
While the switch is on (default), members see "Alex is planning" and a read-only summary of setup and ground rules, updated when a step is saved. Never the picks before they are added. A change animates in and is marked for a few seconds with who made it and what changed ("Alex changed Sat to Easy"), so a half-attentive watcher catches it; opening the screen never flashes old changes.

### Possible Approach
1. Read through Issue 94's rule; the switch on the trip doc, Admin-only.
2. Each setup save becomes a transaction that merges only its step's fields and writes `lastChange` from `diffPlanningSetup(before, after)`; a save that changes nothing writes nothing (so two Admins never overwrite each other's steps).
3. The watcher keeps the first snapshot's `lastChange.id` as its baseline, marks rows for 4 seconds from the snapshot callback, reads the sentence through an `aria-live="polite"` region, and drops the motion under `prefers-reduced-motion`. Names via `useUserInfo` (an `@` name reads "Someone"), days via `getDayLabel`; free text is never copied into `lastChange`.

### CRUD & Entry-Point Requirements
- [ ] **Read:** the summary on the Overview. **Update:** the switch in trip settings.

### Success Criteria
- [ ] Switch off: a member's read of `planning/setup` is refused (emulator row). Seed: switch on, with a `lastChange` ("changed Sat to Easy"). `fields.ts`: `never`.
- [ ] With two browsers, an Admin's pace change appears on the watcher within the snapshot with its mark and sentence; two Admins saving different steps at once keep both; `lastChange` written by someone else's uid, or with 13 changes, is refused (emulator rows, against the base rules too). `lastChange` is read and written by this issue.
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

#### Held issue 98: Redo a slot, and "Find a place for this"

**Prerequisites:** Issue 94
**Target PR Size:** ~250 lines
**Files:**
- `src/apps/waypoint/components/planWithMe/PlanResults.tsx`, `FindPlaceSheet.tsx`
- `functions/src/apps/waypoint/planWithMe/planWaypointDays.ts` (slot mode)
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Plan with me" (redo); board 7.7 "Redo one".

### Description
Each result slot has "Try another"; a placeholder's Find a place gains "Suggest some" for Admins with the gate open.

### Possible Approach
1. Slot mode reuses the cached system prompt; each counts against the caps.

### CRUD & Entry-Point Requirements
- [ ] **Update:** a slot's suggestion.

### Success Criteria
- [ ] A redo costs one run. No rules or fields (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

#### Held issue 99: Replan the rest of today with the assistant

**Prerequisites:** Issue 64, Issue 94
**Target PR Size:** ~250 lines
**Files:**
- `src/apps/waypoint/components/ReplanToday.tsx`
- `functions/src/apps/waypoint/planWithMe/planWaypointDays.ts` (today mode: from now, the remaining events)
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** item 3; board L.3.

### Description
Inside Replan today, "Ask Plan with me" proposes the rest of today from now, keeping what's booked.

### Possible Approach
1. Today mode passes booked events as fixed.

### CRUD & Entry-Point Requirements
- [ ] **Update/Create:** today's events from the proposal, one batch with Undo.

### Success Criteria
- [ ] Booked events never move. No rules or fields (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

#### Held issue 100: Find stays that fit, and "Read this listing"

**Prerequisites:** Issue 77, Issue 94
**Target PR Size:** ~400 lines
**Files:**
- `src/lib/compare/assist.ts` (new, wordless)
- `functions/src/apps/waypoint/findWaypointStays.ts` (new), `readWaypointListing.ts` (new), `listingPolicy.ts` (new; `LISTING_READ_POLICY`)
- `functions/src/index.ts`
- `src/apps/waypoint/components/FindStaysSheet.tsx` (new), `StayIdeaFields.tsx`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Find stays that fit"; TECHNICAL "Ideas, stays and the compare module" (listing verdict table), "Plan with me price and caps"; board I.7 "Find stays that fit".

### Description
- **Find stays that fit** (Sonnet with web search) returns candidates against the group's criteria, one control per row (Add as an idea).
- **Read this listing** (Haiku) fills a stay idea's facts from its page, only for sites `LISTING_READ_POLICY` allows. Airbnb is never read (its terms); its preview still fills bedrooms, beds and baths from the title. Other sites stay off until their terms are read at build.

### Possible Approach
1. Both behind `plan-with-me`, asserted on the server, counted in `aiLimits`.
2. The policy refuses before any fetch.

### CRUD & Entry-Point Requirements
- [ ] **Create:** stay ideas from results. **Update:** facts from a listing.

### Success Criteria
- [ ] An Airbnb URL is refused with a line saying why, before any request.
- [ ] The PR states which sites' terms were read and their verdicts.
- [ ] No rule change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

#### Held issue 101: Look into this, Copy for an assistant, What I'm up for

**Prerequisites:** Issue 94
**Target PR Size:** ~300 lines
**Files:**
- `src/apps/waypoint/components/planWithMe/LookIntoThis.tsx` (new), `UpForSheet.tsx` (new)
- `src/apps/waypoint/store/` (`tripPrefs.upFor`)
- `functions/src/apps/waypoint/planWithMe/prompt.ts` (counts only)
- `firestore.rules` (`tripPrefs` key), `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Plan with me" (Look into this, Copy for an assistant, What I'm up for); decisions "friends are asked 'what I'm up for' only once it is used…"; board 7.8.

### Description
- "Look into this" on an idea asks the assistant for a short read.
- "Copy for an assistant" copies a safe text of the plan through `copyToClipboard`, saying what it includes.
- Members are asked "What I'm up for" once Plan with me is used on the trip; the AI gets counts, never names.

### Possible Approach
1. `upFor` on each member's own `tripPrefs`; the prompt aggregates.

### CRUD & Entry-Point Requirements
- [ ] **Create/Update:** own "up for". **Read:** the read on an idea.

### Success Criteria
- [ ] The copy leaves out names containing `@`, codes unless chosen, and money. Rules rows: own key only.
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.
