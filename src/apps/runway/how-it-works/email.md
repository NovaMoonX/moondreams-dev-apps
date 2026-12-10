# How Runway handles email

You forward emails to a private Runway address. Runway reads each one, decides what it is, and where it is a purchase it adds one to Needs a home. This page follows an email from arrival to outcome.

## The address

- Each person has their own address, ending in moondreamsmail.com. Making a new address ends the old one at once.
- It works only once the email feature is open for you.
- Gmail and Yahoo (and Proton) send a confirmation email first. Runway follows that link itself. If it can't, a notice asks you to confirm by hand.
- Mail forwarded by a filter in your mail service is checked for authenticity. Mail that fails is turned away.
- At most 30 emails an hour are taken. Any past that are refused, not kept.
- The same email arriving twice is counted once.

## Filters

You can set filters to forward only what matters (from this sender, subject words, and so on). Filters are plain rules. Runway can suggest up to three from your recent mail, and says they are suggested by AI, but matching never uses AI. An email a filter excludes is shown as "Filtered out" and nothing more happens.

## What kind of email is it

- **Store** (a shop's order, refund or cancellation). Read by AI first.
- **Bank** (a purchase alert from your card). Read by fixed patterns first, then AI if the patterns are unsure.
- **Other.** Read by AI. Most end as "No purchase".

The AI is capped at 300 reads a day per person, plus a site-wide budget. When it is capped or unavailable, the email is kept as "Couldn't read it". It isn't read again by itself; "Add it as a purchase" on that email tries again.

Shipping notices are never purchases. A confirmation email is "Confirmation".

## A purchase alert becomes a purchase

The purchase takes the date in the email (or the day it arrived), the shop's clean name, and the card or account matching its last four digits when exactly one does. It lands in Needs a home with one line for its full amount.

If that card or account is linked to a bank, the purchase waits for the bank's own charge (an order that names no card waits too, when any bank is linked). While waiting, it is held against Free to Spend like a pending charge, never counted twice.

When the bank's charge arrives it merges with the email:

- Same amount, same card or account, in the window from 2 days before the email to 7 days after (30 days for a store order), and nothing else could be the match.
- The merged purchase keeps whatever you already decided on the email's side, such as its envelope. It is shown in Done for you with an Undo.
- If more than one could match, the charge's sheet asks "Is this from one of these emails?".
- A store order the bank posted as 2 to 4 charges that add up to the total is matched to all of them.

### No charge turned up

Five days after the email (seven if your bank only ever sends posted charges, 30 for a store order) Home shows it under "Not from your bank yet". You can:

- **Keep waiting** (1, 2 or 4 weeks).
- **Stop waiting** (keeps it as written, and it never merges).
- **Remove** it.

## Store orders, refunds and cancellations

- A refund or cancellation is tied to its order by order number, else by the one same-store purchase in the last 60 days with room left.
- A refund with an amount becomes a negative purchase.
- A cancelled order that never charged lowers the order. A cancelled charged order goes back where it counted.
- At Link the bank's own refund is placed and the email kept as a record.
- If the envelope is gone, you pick where it goes. Each applied one appears in Done for you with an Undo.

## Two emails about one purchase

An order email without a card and a bank alert email for the same amount from the same store (the store's name, or the name followed by a processor code such as `*` or `#`) join into one purchase, if both are waiting, only these two match each other, and neither is on a bill or cost.

## Receipt pictures

For an email from a shop, Runway draws the email as a phone would show it and attaches it to the purchase as a receipt, locked like a photo. It is best effort: no picture never stops the purchase. Bank alerts get none.

## Outside tracking

An email dated outside your open tracking period is "Not tracking that day". It is kept for 30 days, but never makes a purchase.

## What we've received

Each email is listed with its outcome: Purchase, No purchase, Filtered out, Confirmation, Couldn't read it, Not tracking that day, Refund or Cancellation. The newest five show, with See all.

## Adding one by hand

On a "No purchase" or "Couldn't read it" email (or a purchase you removed), "Add it as a purchase" reads it again as a purchase. It says why when it can't: the AI is used up for today, the AI is unavailable, it is a refund or cancellation, no total was found, or it falls outside tracking.

## Example

You buy $42.18 at Trader Joe's on your linked card. The bank's alert email arrives first: Runway adds "Trader Joe's $42.18" to Needs a home, waiting, and lowers Free to Spend by $42.18. The next morning the bank posts the charge. It matches, merges, and nothing changes in Free to Spend. Had no charge come in five days, Home would show it under "Not from your bank yet".

## Bank emails that are not purchases

<!-- bank-notices: filled in by the bank-notices work -->
