# Runway journeys

Every journey in the redesign walkthrough ([walkthrough.html](../../../docs/redesigns/runway/walkthrough.html)), with the person it serves, the levels it runs at, its steps and the issue that builds it. Ids match the walkthrough and [journeys.json](journeys.json), which `npm run check:journeys` reads; change both together.

The redesign is being built in stages (onboarding, then the header, Settings, Customize Home and Home's cards), so many journeys still describe what is coming. A step marked "coming" lands on a screen that does not exist yet. The other steps land on a screen that exists today, which the named issue will still change. Sample figures are the walkthrough's: a $2,140 pay from Acme every other Friday.

A change that touches a journey is walked at every level it lists, in every state of each screen (empty, loading, offline, failed, amounts hidden, long names).

## `coming` Payday's coming

- **For:** The owner's brother, who plans paycheck to paycheck. Two days before, and pay that comes early.
- **Levels:** Plan, Track, Link
- **Built by:** [#1576](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1576)
- **By level:**
  - Link: the bank already shows the early pay, so step 1 is one tap.

1. Two days before payday, a card on Home mentions it, after anything that needs you. It has a close button, since there is nothing to do yet.
2. A look at what this pay will do. Car insurance has its note right on its row. If the pay comes early, you can go through it now.
3. Check your bank. One tap if it is all there. (coming: Step 1: your pay, #1577)
4. From here it is the same as payday: today's to-dos, then what's coming up. (coming: Step 2: today, #1577)

## `payday` Payday

- **For:** The owner's brother, who plans paycheck to paycheck. Everyone, every pay.
- **Levels:** Plan, Track, Link
- **Built by:** [#1577](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1577)
- **By level:**
  - Plan: the card after the savings one is Moving, which is coming up short.
  - Track: the card after the savings one is the card payment from this pay.
  - Link: the first card says your bank shows the pay, a bill ticks itself once the bank shows it, and the card payment follows the savings card.

1. On payday, the first card on Home says so. Every card is the same size.
2. The plan for this pay. Essentials open by themselves because car insurance has a note: it is due Jan 5, and this pay finishes setting it aside.
3. Three short steps, named at the top. First, the pay itself. (coming: Step 1: your pay, #1577)
4. Step 2 is only what to do today. Tick what you have done. Anything left stays on Home. (coming: Step 2: today, #1577)
5. Car insurance is ticked. Moving savings can wait, and Home will keep a card for it. (coming: Step 2: today, #1577)
6. Step 3 is a short list of what this money is set aside for. Nothing to tick: each one stays on Home until it is paid or its day passes. (coming: Step 3: coming up, #1577)
7. Back on the pay, which now leads with what is still to do and what is coming up. Where it went is folded below.
8. Home now opens on what is still to do: moving your savings. Done takes the card away, and the next one slides in.
9. Next is Moving, which is coming up short. Cards that need you come first. Heads-ups like the phone bill come after, each with a close button.
10. Days shows what is coming, then your earlier pays and how each went.

## `missed` Pay didn't show up

- **For:** The owner's brother, who plans paycheck to paycheck. When a pay is late or skipped.
- **Levels:** Plan, Track, Link
- **Built by:** [#1583](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1583)
- **By level:** the same at each.

1. The pay is a day late. Home says so kindly, with no red.
2. Three plain answers.
3. What is already covered, what needs money before the next pay, and where it could come from. Nothing is picked for you. (coming: Without this pay, #1583)
4. Free to Spend covers most of it. Pick where the rest comes from. (coming: Without this pay, #1583)
5. Covered. The note under it says how February's rent catches up. (coming: Without this pay, #1583)
6. Home says you are covered until Jan 16.

## `rent` Rent goes up

- **For:** The owner, who tracks. Anyone whose bill changes.
- **Levels:** Plan, Track, Link
- **Built by:** [#1581](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1581)
- **By level:** the same at each.

1. Plan opens by priority. Rent is a Must.
2. Quick changes for Rent. The amount is the first one. Edit, top left, has everything else.
3. Type the new amount.
4. Pick when it starts.
5. Then see what it changes.
6. Exactly what gives: Fun money, from $42 to $17 each pay, on every coming pay. You can pick something else.
7. Rent reads $1,300 and History says when it changed.

## `paydown` Pay goes down

- **For:** The owner's brother, who plans paycheck to paycheck. Hours cut, a new job, or a goal falling behind.
- **Levels:** Plan, Track, Link
- **Built by:** [#1581](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1581)
- **By level:** the same at each.

1. Your Jan 16 pay is going to be smaller.
2. Any coming pay can change from its own page.
3. Type the new amount.
4. Just this paycheck, or from this paycheck on.
5. Then see what changes.
6. Each tier says what happens, by name. Vacation falls behind, so it asks you, with nothing picked. (coming: A smaller pay, #1581)
7. Vacation will wait until September. (coming: A smaller pay, #1581)
8. The pay page says what the new amount means.

## `billshort` Not enough for a bill

- **For:** The owner's brother, who plans paycheck to paycheck. A pay smaller than your essentials.
- **Levels:** Plan, Track, Link
- **Built by:** [#1582](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1582)
- **By level:** the same at each.

1. This time the Jan 16 pay is only $1,000.
2. Change it from its page.
3. Type what it will be.
4. Just this paycheck.
5. See what changes.
6. Two bills are short, named with amounts. Savings and the fun stuff pause. You pick how to cover the rest. (coming: Not enough for a bill, #1582)
7. Free to Spend covers it. (coming: Not enough for a bill, #1582)
8. Every bill is covered this pay.

## `horizon` A big cost comes up short

- **For:** The owner's brother, who plans paycheck to paycheck. Moving, a surgery, anything on your Horizon.
- **Levels:** Plan, Track, Link
- **Built by:** [#1584](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1584)
- **By level:**
  - Link: purchases to place come first, so one swipe reaches the Moving warning.

1. A warning: Moving is $230 short. It needs you, so it sits ahead of anything you only need to know. The card opens it, and the Plan tab has a dot too.
2. In Plan, the Horizon pill carries the same dot.
3. Moving says $230 short on its own row, before you open it.
4. Each cost, what is set aside, and two ways to close the gap.
5. Wants are picked first, just this once. The last $30 is yours to pick, or set the amounts yourself. (coming: Cover an event, #1582)
6. Covered. (coming: Cover an event, #1582)
7. Moving reads covered, and the dots and the Home card are gone.

## `over` Plan asks more than pay

- **For:** Someone paid once a month. Someone new to budgeting, spending more than they earn.
- **Levels:** Plan, Track, Link
- **Built by:** [#1574](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1574)
- **By level:** the same at each.

1. This one uses a bigger sample plan, where Wants are $320 a pay. A card on Home names the gap gently and offers to help.
2. One bar for the gap and three places to look, in priority order. (coming: Find some room, #1574)
3. Wants take a break. Most of the gap is gone. (coming: Find some room, #1574)
4. Vacation starts later. Only $10 left, and Free to Spend covers it. (coming: Find some room, #1574)
5. The plan fits. The card says paused Wants can come back any time, and it can be closed.

## `env` Change what an envelope gets

- **For:** The owner, who tracks. A quick change from the envelope itself.
- **Levels:** Plan, Track, Link
- **Built by:** [#1581](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1581)
- **By level:** the same at each.

1. Tap an envelope on Home.
2. The sheet holds quick changes. Close is top right, Edit is top left.
3. Type the new amount.
4. See what it changes.
5. The extra $20 comes from Fun money, named with before and after.
6. Saved. Back returns to Home.

## `cover` Cover a bill your way

- **For:** The owner's brother, who plans paycheck to paycheck. How much comes from each place.
- **Levels:** Plan, Track, Link
- **Built by:** [#1582](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1582)
- **By level:** the same at each.

1. This time the Jan 16 pay is only $1,000.
2. Change it from its page.
3. Type what it will be.
4. Just this paycheck.
5. See what changes.
6. $60 to cover. Pick whole places, or set the amounts yourself. (coming: Not enough for a bill, #1582)
7. One slider for each place. Tap an amount to type it. Free to Spend: $40. (coming: Set the amounts, #1582)
8. Emergency fund: $20. (coming: Set the amounts, #1582)
9. All $60 is found. (coming: Set the amounts, #1582)
10. Your amounts show on the page, with a way to change them. (coming: Not enough for a bill, #1582)
11. Every bill is covered this pay.

## `adjust` Split a light pay your way

- **For:** The owner's brother, who plans paycheck to paycheck. Taking $20 here and $13 there.
- **Levels:** Plan, Track, Link
- **Built by:** [#1582](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1582)
- **By level:**
  - Plan: starts on Days, and you type what came in.
  - Track: the same as Plan.
  - Link: starts on Home with a lighter pay the bank already shows ($2,100), so nothing is typed.

1. Open today's pay.
2. Go through it.
3. Less came in than planned. (coming: Step 1: your pay, #1577)
4. Type what came in.
5. Continue.
6. Fun money is picked for you. To split it yourself, open Set the amounts yourself. (coming: A lighter pay, #1577)
7. One slider for each Want and Free to Spend, starting from the suggestion. Tap an amount to type it. Fun money: $20. (coming: Set the amounts, #1582)
8. Dining: $13. (coming: Set the amounts, #1582)
9. $7 to go. Streaming covers it. (coming: Set the amounts, #1582)
10. All $40 is found. Back to the suggested amounts is one tap if you change your mind. (coming: Set the amounts, #1582)
11. Then today's to-dos and what's coming up, the same as any payday. (coming: Step 2: today, #1577)

## `edit` Edit an envelope

- **For:** The owner, who tracks. Changing the emoji, a limit, anything.
- **Levels:** Plan, Track, Link
- **Built by:** [#1580](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1580)
- **By level:** the same at each.

1. Tap an envelope on Home.
2. Edit sits top left, and again at the bottom of the sheet.
3. A full page, because there is more than one thing to change. The emoji is on top. (coming: Edit an envelope, #1580)
4. Pick one. (coming: Pick an emoji, #1580)
5. Done goes back to the edit page. (coming: Pick an emoji, #1580)
6. Now a stop limit, so Dining stops filling once it holds enough. (coming: Edit an envelope, #1580)
7. Type the limit. (coming: Edit an envelope, #1580)
8. The note says what happens at the limit. Save. (coming: Edit an envelope, #1580)
9. The sheet shows the new emoji and its limit under the amount.

## `envdel` Delete an envelope

- **For:** The owner, who tracks. Something you no longer need.
- **Levels:** Plan, Track, Link
- **Built by:** [#1580](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1580)
- **By level:**
  - Plan: the delete page says where its money goes each pay.
  - Track: the delete page also says what it holds, where that goes, and that its purchases stay.
  - Link: the same as Track.

1. Tap an envelope on Home.
2. Delete lives on the edit page, not in the sheet.
3. It is last, in red. (coming: Edit an envelope, #1580)
4. Its own page says where its money goes each pay. (coming: Delete an envelope, #1580)
5. Gone from Home, and Free to Spend is higher.

## `goaledit` Change a goal's date

- **For:** Someone paid once a month. A goal with no deadline.
- **Levels:** Plan, Track, Link
- **Built by:** [#1580](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1580)
- **By level:** the same at each.

1. Goals sit in Plan.
2. Progress first. Edit for the rest.
3. The date has a No date choice right under it. (coming: Edit a goal, #1580)
4. The note says what No date means. Save. (coming: Edit a goal, #1580)
5. It reads no date.

## `cards` Home cards and notices

- **For:** The owner, who tracks. Swiping, closing a notice, a setup step.
- **Levels:** Plan, Track, Link
- **Built by:** [#1574](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1574)
- **By level:**
  - Plan: fewer cards, so the notice is one swipe earlier.
  - Track: adds purchases since yesterday.
  - Link: adds purchases to place.

1. Cards that need you come first, like Moving here. Then ones you only need to know about, each with a close button. Tap a dot or swipe.
2. A one-time notice: Ask Runway is new. Open it, or close the card.
3. It is gone, and the next card slides into its place: a setup step.
4. Reminders are on, and that card is gone too.

## `ask` Ask Runway a question

- **For:** The owner, who tracks. On your phone only, no internet.
- **Levels:** Plan, Track, Link
- **Built by:** [#1589](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1589)
- **By level:** the same at each.

1. Ask sits in the top bar of every main screen, with its own small face so it reads as someone to ask. A dot marks it until you open it.
2. The first time, it says plainly what it is: on your phone only, no internet, answers only, and how much space it takes. (coming: Ask Runway, #1589)
3. It knows you are on Home. Try a question. (coming: Ask Runway, #1589)
4. The answer comes from your plan on the phone. It can explain, but it can't change anything. (coming: Ask Runway, #1589)
5. Now open a payday.
6. Ask is in this top bar too.
7. Here it offers questions about this pay. (coming: Ask Runway, #1589)

## `hours` Pay by the hour

- **For:** The owner's brother, who plans paycheck to paycheck. Changing pay in the app, from your hours.
- **Levels:** Plan, Track, Link
- **Built by:** [#1587](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1587)
- **By level:** the same at each.

1. Pay lives in Plan, under Income.
2. Each source of pay.
3. Pick By the hour.
4. Your rate.
5. Fewest hours in a paycheck.
6. And the most.
7. How much reaches your bank. The range works itself out.
8. It starts from a paycheck, a date or today. Save.
9. Acme now reads as hourly, with its range.

## `start-f` Start from your budget

- **For:** The owner's brother, who plans paycheck to paycheck. A spreadsheet, a PDF or notes.
- **Levels:** Plan, Track, Link
- **Built by:** [#1586](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1586)
- **By level:**
  - Plan: skips to what comes first, since pay is already known.
  - Track: the same as Plan.
  - Link: after How you will use it, links the bank.

1. Bringing your budget is offered right on the welcome screen.
2. The same files as today: up to 5, CSV, TSV, text, Markdown or PDF. Or paste text.
3. Two files picked.
4. What the files gave, grouped. The files disagree on rent, so it asks once.
5. Add these.
6. Then how you will use Runway.
7. Pay is known, so it skips to what comes first.

## `custom` Customize Home

- **For:** The owner, who tracks. Choosing what Home shows.
- **Levels:** Plan, Track, Link
- **Built by:** [#1573](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1573)
- **By level:** the same at each.

1. The dot on Customize Home means something new can show here.
2. Envelopes are on by default. Turn on Accounts.
3. Done.
4. Accounts now shows on Home, and the dot is gone.

## `settings` Find Accounts and Settings

- **For:** Someone paid once a month. From any tab.
- **Levels:** Plan, Track, Link
- **Built by:** [#1573](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1573)
- **By level:** the same at each.

1. The gear sits in every tab's header, below the Moondreams bar with its avatar.
2. Accounts, what comes first and History lead.
3. Accounts. Home's All your money also opens this; its heading is In your accounts, with a line for what is still pending.

## `buy` Check before buying

- **For:** The owner, who tracks. At a store, deciding.
- **Levels:** Plan, Track, Link
- **Built by:** [#1575](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1575)
- **By level:**
  - Plan: the sum is folded away.
  - Track: also shows all your money over time.
  - Link: the same as Track, read from the bank.

1. Free to Spend sits at the top of Home.
2. The amount and a friendly sentence. The sum is folded away.

## `light` Pay came in light

- **For:** The owner's brother, who plans paycheck to paycheck. Hourly pay, on a slow week.
- **Levels:** Plan, Track
- **Built by:** [#1577](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1577)
- **By level:** the same at each.

1. Open today's pay.
2. Go through it.
3. Less came in than planned. (coming: Step 1: your pay, #1577)
4. Type what came in.
5. Continue.
6. Fun money is picked for you, with its before and after. Everything else is your call. (coming: A lighter pay, #1577)
7. Now Fun money and Dining share the $40. (coming: A lighter pay, #1577)
8. Then today's to-dos and what's coming up, the same as any payday. (coming: Step 2: today, #1577)

## `start-r` Start: pay that changes

- **For:** The owner's brother, who plans paycheck to paycheck. Pay that changes with your hours.
- **Levels:** Plan, Track
- **Built by:** [#1586](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1586)
- **By level:**
  - Plan: ends on Home with a real plan.
  - Track: ends with a short intro to tracking, then Your first purchase.

1. A warm welcome, and two ways in, side by side.
2. Pick how to use it.
3. Plain choices instead of a pay form.
4. A low and a high paycheck. Just below, a clock row helps if you are not sure.
5. Your hourly rate.
6. The fewest hours you might work in one paycheck.
7. And the most.
8. How much reaches your bank after taxes and benefits.
9. About $1,360 to $1,955 a paycheck.
10. Both filled in. Runway plans on the low one.
11. When the next one lands and how often.
12. What comes first, before any numbers.
13. One amount at a time, with a way to skip.
14. What is in the account today, or skip it.
15. The first paycheck in four parts.
16. Home, with a real plan from the first session.

## `start-m` Start: paid monthly

- **For:** Someone paid once a month. Paid once a month, like a school or city job.
- **Levels:** Plan
- **Built by:** [#1586](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1586)

1. Once a month is its own choice.
2. Type the monthly pay.
3. Pick the day it lands.
4. Priorities next.
5. The month, planned, with about what there is to spend each week, so Runway helps between paydays.
6. Between paydays, This pay on Home says what there is to spend each week.

## `first` Your first purchase

- **For:** Someone paid once a month. The end of starting at Track.
- **Levels:** Track
- **Built by:** [#1586](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1586)

1. The first plan is done.
2. Tracking is introduced before it is asked for.
3. Type the amount.
4. Pick the envelope.
5. Save it.
6. What is left, and a way to add another.
7. Home, with the purchase counted.

## `purchase` Add a purchase

- **For:** Someone paid once a month. Logging what you spent.
- **Levels:** Track
- **Built by:** no redesign issue; it is how the app works today

1. Purchases by day.
2. Type the amount.
3. Pick the envelope. What is left shows before you save.
4. Save.
5. Saved, with Add another right there.
6. Back on Spend, with the purchase listed.

## `start-l` Start with your bank

- **For:** The owner, who tracks. Anyone who links.
- **Levels:** Link
- **Built by:** [#1586](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1586)

1. A warm welcome with the four marks.
2. Link is picked, so the bank comes next.
3. The account your pay goes into.
4. The bank's own sign-in, then matching the account.
5. Pay and bills are found for you.
6. What comes first.
7. The first paycheck in four parts.
8. Home, with a real plan.

## `light-l` Pay came in light

- **For:** The owner, who tracks. Read from your bank.
- **Levels:** Link
- **Built by:** [#1577](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1577)

1. Your bank shows the pay, a little lighter.
2. Go through it.
3. The bank says $2,100. No typing. (coming: Step 1: your pay, #1577)
4. Fun money is picked for you. Everything else is your call. (coming: A lighter pay, #1577)
5. Fun money and Dining share it. (coming: A lighter pay, #1577)
6. Then today's to-dos and what's coming up. (coming: Step 2: today, #1577)

## `sort` Place purchases

- **For:** The owner, who tracks. Charges Runway couldn't place.
- **Levels:** Link
- **Built by:** [#1588](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1588)

1. A card on Spend, or Needs a home on Home, says how many purchases wait to be placed. Transfers and deposits to check have their own door.
2. One purchase at a time. An envelope is picked already only when a rule or your history says so, with the reason under it.
3. The sheet stays open and moves on to the next one. Skip leaves it waiting.
4. Turn on Always put Venmo here if it should happen on its own from now on, then place it.
5. All placed. Done closes the sheet.
6. The card is gone.

## `twice` A purchase in twice

- **For:** The owner, who tracks. Typed it, then the bank sent it.
- **Levels:** Link
- **Built by:** [#1588](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1588)

1. Spend says one purchase may be in twice.
2. The sheet asks first: did you already add this? Tap the one you typed to keep it once.
3. Kept once, with an Undo, and on to the next.

## `rule` Write a rule

- **For:** The owner, who tracks. So the same store places itself.
- **Levels:** Track, Link
- **Built by:** [#1588](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1588)

1. Groups, rules and moves opens from Spend.
2. Rules, listed under the envelope each one sends to.
3. New rule. Pick a store you buy from.
4. Pick its envelope and save.

## `move` Move money between accounts

- **For:** The owner, who tracks. From any tab, through Accounts.
- **Levels:** Plan, Track, Link
- **Built by:** [#1588](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1588)
- **By level:** Below Link the move is planned only, with no memo code and nothing to watch at the bank.

1. Accounts, with the total first. Open the one the money leaves.
2. The balance, what is waiting and what is in it. Move money is the first tile.
3. How much, then where to, then a last look at what changes.

## `aside` A payment between your accounts

- **For:** The owner, who tracks. Money that moved, not money spent.
- **Levels:** Link
- **Built by:** [#1588](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1588)

1. A waiting bank charge opens from Spend.
2. Under the envelopes, It’s between my accounts.
3. It went to an account Runway doesn’t see, so it stops counting, with an Undo.
4. Later, Account moves lists it under Marked as moves. Open it and count it again.
5. It waits to be placed again, with an Undo.

## `match` Match a transfer's two sides

- **For:** The owner, who tracks. Both sides came from the bank.
- **Levels:** Link
- **Built by:** [#1588](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1588)

1. Transfers and deposits to check have their own door on Spend.
2. A side whose other half may have arrived says so. Open it.
3. Tap the other side to pair them. Neither counts as spending or income, with an Undo.
4. Account moves lists the pair, from one account to the other.
