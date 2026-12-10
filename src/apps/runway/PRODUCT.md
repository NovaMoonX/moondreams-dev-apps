# Runway 🛫

> Everything below is the product vision; the UX doc and the technical design come after this is approved.

## The Short

Runway is an income-first budget planner for money that does not arrive or leave on a tidy schedule. Every source of income, every bill and every goal has its own timing, its own end, and its own priority, and each time money arrives Runway drafts where it should go. You adjust the draft and confirm it. Look ahead to see how far your plan holds, try a what-if before committing to it, and change the plan whenever life changes, with a record of how it used to look and how each income day differed from what was planned. It works with nothing connected: just your income, bills and goals. Track what you spend by hand, import a CSV, or link your accounts when you want the numbers to be exact. Sensitive details are encrypted. When something big is coming (a move, a surgery), list what it will cost, one-time and repeating, and Runway shows how it will be paid and how long the money you set aside for it lasts.

## The Story

Most budgets start from a month and a bank balance. Money actually arrives in pieces, from more than one place, bills land between paychecks, and a checking balance includes money that is already spoken for: rent due Friday, the credit card bill you are about to owe. Runway starts from the money as it arrives, keeps what is spoken for apart from what you can spend, tells you how far ahead everything is covered, and never asks for a bank login to get started, so anyone can plan a budget with it on day one.

## Who It Is For

Every change names the person it serves and is walked as that person. Each person has a situation, the journey they repeat, the level they use and what they never want to see. A change for one never breaks another's journey.

### The owner, who tracks

- **Situation.** Spending goes on several credit cards (Capital One, Discover, Citi and a Walmart card from OnePay, issued by Synchrony), each paid in full every month, so a card's balance is money already spoken for, not a debt carried. Pay lands in one Capital One checking account (A). Cards and bills pull from a second one (B), kept lean on purpose, so a pull nobody expected fails instead of reaching the money. Goals sit in one Wealthfront cash account, with no buckets inside it: Runway's goals are the buckets. Moving money from A to B is a chore Runway names (how much, by when), never a step the budget needs to stay true.
- **The problem it solves.** A separate account per envelope and per card meant a transfer for every purchase; when the transfers lagged, nobody knew what was really free to spend, owed on a card or set aside.
- **Journey they repeat.** See a purchase arrive from a linked card (or type it by hand), send it home once or let a rule do it, see what its envelope has left and what is free to spend; after a payday, move what B needs from A when Home says so; pay a card in full from B. When something big is a couple of months out (a move in January), list what it will cost, put money aside for it, and see how far that money goes before the plan has to pay for it some other way.
- **Level.** Link (moved from Track): Capital One A and B, the four cards and Wealthfront, seven accounts. Adding a purchase, a card charge or a card payment by hand stays quick, for any card that cannot be linked.
- **Never wants to see.** A transfer between accounts to keep the budget true, or the move from A to B counted as spending or income. A coming cost that quietly becomes a bill, or money set aside for it that is counted twice.

### The owner's brother, who plans paycheck to paycheck

- **Situation.** He keeps a sheet of what each paycheck covers over the next two months or so, with amounts that change from paycheck to paycheck.
- **Journey they repeat.** Open the next paychecks, see what each one covers, and when a surprise cost lands (his cat's vet bill) see what the following paychecks give up to absorb it. When he knows a cost is coming (the same cat's surgery in December), see which paychecks carry it before it lands, so it is not a surprise. Horizon works for him with no purchase or card anywhere on screen.
- **Level.** Plan only. He never logs a purchase.
- **Never wants to see.** Purchases, cards, receipts, or a figure that depends on a purchase being logged.

### Someone paying off card debt (future, not built)

- **Situation.** Carries a balance on a card. That debt is a loan with a balance, a rate and a payoff date, as "Rates and Scheduled Increases, In Detail" describes.
- **Journey they repeat.** Pay the card each month, put anything extra toward the payoff through priorities, and watch the payoff date move closer.
- **Level.** Track: a carried card links to its debt.
- **Never wants to see.** A payoff date that ignores the extra they put in.

**Plan and Track stay apart.** A Plan screen never mentions a purchase or a card, and Track only adds to Plan: turning it on shows more, never changes what Plan says or does.

## How It Works

1. **Add your income.** Each source of money has one or more kinds of pay under it, each with its own schedule, amount and ending.
2. **Add what goes out.** Bills that repeat, bills that happen once, bills that end, and spending with no date.
3. **Make envelopes and goals.** Spending categories and savings targets, each with an amount or percentage, a timing rule and a priority: Must, Should or Want.
4. **Put what's coming on your horizon.** Name the event ("Moving"), list what it will cost and when, put money toward it if you have some, say where the rest comes from, and set each price once you know it.
5. **Say where things stand.** The money you have now and what is already set aside, all optional and in any order. You can start before signing in; your answers stay on this device for 7 days until you do.
6. **Draft and confirm each income day.** Every coming income day has a draft with a reason on each line. When the money is in, you enter what arrived, adjust, and confirm.
7. **Look ahead.** Plan upcoming income days now and see how far the plan holds.
8. **Try a what-if.** Change a scratch copy of the plan and see every upcoming income day before deciding.
9. **Choose how much to track.** Plan only, track purchases, or link accounts. Move either way whenever you like.
10. **See what each envelope can spend.** Every envelope has its own number, and Free to Spend is the money nobody has claimed.
11. **Add what you spend.** Amount, envelope, date, with a note, link or receipt when it helps. Import a CSV or link accounts and purchases arrive on their own.
12. **Change the plan when life changes.** Every change says from when and shows its effect first, and the history keeps what was planned and what happened.
13. **Keep it your own.** One person per plan, with sensitive details encrypted.

### Levels, In Detail

Runway is one app with three levels. Nothing from a level shows until you use it. All three are built; Link needs the `link-banks` switch.

| Level | What you do | What it needs | What you get |
|---|---|---|---|
| **Plan** | Income, bills, envelopes, goals, lookahead, changes and history, the priorities view, Horizon (what-ifs come later) | Nothing | A draft for every income day, what each envelope is assigned, Free to Spend, how far ahead the plan holds |
| **Track** | Add purchases by hand, import a CSV, attach notes, links and receipts, group purchases, check a balance | What you type or import | Envelopes that go down as you spend ("left"), check an amount, card reserves, a record of what each purchase was for |
| **Link** | Link accounts | A link to your accounts | Purchases that arrive on their own, "safe to spend" backed by real cash |

A person who only plans never sees a purchase, a bank screen or an import button. Notes, receipts and groups never change a balance. Horizon is fully usable on Plan: costs are marked paid, never logged as purchases. Anything that moves money, such as assigning a purchase to an envelope or splitting it, belongs to Track and Link.

### Moving Between Levels, In Detail

Tracking is one switch for the whole plan: off is Plan, on is Track. Linking is per account, on top of Track, so a plan can link a checking account and keep tracking cash by hand. A move in either direction is a setting, and each one is recorded in history.

- **Up to Track.** Pick a start date (today by default) and what each envelope holds on it. Amounts from days you already confirmed are filled in, and you add or correct the rest to what each really holds. Purchases from before the start date are not part of it.
- **Up to Link.** Link an account and pick a start date. Runway shows the account's real balance and asks how it divides across your envelopes and goals. Purchases you added by hand for that account after the start date are offered as matches when the real ones arrive, so nothing is counted twice.
- **Down from Link.** Unlink an account. What came in stays. New purchases stop arriving for it, its envelope figures go back from "safe to spend" to "left", merchant rules wait unused, and goals held in it return to the amounts you type. Anything still in Needs a home stays there until you assign or skip it.
- **Down from Track.** Stop tracking. Purchase screens and "left" figures are hidden, envelopes show what they are assigned, and the purchases, notes, receipts and the amounts as they stood that day stay in history.
- **Back up again.** Pick a new start date. The time in between is a gap, and Runway offers to add what you spent since or start fresh from today.
- **Hidden, not disabled.** What depends on a level you are not using is not on screen: check an amount, card reserves, notes and receipts, balance checks, Needs a home, and Where your cash is. It returns, with its data, when you come back.
- **Nothing is deleted and nothing is guessed.** A move down keeps everything. A move up asks for what it needs.

### Starting Out, In Detail

- **One thing is required: an income source.** Everything else has a "Later" button, so the first session still ends with a draft for the next income day.
- **Say where things stand, in any order.** Runway asks one short step at a time:
  - **Income:** who pays you, how often, and when the next one is due.
  - **Bills and upcoming expenses:** what is due and when, how much is already set aside for each, and for a loan its balance and rate, so progress bars start true.
  - **Goals:** the target, and what the goal holds now.
  - **Money on hand:** what you have right now to plan with, before anything has a job. This starts as Free to Spend.
  - **Envelopes:** their amounts and, on Track, what each holds now.
  - **Accounts** *(optional)*: as many as you have, at any bank or app. Each has a name, an institution, a kind (checking, savings, cash management, investment or other), what it holds, and whether it counts toward the money you can plan with. A retirement or brokerage account can be listed and left out of the total. Goals and envelopes can live in any account.
- **One line-up screen.** "Where is your money now?" sets what is assigned (goals, bills, envelopes, card reserve) beside what the accounts hold, and what is left over is Free to Spend. If the assignments are more than the accounts hold, it says "Over-assigned $X". The same screen is used when you start to track and when you link an account.
- **What is missing is said out loud.** Until bills are added, Free to Spend and the lookahead headline say so ("No bills added yet"). They never let a gap in the plan look like a gap in your finances.
- **Or start from a budget you already keep.** When nothing has been added yet, Starting out offers to read up to five files (CSV, text, Markdown or PDF) or pasted text. An AI reads them and proposes income, bills, envelopes and goals; reading needs a signed-in account (a signed-out visitor sees the option, with a note that it needs signing in, and signing in brings them straight to it); nothing is saved until you add them, a value the documents don't give stays empty and asks you, and each proposal opens in its usual form to check.
- **The starting point is the first entry in history.** The plan cannot be opened as of a date before it.

### Income, In Detail

- **A source is who pays you; a pay line is one kind of pay from them.** Rover can have Regular pay (every two weeks, $18 an hour for 20 to 32 hours), Commission (monthly, $0 to $400) and a Holiday bonus (one time). Most sources have one pay line. Each pay line has its own schedule, amount and ending. A source with its own start and end date (a seasonal job, a contract) is not built yet: as built, a source cannot be ended or archived, and an income stops by ending each of its pay lines.
- **Schedules:** weekly, every two weeks, twice a month on chosen dates, monthly, one time (a bonus, a refund, a gift), or irregular. An irregular pay line has no expected days: you add each one when it arrives, and you can give a rough monthly amount for lookahead to use. With a low end of $0, a conservative plan counts on none of it.
- **Pay changes over time.** A new schedule or amount ("Rover moves to weekly pay", "a 4% raise on Jan 1") is a change to the plan from a date on, and the earlier schedule stays in history.
- **Any one income day can differ.** An income day is one occurrence of a pay line. It can be given its own amount or hours without touching the pay line.
- **An amount is exact, a range, or a rate and hours.** Pay with a fixed amount is exact. Tips and commissions are ranges. Hourly pay is a rate and the hours you expect, which can be a range ("20 to 32 hours"). Taxes and deductions apply to hourly pay the same way as to any other.
- **Money counts once it has arrived.** A coming income day is expected until it arrives. When it does, you confirm the actual amount (or it arrives by import or link), the draft adjusts, and Runway shows the difference from what was expected. Lookahead plans against expected income and marks it as expected.
- **A source or a pay line can pay particular things first.** Every income pays for everything in the plan; "Comes out of this pay" lists every bill, envelope and goal tied to the pay (its own Comes out of), and the ones it pays first sit under "Paid first" in the same list: "Pay it first" points one at specific envelopes, bills and goals, which come out of that pay before anything else, each with an amount, a percentage or "the rest"; a bill can also take a share of itself ("Full", "Half" or another percent of each payment, at the high end of a range), which follows the bill when its amount changes. Rover can pay Groceries ($100) and Spending money (the rest) first. A pairing can be set on the source, on one pay line, or on a single income day ("this check pays the Dec 1 rent and the Travel goal"). The narrower one wins: a pairing on a pay line replaces the source's for that line, and one on an income day replaces both for that day. The pairing shows both ways: on the source ("Funds: Groceries, Spending money") and on the envelope ("Paid by: Rover").
- **Tied money comes only from its source.** If a source falls short on a day (a light week), the draft shows the shortfall and offers a top-up from another source in one tap. A pairing can also be set ahead of time to top up from any source.
- **Whatever no pairing claims pools together.** Each source's money goes first where you pointed it, and the draft assigns the rest. What is left from every source joins one shared pool, Free to Spend, which remembers how much came from each source. A person who does not care sees one number; a person who does can view it by source and assign a particular source's money. Envelopes do not remember: once money is in an envelope, it is just that envelope's money.
- **When income stops.** When a source or pay line ends, lookahead shows the gap. A bill due after the last income day it could be funded from is flagged ("Rent on Sep 1 has no income before it is due").

### Income Days, In Detail

An income day has a draft while it is coming, and is confirmed when the money is in.

