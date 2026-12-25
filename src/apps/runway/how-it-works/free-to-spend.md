# How Runway works out Free to Spend

Free to Spend is the money nobody has claimed: what you hold, less everything that already has a job. Open it on Home and the sum is there, line by line.

The sum has the same shape at every level. What differs is what each level counts.

## The sum

1. **Money on hand.** What you started with, plus the money from every income day you confirmed since, less every bill payment and Horizon cost you marked paid. From Track up, also less what you spent (a refund raises it), with card charges added back, since a card charge hasn't left your account yet (see Cards). Money you moved in or out "from outside the plan" (a gift, another account) moves it too.
2. Less **Held for bills.** For each bill: what it started with, plus what confirmed days set aside for it, less what its paid payments used, plus any cover (below).
3. Less **Held for Horizon.** What each open Horizon item still holds. An item that is over holds nothing.
4. Less **Held for goals.** For each goal: what it started with, plus what confirmed days gave it, less any cost it paid.
5. Less **Set aside in envelopes** (Plan) or **Left in envelopes** (Track and Link). Each envelope's own figure, with an overspent envelope counted as $0.
6. Less **Waiting to be paid on cards** (Track and Link). What your cards owe.
7. **Equals Free to Spend.**

An archived or ended bill, envelope or goal stops holding money from its last day, and what it held becomes Free to Spend, unless you chose "Keep it held". A paused goal keeps its money.

## What it leaves out

- **A pay that hasn't arrived.** Money counts only once you confirm the day. What a coming pay will give is planning.
- **"Left from this day".** What one income day leaves after every item got its share. It is a plan figure for that day. It joins Free to Spend when you confirm the day, and the plan never draws on Free to Spend before then. If you confirm less than planned and choose "Cover it from Free to Spend", that day's "Left from this day" goes below zero by exactly the amount covered, so Free to Spend falls by it.
- **Purchases waiting in Needs a home.** They still count: the money already left, so Free to Spend already fell. Placing one only makes an envelope exact.
- **Moves between your own accounts, and card payments.** Neither is spending or income.
- **Pending money in.** At Link, money that hasn't posted is "On its way". It is not counted until the bank settles it.
- **Not knowing.** Until you say how much you have, Free to Spend reads "Not set yet", never $0.

## Per level

**Plan.** Nothing you spend is recorded, and cards are hidden. Money on hand is a planning figure, not your bank balance: what you started with, plus confirmed pays, less bills marked paid. Envelopes only fill, so their line is what they have been assigned.

**Track.** Purchases count from the day tracking started. Each one lowers its envelope and money on hand. One on a card adds to what the card owes instead, so Free to Spend stays put, as if you had paid cash. Paying the card later lowers money on hand and what the card owes together, so Free to Spend doesn't move then either. Moving up to Track starts the count again from the day you pick; purchases before it are never counted.

