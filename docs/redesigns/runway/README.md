# Runway redesign: walkthrough and screenshots

The reference for the "Redesign Runway" milestone. Open it before working on any issue in that milestone.

- **`walkthrough.html`** opens in any browser (it needs no build or server). The dark bar at the top is the guide: tap it to pick a level (Plan, Track or Link) and a journey, then tap the highlighted control on the phone to walk it step by step. "Every screen" in the guide jumps to any screen, and "This screen at each level" says how it differs by level.
- **`screens/`** holds a light-mode picture of each screen an issue refers to, taken from the walkthrough at 412px wide.
- The walkthrough uses sample figures (a $2,140 pay from Acme every other Friday). Where it and an issue or `PRODUCT.md` differ, the issue and the docs decide.

## Screens the walkthrough skips

[`spend-cards-accounts.html`](spend-cards-accounts.html) opens in any browser and draws the screens the walkthrough leaves out, as 390 by 844 phone frames with each state captioned, with switches for dark and hidden amounts. [`screens-spend/`](screens-spend/) holds a light picture of every frame and a `-dark` one of each area's main screens.

| Issue | Screens (sections of the page, and file name prefixes in `screens-spend/`) |
|---|---|
| #1588 Purchases to place | Placing purchases: `place-*` |
| #1684 Every other screen | Spend (`spend-*`), a purchase (`purchase-*`, `receipt-*`), groups and rules (`group*`, `rule*`), cards (`card*`), accounts (`account*`), moving money and routes (`move-*`, `routes*`), notifications (`notifications*`), email purchases (`email*`), banks and settings pages (`bank*`, `link-bank*`, `tracking`, `wallet`, `delete-plan`) |

## Screens by issue

### #1570 Rewrite the Runway docs for the redesign: principles, people, journeys by level, how it works

Journeys: every journey, at Plan, Track and Link.

- [`screens/welcome.png`](screens/welcome.png)
- [`screens/cards-act-first.png`](screens/cards-act-first.png)
- [`screens/payday-step-1.png`](screens/payday-step-1.png)
- [`screens/plan-by-priority.png`](screens/plan-by-priority.png)

### #1571 Keep Runway's journeys current: one journeys file by level, checked on every PR

Journeys: the guide bar: level switch and journey list.

- No screenshots: it is about how the journeys are kept.

### #1572 Warmer words and one set of priority marks across Runway

Journeys: Payday, Pay goes down, Start: pay that changes.

- [`screens/welcome.png`](screens/welcome.png)
- [`screens/plan-by-priority.png`](screens/plan-by-priority.png)
- [`screens/payday-step-1.png`](screens/payday-step-1.png)
- [`screens/pay-change-from-this-paycheck.png`](screens/pay-change-from-this-paycheck.png)

### #1573 Settings and Accounts from every tab's header, and Customize Home with a New dot

Journeys: Find Accounts and Settings, Customize Home.

- [`screens/header-and-customize-door.png`](screens/header-and-customize-door.png)
- [`screens/settings.png`](screens/settings.png)
- [`screens/customize-home.png`](screens/customize-home.png)

### #1574 Home's cards: one row at the top, what needs you first, a close button on the rest

Journeys: Home cards and notices, Payday.

- [`screens/cards-act-first.png`](screens/cards-act-first.png)
- [`screens/cards-payday-today.png`](screens/cards-payday-today.png)
- [`screens/cards-todo-done.png`](screens/cards-todo-done.png)
- [`screens/cards-notice-close.png`](screens/cards-notice-close.png)
- [`screens/cards-setup-step.png`](screens/cards-setup-step.png)

### #1575 The top of Home: Free to Spend, or this pay and where it goes, and a friendlier Free to Spend page

Journeys: Check before buying.

- [`screens/home-top-free-to-spend.png`](screens/home-top-free-to-spend.png)
- [`screens/home-top-this-pay-plan.png`](screens/home-top-this-pay-plan.png)
- [`screens/free-to-spend-page.png`](screens/free-to-spend-page.png)

### #1576 Payday on Home: two days ahead, on the day, and a kind word when it's late

Journeys: Payday's coming, Pay didn't show up.

- [`screens/payday-two-days-before.png`](screens/payday-two-days-before.png)
- [`screens/cards-payday-today.png`](screens/cards-payday-today.png)
- [`screens/payday-late-card.png`](screens/payday-late-card.png)
- [`screens/payday-late-answers.png`](screens/payday-late-answers.png)

### #1577 Payday in three short steps: your pay, today, coming up

Journeys: Payday, Pay came in light.

- [`screens/payday-plan-with-note.png`](screens/payday-plan-with-note.png)
- [`screens/payday-step-1.png`](screens/payday-step-1.png)
- [`screens/payday-step-2.png`](screens/payday-step-2.png)
- [`screens/payday-step-3.png`](screens/payday-step-3.png)
- [`screens/payday-finish-later-card.png`](screens/payday-finish-later-card.png)

### #1578 A note on the item itself: what a pay does for a bill shows on the bill's row

Journeys: Payday.

- [`screens/payday-plan-with-note.png`](screens/payday-plan-with-note.png)