- **Every coming income day has a draft.** The draft is Runway's proposed split, built from the plan's rules, priorities, endings, your earlier changes and anything you have overridden for that day. It keeps itself current: change the plan and every coming draft changes with it, while your overrides for a day stay. Every line says why it is there ("Rent: due Dec 1, Must, paid from Main job"). The same plan always produces the same draft.
- **Confirming is one step.** When the money is in, open the day, enter the amount that arrived (it starts as the expected one), look the draft over, and confirm. That records that the money arrived and that you accept the split, and the envelopes fill. With linked accounts, Runway offers the amount for you.
- **Money can arrive early or late.** Confirm the day whenever the money is in, with the date it arrived (today or earlier). The actual date is recorded, and the schedule does not shift. A day not confirmed stays on the list for 14 days after its date, then leaves it and its money is not counted.
- **Planned and confirmed are both kept.** When you confirm a day, Runway keeps the draft as it stood at that moment beside the split you confirm (opening a day stores nothing). It records everything that differs: the amount that arrived against what was expected, each item you gave a different amount, and where extra money went or where a shortfall came from. Any difference can carry a note ("overtime", "a bonus from the quarter"). Later, the day shows what was planned, what happened, and why.
- **Plan several income days together.** Two jobs that pay on Wednesday and Friday can be planned in one sitting. Pick consecutive income days in lookahead, or set Runway to plan together any income days that land within a number of days of each other. The draft shows one list, and each line says which day's money pays for it. Each income day is still confirmed and recorded on its own, with its own amount and date, so nothing underneath changes.
- **Then there is something to do with the real money.** A short checklist: pay the bills this day funded and, once accounts are named, move money to the accounts that hold your goals and to the account your cards and bills pull from. That move is worked out for you: what pulls from the account before the next income day, less what it holds ("Move $1,240 from Capital One A to B by Nov 12: Discover, Citi and the phone bill"). It cannot be missed: it sits on Home's warning row until it is ticked, the way a card's due warning sticks, and with linked accounts the transfer itself ticks it. If the account is still short of what is about to pull from it, Home says so ("B has $300; $1,240 pulls from it before Nov 15"). Ticking an item marks it done; with linked accounts Runway ticks it when a matching transaction appears. A day with every item ticked shows as done.
- **Changing a confirmed day is a correction.** It shows what the change does to the envelopes and bills before it applies, and the original stays viewable. It is offered while the day is in the recent window (see Limits and Windows).
- **Money that does not arrive.** Mark the day as not arrived. Its draft goes away, and lookahead and the bills react.
- **Those are all the states.** "Money arrived" is part of confirming, and "acted on" is a checklist, not a phase of its own.

### Priorities, In Detail

- **Every bill, envelope and goal has a priority:** **Must**, **Should** or **Want**. New items start as Should. Groceries and the car note are Musts, a streaming subscription and a trip a year away are Wants.
- **A group's priority moves what is in it, after you confirm.** A group has a priority for its bills, one for its envelopes and one for its goals, and an Everything pick that sets every section it has (it says Mixed when they differ). Picking Must, Should or Want first shows what will change, naming each item whose priority is replaced and each envelope or goal whose extras fold into one amount ("Groceries becomes Must for the full $300, was $200 Must + $100 Should"); confirming saves the group and every item at once, at the end of that tier, and each item's history says it came from the group. When everything already matches, it just says so. It is also what a new bill, envelope or goal added to the group starts at. A group left at None changes nothing. When an item later stops matching its section, the sheet names it and offers "Make all Want", which confirms the same way.
- **Order inside a tier is yours to arrange.** Within a tier, things due before the next income day come first, then your order.
- **One item can hold money at several priorities.** An envelope or a goal's recurring contribution has its own amount at its own priority, and can add an extra at each lower one ("Groceries: $250 as a Must, +$250 as a Want"; no Should part needed). Each part is funded at its own level, so a short income day trims the Want extra before any Should and keeps the Must part; Plan's priority dial counts each part at its level, a goal's finish date follows the dial ("reaches it May 2027 on Musts"), and Priorities lists a split item as one row per part. Bills are not split: a bill is one fixed amount.
- **Drafts fund in priority order.** When money covers everything, the order changes nothing. When it does not, Wants go unfunded first, then Shoulds, and a Must is the last to be cut. Runway says exactly what went unfunded and why, and a bill funded in part shows its progress.
- **Proposals follow priority too.** When Runway proposes a shift (Cover it, Put it to work, an overspent envelope with no spill-over chain), it takes from the lowest tier with room and sends extra money to the highest-priority thing that is behind. A Must is touched only if you pick it. Confirming less than planned is the one place a proposal reaches Musts, and only once the Wants and Shoulds have nothing left to give (see Confirming Money).
- **Proposals wait for a tap.** The one exception is a spill-over chain you set up yourself, which applies on its own when a purchase goes over.
- **The Priorities view.** One list of everything money goes to, grouped by tier. Move an item to another tier or reorder it within its tier. A line marks where the soonest short income day's money runs out ("Items above the line get all they ask; the first item below may get part"). *As built:* Plan > More > Priorities; reorder by picking an item and placing it.
- **A Horizon item has one priority for all its costs** and appears in the Priorities view as one row.
- **Ties are said, not hidden.** If two items rank the same and money covers only one, the draft says which one it chose and why.

### Endings, In Detail

Anything that repeats can say when it stops:

- **On a date.** A seasonal job, a contract, a lease.
- **After a number of times.** Six payments left.
- **When a total is reached.** A loan reaches $0, a debt reaches a payoff amount, a goal reaches its target, or a yearly limit is reached (a 401(k) contribution limit that starts over each January).
- **Whichever comes first,** when more than one is given.
- **Never.** The default.

This applies to pay lines, bills, envelope and goal funding, and deductions. An ending shows ahead of time: lookahead and the draft before it say "Last payment Jun 14". When one is reached the item ends itself and history says why ("Car loan ended: paid off"). An ending that depends on an estimate, such as interest, is marked as estimated until you check it against a statement. Changing an ending is a change to the plan, recorded in history.

### Rates and Scheduled Increases, In Detail