**Link.** The same sum, then one adjustment so it matches your banks. Runway adds up the cash in the accounts that count (the bank's figure for a linked account, the balance you typed for one that isn't linked). It takes off what is committed (bills held, goal money in those accounts, Horizon, what the cards owe, and charges the bank hasn't taken yet) and what sits in envelopes. What is left is Free to Spend. Any gap between that and Runway's own sum becomes one adjustment to money on hand. It lands in Free to Spend only, never in an envelope or a goal, and Home explains it once.

At Link, Runway's own sum stands, with no adjustment, while no account that counts has a bank figure yet, or while an account that counts has no balance at all (typed or from the bank). In that case the cash figure is unknown rather than short.

More that matters at Link:

- A goal or envelope kept in an account that doesn't count toward the total is not taken off the cash.
- A charge the bank hasn't posted yet is taken off. The bank's balance doesn't include it yet, while the envelope it sits in has already gone down, so without this it would be counted as free again.
- A purchase read from an email that is still waiting for the bank is treated like a pending charge, until the bank's own charge arrives and the two merge (see [email.md](email.md)). It is never counted twice.
- A linked card holds what its bank says it owes: posted plus pending, less a payment you started that has already left an account. Nothing moves when that differs from Runway's own count.

## Cards

What a card owes is already set aside, so paying a card, in full or in part, never moves Free to Spend. At Track a card owes what it started with, plus charges, less payments. At Link it owes what the bank says. Paying more than it owes says how much more comes out of Free to Spend before you confirm.

## Held for bills, and the bill cover

Each bill holds what confirmed days have set aside for it. For a payment due to leave your account within 30 days, or before your next pay if that is later, Runway also covers what is still missing out of Free to Spend, without asking:

- It looks at each unpaid payment of a bill with a due date, not yet past due. What is missing is the payment, less what is already set aside, less what the coming pays are planned to put in.
- Payments are covered Must first, then Should, then Want, in the plan's order, until Free to Spend runs out.
- The covered amount is counted in "Held for bills" and nowhere else, so Free to Spend falls by it. Nothing is stored. The cover moves as your bills, pays and money move.
- A payment already past due isn't covered. It is a to-do on Home ("To pay now"). What Free to Spend can't cover is left short, and that is a Thing to fix.

**Money you move into a bill yourself** counts for the payment you are on:

- It counts for the next payment until that payment's due date, even after the day you set to pay it, or until the day you mark it paid if that is later.
- A late payment you haven't marked paid still takes money you move for 15 days after its due date. After that, the money counts for the payment that follows.
- Whatever a payment doesn't need carries on to the next one. If you paid more than planned, less carries on.

Marking a bill paid before it is fully set aside takes the missing part from Free to Spend. The bill's sheet says how much first. The quick tick on a checklist or on Home skips the question and says it in its toast.

## Envelopes and overspending

An overspent envelope lowers Free to Spend by exactly the overspend. The purchase already left your money, and the envelope counts as $0, so the difference comes out of Free to Spend. Runway never refills or cuts anything on its own: the envelope picker asks first ("Use the $20 in Pet Care, the rest from Free to Spend", "Move $24 in first", or "Let it go over"). If Free to Spend itself goes below zero it reads "Over-assigned $X": more is held than you have. Nothing is blocked.

## Worked example (Track)

Today is Nov 20. You started Nov 1 with $3,000 and nothing assigned.

- You confirm a $2,000 pay. It gives Rent $800 (set aside), Groceries $400 and the Vacation goal $200, and leaves $600. Money on hand is $5,000. Held: bills $800, goals $200, envelopes $400. Free to Spend is $5,000 − $800 − $200 − $400 = **$3,600** ($3,000 from the start, $600 left from the pay).
- You spend $120 on Groceries with a card. Money on hand stays $5,000. Groceries holds $280 and the card owes $120. Free to Spend is $5,000 − $800 − $200 − $280 − $120 = **$3,600**. It didn't move.
- You spend $400 more on Groceries with your debit card. Money on hand is $4,600 and Groceries is −$120, counted as $0. Free to Spend is $4,600 − $800 − $200 − $0 − $120 = **$3,480**. It fell by exactly the $120 overspend.
- Rent ($1,500) is due Dec 1. Confirmed days set aside $800 and the next pay is planned to add $400, so $300 is missing. Free to Spend covers it: Held for bills is $1,100 and Free to Spend is **$3,180**.

## Worked example (Link)

Your counted accounts hold $4,000 at the bank. Committed: bills $800, goals in those accounts $200, a card that owes $120 (posted $100 plus $20 pending) and a $30 pending charge on your debit account. Envelopes hold $280. Free to Spend is $4,000 − $800 − $200 − $120 − $30 − $280 = **$2,570**. If Runway's own sum had said $2,600, the $30 difference is the adjustment, and Home says so once.

## What you are shown

- An envelope reads "assigned" at Plan, "left" at Track and "safe to spend" at Link. Free to Spend keeps its name everywhere.
- Home's chart can show Free to Spend or All money (Free to Spend plus what envelopes, goals, bills and cards hold).
- While amounts are hidden, nothing about the sum shows.

Related: [paychecks.md](paychecks.md) (where each pay's money goes), [bills-getting-paid.md](bills-getting-paid.md) (how a payment is marked paid), and [TECHNICAL.md](../TECHNICAL.md).
