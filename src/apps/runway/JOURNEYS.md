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
3. Check your bank. One tap if it is all there; a pay that varies asks how much came in.
4. From here it is the same as payday: today's to-dos, then what's coming up.

## `payday` Payday

- **For:** The owner's brother, who plans paycheck to paycheck. Everyone, every pay.
- **Levels:** Plan, Track, Link
- **Built by:** [#1577](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1577)
- **By level:**
  - Plan: the card after the savings one is Moving, which is coming up short.
  - Track: the card after the savings one is the card payment from this pay.
  - Link: the first card says your bank shows the pay, a bill ticks itself once the bank shows it, and the card payment follows the savings card.

1. On payday, the first card on Home says so. Every card is the same size.
2. The plan for this pay. A group with a note opens by itself, here because car insurance is due Jan 5 and this pay finishes setting it aside.
3. Three short steps, named at the top. First, the pay itself.
4. Step 2 is only what to do today. Tick what you have done. Anything left stays on Home.
5. Car insurance is ticked. Moving savings can wait, and Home will keep a card for it.
6. Step 3 is a short list of what this money is set aside for. Nothing to tick: each one stays on Home until it is paid or its day passes.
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
3. What is already covered, what needs money before the next pay, and where it could come from. Nothing is picked for you.
4. Free to Spend covers most of it. Pick where the rest comes from.
5. Covered. The note under it says how February's rent catches up.
6. Home says you are covered until Jan 16.

## `rent` Rent goes up

- **For:** The owner, who tracks. Anyone whose bill changes.
- **Levels:** Plan, Track, Link
- **Built by:** [#1581](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1581)
- **By level:** the same at each.

1. Plan opens by priority. Rent is a Must.
2. Quick changes for Rent are up front. Starting one from a date is under More.
3. More holds Plan a change.
4. What will change?
5. Type the new amount.
6. Pick the day it starts.
7. Then see what changes.
8. The review names what gives, with before and after, pay by pay. You can take it from something else.
9. Saved. Plan shows the new amount, and History says when it starts.

## `paydown` Pay goes down

- **For:** The owner's brother, who plans paycheck to paycheck. Hours cut, a new job, or a goal falling behind.
- **Levels:** Plan, Track, Link
- **Built by:** [#1581](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1581)
- **By level:** the same at each.

1. A coming pay is going to be smaller, and so are the ones after it.
2. Its page has a menu.
3. The paycheck itself is changed on Plan.
4. The paycheck opens. The amount is the first quick change.
5. Type the new amount.
6. Just that date, or from that date on: the pay you tapped.
7. Then see what changes.
8. The review says what happens, by name. Each goal that falls behind asks what you would like, with nothing picked.
9. With every question answered, Save is ready.
10. Saved. That pay and every one after show the new amount; earlier ones are as they were.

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
6. Home says which bill is short and by how much, and offers to cover it.
7. Free to Spend covers it.
8. The warning is gone from Home, with an Undo.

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
5. Pick where it comes from, or set the amounts yourself.
6. Covered.
7. Moving reads covered, and the dots and the Home card are gone.

## `over` Plan asks more than pay

- **For:** Someone paid once a month. Someone new to budgeting, spending more than they earn.
- **Levels:** Plan, Track, Link
- **Built by:** [#1574](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1574)
- **By level:** the same at each.

1. What repeats asks for more than the pay. A card on Home names the gap gently.
2. One bar for the gap. Wants that could take a break come first, then Should goals.
3. Each pick frees what it says, and the bar fills. Tap again to take it back.
4. What is left shows plainly. Free to Spend covers a small last bit when it can.
5. The plan fits. The card says what you paused can come back any time, and it can be closed.

## `env` Change what an envelope gets

- **For:** The owner, who tracks. A quick change from the envelope itself.
- **Levels:** Plan, Track, Link
- **Built by:** [#1581](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1581)
- **By level:** the same at each.

1. Tap an envelope on Home.
2. The sheet holds quick changes. Close is top right, and the pencil beside the eye is Edit.
3. Type the new amount.
4. Then see what changes.
5. The review shows what it gets, before and after, and anything that gives.
6. Saved. The sheet closes and you’re back on Home.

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
6. Home says the bill is $60 short. Open it to pick whole places, or set the amounts yourself.
7. One slider for each place. Tap an amount to type it. Free to Spend: $40.
8. Emergency fund: $20.
9. All $60 is found.
10. Your amounts show on the sheet, with a way to change them.
11. The warning is gone from Home, with an Undo.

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
3. Less came in than planned.
4. Type what came in. Paid by the hour, type the hours worked.
5. Continue.
6. Fun money is picked for you. To split it yourself, open Set the amounts yourself.
7. One slider for each Want and Free to Spend, starting from the suggestion. Tap an amount to type it. Fun money: $20.
8. Dining: $13.
9. $7 to go. Streaming covers it.
10. All $40 is found. Back to the suggested amounts is one tap if you change your mind.
11. Then today's to-dos and what's coming up, the same as any payday.

## `edit` Edit an envelope

- **For:** The owner, who tracks. Changing the emoji, a limit, anything.
- **Levels:** Plan, Track, Link
- **Built by:** [#1580](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1580)
- **By level:** the same at each.

1. Tap an envelope on Home.
2. Edit is the pencil beside the eye, and again at the bottom as Edit name, emoji, limit and more.
3. A full page, because there is more than one thing to change. The emoji is on top.
4. Pick one, and you’re back on the edit page.
5. Turn on Stop at a limit, so Dining stops filling once it holds enough.
6. Type the limit.
7. Close its sheet. A note says what happens at the limit.
8. Then see what changes.
9. The review lists what changes.
10. Saved. Home shows the new emoji.

## `envdel` Delete an envelope

- **For:** The owner, who tracks. Something you no longer need.
- **Levels:** Plan, Track, Link
- **Built by:** [#1580](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1580)
- **By level:**
  - Plan: the delete page says what it holds, where that goes and where its money goes each pay.
  - Track: the delete page also says its purchases stay.
  - Link: the same as Track.

1. Tap an envelope on Home.
2. Delete lives on the edit page, not in the sheet. Edit is the pencil beside the eye.
3. It is last, in red.
4. Its own page says what it holds, where that goes, and where its money goes each pay.
5. Gone from Home, with Undo for a moment. Its money is in Free to Spend.

## `goaledit` Change a goal's date

- **For:** Someone paid once a month. A goal with no deadline.
- **Levels:** Plan, Track, Link
- **Built by:** [#1580](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1580)
- **By level:** the same at each.

1. Goals sit in Plan.
2. Open the goal.
3. Progress first. Edit for the rest.
4. Tap the date row for its sheet, with No date under it.
5. Take the date off.
6. The note says what No date means.
7. Then see what changes.
8. The review shows the date becoming no date.
9. Saved. You’re back on Goals, and Edit reads No date.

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
2. The first time, it says plainly what it is: on your phone only and answers only. When a download is offered, it says how much space it takes.
3. It knows you are on Home. Try a question.
4. The answer comes from your plan on the phone. It can explain, but it can't change anything.
5. Now open a payday.
6. Ask is in this top bar too.
7. Here it offers questions about this pay.

## `recap` Start the morning

- **For:** The owner, who tracks.
- **Levels:** Plan, Track, Link
- **Built by:** [#1683](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1683)
- **By level:** the same at each.

1. The first open before noon starts with what needs you, your numbers and what changed since yesterday. A line opens its screen.
2. Home, as usual. The recap stays away for the rest of the day, on every device.

## `hours` Pay by the hour

- **For:** The owner's brother, who plans paycheck to paycheck. Changing pay in the app, from your hours.
- **Levels:** Plan, Track, Link
- **Built by:** [#1587](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1587)
- **By level:** the same at each.

1. Pay lives in Plan, under Income.
2. Each source of pay.
3. Pick By the hour.
4. Your rate.
5. Fewest hours a week.
6. And the most.
7. How much reaches your bank. The range works itself out.
8. Save. It starts today; Plan a change starts it later.
9. Acme now reads as hourly, with its range.
10. On payday, type the hours you worked. The amount fills in.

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
3. Less came in than planned.
4. Type what came in. Paid by the hour, type the hours worked.
5. Continue.
6. Fun money is picked for you, with its before and after. Everything else is your call.
7. Now Fun money and Dining share the $40.
8. Then today's to-dos and what's coming up, the same as any payday.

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
5. Saved. It says what is left, with Add another and Done.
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
3. The bank says $2,100. No typing.
4. Fun money is picked for you. Everything else is your call.
5. Fun money and Dining share it.
6. Then today's to-dos and what's coming up.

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