- **A loan has a balance, a rate, a payment and a schedule.** Runway works out the interest, the balance after each payment, and when it will be paid off, which is the loan's ending. Nobody raises or lowers the payment by hand each month.
- **Extra payments move the payoff.** A payment larger than scheduled lowers the balance and brings the end date forward.
- **A savings account has a rate.** A goal held in an account that earns interest gets that interest added on its own, shown as interest earned. When several goals share an account, the interest is shared in proportion to what each holds.
- **A loan starts with a fixed rate.** Interest is figured monthly on the payment date. A rate that changes (a new APY, or a loan's new rate) is entered as a change to the plan from a date on, kept in history. Loans whose rate moves on its own, or that have a promotional rate, come later.
- **Interest is an estimate until checked.** Lenders and banks compute interest their own way, so Runway labels the figure as estimated and lets you enter a statement balance to correct it. The correction is recorded.
- **Amounts can step up on a schedule.** Rent rising 3% each January or a raise on a set date is entered once, and every draft after it uses the new amount.
- **Cards carried month to month,** with their rate and minimum payment, come later.

### Amounts, Percentages and Ranges, In Detail

- **An amount can be exact, a percentage, or the rest.** This holds wherever an amount is set: envelope funding, goal contributions, a source's pairings, taxes and deductions. Taxes and deductions are each a percentage of gross pay or an exact amount.
- **A percentage says of what.** Either of the income day's money, or of what is left when its turn comes in priority order. "Put 40% of what is left after bills into Savings" is a goal ranked after the bills, set to 40% of what is left.
- **Where ranges apply.** Income and money out can be exact or a range. Envelope and goal amounts are your decisions, so they are never ranges.
- **The planning stance decides which end counts.** One setting for the whole plan, with three positions: **Conservative** (the low end of income and the high end of expenses), **Middle**, and **Optimistic** (the high end of income and the low end of expenses). Conservative is the default. Any single source or bill can use a different stance than the plan.
- **Actuals replace estimates.** When income arrives, the real amount replaces the range and the difference is shown, and extra income joins Free to Spend. A Horizon cost records what it actually cost, and the difference stays with the item. _Not built yet:_ a bill's actual amount. Marking a bill paid records the payment's planned amount, paid today, so a bill that cost less does not return the difference, and one that cost more is not flagged ("Cover it" is in Next Steps).
- **A range is always labeled.** A figure built on one says so ("Planned at the low end: $620 of $620 to $780").
- **The cushion is visible.** Because the stance applies to every range at once, a conservative plan holds money back on purpose. Lookahead says how much ("Conservative planning is holding back $240 across 3 sources and 2 bills").

### Money Out, In Detail

Money going out comes in three shapes, by how well you know the date:

- **On a date.** One time (a deposit, a flight), repeating (rent, a subscription: weekly, every other week, monthly, yearly or a custom number of months or years, such as car insurance every 6 months or a passport every 10 years; a bill that comes round less often than monthly is saved up for a little from each pay before it is due, and says so), or repeating until it ends (a loan with six payments left, a bill that runs six months). The amount is fixed, or a range you narrow when the real amount is known (an electric bill).
- **Within a window.** You know roughly when: car registration in March, a dentist visit this fall. Runway spreads the funding across the income days before the window closes, and you can reshape it. Setting the date or marking it paid completes it.
- **No date.** Car repairs, vet visits, gifts. Give it an envelope. The envelope keeps its balance until the money is needed.

A bill is funded by the income days you choose, or by the ones Runway suggests (the days before it is due, divided evenly). A bill is marked paid by you, automatically on its due day when it is on autopay, or when a matching purchase arrives.

- **Put money aside for a bill.** A bill's sheet has "Already put aside" (what is already saved for the next payment, "$1,075 of $1,250"), which opens "Put money aside": an amount added to what is set aside for its next payment, from Free to Spend or from money the person already had put aside (Free to Spend stays the same), with an Undo and a History entry. A new bill asks "Already set aside for it?" (folded as "Nothing set aside yet"), so a plan someone already keeps starts with the right amount per bill. Before the plan has said where things stand, the sheet's row opens Where things stand, and an amount typed when adding the bill is already filled in there. Money set aside here is never taken back out of the bill from this view.
- **Two labels, two directions.** "Comes out of" says which pay saves for a bill (money coming in); "Charged to" says the card or account the bill is charged to (money going out). Code and data keep `fundedBy` and `paidByCardId`/`accountId`.

Several costs that belong to one event, some once and some repeating, paid from money set aside for that event, are a Horizon item (see Horizon, In Detail). A repeating cost becomes a bill only when the person makes it one. Days' "An expense coming up" is now "A bill or one-time cost".

- **Autopay.** At Track and Link, a bill paid automatically (by a card or straight from the bank) has "It's on autopay" under Charged to. At Track Runway marks each payment paid on its due day, so it never shows on Home or the checklist as one to pay; a ranged bill is marked at the top of its range, and a quiet task asks what it really charged. At Link nothing is marked on the due day: the bank charge is matched to the payment (on its card or account, within three days, in range, named like the bill); when none matches, "Which charge was this?" lets the person pick it, and the bill remembers that merchant so next month's matches by itself. A bill at Link, paid by a card or the bank, waits for its charge before it counts as paid, since that charge already counts against the card or account. A card's sheet lists the bills on it, and a bill names its card ("Autopay · Sapphire"). Payments due before the switch was turned on are never marked.
- **Paid ahead of time.** A card, a car note or any bill can be marked paid before its due date. It stops asking for money, and the payment is recorded with the day you made it. If the bill was not yet funded, the payment comes out of Free to Spend and the next draft makes it up.
- **What it's for.** A bill, an envelope or a goal can say what it is for: Pets, Home, Car. Pets can hold the pet insurance bill, the Food, Litter and Pet misc envelopes and a Vet fund goal. The Bills, Envelopes and Goals lists show each name with what is for it under it, and what they come to in a usual month, bills, envelopes and active goals together (a range when an amount varies; an item with no fixed amount or beat is named as left out; a paused goal is not counted). What is for something can set the priority a new bill, envelope or goal starts with. "Stop using Pets" leaves its bills, envelopes and goals in the plan with nothing set. It is a label for organizing and totaling; it does not change when anything is funded. Income gets nothing. (Code and data keep the name group.)

### Paying On a Day You Pick, In Detail

Many people pay a bill on a day that suits their pay, not on its due date (the owner pays the car and living bills on the 1st, after being paid on the 30th). A bill that comes round at most once a month can carry a "Pay on" day: Runway then plans and counts the bill on the last such day on or before each due date (a short month uses its last day), so the money is set aside for the day it really leaves. The due date still names the payment, so marking it paid and its history read the same as before. Bills due several times a month keep paying on their due dates. Several bills can be moved to a day together from Plan (Changing several at once).

On its Pay on day the bill joins the to-pay card ("Your day to pay it · due Jan 1st"). When that day doesn't suit, its sheet offers "Remind me later": tomorrow, in 3 days or in a week (only those that fall before the due date), or "Wait until it's due". The bill leaves the to-pay card until that day and comes back on its own, and "Remind me now" brings it back sooner. Putting it off only changes the reminder: the money stays set aside for the Pay on day, and on the due date the bill is back however it was put off. Each choice has an Undo, and the choice follows the person to their other devices.

### Envelopes, In Detail

- **An envelope sets its own timing.** Each envelope has an amount and a funding rule:
  - on the calendar: weekly, every 2 weeks, twice a month, monthly or yearly, as an amount for that period (a $600 monthly envelope asks $300 of each of two paydays and $200 of each of three, and a month with no payday carries over to the next)
  - from a paycheck: each pay of one source or of all of them, every other, or every third, as an amount, a percentage of the pay or whatever is left of it
  - only the days you choose, such as one a few months away
  - nothing yet: an envelope can just hold money, such as a buffer you top up by moving money in, or one you add now and set later. It counts as $0 a month and income days give it nothing, and the form offers it as "Skip for now" under the answers, never as one of them

  Any single income day can override the rule: add to an envelope, skip it, or change the amount, in the draft or in lookahead.
- **When it gets money next.** An envelope's sheet shows, under its figure, the next income day that gives it money and how much ("Gets +$150.00 on Nov 28th"), counting all its priority parts together; a tap opens that income day, where what this pay gives it can be changed. Nothing shows when no income day in the coming year gives it anything. Opened from an income day, the sheet leaves it out, since the person is already on a day.
- **Back to $0 in one tap.** An envelope below zero turns its next-fill row into when it stops being over ("Over until Nov 28th", "Gets $60.00, leaving $35.00"), and under it, in the same box, "Or cover it from Free to Spend" with "Bring it to $0", which moves the overspend in from Free to Spend with an Undo; when Free to Spend has less than that, the button is locked and a tap says how much it has. Set what it holds now offers the same as a "Set it to $0" chip under the amount. While amounts are hidden the box is the neutral "Something needs a look" over the plain next-fill row.
- **Money stays where you put it.** What is left in an envelope stays in it. Moving leftover money to another envelope, a goal or Free to Spend is one tap on the envelope's sheet ("Move what's left"), and a goal's saved money moves the same way ("Move what's saved"), with an Undo, also offered later on the move's History entry; money on hand never changes, since Runway only changes which bucket holds the money and never moves real money. Covering an overspent envelope or moving to Free to Spend does change Free to Spend, and the view says so before the move. Setting what it holds now asks where the difference came from or went: Free to Spend, or outside the plan (another account, a gift, a correction), which changes money on hand by the same amount and leaves Free to Spend as it was. When an account holds the goal or envelope, that account is the first choice ("From Wealthfront", or "Back to Wealthfront" when lowering): raising from it uses money in the account not yet set aside for anything, so it is always shown but locked, with a line saying how much is free there, when the account has less than the difference or its balance is not known (and always while amounts are hidden, so the lock never compares them); for an account that counts toward Free to Spend it takes the place of the Free to Spend choice, which comes back only when the account can't cover the difference (money moved in from another of your accounts), and for one that does not it counts like outside the plan. The locked line is short and points at the other ways below it.
- **Move what's left** can send money to a Horizon item as well as to another envelope, a goal or Free to Spend.
- **Bills and envelopes are different.** Something with a due date and an amount is a bill. Spending with no due date is an envelope.
- **Draft and confirm.** A draft is a suggestion. It funds in priority order, with bills due before the next income day first within their tier. You can move any amount, fund a reserve, or send cash somewhere else before you confirm. Confirming an income day is what fills its envelopes. See Income Days.
- **Lookahead.** Every coming income day has its own draft. You can adjust one weeks out and Runway shows what that does to the bills in between.
- **Gross-to-net.** Starting from gross pay lists taxes and fees (income tax, Medicare) and deductions that build assets (401k, Roth 401k, HSA, FSA). Each is a line you can edit, as a percentage of gross or an exact amount. Deductions that build assets are recorded as contributions so a later net worth view can pick them up.
- **Spill-over.** Each envelope can name what takes its overflow, in as many steps as you want, from a "When it runs out" row on the envelope's own sheet. Example: Cat food ($40) spills to Pet care ($60), then to General shopping ($100), then to an envelope you keep for everyday spending. The envelope you are spending from always shows its own balance first, and the fallback balances are listed under it as separate lines, never added into one flattering number. Where no chain is set, Runway proposes where the money could come from, by priority. A purchase a rule sends to an envelope follows that envelope's chain on its own, the same as one you add by hand.

### Adding What You Spend, In Detail

*Track level.*

- **A purchase is an amount, an envelope and a date.** The date starts as today. A label (your own name for it, "Sam's birthday dinner"), the merchant and a note are optional. A row is named by the label, else the merchant, else the envelope, and its line under the name shows whichever of those the name left out. The note is a memo, read when you open the purchase.
- **See it before you save it.** Before a purchase is added, the form shows what each envelope it touches has now and will have after ("Groceries $120.00 → $82.40 left"), and when one would go over it says so as a warning, with what Free to Spend drops by.
- **Add it from where you are.** The home screen has an Add button, and every envelope has its own, already pointed at that envelope.
- **Split a purchase.** A mixed cart can go to more than one envelope, each with its own amount.
- **Mark a refund.** The money returns to the envelope it came from, and a split purchase returns to each envelope in the original proportions. If that envelope has been archived, or the refund matches no purchase you have (one from before tracking started), you pick the envelope and it defaults to Free to Spend. Free to Spend is always worked out from the current balances, so a refund after an overspend restores it with no extra step.
- **Change it later.** Edit the amount, move it to another envelope, or remove it, and the envelopes recalculate. Each of these is kept in history.
- **A purchase can point at a Horizon item.** It names the item and one of its costs, or the item and "None of these".
- **Imported and linked purchases land in the same list** and behave the same way.

### What You Can Spend, In Detail

- **Every envelope has its own number, and the level decides what it means.** On Plan it reads "assigned": what the envelope was given. On Track it reads "left": what it was given, less the purchases you have added. On Link it reads "safe to spend", because real cash backs it. At a mall you look at Clothing, at a pet store Pets, at a restaurant Dining. Each number is that envelope's money only.
- **There is no single total to spend.** One big number that mixes every envelope invites spending money meant for something else on another day. The overall figure is **Free to Spend**: money that no envelope, bill, goal or reserve has claimed.
- **An overspent envelope draws on Free to Spend.** A purchase is never refused. Each envelope picker shows what the envelope drops to, and a pick it can't cover asks first: use what it has with the rest from Free to Spend, move the shortfall in from Free to Spend, or let it go over. If it takes an envelope below zero, the envelope shows the amount it is over ("−$18, over") and Free to Spend drops by the same amount, because that cash is gone and Free to Spend is the only money no one has claimed. If Free to Spend goes below zero, the Over-assigned line shows, meaning other envelopes are short. Nothing moves on its own: "Cover it" proposes where the money could come from, lowest priority first (Next Steps; until then, Check an amount lists where it could come from). If the envelope is still over at the next income day, that day's draft applies its refill to the overspend first and says so on the line _(not built yet: as built, a refill is the envelope's usual amount, and the overspend has already come out of Free to Spend)_.
- **The home screen stays short.** It shows Free to Spend and the envelopes you use most, each with its own number. The rest are one tap or a search away.
- **Check an amount** *(Track and Link)*. Pick an envelope and type an amount. If it fits, Runway says what is left after. If it does not, Runway says by how much and lists where the money could come from, by spill-over chain or by priority, naming what it would take.
- **Check your balance** *(Track)*. Name the accounts that hold your money and type what one holds now. Runway adds up the envelopes and goals kept in it and shows the difference ("Your envelopes and goals add up to $4,210; you typed $4,060. $150 difference"). It never changes anything on its own; the difference is yours to resolve. *As built (Issue 52, check a balance):* with one account, the check is against all the money on hand. "Check your balance" on Free to Spend asks "What does your account hold now?", then says what Runway counts on hand (with the part waiting to be paid on cards, which is still in the account) and "They match." or "Your account has $150.00 less (or more) than Runway counts.", with three plain things that can cause a difference. Checking changes nothing; naming accounts and a per-account line-up are still to come.
- **Where your cash is** *(Link)*. A breakdown, top to bottom: the cash in the accounts you pick; minus what is already committed (bills funded but not yet paid, goal money held in those accounts, the card reserve, charges still pending); then how much of the rest sits in envelopes, and how much is free. If the envelopes hold more than the cash left, one line says "Over-assigned $40", and the envelopes keep their planned figures.

### Goals, In Detail

- **A goal is an envelope that keeps its money.** It does not spill into other envelopes. It has a target, an optional date, and a priority, and reaching the target ends it.
- **States.** A goal is active, paused, completed or archived. To the person a paused goal and one added as "Not saving for it yet" are the same: not being saved for, left out of the Goals total and tile and counted in one quiet line under it. Pausing "Vacation fund" to focus on "Car repair" stops new money going in and keeps the balance and history. Archiving a goal, envelope or bill, or reaching the end of one, keeps its history, and the money it held has no job any more, so it counts as Free to Spend from then; the archive and end views say how much before you confirm.
- **Pace.** For a goal with a date, Runway says what each income day needs to put in ("$110 each time gets you to $1,800 by June") and whether you are on track, in words.
- **Where a goal is held.** A goal can sit in a real savings account, or be a slice of money inside a checking account. Each account shows what it holds and the goals inside it ("Wealthfront Cash · $8,400: Emergency $5,000, Japan trip $2,000, Car $1,400, not yet given a job $0"), so the separation a bank's own buckets give lives in Runway and the account can stay one balance. Until the account is linked, you keep the number. Once it is, Runway compares what your goals add up to against the account's balance and says the difference in one line ("Your savings account has $120 more than your goals add up to"). It never moves money or changes a goal on its own.
- **Asked once after linking.** When a bank is linked and a goal or envelope is not in any account yet, Runway asks "Where are your goals and envelopes kept?" at the end of linking and as a quiet row on Home, one list with an account for each. A row left unset stays unset. "Ask me later" hides the Home row for 3 days and "Don't ask again" hides it for good (each item's sheet still sets its account); the choice follows the person to every device. This is what lets Free to Spend later be checked against the bank's balances.
- **Interest.** A goal in an account that earns interest grows by it on its own (see Rates and Scheduled Increases).
- **Taking money out.** Withdrawing from a goal records it and lowers the balance.
- **An item can become another kind: envelope ↔ goal, envelope ↔ bill, goal ↔ event.** "Make it a goal" ("Keep the money, save toward a target") or "Make it an envelope" on the item's sheet keeps its name, emoji, priority, account and Home pin, moves what it holds across that day, and asks only for what the new kind needs: a goal's target (an envelope's limit fills it once amounts show) and an optional date. Before saving it lists what won't carry over: the limit or target, a pay line that pays it first, another envelope's overflow into it, and at Link the shop rules that send spending to it, since a goal can't be spent from; after saving it opens those rules. The old item keeps its history and closes that day, and Undo puts everything back while nothing has happened since. An envelope that is over is covered first (Set what it holds now), and an item linked to a Horizon event changes there.
  - **Goal to envelope** with a target offers "Stop at $X" (on by default): the target becomes the envelope's stop limit, and only its date is listed as not carrying; off, the envelope has no limit and the target is listed.
  - **Envelope to bill** ("Make it a bill") asks when it is due (required), how often (monthly, every year or once) and how much, starting from its exact monthly amount, else its limit; its funding rule, limit, overflow and extras don't carry, since Runway works out what to set aside before each due date, and its shop rules pause as for a goal.
  - **Bill to envelope** ("Make it an envelope") asks how much goes in each month, starting from the bill's amount worked out for a month; its due dates and payments ahead, what it learned to match and its card don't carry, and past payments stay on the closed bill. A card's annual fee and a bill made from an open event's cost stay bills.
  - **Goal to event** ("Make it an event") asks when and what it will cost, starting from the goal's date and target, and the goal closes while the event takes its money; its funding rule, extras and group don't carry, since the event saves toward its cost on its own. A goal linked to or part of an event stays a goal.
  - **Event to goal** ("Make it a goal") asks how much and by when (optional), starting from the total of its costs and its day; its separate costs, date range and where the rest comes from don't carry, and nothing goes in until the person starts saving. Only an open event with nothing paid, no cost made a bill, no linked change and no goal drawn from can, and its row says why otherwise.

### Horizon, In Detail

*Plan and Track.*

**The owner's move, step by step**

1. **Nov 3rd, plan it.** Plan > 🗓️ Horizon > "Add to your horizon": 📦 Moving, around Jan 15th. Three costs: **Truck rental** $120 on Jan 14th, paid outside the plan (work covers it); **Movers** $600 to $800 on Jan 15th; **Storage unit** $100 a month from Feb 1st, no end yet.
2. **Put money toward it now?** $800 from Free to Spend. **Where does the rest come from?** "My pays before each cost is due". Before adding, the review shows the effect: the pays from Jan 15th on each put $50 toward Storage.
3. **See how far it goes.** Moving reads **$800 left · $800 set aside, $0 spent** and "Covers Movers on Jan 15th. From Feb 1st, Storage comes from your pays." The truck asks nothing of anyone.
4. **Dec 2nd, the quote is $600.** Movers > "Set the price" > "An exact amount" > $600, why "Got a quote". What changes, shown first: four pays (Jan 15th to Feb 28th) put $50 less. Now "Covers Movers, then Storage on Feb 1st and Mar 1st. From Apr 1st, Storage comes from your pays."
5. **Jan 14th, the truck.** Work pays for it, so Truck rental > "Mark paid" ("You pay it yourself, so nothing comes from Moving.") marks it at once. Moving's money doesn't move.
6. **Jan 15th, pay the movers.** Home's "To pay today" > Movers · Moving > "Add what you paid": the purchase form, pointed at Movers · Moving, with $600 filled in (the price is exact). Paid by Venture X > Add. **$200 left · $800 set aside, $600 spent.**
7. **Jan 16th, Storage becomes a real bill.** Moving's footer offers "Make Storage unit a bill". The bill form opens filled in ($100 monthly from Feb 1st, Moving's priority) and asks "Bring Moving's $200 with it?" Yes: Bills lists Storage unit holding $200, which covers Feb 1st and Mar 1st before any pay is asked.
8. **Moving is done.** The truck is marked paid, the movers are paid and Storage is a bill. Nothing is left, so Finish asks nothing, and Moving folds into Done: "Spent $600 · Storage unit is now a bill".

**The brother's surgery, step by step**

1. **Nov 3rd.** Plan > 🗓️ Horizon > "Add to your horizon": 🐱 Miso's surgery. **Surgery** $450 to $600 once on Dec 18th; **Medication** $40 a month from Jan 1st, 3 times.
2. **How it's paid.** Put money toward it now? "Not now". Where does the rest come from? "My pays before each cost is due". His pays before Dec 18th (Nov 13th, Nov 27th, Dec 11th) each put $200 toward Surgery, planned at $600, and each draft says so ("Surgery · Miso's surgery · due Dec 18th"). The pays after set aside $40 before each Medication date.
3. **A short pay.** If the Nov 27th pay can only give $120, the draft says Surgery is $80 short and Cover it offers what gives, lowest priority first, as for any bill.
4. **Dec 18th, the bill is $520.** On the Dec 11th pay's checklist, or on the item, he ticks or taps "Mark paid": "What did Surgery come to?" starts empty with "It varies, usually $450 to $600" as the hint; he types $520. **$80 left · $600 set aside, $520 paid.** The $80 stays with Miso's surgery and covers Medication on Jan 1st and Feb 1st, so his December and January pays drop their Medication lines; the pays before Mar 1st put in the last $40.
5. **Medication pays in one tap.** Each $40 is exact, so "Mark paid" marks it at once, with Undo on the toast ("Marked Medication paid · $40.00 from Miso's surgery").
6. **Done after the third Medication.** Every cost is paid, nothing is left, and the item folds into Done: "Paid $640".

**Goals and envelopes on the Horizon**

- **"Plan it on your Horizon"** is an action on a goal's sheet and on an envelope's sheet (only while it holds money). It asks "Which event?": "New event" first, then open events, searchable from 5.
- **A goal linked to an event keeps saving, and the event draws its costs from it.** A goal links to at most one event and an event to at most one goal; otherwise a plain message says which is taken. Linking adds the goal's target as the event's first cost (the goal's name, once, on the event's date, exact), only at that moment. A new event takes the goal's name, emoji and target date (asked for when the goal has none). The event lists the goal under "Saving for it" and the goal's sheet shows "Part of <event>" with an Unlink door; unlinking asks, nothing preselected, whether to "Remove the <goal> cost" or "Keep it as a cost of <event>" (a cost already paid or gone is simply kept). Both histories get a line.
- **Covering a cost.** Each cost is covered first from the goal's balance projected to its due date (money already held plus its planned contributions up to that day), then the event's own money; the event reads short only when both fall short. Free to Spend is never counted twice.
- **Paying a cost takes from the goal first, then the event's money, then Free to Spend.** The goal's history names the event and the cost; Undo restores each part, and is refused with a plain sentence naming the goal when it has since been archived or ended ("Wedding gift is closed, so its $400 can't go back to it.").
- **An envelope moves into an event** as one dated transfer and the envelope closes. The confirm says first what happens ("Groceries closes and its $120 moves to Sam's wedding"); the toast has Undo, which reopens the envelope while nothing else changed. A new event takes the envelope's name and emoji and asks for a date.
- **The nudge.** A dated goal that no event draws from asks "Know what it'll cost?" once today is within a quarter of the time from the day its date was set (never under 60 or over 365 days) of its date, until the date passes ("Sam's wedding is on Jun 6th. Plan it on your Horizon."); a tap opens the same step; "Don't ask again" keeps it quiet for that goal and date, and a changed date brings it back. It shows at the top of Goals and in Home's quiet slot after the Priorities nudge and before the Track invite.

**What an item is**

- **A Horizon item is an event with its own money.** A name and emoji (📦 Moving), when it happens (one date, shown as "around Jan 15th"; an end date when it takes a few days), a priority (Should to start, shared by its costs) and a list of costs. It is not a goal (a goal saves toward one number and keeps it) and not a bill (one amount on a schedule): it is several costs, some once and some repeating, paid from one pot that runs down in date order.
- **A cost is an amount, a name and a timing.**
  - **Once, on a date:** Movers, Jan 15th. *(Once Issue 37 lands, also "sometime in a window".)*
  - **Repeating from a date:** Storage unit, $100 a month from Feb 1st, on a bill's schedules and endings (Money Out, Endings).
  - **Exact or a range:** $600 to $800. A range is planned at the stance's end and always labeled ("Planned at the high end, $800"), as everywhere in Runway.
  - **Paid outside the plan**, for one cost (work pays for the truck): it is listed with its date and amount, asks for no money anywhere and never warns. It is done only when the person marks it paid, never just because its date passed.

**How it's paid: two questions, asked once for the item**

- **"Put money toward it now?"** An amount, from Free to Spend or from an envelope or goal, or "Not now". Money moved in is the item's from that moment and is spent first.
- **"Where does the rest come from?"**, four answers, nothing preselected:
  - **My pays before each cost is due:** each payment the item's money doesn't reach is spread across the pays before it, like a bill's "Spread across my pays" (Storage's first payment on Feb 1st over the Jan 15th and Jan 31st pays). The money they set aside sits inside the item.
  - **One pay I pick** ("The pay on Dec 31st"): that pay carries the one-time costs and a repeating cost's first payment; later payments spread over the pays before them. A cost due before the pay picked for it is paid from Free to Spend on its day and that pay puts the money back when it lands, like a bill paid early. It warns only if Free to Spend can't cover it that day.
  - **Outside the plan:** the rest comes from somewhere Runway doesn't plan (a gift, another account). The costs are listed with their dates; nothing warns.
  - **I'll decide later:** nothing is drafted, and where the money stops is a warning (below) until the person answers.

**Where it stands**

- **Three words: set aside, spent (Plan: paid), left.** *Set aside* is everything the item received (moves in plus confirmed pays). *Spent* is what its costs used. *Left*, the large figure, is the difference, and is never Free to Spend or a bank balance.
- **How far it goes is a sentence.** "Covers Movers, then Storage on Feb 1st and Mar 1st. From Apr 1st, Storage comes from your pays." The end of the sentence names the answer to the second question: "comes from your pays", "from the pay on Dec 31st", "is paid outside the plan", or "has no money yet". A range counts at the stance's end; the help says what the other end would cover.
- **A gap is a warning only when the person left it open.** Under "I'll decide later", the first payment the item can't cover is a warning on the item, in lookahead and on Home's warning row within 30 days ("Sam's wedding is $230 short on Dec 19th"), with two doors: "Put more toward it" and "Take it from my pays" (the pays before it, effect shown first). It never moves Home's headline date. Under "My pays" or "One pay" there is no gap (a short pay is the pay's problem, with Cover it); under "Outside the plan" there is nothing to warn about.

**Setting the price**

- **"Set the price" asks: an exact amount, or still a range?** Nothing preselected. Exact starts empty with the range as the hint; a range opens its two halves filled in, to narrow or move. Before saving it shows what changes (the covers sentence before and after, and each pay that moves), asks why (Got a quote, Price went up, Price went down, a note) and records it in history. It changes the plan from today; paid payments keep what they cost.
- Paying a range sets its price to what was paid, so a separate Set the price is never needed first.

**Paying a cost**

- **An exact cost is paid in one tap.** "Mark paid" marks it at the planned amount, its subtitle having said what it takes, with Undo on the toast, and asks nothing. If the item's left can't cover it, the tap opens one confirm instead that names the part coming from Free to Spend.
- **A range asks the real amount.** "What did Movers come to?" starts empty with the range as the hint (Runway's rule), "Paid on · Today".
- **Ticking it on a pay's checklist is the same mark**, paid from the item's money. A cost never asks which card paid it: a card charge is "Add what you paid" on Track.
- **Track has two ways, as bills do.** "Add what you paid" opens the purchase form pointed at the item and that cost (amount filled for an exact cost, empty with the hint for a range; the card is never assumed); the purchase lands in Spend and comes out of the item's left. Plain "Mark paid" is there too, for a payment that isn't a purchase worth logging (a transfer, a cheque): it comes out of left and adds nothing to Spend. Plan shows only "Mark paid" and never names a purchase or card.
- **Less than planned stays with the item; more comes from what's left.** If left would go below zero, the form says before saving how much comes from Free to Spend.
- **A purchase added from Spend can point at the item.** Runway asks which cost it pays, or "None of these" (it lowers left and pays no cost).
- **A charge that came first can add its own cost.** A bank or emailed charge sent to the item from its Which envelope? (paid before the cost was listed) also offers "Add it as a new cost": one tap adds a one-time cost named after the charge, at its amount and on its day, already paid by it, and its Undo takes the cost off with the link while nothing else on the item has changed since. The cost can be renamed afterwards. It isn't offered once the item holds 20 costs, or while the item has a change planned for a later day (the new cost would have to be written into that change too); the sheet then says why under its rows and points to adding the cost from the item's sheet, and picking the cost or None of these still works.
- **One cost, several purchases.** A one-time cost like "Moving equipment" can be paid by as many purchases or bank charges as it takes. A charge that isn't what the cost has left asks "Is that all of it?": That's all of it marks it paid at the charge, More charges to come counts it and keeps the cost open, showing "$240 spent so far" and asking only what the plan has left. A cost already paid can still take another charge ("Add to it"). The person says when it's done with That's everything: it settles at what the charges came to and moves no money, so whatever was still planned stays with the event, whether the charges came in under or over the plan. Every charge and the That's everything mark each have their own Take it back.
- **Where paying shows.** A cost due before the next pay sits on that pay's checklist under "Bills to pay" as "Movers · Moving"; due today or late, it joins "To pay today" on Home. Paying it from either place is the same action. An outside cost is marked from its own sheet (or the item's footer once its date passes), never from a checklist or Home.
- **Taking a payment back.** The paid row on the cost ("Paid Jan 15th · $600.00") opens a small sheet with "Take it back", which shows what it does to left first. On Track, when a purchase paid it, Take it back removes the purchase too and says so; removing the purchase in Spend does the same. Bills' own Mark paid is not changed by any of this.

**Make it a bill**

- **Only a repeating cost, and only by that tap.** "Make it a bill" opens the bill form filled in from the cost (name, amount or range, schedule, ending, the item's priority) with one question first: "Bring Moving's $200 with it?" — "Yes, it covers Feb 1st and Mar 1st" or "No, leave it with Moving" ("No, make it Free to Spend" when no other cost is open), nothing preselected. The footer primary is the next step once every one-time cost is paid and a repeating cost remains.
- **From that day it is an ordinary bill.** The money brought along covers its next payments before any pay is asked. The item keeps the cost's earlier payments in its history and shows the cost as "Now a bill · Storage unit", a door to the bill. Undoing it is the bill's own Remove; the item does not take the cost back.

**Changing and removing costs**

- **A cost's Change** edits its name, date or repeat, ending, and whether it is paid outside the plan; its amount changes only through Set the price, so the cost has one place for each. Any change that moves a pay shows its effect first and applies from today.
- **A pay can put extra toward a Horizon item, from either side.** From the item ("Put more toward it", "A coming pay") or from a pay ("Add to this pay"), the person picks one pay, said by its date, income and amount, and how much it puts in on top of the item's costs. A pay with no room for it says so and the put is not offered; a pay with only part of the room says the part it will really put in. The put shows what it changes on the pays, and warns of the plan's shortfall only when the put creates or worsens it. It can be taken off the pay at any time, and every put and removal has an Undo. The item's sheet lists what the pays put in beside its other facts.
- **The item's Change** edits its name, emoji, date, priority and the answer to "Where does the rest come from?", with the effect on the pays first. "Put more toward it" adds money from Free to Spend, an envelope or a goal, or from outside the plan (a gift toward the move, which counts in set aside and takes nothing from Free to Spend).
- **Remove this cost** confirms with its name and date ("Remove Movers, Jan 15th?") and drops its lines from every coming pay. A cost with a paid payment can't be removed: a one-time cost is taken back first, and a repeating one is ended instead (its paid payments stay). The last cost can't be removed; the item offers "Call it off" in its place.

**Finishing or calling it off**

- **Done.** An item is done when every cost is paid (an outside one marked paid), ended, or a bill; it says "Everything is paid or a bill" and offers "Finish". If money is left, Finish asks where it goes, nothing chosen: Free to Spend, an envelope or a goal. If nothing is left, it finishes without a question.
- **Calling it off** ("Call off Moving") is for an event that won't happen. The confirm names what changes: unpaid costs leave every coming pay, paid ones stay in history, and any bill it made stays a bill. Then the same "where does what's left go" question. When the event holds linked changes that have not started (Eating out $80 → $40 from Nov 13th), it also asks, nothing preselected, whether to cancel them too ("Eating out stays at $80") or keep them on their own, not part of the event; finishing never asks, since finished means it happened, and a change that has happened or is no longer planned is left alone. The toast carries an Undo that reopens the event only: cancelled changes stay cancelled ("Its changes stay cancelled."), kept ones come back linked.
- **Bring it back.** A called-off item can be brought back any time from Done. "Bring it back" shows first which costs plan again, then asks about the money when it left the item: "Bring the $800 back to Moving?" (it comes back from where it went, Free to Spend or the envelope or goal) or "Start Moving at $0", nothing chosen for you. Money it kept held is still its own and asks nothing. The pays now carry are shown for the answer chosen, then it reopens from today.
- **Done and called-off items are for looking up**, folded behind "Done · N": what each cost was planned at and cost, the bill it became, and where its money went. A finished item gets no new costs; taking back a paid mark on it reopens it, open again until that cost is paid.

**Changes to the plan that belong to an event**

- **An event can be only changes.** "Add to your horizon" no longer needs a cost: with none it skips "Put money toward it now?" and "Where does the rest come from?", the sheet reads "2 planned changes" in place of a left figure, and there is no total cost, cover line or shortfall. The event is what groups what changes around a date (Rent stops on Dec 31st, Groceries drops, a new pay starts).
- **"What changes" lists the linked changes** after the costs, in date order: the item, what changes, and "From Jan 1st", or "Happened Jan 1st" once the date is past (a stretch has happened once it is back, the day after its last day). A linked line opens a small sheet with "Unlink from Moving"; the change stays in the plan. "Plan a change" under the list opens a picker of pays, bills, envelopes and goals (searchable from five) and then that item's change form with "Part of" already set to the event, so a change planned from the event is one tap in.
- **A link only groups for viewing; it never moves a date.** A change belongs to at most one event, is linked when it is saved (Changing the Plan), and unlinking or linking writes a History line on the event ("Linked Rent: Amount $3,800 to $3,400, from Jan 1st, to Moving.").
- **A changes-only event finishes itself:** once every linked change has started, and every stretch is back (the day after its last day), it moves under "Done · N" with "All its changes happened". It is worked out each time and never written, so a change linked later brings it back. A change dated today counts as happened at once. A linked change that will never happen (its item was archived or ended first, or a later change from the same day replaced it) reads "No longer planned", stays until it is unlinked, and no longer holds the event open.

**At Plan level, the words**

- "Paid", never "spent"; "Mark paid", never "Add what you paid"; no purchase, card, Spend or receipt anywhere in Horizon. Everything else (set the price, put more toward it, make it a bill, finish, call off) reads the same at both levels.

**Where it shows**

- **Plan > 🗓️ Horizon**, after Goals: open items, soonest next date first, each with one line (a gap, else the next cost due, else the soonest unpaid payment however far off or outside the plan, else "Nothing due yet") and its left. Done folds below.
- **Days > Add expected money:** "A bill or one-time cost" (the old "An expense coming up") and "Something with several costs", which opens Add to your horizon.
- **Income days:** each cost a pay funds is a draft line named "Movers · Moving" with its reason ("Moving's $800 goes to the movers at the high end, so this pay starts on Storage."), steerable like a bill's line. A cost the item's own money covers never appears on a pay.
- **Lookahead:** each payment on its date and, under "I'll decide later", where the money stops.
- **Home:** due and late costs in "To pay today"; a gap within 30 days on the warning row, on its own line.
- **Priorities:** one row per item, carrying its priority for all its costs.
- **Free to Spend's detail:** one row, "Held for Horizon", each open or kept-held item's left.

### A Charge and a Horizon Cost, In Detail

- **Two ways to tie them.** From the cost, Add what you paid at Link lists the charges from your bank that could be it; from a charge, Which envelope? lists Horizon items beside the envelopes and, for an item with unpaid costs, asks which cost it paid. Either way the charge is linked to the cost, which is marked paid, with an Undo.
- **The list reaches today.** It shows charges from two months before the due day (or before today, if that is earlier) to ten days after it (or today, if that is later), so a deposit charged today for a cost due months away is there. Bank moves and card payments never are. Each row says where the charge sits now ("In Groceries", "In Needs a home"), and the first row says "Closest match" when its amount is the cost's or within 5%.
- **A different amount asks first.** "This charge is $16.40; Storage unit is $100.00." with Mark paid at $16.40 or Pick another. A payment is never part paid.
- **A purchase typed first waits.** When the bank's charge is not in yet, the purchase says "Waiting for your bank's charge" and merges with it when it arrives: the cost's mark moves onto the charge.
- **Taking it back** sends a bank or emailed charge to Needs a home, and a typed purchase is removed. No "Always do this" offer follows a charge sent to a Horizon item.

### Changing the Plan, In Detail

- **Anything can change:** an income source, a bill, an envelope's amount or timing, a goal's contribution, a priority.
- **Every change says from when.** Choose one of:
  - this income day only
  - from this income day on, or from a date ahead
  - for a stretch, either the next N income days or until a date, after which the earlier amount returns on its own
  - end it
- **A dated change can be part of an event.** A pay, bill, envelope or goal change that starts from a date (not "Just this income day", and not a rename or other change that moves no money) offers "Part of": an open Horizon event or "Not part of an event" (the default). The change and the link are saved together, the event's date is never touched, and a person who planned the change from an event's "Plan a change" finds it already picked.
- **An item's sheet shows what is coming, and each change can be opened.** A tinted "Coming changes" row near the top names the next one ("$80 → $40 from Dec 1st") or counts them ("3 coming changes"), and opens the list in date order, each in the one change wording ("Paycheck: $3,800 → $3,400 from Jan 1st", "Eating out goes back to $300 after Mar 1st", "Streaming ends after Dec 31st"). Each change opens its own sheet: what changes, from when and until when, which event it is part of, "Tie to an event" (or change or untie it) and "Cancel this change" while it has not started. "Plan a change" on the item's sheet asks what will change (a new amount from a date, a different amount for a while, stop on a date, pause a pay, stop saving for a goal) and opens the form already on that choice; "Change" stays for edits from today. A new pay, bill, envelope or goal can start later and be part of an event, and an event's "Plan a change" offers "Something new". Days names each change on its day ("Eating out goes to $40") and folds more than three into one "5 things change" row. Amounts are hidden like every figure.
- **A foreseeable change shows up early.** A change that starts in the future ("from Mar 1, rent goes up $75") appears in lookahead now, so the days it affects show it before it arrives.
- **A planned change is visible where you look ahead.** The Days calendar marks each future day a pay, bill, envelope or goal changes, and the day a stretch ends and the earlier amount returns, and the tapped day lists each change ("Rent · $1,250 → $0", "Gym returns to $40"). An income day that differs from the pay's previous one because a change starts or ends between them says so in one quiet line, "Different this time: Rent stops · Gym returns", which opens the list. Only changes a person made count: an item's first version, a day's own choice and a bill's timing do not.
- **A pay can be paused.** "Pause it" on a pay's sheet is the change form with $0 for a while, then back; the pay's days stay on the list at $0 (the lookahead sees a pay that still has days, so a pause that resumes never reads as income ending), and the plan shows what that $0 leaves short as it would any lower pay.
- **A change shows its effect first.** Before you confirm, each upcoming income day shows what it would assign before and after. A new Horizon item, a set price, a changed cost and a changed "comes from" show theirs the same way, and Cover it applies when a pay comes up short.
- **A new bill shows who pays for it.** Add a $200 bill that runs six months and lookahead shows which income days it leaves short, and by how much. "Cover it" lists the envelopes and goals with room to give, lowest priority first, and lets you pick: "Vacation fund, $150 less for the next 12 income days". The picks are ordinary temporary changes and nothing applies until you confirm.
- **New income shows where it would go.** Add an income that starts on a date, or a raise, and "Put it to work" proposes where it would go, highest-priority gaps first, as ordinary changes you can edit.
- **Later, in plain words.** Describing a coming expense or income in a sentence will produce the same proposals. Until then, forms produce them.
- **Returns are visible.** When a temporary change ends, the draft that restores the amount says so ("Vacation fund returns to $300 this time").
- **A reason is optional** on every change, in your own words.
- **A confirmed income day does not move when the plan changes.** The plan changes the days that are still to come. To fix a confirmed day, you correct it, and the correction is recorded with the original still viewable.

### What If, In Detail

- **A scratch copy of the plan.** Start a what-if and change anything: the hours of an hourly job for a week, an income amount or range, a new or ended bill, an envelope's amount, a goal's contribution, a job that ends early. The real plan is untouched.
- **The effect shows across the coming days.** For each upcoming income day: what is assigned to each envelope, which bills are covered, Free to Spend, and how far ahead the plan holds. The real plan sits beside it for comparison.
- **Keep it, apply it, or drop it.** A what-if can be saved under a name and revisited. Applying one turns each of its changes into an ordinary change with its own "from when" and note, recorded in history. Dropping one loses nothing.
- **Hours are a first-class question.** For an hourly source the what-if asks about hours directly ("What if I work 30 hours this week?"). A source that is not hourly is changed by amount, range or dates.

### History, In Detail

- **Change log.** Every change to the plan: when it was made, what it was, from what to what, which income days it covers, and your note. The starting point, moves between levels and applied what-ifs are in it too. Filter it by an item ("Vacation fund") or by dates.
- **Each confirmed income day is kept as planned and as confirmed.** The draft as it stood when you confirmed the day, the income that arrived and its date, every amount you confirmed, the differences with their notes, and any corrections after (a correction is kept with its day, not in the change log). Beside it, what happened in each envelope: assigned, spent, left.
- **An envelope's History reads like a bank statement.** Each pay's money in, every purchase (its share of a split one), a refund, a move in or out and the starting amount show their amount, with what the envelope held after it under it ("$412.50 left", or "$18.00 over" in red); a goal's says what is saved after each, a Horizon item's what it holds. Plan changes sit between them by day with no total, a purchase you edited says "Edited" on its own row, and a move shows once, as its money row, still opening Take back. When older months are summed up, one "Brought forward" row stands for them where they fall, so every total adds up. The envelope's Purchases this month shows the same total under each purchase. A bill's History has none, since a payment just empties what was set aside.
- **Plan as of a date.** Open the plan as it stood on any past date, read-only: income sources, bills, envelope timing, priorities and goals. Answers "how was I handling my money three months ago?"
- **Ending is not erasing.** Ending a bill, envelope or goal keeps its history. Deleting your whole plan removes everything.

### Importing and Linking, In Detail

- **What comes in.** Transactions from a bank's CSV file (Track), or balances and transactions from linked accounts (Link). Linking is read-only: where your bank supports it you sign in on the bank's own site, and otherwise in the linking window of the service that connects it; either way Runway never sees or stores your bank username or password, and you can cut the connection from your bank at any time.
- **Linking joins what you already added.** Signing in at a bank brings everything you hold there at once (at Capital One: both checking accounts and the card). One screen, "Is this one of yours?", has a row per account the bank sent ("Capital One Venture ••4821 · $312 owed"), each set to its best guess from the bank, the kind of account and the last four digits: one of your cards or accounts, "Add as a new card" (or account), or "Don't bring in". Nothing joins until you confirm. A card or account that joins keeps its history, due day, reserve and the bills it pays; an account takes the bank's balance from then on (below). A card or account the bank can't link stays added by hand and works as before.
- **Link from where you are.** Each card's and account's sheet has a "Link to your bank" row ("Linked · updated 2 min ago" once it is), which opens the bank's sign-in with that card or account already picked on "Is this one of yours?". Adding a card or account at Track asks how first: link it from your bank, or add it yourself. Settings → Tracking and linking → Link links everything at once. Linking any one account or card takes the plan to Link; what is not linked keeps working by hand.
- **Linking is a starting line.** A link brings in the last 30 days, and everything dated before the day you linked is history: not counted in Free to Spend or any envelope, never asked about, and never placed by a rule. What you started with already covers it, so linking never moves Free to Spend. One you had already put in an envelope by hand is never removed: when it matches a purchase you typed before linking, the two are merged on their own, with an Undo in Done for you, when it is clearly the same one, at any age, and otherwise Needs a home asks under "Might be in twice". Purchases from the day you link on count and wait in Needs a home. _Not built yet:_ choosing another starting day.
- **A linked account's balance is the bank's.** Once the bank has sent a figure for a linked account, that figure is its balance, dated the day the bank gave it, and every later figure the bank sends replaces it without asking. Its sheet has no "Update the balance" and says "From your bank, Nov 7th"; an account the bank has not sent a figure for yet, or one that is no longer linked, keeps the balance you typed. Once Free to Spend comes from your bank, its screen no longer offers Change what you started with or Check your balance, since there is nothing typed left to correct. On a goal, what is saved counts the money it holds even when nothing more is going in, so a goal held in a linked account reads "$6,100 of $8,000 saved" in its group too. Choosing which account holds a goal or envelope shows each account with its bank's logo, its name, and the bank with its last four digits under it.
- **At Link, Free to Spend comes from your accounts.** Once a linked account has a balance, Free to Spend is the cash in the accounts that count (the bank's figure, or the balance you typed for an account you haven't linked), less what is committed (bills funded, goal money in those accounts, the card reserve, pending charges) and what sits in envelopes: the same figure Where your cash is ends on. Any difference from what the ledger counted lands in Free to Spend, and nothing is moved into an envelope or goal. The first time, Home shows a quiet row "Free to Spend now comes from your bank" that opens the old figure, the new one and why they differ, read once with Got it. While a counted account has no balance at all, Free to Spend stays the ledger's figure.
- **A merchant is a hint, never the answer.** A big-box store or an online marketplace sells everything, so Runway does not choose an envelope from the merchant alone.
- **Nothing is sent anywhere until you say so.** Until a rule covers it, every new purchase waits in **Needs a home**.
- **What Runway applies on its own.** A purchase that matches a bill (merchant, amount and date) marks that bill paid. A purchase a rule covers goes to that rule's envelope and follows the envelope's spill-over chain; when it still takes the envelope below zero, its Done for you entry offers to take that part from Free to Spend, move money in first, or leave it over. A card payment settles against the card reserve. A move between two of your own linked accounts (A to B) is a transfer: never spending, never income, and it ticks the "Move to B" item. A move or a payer you confirmed by hand is remembered: the same move later pairs on its own when two could fit, and a deposit from a payer you linked before links on its own to that pay (a raise is fine), each recorded in Done for you with an Undo; an account's or a pay's sheet lists what is remembered and lets you forget it. Everything else goes to **Needs a home**.
- **Done for you.** What Runway does on its own (a match, a link, a pair, a rule's placement, a charge matched to a bill, an autopay mark, history turned at linking, a pending charge the bank dropped, an item ended after its last day) never raises its own toast. Each is recorded in a quiet list kept 30 days, opened from a clock beside the eye on Home's title line, with a small dot while something there is unseen; opening Runway when new ones came in shows at most one toast ("Runway sorted 3 things for you", with View), from any screen. Each row leads with the store's logo (or the envelope's emoji) and a small mark for what was done, so the list can be skimmed. Each entry opens on a picture of what happened, says why and how long ago, offers a way to the purchase, rule, bill, goal, envelope or account moves it names, and an Undo named for where things will end up while it can still run (the tap checks again; a rule's Undo says the charge stays in Free to Spend whenever Needs a home would not show it: while "I'm not sorting yet" is on, or for a charge from before you started sorting); an undone entry is crossed out and says when you undid it; one that changed since says it can no longer be undone, and one with no Undo says how to take it back (an autopay mark: Mark not paid on the bill) or that there is nothing to undo. It is a record, never a warning: anything that needs you stays in Things to fix. Your own taps keep their Undo toast.
- **A rule says when, and where to.** A rule has one or two conditions and one envelope: this merchant ("Chipotle → Dining"), this kind of place ("any restaurant → Dining"), everything on this card ("everything on the Walmart card → Groceries"), or a kind of place on one card ("restaurants on the Citi card → Dining"). When two rules fit, the most specific wins: a merchant rule, then a kind of place on a card, then a kind of place, then a card. A kind-of-place rule never catches a store that sells everything (Walmart, Target, Amazon) or a merchant marked "varies"; those always ask.
- **Rules are yours, and made from a real purchase.** Each Needs a home card has "Always do this", with its conditions filled in from that purchase (this merchant, this kind of place, this card) for you to tick; each tick catches purchases on its own, so "Gas" and "Everything on Citi" send any gas purchase and every Citi purchase. Choosing an envelope for a bank or email purchase keeps its sheet open with "Always send Petco to Pet Care" (its store, card or kind, nothing saved until you tick and save; "Not now" stops the sheet staying open for that store), and the same row stays on any purchase you placed by hand, so a rule can be made after the fact. After three sends in a row to the same envelope the row says so instead. Rules work on purchases read from email too, at Track and Link. Every purchase a rule placed says which ("Went to Dining: your restaurant rule"); an item's History shows each purchase as its merchant, amount and day, with "By your rule" as a quiet note, and the Rules screen lists them as sentences, grouped by card, each opening its own sheet to change or remove it. A rule can also start on the Rules screen: "Add a rule" lists the stores you buy from most (how often and on which card), or everything on a card, or a kind of purchase, and you pick the envelope. A rule whose envelope was archived, ended or turned into a goal is paused and listed first under "Needs a new envelope" ("Groceries is a goal now"); purchases it would have sorted wait in Needs a home. Tap Select at the top, or press and hold a rule, to change the envelope of several, have them ask you every time, or remove them, each with one Undo. Turning an envelope into a goal brings you here with its rules already picked and one line saying why. Rules never chain: a purchase uses only its most specific rule, and a paused one still holds its purchases rather than passing them to a broader rule; removing a rule says when a broader one will take over its purchases. At Link, Home shows a quiet row for them when nothing more urgent is on it.
- **Needs a home is quick to clear, and never has to be.** One card per purchase, the likely envelopes first, a tap to assign, a split for a mixed cart, and "Keep in Free to Spend" for one that needs no envelope, which takes it off the list with an Undo. While a purchase waits, it already comes out of Free to Spend, so nothing is wrong if it waits; sorting it only makes an envelope's number exact. The list is ordered quickest first: moves and card payments ("Checking to Savings", "Payment to Visa"), then money in, then "Might be in twice", then charges. "Select" on Charges ticks several and keeps them in Free to Spend, or puts them in one envelope, with one Undo that returns exactly those. Nothing offers "Leave it out of spending" at Link: Free to Spend follows the bank balance there, so it could not be honoured. Money in waits only when an answer changes something: a refund that likely returns a purchase that went to an envelope or goal, a pay day close by, or a likely move between accounts. Any other deposit (a one-time withdrawal from a brokerage, a refund of something paid from Free to Spend) is simply counted, never asked about; Spend's Refunds filter finds refunds. Every deposit and refund is listed under Spend's "Money in", and Home's Free to Spend breakdown shows "Money in this month" with its total, so whatever raised Free to Spend is one tap away; a deposit's sheet says it is already in Free to Spend and offers "This was a pay", which plans it as a one-time pay so it can fill envelopes. Money in on a card never offers a pay day: it is a card payment, a refund or a payment from an account Runway doesn't see. **"I'm not sorting yet"** (Settings, at Link) keeps new bank charges out of the list while it is on, still counted in Free to Spend; turning it off starts fresh, so only charges that arrive after wait. Money in and moves between accounts still ask either way.
- **Money still on its way is not counted.** At Link the bank's balance leaves pending money in out, so Spend's Money in lists it under "On its way" and Home's Free to Spend breakdown adds an "On its way" row ("$X · not counted yet"). Neither the "Came in" total nor the daily push counts it. A deposit that a pending charge of the same amount may be the other side of waits with it ("Waiting for Checking to clear"). Once the bank settles it, it counts, or pairs as a move between your accounts. A card payment both sides of which the bank flags, when each has one candidate, pairs itself with an Undo.
- **Pending becomes posted in place.** A pending charge shows as pending, and when it posts it settles into the same purchase, never counted twice. When the bank drops a pending charge (a hold released, an order cancelled), it stops counting at once: one still waiting just goes, and one you had placed goes with a note saying where its money went back ("It no longer counts, so its money is back in Gas."), recorded in History. A bank that posts the charge under a new id without naming the pending one gets the same result when the match is clear (same account and merchant, within 10 days, close in amount): the posted charge takes the pending one's place, envelope, note and receipts included; anything less clear waits in Needs a home.
- **Deposits are matched to income days.** A deposit that fits a coming income day (the amount within its range, the date near it, early or late) is offered as that day's money. One that does not fit asks where it came from: a pay line, or one-time income.
- **Everything applied can be changed.** Reassign a purchase, split it, or mark it a refund, and the envelopes recalculate.
- **Reconnect, add accounts, and one link per bank.** A bank that stopped syncing shows Reconnect (on Home, in the card's or account's sheet and in its Settings sheet) instead of Refresh, never both. Before Plaid opens, the screen says to pick every account at that bank now, because linking the same bank a second time can disconnect the first link; a bank already linked is listed there with "Add accounts to" it (or Reconnect when it needs that). Adding accounts to a live link, from there or from the bank's Settings sheet, asks only about the new ones on "Is this one of yours?"; any left unplaced are offered later as "Pick where 2 new accounts go". Adding a credit card as new says it starts owing its balance, which comes out of Free to Spend, and the end screen totals it.
- **Unlinking** stops new data and keeps what already came in. Your plan keeps working.

### Credit Cards, In Detail

- **Cards are part of tracking.** Like purchases, cards appear once you track spending; at Plan they are hidden, not disabled, and a bill marked paid reads as paid in cash. Starting to track again carries what each card owes forward on "Where is your money now?", where each card's amount can be corrected.
- **Each card is its own.** A card is named by who issues it (Chase, Capital One) and, when it has one, its own name ("Capital One Venture X"). Each keeps its own reserve: what was charged to it and not yet paid, shown as "Waiting to be paid". Plan > Cards lists them.
- **A card purchase moves money, not the account.** The amount comes out of its envelope as any purchase does, and moves into that card's reserve, while the cash stays where it is. "Paid by" on the purchase form picks the card, starting from the one used last.
- **Free to Spend changes as if you paid cash.** Pay $40 of groceries in cash and your money on hand and Groceries each drop $40, so Free to Spend stays put. Charge it to a card and your money on hand stays put while Groceries drops $40 and "Waiting to be paid on cards" grows $40, so Free to Spend stays put the same way. Paying the card later lowers money on hand and "Waiting to be paid on cards" together, so Free to Spend does not move then either. The Free to Spend sum says this in a help icon beside each row.
- **A card is due on a day each month.** Each card can have a due day (the month's last day when the month is shorter). Its sheet and rows say "Due Nov 14", and within 7 days of it, with money waiting, "Due in 3 days".
- **Cards on Home.** Home lists up to four cards under Free to Spend, one wide row each with what it waits for, due soonest first, and "See all" opens the rest. A card due within 7 days with money waiting joins Home's warning row ("Chase is due Nov 3 · $120.00 waiting"), a door straight to its Pay off.
- **A warning that sticks until the card is paid for.** A card's warning stays past its due day until a payment in full or of the minimum, or until the next due day is within 7 days; then the warning moves to it and says "Not paid by Oct 14". A payment of only part leaves the warning up.
- **A payment says what it covered.** Pay off starts at everything waiting, which is paid in full; below that, "This is the minimum payment" marks the minimum, and anything else is part. Each pays for one due day: the last one if it is still unpaid, else the next.
- **Paying part of a card changes nothing else in the plan.** What a card owes is already set aside, so any payment lowers your cash and the card's balance by the same amount and Free to Spend stays put; the unpaid rest simply stays set aside. Interest and planning a payoff belong to cards carried month to month, later.
- **A card's history.** The card's sheet opens its history: each purchase and bill charged to it and each payment, newest first, by month, each with what the card owed after it. Adding, changing, archiving and paying a card are in the change log too. A payment can be taken back there.
- **A bill can be paid by a card.** A bill says which card it is usually charged to. Marking it paid moves its amount into that card's reserve instead of out of your cash.
- **Paying a card off is one step.** Open the card and tap "Pay off": the amount starts at what it waits for, and you change it to the statement if it differs. Your cash goes down and the reserve with it, so Free to Spend does not move. Paying more than the card waits for says how much more comes out of Free to Spend before you confirm. Every payment has an Undo on its toast, and the card's history lists every payment, each of which can be taken back there (append-only: taking one back writes a move that cancels it). A card paid more than it waited for reads "Paid $X ahead" until new charges use it up.
- **What a card owed before.** Adding a card asks what it owes right now, for what you charged before you started using Runway; that is set aside from the start.
- **A card's annual fee is a bill the card keeps.** A card can have an annual fee and the date it is charged next. Each fee is a yearly bill named after its card ("Capital One Venture X annual fee") in the "Card annual fees" group on Bills, saved up across the pays and always paying itself from its card. Only the card changes the fee, its date or the bill's name: changing them updates the bill from that day on, and clearing the fee or archiving the card ends the bill, asking where any money it holds goes. On Bills the person sets the group's and each fee's priority and which pay carries it, and nothing else; the group cannot be renamed, given an emoji, chosen for another item or archived. At Plan the fee bills keep counting and their sheets say they follow the cards.
- **Linked cards show the gap.** If the card's statement balance differs from the reserve (a pending charge, interest), Runway shows the difference and leaves the choice to you.
- **At Link, a linked card's figure is the bank's.** What a linked card holds back is what its bank says it owes, posted and pending, never Runway's own sum, so a payment the bank processed shows as paid even when Runway never paired it, and interest and fees count without being placed. Nothing moves when this differs from what Runway had counted: Free to Spend is read from the bank at Link, so the bank's figure simply applies. At Track and Plan a card's figure is still what Runway counted.
- **"I started a payment" at Link.** A card read from its bank has no Pay off, since Runway can't pay it: the card's one button notes a payment the person started at their bank, with the amount (the statement balance, the balance now or the minimum one tap away, never more than the card owes, and none of them once it owes nothing) and the day. The note waits under the button ("$412.00 on its way" over "Started Nov 15th", "· left your account" once it has, "· not showing yet, Runway waits until Nov 29th" past seven days) until the card shows the payment, then goes away by itself; a tap on it removes one never sent. Runway waits two weeks: a payment the card hasn't shown by then stops counting, so one that never went through can't hold money back for good. The card's row on Home and Cards says "$412.00 on its way" too. Once the money has left the person's account the card stops holding it, so Free to Spend never drops twice.
- **At Link a card warns while its statement is unpaid (owner, card due tomorrow).** A card read from its bank warns when what its latest statement asks is still unpaid and the due date is within 7 days or past: the larger of the unpaid minimum and the statement balance, after the payments the bank shows since the statement and any the person started. A card paid in full each month therefore shows until the statement is paid, and goes quiet the moment the bank shows it paid, while new charges since the statement never warn. A working link whose bank shares no usable statement (none yet, no agreement, or no due date) warns by the card's own due day instead, where each credit the card shows and each payment the person started pays for one due day, as the minimum would, since a payment from an account Runway can't see leaves no other trace. A broken link stays quiet: its last statement is stale and the link already asks to be fixed. A payment that posts on the statement's own day is already inside that statement. A bank that asks for agreement keeps its "See your minimum payment" offer open (no Not now) and the card's row says "Minimum not shared" while money waits.
- **A linked card knows its minimum.** Where the bank shares it, a linked card shows the minimum payment and the last statement balance on its sheet, the minimum on its row and in Home's warning ("Chase is due Nov 14th · $35.00 minimum, $412.00 waiting"), and Pay off offers Minimum and Everything waiting as amounts to tap; paying at least the minimum counts as the minimum. The minimum shows only for the due date it belongs to, follows the bank even when Runway already counts that due date as paid, and disappears once the bank shows a payment of at least that much since the statement. The card's due date follows the bank, with a line on its sheet saying so, and the date the person typed comes back if the card is unlinked. A bank that wants the person's agreement first offers it as something new on the card ("See your minimum payment", what it covers, "Not every card has one", Agree or Not now), naming the other cards on the same sign-in it covers, or saying the card is on its own sign-in when the bank has another one; agreeing never asks the person to pick accounts again. Once the bank answers, the sheet always says what it said: the minimum and its due date, "Paid" with the payment it saw since the statement, nothing to pay, or that the bank doesn't share this card's minimum. A card added by hand works as before.

### Notes and Receipts, In Detail

*Track level.*

- **Group purchases into an expense.** A $40 flight, a $12 bag fee and a $200 hotel can be one "Chicago trip". Grouping adds a label, not a balance change. Open any purchase in it to see the group: what it comes to, from when to when, and each purchase. Removing a group keeps its purchases. Every group is listed on Spend, so one can be found without opening a purchase, and an emptied one can be removed.
- **A Horizon item is not an expense group.** A group only labels purchases; an item holds money. A purchase can be in both.
- **Add context.** A link to an order page, a long note, photos or screenshots, on a purchase you added by hand, imported or linked.
- **Details are kept as text.** An order number, a date and an itemized breakdown read from a receipt or order page are saved as text with the purchase. Reading a receipt runs only when the person taps "Read a receipt" on a new purchase and chooses a photo; the screen says what is sent first, and a photo added as an attachment is never read.
- **Receipt images are kept until you remove them.** A photo or screenshot stays sealed on your purchase until you remove it, or remove the purchase or the plan. You can download one at any time.

### Notifications, In Detail

*Next Steps.*

- **Off until you turn them on, one switch per kind.** Whether this browser receives notifications from any of the site's apps is set for the whole site; Runway only asks for the ones it sends.
- **A notification never says an amount, a name or a merchant.** "Money arrived. Ready to confirm." "A bill was paid." "A bill is due tomorrow." "Income is expected today." Opening one goes to the day or the bill, where the details are.
- **Four kinds.**
  - *Money arrived:* a deposit matched an income day, and the day is ready to confirm. Needs a linked account.
  - *A bill was paid:* a purchase matched a bill. Needs a linked account.
  - *A bill is due tomorrow.* Works on Plan, with nothing linked.
  - *Income is expected today.* Works on Plan, with nothing linked.
- **Matching happens on Runway's servers,** so it works when the app is closed. It uses the same rules as when you open the app, looks only at purchases that have posted, and never changes a purchase you assigned yourself.
- **Each event sends once,** even if the bank reports it twice.
- **Alerts are the one way to hear about an amount, and the push still never says it.** At Track and Link you can set up to 50 alerts on Free to Spend and on each envelope (half left, a quarter left, runs out, or an amount); each goes off once as the figure falls to its line and again only after the figure has climbed back above it; changing an envelope's amount moves its share lines without setting them off. A Free to Spend alert's push says only that one of your alerts went off; an envelope's can add the envelope's name on the lock screen, and amounts never show.

### Wallet Card, In Detail

*Next Steps.*

- **One card in Google Wallet, off until you add it.** Settings, under "Google Wallet", has a "Wallet card" row (at every level) that opens what the card shows and one button, "Add to Google Wallet". It works with Google Wallet on Android.
- **The front is Free to Spend and your pinned envelopes (up to four).** Pin them from an envelope's sheet or from Home; with none pinned the front is Free to Spend alone.
- **The front also says what needs you, in one line: the bills and cards Home asks about (owner, card due tomorrow).** "Rent due today · Venture X due tomorrow · 3 new purchases": the bills on Home's "To pay now" card and the credit cards Home warns about (due within 7 days, or past due and not paid), three named and then "and 2 more", with no amounts. Google Wallet's front can't be tapped, so the back has a link for each one ("Pay Rent", "Pay Venture X") that opens Runway on that bill or card. At Link a card warns while what its statement asks is unpaid, so a card you pay in full shows until the statement is paid, not only until its minimum is. The card refreshes at local midnight, so a bill that becomes due today shows that morning.
- **The back is the rest:** your other envelopes, your accounts and when money next comes in, then all your money. At Track and Link it also lists your cards (each card that owes something, with what it owes and its due day, soonest first) and recent purchases, with how many are new since you last opened Spend.
- **Cards and accounts carry your own names, never the bank's (owner, at a glance).** "Venture X · $412 · due Dec 14th", "Joint · $2,140": the bank's name is taken off the front of a name, and an account named only by its number reads "Checking" or "Savings". Accounts are the ones counted in Free to Spend, the ones your bills and cards are paid from first.
- **The settings screen shows the card, not a description of it (owner: "less text or more illustrations").** A Front | Back switch over a picture of the card drawn with your own figures, masked like any other amount until you show them.
- **"New" counts from the last time you opened Spend,** not from the last time you looked at the card, so it stays honest if you check the card often.
- **Google keeps a copy of what the card shows,** amounts and the names you gave your envelopes, cards and accounts, and anyone who opens your Wallet can see them. It never shows your bank, stores or account numbers. The screen says so before you add it. The card updates within a minute of a change.
- **Turning it off blanks the card.** "Turn off the card" asks first, then Runway stops updating it and Google blanks its figures. Google keeps it under Expired passes until you remove it there.

### Privacy and Security, In Detail

- **A plan belongs to one person.** Income, bills and goals are visible to that person's account only. There is no shared household.
- **Amounts stay hidden until you show them.** Every figure is masked on this device until you tap the eye, forms included: a folded answer, a notice and a footer reason are masked too, and only the field you are typing in shows its value. While hidden, a warning about the plan names neither an amount nor an item; one row says "Something needs a look" and shows amounts when you tap it.
- **View-only access may come later,** so a person can let someone else look at their plan without changing it.
- **Sensitive details are encrypted.** Names of sources, bills, goals, envelopes and accounts, amounts, balances, notes, merchant names and receipt images are stored as ciphertext. Dates and item types, which Runway needs to sort and filter and which identify nothing on their own, are not. Which fields identify someone alone or together is settled field by field in the technical design.
- **Everything is encrypted in transit,** and the platform encrypts stored data.
- **Bank access is locked down further.** The access a provider grants is stored encrypted, readable only by the server functions that talk to the provider, and never sent to your device.
- **Sending plan details to an AI service is opt-in.** Anything that does so says what it will send before it sends, sends the least it needs, and leaves out account and bank identifiers.
- **A plan without a bank link stores no bank data.** Linking is optional and is the only time bank data enters the app.
- **Provider access is read-only and revocable.** You can end it from your bank or from Runway.
- **Matching on the server.** With notifications on, Runway's servers open new purchases, your bills and your merchant rules to match them, using the same key that seals bank data. They log counts and ids, never names or amounts.
- **Figures on the server.** So the app opens on your figures at once, Runway's servers open your plan (income, bills, envelopes, goals, days, purchases with their stores, cards, accounts and your rules) within a minute of any change and again after your midnight, send waiting charges to the envelopes your own rules name (each shows in Done for you, with an Undo), work out the figures the app shows, and store them encrypted with your plan's own key, whether or not notifications are on. They log only a scrambled id and counts, never names or amounts.

## How It Feels

- **Accurate.** Every number says what it counts and what it leaves out. "Left" never pretends to be your bank balance.
- **Precise.** Amounts are exact, dates are exact, and a figure that is a guess, a range or an estimate is labeled as one.
- **Reliable.** The same screen gives the same answer every time. Nothing changes until you confirm it, and when data is late or missing, Runway says so instead of filling the gap.
- **Traceable.** Any number can be explained, any draft line says why it is there, and any past decision can be looked up.
- **Matter-of-fact.** It reports what happened and what it affects ("Dining is $18 over. It would take $18 from Everyday spending."). No scoring, no streaks, no scolding, and no cheerleading either.
- **Plain and restrained.** Friendly enough to be easy, never cutesy.
- **A one-minute payday.** Open the app when money arrives, read the draft, change what is wrong, confirm.
- **Phone first.** Every screen is built for a thumb.
- **Useful before it is connected.** The first session ends with a plan for your next income day, with no sign-up beyond an account.

## How Runway Works

What the app does today, as a person using it sees it. Where this differs from the descriptions above, this section is what is built now; the technical side of each change is under "Cascades" in `TECHNICAL.md`.

### Free to Spend

Free to Spend is the money nobody has claimed. Home shows it, and tapping it shows the sum, one line each:

| | Line | What it counts |
|---|---|---|
| | **Money on hand** | what you started with, plus the money from every income day you confirmed since, less every bill payment you marked paid, less (Track only) what you spent |
| − | **Held for bills** | for each bill, what it started with plus what confirmed days set aside for it, less what its paid payments used, plus what Free to Spend covers of a payment due within 30 days or before the next pay (whichever is further) that its pays won't fill in time (Must, Should, Want, then the earlier payment, until Free to Spend runs out; nothing stored, so it moves as the plan moves) |
| − | **Held for Horizon** | each open or kept-held Horizon item's left |
| − | **Held for goals** | for each goal, what it started with plus what confirmed days gave it |
| − | **Set aside in envelopes** (Plan) or **Left in envelopes** (Track) | each envelope's figure, with an overspent envelope counted as $0 |
| = | **Free to Spend** | |

- **Until you say what you have, it reads "Not set yet"**, never $0. Below zero it reads "Over-assigned $X": more is held than you have. Nothing is blocked either way.
- **Plan and Track count differently.** At Plan nothing you spend is recorded, so envelopes only fill and money on hand is a planning figure, not your bank balance. At Track every purchase since tracking started lowers money on hand and its envelope. Moving up to Track starts the count again from the day you pick, with what each envelope holds then, so purchases before it are never counted. Link, where real balances back the figure, starts from the day you link.
- **An overspent envelope lowers Free to Spend by exactly the overspend.** The purchase took the money from what you have, and the envelope counts as $0 rather than less than nothing, so the difference comes out of Free to Spend. Nothing refills the envelope on its own yet.
- **A bill paid before it was fully set aside** takes the missing part from Free to Spend; marking it from the bill's sheet says how much first.
- **Money an item no longer needs goes where you choose.** Archiving or ending a bill, envelope or goal that holds money asks what to do with it, with nothing chosen for you: "Make it Free to Spend" (from the archive day, or the day after its last day) or "Keep it held". A kept item is listed under "Stopped, still holding money" at the end of its Plan view, and its sheet offers "Release what it holds" (with an Undo) whenever you are ready. Moving the money straight to another envelope or goal is not offered yet: no move records it. An item archived or ended before this choice existed reads as released, as it did then. A paused goal keeps its money.
- **What one income day leaves is not called Free to Spend.** On an income day the figure is "Left from this day": the money that arrived less what each item got. It joins Free to Spend once the day is confirmed. The lookahead never adds to Free to Spend, and a coming day's plan never draws on it; only confirming does, when you choose to cover a shortfall.

### Limits and Windows

| What | The limit | Why | What you see |
|---|---|---|---|
| Confirming an income day | until 14 days after its date | money that lands late can still be confirmed | the day is tagged "Waiting to be confirmed"; after 14 days it leaves the list and its money is not counted |
| "Did not arrive" | can be put back for 14 days | | "Put this day back" disappears after that |
| The day money arrived | today or earlier | | the date picker stops at today |
| Correcting a confirmed day | only days in the recent window | older months are summed once and kept | Days lists the recent window (from the 1st of the month after the newest closed month, or the past 180 days on a newer plan); "Earlier months" opens any month back to the plan's start, read-only, and its days open but are not corrected |
| A month closes | 15 days after it ends | stays clear of the 14 days a late day can be confirmed | nothing, unless something dated in it changes: then "Updating your history" shows until it is summed again |
| Changing the plan | from today, a date after today (up to about ten years), one coming income day or a stretch | a change never reaches back | Next is off with a sentence in the footer |
| Ending or archiving | a last day of today or later; archiving is from today | | the date picker stops at today |
| "Change what you started with" | until the first income day after the start is confirmed, and at most 14 days after you first entered it | it is a correction, not a new plan | after that: "To fix a balance later, correct the income day or the bill payment it came from." |
| Adding a purchase | today or earlier, on a day you were tracking, and not before tracking last started | an earlier stretch has another starting point, so it would never count | "Tracking started again on Oct 1, and an earlier day is not counted. Pick that day or a later one." |
| Spend's list | This month, Last month, Past 30 or 90 days, or any month back to the plan's start (up to 120 months) | older months are read when you pick them | the period chip beside "Purchases" |
| Lookahead | 12 months | | a goal's date past it is refused; a gap of more than 45 days to the horizon reads as income ending |
| Search | from 5 rows in every list | people look a bill or goal up by name | a search field above the list |

### Confirming Money

- **As planned.** Open the income day and tap "Confirm money arrived". The amount starts at what was expected and the day at today; confirm. Each item gets what the plan gave it, what is left from the day joins Free to Spend, the day leaves the coming days, and later days ask less of any bill or goal it paid toward. Confirming needs a connection; offline, the sheet stays open and says nothing was saved. It is off while an item paid first by a source is waiting for your choice ("choose before confirming").
- **Less than planned.** A warning under the amount says how much less. If what was left from the day covers it, the items stay as planned and "Left from this day" shrinks. If not, the sheet says what Free to Spend is and offers "Cover it from Free to Spend" (or "Use Free to Spend for part" when it holds less than the gap). Beside it, "What gets less" already shows the other route, cuts by priority for the whole difference, so either is one tap. While amounts are hidden the sheet says only that Free to Spend can cover some or all of it, and what was covered stays masked. One tap covers it, says what Free to Spend will be, and has an Undo. If Free to Spend drops below what was chosen before you confirm, the choice is cleared and you choose again. The day then confirms with every item as planned and "Left from this day" below zero by exactly what was covered, so Free to Spend drops by that amount and nothing else; the confirmed day says "Covered from Free to Spend". Whatever Free to Spend does not cover, or all of it when you would rather not cover it, "What gets less" proposes cuts by priority: Wants, then Shoulds, then Musts, and a bill due before the next income day only when nothing else is left. "Use these" applies them with an Undo, or you change each item yourself. Nothing is covered or cut until you tap, and Confirm stays off, with the reason in the footer, until the items fit the money.
- **More than planned.** A success notice says how much more. The extra is left from this day and adds to Free to Spend, unless you give an item more before confirming.
- **What is kept.** The plan as it stood and what you confirmed are both kept, with the amount that differed and each item that got a different amount, each with an optional note. Nothing is stored for a day before you confirm it.
- **Correcting later.** "Correct this day" on a confirmed day changes the amount that arrived (above $0) or what any item got (down to $0). It cannot change the date, add an item, or turn the day into "did not arrive", and when it leaves the day short beyond what the day already covered it asks as Confirm does: a warning, an offer to cover the rest from Free to Spend in one tap (capped by what Free to Spend holds once the day gives back what it left, checked again before saving) with an Undo, and "What gets less" by priority. Nothing is covered or cut without a tap. The original stays viewable beside every correction. Bills the correction changes are unticked on the checklist. If a correction lowers what a bill got after that bill was marked paid, the payment keeps its amount and the part the bill no longer held comes out of Free to Spend. Corrections show on the day, not in the change log.

### Editing the Past

| Thing | What you can change | What is refused |
|---|---|---|
| A purchase | the amount, envelopes, day, place and note, or remove it | a day before tracking last started, unless it already had that day; an envelope archived since |
| A confirmed day | the amounts, by a correction | the date; anything once the day is older than the recent window (it opens read-only) |
| A bill payment | mark paid, or take the mark back | the amount: a mark records the payment's planned amount, paid today |
| Income, bills, envelopes, goals | a new version from today or later | any change dated before today |
| What you started with | while the correction window is open | after it, a balance is fixed by correcting the day or payment it came from |
| A day's own choices | while the day is still coming | once it is confirmed |

Kept forever: every version of every item, every change in the change log, every bill-paid mark and its undo, and a confirmed day's records with every correction. Nothing is refused for being in a closed month; the change is summed again, and "Updating your history" shows while that happens.

### Changing Your Plan

Every change says from when and shows, before it saves, which coming income days it moves. Confirmed days keep what they had; only days still coming follow the plan.

- **Income.** A new amount or schedule from a date reshapes every coming day from then. Lowering pay so a Must no longer fits leaves it "$X short" on that day; the plan then holds only to the day before, and Home and Days show "the plan leaves Rent short" as a door to that day. A Should or Want that goes short is listed under "Not fully funded" and is not counted as a problem, unless it is a bill due before the next income day. A bill due after the last income day says it has no income day before it is due. If a new schedule moves your paydays, what you changed for a day (its own amounts or what pays first) moves to the nearest new date, and the preview says so; a day with no new date near it says its choices stop applying. A source cannot be ended or archived, only its pay lines.
- **Bills.** A new amount or due date changes what coming days set aside. What is already set aside stays and counts toward the payment whose window it falls in. A payment marked paid keeps its mark when its date moves (to the nearest new date, up to half a month away for a one-time bill), and keeps the amount it was marked with. A bill past due and not marked paid is a problem until you mark it.
- **Envelopes.** A new amount or timing changes coming days only. Overspending at Track is shown ("−$18.00 over") and never blocked, and Free to Spend drops by the overspend.
- **Goals.** A new target or contribution changes coming days; a goal at its target asks for nothing more. Pausing stops new money and keeps the balance.
- **A pay that is fully given away, or kept free, carries no shares.** A pay carries no shares when its Pay these first rows take all of it even at the top of its range (100% of the pay, which is what "All of it" saves, or exact amounts adding to at least its high end), or when it is a one-time pay the person chose to "Keep it free": adding a one-time pay asks "How should the plan use it?" (Plan with it / Keep it free; skipping means Plan with it; repeating paychecks are always planned with). Such a pay is skipped when bills split what they owe over pays, when envelopes and goals share a period's amount, for Horizon cost shares, in a usual month's pay count, the stance cushion and a goal's per-pay pace, unless the item names that pay, picks that day, or a bill has its own figure on that day. Its Pay these first rows still take from it, never giving an item more than it still needs (a goal stops at its target); what is left shows under "Left from this day" and is never quietly handed to bills. "All of it" saves as 100% of the pay and shows the pay's own figure, with nothing to type (below another row, which takes first, it says it takes whatever is left after the rows above). There is no switch for any of this. The plain version is `HOW-PLANNING-WORKS.md`.
- **Pay these first.** A source or pay line that pays an item first gives it no more than the item still needs (a goal's target, a bill's payment), and gives an archived, ended or paused item nothing, saying so in "Paid first". Pausing, ending or archiving an item that a source pays first says which sources stop paying it.
- **Ending and archiving.** Either keeps all history. The item leaves the coming days from the day after its last day (end) or from today (archive), and what it held becomes Free to Spend from then. There is no un-archive.

## The Build Plan

**Where it stands.** The Core MVP below is built. What it does not do yet, so the descriptions above are not read as promises for it: adding an income source, bill, envelope or goal saves at once and shows its effect only when it is changed later (the proposals with Apply and Not now come with Cover it and Put it to work); "Add expected money" is the add form for an income or an expense; bills repeat weekly, every other week or monthly; hourly pay, what-ifs, accounts, importing and linking are in Next Steps; and Days lists every month back to the plan's start ("Earlier months"), where a day older than the recent window opens to look up and is not corrected. Spend reaches the same way: its "Older months" period lists and edits purchases back to the month the plan started. The rest of what is built, and its limits, is under "How Runway Works" above.

### Core MVP

- [x] Add income sources with one or more pay lines, each with a schedule, an exact or range amount, and an ending by date or number of times, including one-time income
- [x] Income entered as the amount that lands in the account (take-home), with room to add a gross breakdown later
- [x] Amounts that are exact, a percentage of the income day's money, or the rest (envelopes and goals; bills stay exact or a range)
- [x] Point a source, a pay line or one income day at the envelopes, bills and goals it pays first
- [x] Planning stance (conservative by default), with an override per source or bill
- [x] Add bills: one time, repeating, or repeating until an ending, exact or a range, funded from the income days you choose, and marked paid, including ahead of time
- [x] Add envelopes funded on the calendar (weekly to yearly) or from each paycheck, every other, or on chosen days
- [x] Add, pause, complete and archive savings goals, with a pace line
- [x] A priority (Must, Should, Want) on every bill, envelope and goal, used to order drafts and flag what is unfunded
- [x] A draft for every coming income day, each line saying why, confirmed when the money is in with the amount that arrived and its date, every amount adjustable, with a way to mark a day as not arrived
- [x] Keep the draft as proposed beside the confirmed split, record each difference, and allow a note on it
- [x] After confirming, a checklist of the bills to pay
- [x] Fund a bill across several income days, with progress shown
- [x] Guided setup: money on hand now, what each goal holds, and what is already set aside for each bill
- [x] Look ahead and plan upcoming income days, with how far the plan holds, a warning for any bill with no income before it is due, and changes that start in the future
- [x] Choose Plan or Track, and move either way, with a start date and starting amounts on the way up
- [x] Add a purchase by hand, split it, mark a refund, and see its envelope go down
- [x] "Left" for every envelope, Free to Spend, and check an amount against an envelope
- [x] Change the plan for one income day, from now on, from a date ahead, for a stretch, or end it, with the effect shown first
- [x] Change log, with an optional note on every change
- [x] Each confirmed income day kept as confirmed, and correctable with the original viewable

### Next Steps

- [x] Start from a budget you already have: pick up to five files or paste text, an AI reads them in the browser, and you review each income source, bill, envelope and goal in Starting out before anything is added
- [ ] Start from gross pay, with each tax and deduction a percentage or an exact amount
- [ ] Amounts that are a percentage of what is left at their turn in priority order
- [ ] Plan consecutive income days together in one sitting
- [ ] Loans with a fixed rate: balance, rate, payment and schedule, with estimated interest worked out monthly, extra payments, and payoff as the ending
- [ ] Endings by total amount, including a yearly limit
- [ ] Amounts that step up on a schedule
- [ ] Interest on savings goals, shared across goals in an account
- [ ] What if: a scratch copy of the plan, saved, applied or dropped
- [ ] Hourly income: a rate and the hours you expect, with hours in what-ifs
- [ ] Bills that land within a window, funded across the income days before it closes
- [ ] Cover it: choose what gives when a new bill leaves a day short, lowest priority first
- [ ] Put it to work: where new income or a raise would go
- [x] Notes, links and expense groups on purchases at the Track level
- [x] Receipt photos on purchases
- [x] Monthly envelope funding, split across the month's income days
- [x] Move leftover envelope money to another envelope, a goal or Free to Spend
- [ ] Open the plan as of a past date
- [ ] Say what a bill or envelope is for (Subscriptions, Housing, Car), with a monthly total and a priority per name that its bills and envelopes take
- [ ] Irregular income with no schedule, and a rough monthly expectation for lookahead
- [ ] Free to Spend shows how much came from each source, and you can assign a chosen source's money
- [ ] Name accounts, say where each goal and envelope is held, and see the line-up against each balance (built: the accounts, what each holds with "Not yet given a job" or "$X short of what it holds", which account cards and bills come out of, and checking a balance against all your money; later: an account total that counts accounts in or out, and the line-up screen)
- [x] After confirming, a checklist of money to move between accounts, with what the account your cards and bills pull from needs on Home's warning row until it is moved (a pay says which account it lands in)
- [ ] Import purchases from a CSV, with Needs a home and "varies" merchants
- [ ] Rules made from a purchase: a merchant, a kind of place, a card, or a kind of place on a card, most specific first, listed on a Rules screen
- [ ] Spill-over between envelopes, any number of steps deep, and proposals by priority where none is set
- [ ] Cards with a reserve each, filled by card purchases and bills paid by card, and paid off in one step
- [ ] Link bank and card accounts through one provider, with a one-time line-up of balances, matching purchases you entered by hand, and matching deposits to expected income days
- [ ] Move down from Link: unlink an account and keep its history
- [x] "Safe to spend" for each envelope from live balances, and Where your cash is
- [x] Goals held in linked accounts, with the difference line
- [ ] Match new purchases and deposits on Runway's servers as they arrive, by the same rules as on the device
- [ ] Notifications with no amounts or names: money arrived and ready to confirm, a bill was paid
- [ ] Reminders for income days and bills coming due, which need no linked account
- [x] Every date Runway shows reads with an ordinal and a short month ("Feb 1st", "Mar 31st")
- [ ] Horizon: an event with one-time and repeating costs, exact or a range, money put toward it now, and the rest from your pays, one pay, outside the plan or decided later, with set aside, spent and left
- [x] How far an item's money goes, in a sentence, and a warning where it stops when the rest is undecided
- [x] Set a cost's price, exact or a range, with what it changes on your pays and why
- [x] Pay a cost in one tap when exact, with its real amount when a range, as a paid mark; mark an outside cost paid
- [x] Pay a cost as a purchase on Track (Add what you paid)
- [x] Pay a one-time cost with several purchases or charges, and say when it is done (That’s everything)
- [x] Turn a repeating cost into a bill, bringing what is left with it
- [x] Change an event and its costs, and remove a cost (never an item's last)
- [x] Finish or call off an item, choosing where its money goes, and bring a called-off item back

### Beyond

- [ ] Describe a coming expense or income in plain words and get proposed changes, through an AI service you opt into
- [ ] Loans whose rate moves on its own, or that have a promotional rate
- [ ] Credit cards carried month to month: rate, minimum payment and payoff
- [ ] More providers, for retirement and brokerage accounts
- [ ] Read order pages, and suggest an envelope for a mixed purchase from its items (receipts are read on tap)
- [ ] Net worth, investments and long-range projections (large enough to be its own app)
- [ ] View-only access to a plan for someone else
- [ ] A second trusted person who can keep the service running and recover everyone's data if its owner cannot, before anyone else's plan is held
- [ ] Waypoint's expected trip expenses (your own share only) offered as a Horizon item or tied to an envelope, kept in step both ways and unlinkable (an issue; who owns the record is asked when it is built)
- [ ] Describe a coming event in plain words and get a Horizon item to check

## Under the Hood

- **Stack:** React with Redux Toolkit for state, Firestore for data, Storage for receipt images (Next Steps), Cloud Functions for the key, for deleting a plan and, later, for anything that talks to a bank-data provider.
- **Data:** Each person's plan is private under their own path in the app's data. Money is stored as whole cents. Income days and bill due dates are date-only values.
- **Draft:** A draft is computed from the plan, never edited in place. The same plan and overrides always produce the same draft, in a fixed order of operations written down in the technical design (pairings first, then priority order, with percentages resolved at their turn). At confirmation the draft as proposed and the confirmed split are both stored.
- **History:** Plan items (income sources, pay lines, bills, envelope rules, goals, priorities) are stored as dated versions, each with the date it takes effect, so the plan on any past date can be rebuilt. A confirmed income day is stored as the assignment that was confirmed, and a correction is a new record beside it. Nothing in history is overwritten.
- **Balances:** Every figure is a sum of the ledger since the starting day. So that a plan that has run for years opens quickly, each month that has closed is summed once and kept as a closing, and a plan opens on the months since the newest one. A closing is a cache: it is rebuilt whenever something dated in that month changes, and deleting every closing loses nothing.
- **Filtering encrypted data:** History entries refer to items by an opaque id, so filtering by item or by date uses readable fields and never a name. Names are matched on the device after decrypting. History and imported purchases load and decrypt one date window at a time, and search runs over the window in view.
- **Ranges:** An amount is stored as a low and a high (equal when exact), and the planning stance picks which one a draft uses.
- **Endings and rates:** An ending is stored on the item that repeats (a date, a count, or a total). Interest is computed from the stored rate and labeled as an estimate until corrected by a statement balance.
- **Security:** Traffic uses TLS and the platform encrypts stored data. Sensitive fields are also encrypted individually (AES-256-GCM, the same payload and helpers Worth the Wait uses, with the key held by the server rather than stored beside the data), while dates, item types and flags stay readable for sorting, filtering and indexes. Which fields identify someone alone or in combination, and how the functions that import bank data write encrypted fields, are decided in the technical design. A provider's access grant is encrypted with a key held only by the server functions and kept where no client rule can read it.
- **Bank data:** One provider at first, behind a small internal layer (a normalized transaction, a normalized balance) so another can be added later. Sign-in happens at the bank where the bank supports OAuth, and otherwise in the provider's own window. Credentials never reach Runway.
- **Notifications:** Next Steps. Pushes carry fixed text only. A server function matches new purchases and deposits with the same engine as the device, writes each event once, and sends through the site's push service.
- **Receipts:** Images are kept until the person removes them; nothing expires and no scheduled function touches them.
- **State and tooling:** Slices, listeners, actions and selectors follow the repo's existing pattern, with the app's own reducer composed into the central store.
- **A bill can wait for its due date.** Adding a bill never needs a date: until it has one, the plan sets nothing aside for it and says so as a thing to fix. A monthly bill without a date still counts in its group's monthly total.

### Changing several at once

A person tidying their plan (moving every auto bill to be paid on the 1st, putting three subscriptions into a group) can press and hold a row, or a group heading, in Bills, Envelopes or Goals to tick several and change them together: Pay on, Comes out of and Charged to for bills, Priority and Move to a group for all three, or Archive. Selecting stays in one view, so the header's count always covers everything ticked (a card's annual fee bill keeps its group, card and place in the plan, and the sheet says so), and each change ends in one toast with one Undo (Archive asks first instead).

## Purchases from email

For the owner who tracks at Track or Link: bank alert emails forwarded to a private Runway address become purchases within seconds, so Free to Spend is right before the bank's own charge arrives. The purchase says it came from email and is waiting for the bank. It is a full purchase: it waits in Needs a home like a bank charge, a rule can place it, "Always do this" and the offer after three in a row work on it, and it can be put in an envelope or kept in Free to Spend. When the bank sends the same charge the two merge on their own with an Undo, and the merged purchase keeps the email's answer (its envelope, its rule, or the person's own), unless the person had already placed the bank's charge, whose answer wins. When a charge could be one of several emails (or an email one of several charges) nothing merges on its own: the charge's sheet asks "Is this from one of these emails?" with a row for each and "None of these". After 5 days with no match, Home shows one row for all of them, and each can be removed or left as typed ("Stop waiting for it"). The person can filter out emails like one they see (a sender, a subject shape), and filters are matched by plain rules, never AI. Shown only while the feature's switch is on and the plan is at Track or Link; Plan-only people never see it.

A store's own email (an order confirmation, a receipt) also brings its look: the purchase it becomes gets a picture of the email as a phone shows it, its pictures loaded and the forward's header left out, as one of its receipts, so the person sees what they bought without opening their inbox. Only the email that makes the purchase brings a picture: a sender Runway reads as a bank gets none (an alert is not a receipt), and neither does an update to an order already in, a text-only email, or one that couldn't be drawn. The picture is sealed like a photo they took, downloads named for the store and day, can be removed like one (for good, since the email itself is never kept), and a long email scrolls inside the viewer at full width, cut after about fifteen screens. An email added later from "What we've received" brings no picture for the same reason. Drawing it loads the email's own pictures from the store's servers, as opening it in a mail app would.

Setting it up is one screen: the person's private address, one line, "Forward your bank alerts and store receipts here, by hand or with your email's own rules.", and a pinned "Copy address" that becomes "Done". There is no provider, bank or filter step. When the person's email provider asks to confirm forwarding, Functions follow Gmail's and Yahoo's link themselves and the screen says "Runway confirmed Gmail's forwarding" with a quiet "Confirm again" row; where they could not (or for an older confirmation) it shows "Gmail asked to confirm forwarding" with one "Confirm with Gmail" button (or the code when there is only a code), which folds after a tap to an honest line, "Once you've confirmed it in Gmail, this clears when Gmail forwards its next email.", with a quiet "Confirm again" row. Gmail tells Runway nothing when the person confirms, so the first email Gmail forwards on its own is the proof and clears the notice at once (a hand-forwarded one proves nothing); otherwise it goes after seven days. The "Runway confirmed" line also goes once any other email arrives. After that the screen reads from what has arrived: "What we've received" (the newest five emails, each saying what it became, with See all; a forward's "Fwd:" is never shown), "Who sends" (one list, banks then stores then the rest, each "Bank · 3 emails · Nov 3rd", opening a sheet with "Filter out emails from this sender", which can be undone, or saying a filter already covers it), "Filtered out", and a row, "Add another bank or store" ("Forward a bank or store" before any email), that opens the setup screen with the address and Copy, then "Get a new address". A person who set up the old way keeps working: nothing about their forwarding changes.
- **Store emails keep an order true (owner, store orders).** Forwarded store emails that matter are the order, its refunds (any number) and its cancellations (the whole order or some items), each tied to the order by its order number. They apply on their own with no question, an exception to Ask, don't act the owner chose: the order counts when it is placed, a cancellation before the card is charged lowers it, and a refund or a later cancellation goes back where the order counted (its envelope or Free to Spend). A refund with no order number applies only when exactly one purchase from that store fits within 60 days; otherwise it waits in Needs a home. Everything applied is listed in Done for you with an Undo.
