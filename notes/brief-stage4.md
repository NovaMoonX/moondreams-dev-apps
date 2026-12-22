# Stage 4: Plan. Shared by 4A, 4B and 4C
Goal: Plan reads by what comes first, an item is edited on one plain page, a change says what gives, and a shortfall shows where you'll look. Presentation only: engine/ figures and existing version writes stay (4C's `hourly` is the one new stored field).
Design, decided: scratchpad/stage4-design.md (read it all). Pictures: docs/redesigns/runway/screens/ (names in the design file; live brand colours replace theirs).
Issues: scratchpad/issues.txt, #1579 #1580 #1581 #1584 #1587, and #432 on GitHub. Their acceptance criteria are the done list.
Read, traps, states, "never commit", report shape: the shared part of scratchpad/brief-stage3.md holds here word for word. Also grep the rules file for priority, dial, reorder, item sheet, More details, archive, stop limit, stretch, preview, hourly.
Extra traps: every field, action and warning today's screens have keeps a door (write the table old -> new BEFORE editing, and put it in the report); "archive" stays the write behind Delete; a later-dated version of an item must show and edit right; an item whose account, card or group is gone still opens; copy never says N income days change.

# 4A: Plan by priority, What comes first, shortfalls (#1579, #1584)
Files: screens/plan/{PlanScreen,PrioritiesScreen,HorizonScreen}.tsx, components/{PlanOverview,PriorityDial,PriorityMark,HorizonRow,RunwayBottomNav,ProblemRow}.tsx, new screens/plan/ByPriorityView.tsx, utils/homeCards.ts only for the shortfall card's words, journeys.json.
- PLAN_SECTIONS gains `priority` first and drops `more` as a landing; an old link to `more` or no section lands on By priority. Swipe, KeptViews, pull down and the overview tiles keep working with the new first pill.
- One selector `selectShortItems` feeds the Home card, the dot on the Plan tab, the dot on the Horizon pill and the row, so they clear together. Hidden amounts: the dot stays, the row says "Something needs a look".
- Lane rows show the priority's mark and plain name once, on the heading, never again on each row (carried from stage 0's review).
- What comes first: 25 items across lanes at 390x844 and 320x568, each row full height, none clipped; `check` it by measuring in the browser.

# 4B: quick sheets, edit pages, delete pages (#1580)
Files: components/{ItemSheet,QuickChange,EnvelopeTile,BillRow,GoalRow}.tsx, new forms/edit/{EnvelopeEditScreen,BillEditScreen,GoalEditScreen,EditPageParts}.tsx, new screens/plan/DeleteItemScreen.tsx, new src/components/EmojiPicker.tsx (no app words: suggestions, search, any emoji from the keyboard; check the installed packages first, add none).
- The create flows (question by question) stay. The edit page reuses their draft hooks, validation and write actions; when one is buried in a form, lift it to a hook both use, never a copy.
- Edit is a page over Plan (FormScreen in an overlay Subview) with every field in view in short groups; no More details. Unsaved work: useDiscardGuard and the kept draft, as the forms do today.
- Goal date: any future date, tested 3 and 10 years out, and No date with what is saved each pay. First find where the 12-month refusal comes from and name the cause in the report.
- Delete says what the item holds and each pay's amount, then where each goes; Undo on the toast restores everything, tested.

# 4C: what a change gives, by the hour (#1581, #1587 Income half, #432)
Files: components/{ChangeSheetView,ChangeSection,ChangeSteps,PlanChangePickerView,EffectPreview}.tsx, forms/{IncomeForm,RangeAmountField}.tsx, screens/plan/IncomeScreen.tsx, new utils/describeChange.ts with `check:runway-change-words`, types.ts, engine open/seal copies, seeds.
- describeChange is pure: from the plan before and after, one sentence, what gives (before, after), four pays, what stays safe, goals that fall behind. Cases: an item up, down, new, ended; pay up, down, one pay only; nothing gives (say so); more gives than exists (say "$X short"); two items give; hidden amounts.
- "Take it from something else" opens stage 3's SetAmountsView.
- `hourly` on a pay line: { rateCents, minutesLow, minutesHigh, keepPercent } | null, sealed; the low and high amounts are derived in integers when saved, so the engine and older clients read the range they know. 32 hours at $22.50 is $720.00 exactly. Reuse setup's calculator from stage 1, moved to a shared component, not copied. Confirming a pay offers hours or the amount.
- Say in the report which of #432's own criteria are met and which are not.

# Order
4A and 4B touch different files and may run together; 4C after stage 3 is in and after 4B's lift of the draft hooks. Never more than two builders.
