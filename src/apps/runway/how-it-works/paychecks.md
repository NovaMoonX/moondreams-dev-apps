# How Runway decides what comes out of each paycheck

The plain version. The exact order of operations is "Draft algorithm" in [TECHNICAL.md](../TECHNICAL.md); change both together.

## What a pay brings

A paycheck with one amount brings that amount. A paycheck with a range brings the end your planning stance picks: the low end under Conservative, the high end under Optimistic, the middle under Middle. Confirming the day with what really arrived replaces the guess.

A pay by the hour is a range Runway works out: your rate times the fewest and the most hours a week, over the weeks one pay covers, times the share that reaches your bank, rounded to whole dollars. At $22.50, 32 hours a week paid weekly is $720. Every other week that is $1,440, twice a month $1,560 (52 weeks over 24 pays) and once a month $3,120. It is the same at Plan, Track and Link. If the amount is later changed on its own, the hours are dropped, since they no longer explain it.

## Pay these first

A pay can pay chosen items before anything else. Each row takes one of these:

- an exact amount;
- a percent of the pay;
- a percent of what is left at that row's turn;
- "The rest", everything still left;
- "All of it", which is 100% of the pay: it shows the pay's own figure instead of a box to type in, and is saved as 100%. Below another row it reads "Whatever the pay has left after the rows above", since those rows take first.

A row never gives an item more than it still needs: a goal stops at its target, a bill at its next payment. What it does not use stays with the pay. On a pay that is planned with, the bills, envelopes and goals below then share it as usual (an envelope set to "the rest" takes all of it); on a pay that carries no shares (below), it shows under "Left from this day".

When a row can't be covered from its own pay, the item's tier decides. If the row allows topping up from other pays, the gap becomes an ordinary ask at the item's own tier. Otherwise a Must or Should is held until you choose Top up or Leave it short, and a Want is marked "short" with a Top up offer.

## Each item's share

What the other items take from a pay comes from their own rules:

- **Bills** split what is still owed over the pays before the due date. A pay takes its even share of what is left, so a pay that gave less than planned is caught up by the later ones, and the last pay before the due date takes what remains.
- **Envelopes and goals** with an amount per period share that period's amount evenly over the pays that fall in it. Pays earlier in the period count first, so a month's second payday asks only for what the first did not. A goal never takes more than its target has left.
- **An envelope with a limit** asks only for the room left under it. With a start-again level it asks nothing once it is full, until spending brings it under that level; whether it is still waiting is read from its own history: it waits when it was at its limit more recently than under the level, and Runway keeps the last day it was at either, so the answer holds once that day is older than the months it has loaded.
- **Envelopes and goals set to a percent of each pay** take that percent of the pay, and the percent rows of one pay are shared out together so they never add up to more than the pay.

## Who gets paid first

When a pay can't cover everything, items are ordered by priority: Musts, then Shoulds, then Wants. Inside a priority, anything due before the next pay goes first, then the order you set in Priorities. Money runs down that list until it runs out; an item that gets less than it asked for says how much it is short.

## Pays that carry no shares

Some pays are left out when bills, envelopes and goals share things out. Two reasons:

1. Its Pay these first rows already take all of it, even at the top of its range: 100% (All of it), or exact amounts adding to at least its high end. Nothing is left to share. A "The rest" row doesn't count, since it only takes what other rows leave.
2. It is a one-time pay you chose to "Keep it free". Adding a one-time pay asks "How should the plan use it?": Plan with it, or Keep it free. Skipping means Plan with it, and repeating paychecks are always planned with.

Such a pay is also left out of how much the plan expects you to get in a usual month, the cushion your stance keeps, how much a goal asks of each pay, and how Horizon's coming costs are spread over your pays. It still pays its Pay these first rows. An envelope that splits a week or a month over its pays splits it over the pays left in that stretch, so its share can move to a different payday. The exceptions: an item that names that pay, picks that day, or a bill with its own figure on that day still uses it. And if every pay you have is left out, they all count again, so a bill nothing can cover shows as short rather than quietly going unplanned.

## If you change your mind

- **Remove an All of it row, or lower it below 100%.** The pay carries shares again: bills and envelopes count on it, and your other pays ask a little less. What the rows leave goes to the plan, so "Left from this day" can drop to nothing. To keep that rest free on a one-time pay, set "How the plan uses it" to Keep it free.
- **Switch a one-time pay to Keep it free.** Only its Pay these first rows take from it; bills and envelopes move back to your other pays, and the rest of it is Left from this day.
- **Switch it back to Plan with it.** Bills and envelopes count on it again, and your other pays ask a little less.
- **End or archive the pay.** Its Pay these first rows stop with it, and what it was carrying moves to your other pays. The confirm screen names what it was paying first.
- **Edit an amount on a pay that takes it all.** A raise at the top of a range can leave room again, and the pay carries shares with that room.

Every change shows what moves, day by day, before you save.

## What's left

Whatever a pay has left after every row is "Left from this day", and it joins Free to Spend once the day is confirmed.

## Examples

**1. ESPP, all of it to a goal.** Two $2,500 paychecks a month, plus a one-time $4,000 ESPP set to All of it for the Emergency fund (target $3,000). The ESPP carries no shares, so rent and groceries keep being shared over the two paychecks, as before. The goal takes $3,000, its target; the other $1,000 shows as "Left from this day".

**2. The same ESPP, 50% to the goal, Plan with it.** The goal row takes $2,000. The ESPP is planned with, so the other $2,000 meets bills due before the next paycheck and a share of this period's envelopes, in priority order.

**3. The same ESPP, 50% to a nearly full goal.** The goal needs only $250, so the 50% row takes $250. The other $3,750 goes to the plan: bills, this period's envelopes, and an envelope set to "the rest" if you have one. Set the ESPP to Keep it free to leave the $3,750 as Left from this day instead.

**4. A ranged pay.** A pay of $1,800 to $2,200. Conservative plans $1,800, Middle $2,000, Optimistic $2,200. A 10% row to Vacation takes $180, $200 or $220 respectively, and what the bills and envelopes are given moves with it.

**5. A short pay.** A $900 pay pays $400 first to a car loan, leaving $500. Rent (Must) needs $700, so it gets $500 and is $200 short. If a Must has a pairing that can't be covered, it is held, and no Should or Want can use that money until you choose Top up or Leave it short.

## Where to read more

The exact order of operations is "Draft algorithm" and "Lookahead" in [TECHNICAL.md](../TECHNICAL.md).