### #1579 Plan opens by priority, with What comes first that never clips

Journeys: Rent goes up, Find Accounts and Settings.

- [`screens/plan-by-priority.png`](screens/plan-by-priority.png)
- [`screens/what-comes-first.png`](screens/what-comes-first.png)

### #1580 Quick sheets and full edit pages for envelopes, bills and goals, with delete pages that say where the money goes

Journeys: Edit an envelope, Delete an envelope, Change a goal's date, Change what an envelope gets.

- [`screens/envelope-sheet.png`](screens/envelope-sheet.png)
- [`screens/envelope-edit.png`](screens/envelope-edit.png)
- [`screens/emoji-picker.png`](screens/emoji-picker.png)
- [`screens/envelope-stop-limit.png`](screens/envelope-stop-limit.png)
- [`screens/envelope-delete.png`](screens/envelope-delete.png)
- [`screens/bill-sheet.png`](screens/bill-sheet.png)
- [`screens/bill-edit.png`](screens/bill-edit.png)
- [`screens/goal-sheet.png`](screens/goal-sheet.png)
- [`screens/goal-edit-no-date.png`](screens/goal-edit-no-date.png)
- [`screens/goal-delete.png`](screens/goal-delete.png)

### #1581 A change says exactly what gives: before and after, and the next few pays

Journeys: Change what an envelope gets, Rent goes up, Pay goes down.

- [`screens/preview-envelope.png`](screens/preview-envelope.png)
- [`screens/preview-rent.png`](screens/preview-rent.png)
- [`screens/pay-change-from-this-paycheck.png`](screens/pay-change-from-this-paycheck.png)
- [`screens/preview-smaller-pay.png`](screens/preview-smaller-pay.png)

### #1582 Set the amounts yourself, wherever money is pulled from other places

Journeys: Split a light pay your way, Cover a bill your way, A big cost comes up short.

- [`screens/light-pay-picks.png`](screens/light-pay-picks.png)
- [`screens/light-pay-set-amounts.png`](screens/light-pay-set-amounts.png)
- [`screens/cover-set-amounts.png`](screens/cover-set-amounts.png)
- [`screens/cover-your-amounts.png`](screens/cover-your-amounts.png)
- [`screens/horizon-cover-sheet.png`](screens/horizon-cover-sheet.png)

### #1583 A missed pay: what's covered, what needs money, and where it could come from

Journeys: Pay didn't show up.

- [`screens/payday-late-answers.png`](screens/payday-late-answers.png)
- [`screens/missed-pay.png`](screens/missed-pay.png)
- [`screens/missed-pay-covered-home.png`](screens/missed-pay-covered-home.png)

### #1584 Shortfalls show where you'll look: a Home card, a dot on Plan and Horizon, and on the row

Journeys: A big cost comes up short.

- [`screens/shortfall-home-card.png`](screens/shortfall-home-card.png)
- [`screens/shortfall-plan-dots.png`](screens/shortfall-plan-dots.png)
- [`screens/shortfall-row.png`](screens/shortfall-row.png)

### #1585 Days lists your earlier pays and how each went

Journeys: Payday.

- [`screens/days-past-pays.png`](screens/days-past-pays.png)

### #1586 Starting out: two ways in, plain pay questions, priorities first, the first paycheck in four parts

Journeys: Start from your budget, Start: pay that changes, Start: paid monthly, Start with your bank, Your first purchase.

- [`screens/welcome.png`](screens/welcome.png)
- [`screens/start-bring-budget.png`](screens/start-bring-budget.png)
- [`screens/start-what-we-found.png`](screens/start-what-we-found.png)
- [`screens/start-how-to-use.png`](screens/start-how-to-use.png)
- [`screens/start-how-you-get-paid.png`](screens/start-how-you-get-paid.png)
- [`screens/start-paid-monthly.png`](screens/start-paid-monthly.png)
- [`screens/start-what-comes-first.png`](screens/start-what-comes-first.png)
- [`screens/start-first-paycheck.png`](screens/start-first-paycheck.png)
- [`screens/start-tracking-intro.png`](screens/start-tracking-intro.png)
- [`screens/start-link-bank.png`](screens/start-link-bank.png)

### #1587 Work out pay from your hours: in setup and in Income

Journeys: Start: pay that changes, Pay by the hour.

- [`screens/hours-range-fields.png`](screens/hours-range-fields.png)
- [`screens/hours-calculator.png`](screens/hours-calculator.png)
- [`screens/hours-in-income.png`](screens/hours-in-income.png)

### #1588 Purchases to place: the sheet stays open until the last one is placed

Journeys: Place purchases.

- [`screens/place-first.png`](screens/place-first.png)
- [`screens/place-next.png`](screens/place-next.png)
- [`screens/place-all-done.png`](screens/place-all-done.png)

### #1589 Ask Runway: questions about your money, answered on your phone

Journeys: Ask Runway a question.

- [`screens/ask-in-header.png`](screens/ask-in-header.png)
- [`screens/ask-first-time.png`](screens/ask-first-time.png)
- [`screens/ask-answer.png`](screens/ask-answer.png)
- [`screens/ask-on-payday.png`](screens/ask-on-payday.png)
