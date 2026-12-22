# Stage 3: Days and payday. Shared by 3A and 3B
Goal: a payday page is about that pay only, going through it takes three short steps, and a light, missing or short pay is fixed on one friendly page. Presentation only: engine/, figures and existing writes stay.
Design, decided: scratchpad/stage3-design.md (read it all). Pictures: scratchpad/st3.png and docs/redesigns/runway/screens/{payday-*,light-pay-*,missed-pay*,cover-*,days-past-pays,shortfall-*,preview-smaller-pay}.png (live brand colours replace theirs).
Issues: scratchpad/issues.txt, #1577 #1578 #1582 #1583 #1585 (acceptance criteria are the done list).
Read: .claude/rules/runway.md (grep payday, checklist, arrived, Correct, transfer, memo code, calendar, hidden), CLAUDE.md, docs/conventions/{code,data-contracts,state-data,design-ux,product,forms-crud,app-look,debug,validation}.md. When the drawing and a standing rule disagree, the rule stands; list it. A rule this makes out of date is reworded in place, and listed.
Traps: a figure shown twice comes from one selector; no raw button/input; no IIFE; no setState in an effect body; no `let` across branches; Firestore fields T | null, a missing new field on old plans read as empty; hidden amounts show no figure and give nothing away, except the field being typed; "$X short"; "pay" not "paycheck", and "came in" not "arrived", wherever freelance or one-time income can reach the words; no field takes focus on open on a touch screen; a purchase never must be placed; one filled primary per screen; no em dash.
Never commit, push or stash. Every single command under 110 s; longer goes to the background. Reseed only when told.
States for every screen: empty, one, many, long names, hidden amounts, offline, failed write, loading, two incomes on one day, one-time income, range income, a day confirmed on another device while open; Plan, Track, Link; 390x844 light and dark, 320x568, 1280x900.
Report short: old door -> new door table (none dropped), choices with the other option, rules reworded, what you did not see.

# 3A: the pay's page and the three steps
Files: screens/days/{IncomeDayScreen,ChecklistScreen,ConfirmSheet,ConfirmedDayView,PlanChanges*}.tsx, new screens/days/payday/*, item-note rows (CoversLine, BillFillView where a note shows), plan field `paydaySteps` (per income day key: step reached, updatedAt; sealed like closedCards, pruned at 60 days; types, store action, both open/seal sides, check script), the Home "half done" card's resume (utils/homeCards.ts already has the kind), TECHNICAL.md, journeys.json.
First write the table: everything ConfirmSheet, ChecklistScreen and IncomeDayScreen show or do today -> where it goes. Then a pure `getPaydaySteps(day, …)` returning the three steps' rows from existing selectors, with a check script (`check:runway-payday-steps`, added to the CI workflow beside the other Runway checks).
Once-a-month pay: the page says about how much a week is left to spend, from the function setup already uses (previewFirstPaycheck in utils/setupPlan.ts), week by week behind a fold.
Uses from 3B: `LightPaySheet` props { incomeDayKey, receivedCents, onDone, onClose }; until it lands, keep today's choices.

# 3B: set amounts, light and missed pay, Days, Correct
Files: src/components/AmountSlider.tsx (new, no app words; only if NotchedSlider/RangeSlider can't hold one value: keyboard, 44px thumb, data-no-swipe), src/apps/runway/components/SetAmountsView.tsx, LightPaySheet.tsx, screens/days/{NotArrivedView,DaysScreen,EarlierDaysView,CorrectSheet}.tsx, TakeFromPaysView, OverCoverStrip, HorizonFromPayView and the short-bill cover (each opens SetAmountsView), docs.
SetAmountsView is one page opened from four places: light pay, missed pay, a short bill, a Horizon cost. Put its arithmetic in a pure util with a check (`check:runway-set-amounts`): sum equals need exactly in cents, floors, ceilings, typed cents, suggestion with nothing to spare, need larger than everything available (say so, offer what there is, never a dead end).
Choosing amounts writes only on the primary, once, with Undo.
CorrectSheet: "Amount that arrived" is masked while amounts are hidden, until shown or edited.
