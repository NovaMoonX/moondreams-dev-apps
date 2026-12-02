# How Runway decides what comes out of each paycheck

The plain version. The exact order of operations is "Draft algorithm" in [TECHNICAL.md](./TECHNICAL.md); change both together.

## What a pay brings

A paycheck with one amount brings that amount. A paycheck with a range brings the end your planning stance picks: the low end under Conservative, the high end under Optimistic, the middle under Middle. Confirming the day with what really arrived replaces the guess.

## Pay these first

A pay can pay chosen items before anything else. Each row takes one of these:

- an exact amount;
- a percent of the pay;
- a percent of what is left at that row's turn;
- "The rest", everything still left;
- "All of it", which is just 100% of the pay (it is saved and shown as 100%).

A row never gives an item more than it still needs: a goal stops at its target, a bill at its next payment. What it does not use stays with the pay and shows under "Left from this day"; it is never quietly handed to bills.

When a row can't be covered from its own pay, the item's tier decides. If the row allows topping up from other pays, the gap becomes an ordinary ask at the item's own tier. Otherwise a Must or Should is held until you choose Top up or Leave it short, and a Want is marked "short" with a Top up offer.

## Each item's share

What the other items take from a pay comes from their own rules:

- **Bills** split what is still owed over the pays before the due date. A pay takes its even share of what is left, so a pay that gave less than planned is caught up by the later ones, and the last pay before the due date takes what remains.
- **Envelopes and goals** with an amount per period share that period's amount evenly over the pays that fall in it. Pays earlier in the period count first, so a month's second payday asks only for what the first did not. A goal never takes more than its target has left.
- **Percent rules** take that percent of the pay, and the percent rows of one pay are shared out together so they never add up to more than the pay.

## Who gets paid first

When a pay can't cover everything, items are ordered by priority: Musts, then Shoulds, then Wants. Inside a priority, anything due before the next pay goes first, then the order you set in Priorities. Money runs down that list until it runs out; an item that gets less than it asked for says how much it is short.

## Pays that carry no shares

Some pays are left out when bills, envelopes and goals share things out. Two reasons:

1. Its Pay these first rows already take all of it, even at the top of its range: 100% (All of it), or exact amounts adding to at least its high end. Nothing is left to share. A "The rest" row doesn't count, since it only takes what other rows leave.
2. It is a one-time pay you chose to "Keep it free". Adding a one-time pay asks "How should the plan use it?": Plan with it, or Keep it free. Skipping means Plan with it, and repeating paychecks are always planned with.

Such a pay is also left out of a usual month's pay count, the stance cushion, a goal's per-pay pace and Horizon cost shares. It still pays its Pay these first rows. An envelope that splits a week or a month over its pays splits it over the pays left in that stretch, so its share can move to a different payday. The exceptions: an item that names that pay, picks that day, or a bill with its own figure on that day still uses it. And if every pay you have is left out, they all count again, so a bill nothing can cover shows as short rather than quietly going unplanned.

## What's left

Whatever a pay has left after every row is "Left from this day", and it joins Free to Spend once the day is confirmed.

## Examples

**1. ESPP, all of it to a goal.** Two $2,500 paychecks a month, plus a one-time $4,000 ESPP set to All of it for the Emergency fund (target $3,000). The ESPP carries no shares, so rent and groceries keep being shared over the two paychecks, as before. The goal takes $3,000, its target; the other $1,000 shows as "Left from this day".

**2. The same ESPP, 50% to the goal, Plan with it.** The goal row takes $2,000. The ESPP is planned with, so the other $2,000 meets bills due before the next paycheck and a share of this period's envelopes, in priority order.

**3. A ranged pay.** A pay of $1,800 to $2,200. Conservative plans $1,800, Middle $2,000, Optimistic $2,200. A 10% row to Vacation takes $180, $200 or $220 respectively, and what the bills and envelopes are given moves with it.

**4. A short pay.** A $900 pay pays $400 first to a car loan, leaving $500. Rent (Must) needs $700, so it gets $500 and is $200 short. If a Must has a pairing that can't be covered, it is held, and no Should or Want can use that money until you choose Top up or Leave it short.

## Where it lives in the code

- `engine/draft.ts`, `engine/demands.ts`: the day's money, Pay these first, the walk down the order
- `engine/calendar.ts`, `engine/schedule.ts`: period amounts shared over pays
- `engine/lookahead.ts`: the year ahead and the usual month
- [TECHNICAL.md](./TECHNICAL.md) "Draft algorithm" and "Lookahead"
