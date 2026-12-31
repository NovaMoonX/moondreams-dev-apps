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

The purchase takes the date in the email (or the day it arrived), the shop's clean name, and the card or account matching its last four digits when exactly one does. It lands in Needs a home with one line for its full amount, once the server's next pass has run your rules over it (a rule may place it first); until then Needs a home counts it as "Checking", for at most 10 minutes.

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

Each email is listed with its outcome: Purchase, No purchase, Filtered out, Confirmation, Couldn't read it, Not tracking that day, Refund or Cancellation, or for a bank email that isn't a purchase its kind (Payment failed, Payment scheduled, Payment due, Subscription cancelled, A deposit, A declined charge and so on). Emails read before bank notices existed keep the outcome they had. The newest five show, with See all.

## Adding one by hand

On a "No purchase" or "Couldn't read it" email (or a purchase you removed), "Add it as a purchase" reads it again as a purchase. It says why when it can't: the AI is used up for today, the AI is unavailable, it is a refund or cancellation, no total was found, or it falls outside tracking.

## Example

You buy $42.18 at Trader Joe's on your linked card. The bank's alert email arrives first: Runway adds "Trader Joe's $42.18" to Needs a home, waiting, and lowers Free to Spend by $42.18. The next morning the bank posts the charge. It matches, merges, and nothing changes in Free to Spend. Had no charge come in five days, Home would show it under "Not from your bank yet".

## Bank emails that are not purchases

Your bank also emails about things that are not purchases. Runway reads which kind each one is, shows the kind on the email, and acts only where the email changes something in your plan. A notice never adds or moves money by itself, except a payment the bank says it sent (below).

**How Runway reads them.** Fixed patterns label the sure kinds (a declined charge, a deposit, a transfer, a balance alert, a statement, a security code) without spending an AI read. Payment emails go to the AI too, for who the payment is to, how much and which day. When the AI is capped or unavailable, a payment email the patterns could label is still labelled, just without the payee.

**Which bill it's about.** A payment notice is matched to a bill when exactly one live bill fits: its name is the payee's (or one name contains the other), and it has a payment within 7 days of the day the email names. When two bills could fit, the amount decides; if it still can't decide, it matches nothing. A payment toward a credit card is never matched to a bill.

| What the email says                                                       | What Runway does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Payment sent, posted or received**                                      | At Track, marks that bill's payment paid on its own, with Done for you and an Undo ("Undo and mark it not paid"). A bill with a range takes the email's amount, and is left for you to mark when the email gives none. It never marks a payment already paid, one you took back, one due before you started tracking, or one a later failed or cancelled email names. At Link nothing happens: the bank's charge marks it.                                                                                                                                                                |
| **Payment failed or returned**, **payment cancelled**                     | If the bill was marked paid before the email, or marked paid on its own (autopay) after it with no later email saying it went through, Things to fix shows "Your bank says Rent's Dec 1st payment didn't go through" near the top, with the payments due now. It opens the bill, which offers **Mark not paid** or **It went through**. If the payment wasn't marked paid, the bill's sheet just says so. If no bill matches, Things to fix names the payee and amount; the email offers **Add it as a bill** (name and amount filled in, the day left for you) and **Got it** clears it. |
| **Payment scheduled**, **payment due**                                    | A quiet line on the bill's sheet: "Your bank has it scheduled: $84.12 on Dec 15th" (or "Your bank says it's due"). It never changes the plan's amount. With no matching bill, the email offers **Add it as a bill**, filled in with the name, amount and day.                                                                                                                                                                                                                                                                                                                             |
| **Subscription cancelled**                                                | When a live repeating bill matches, "Netflix looks cancelled" appears under "To check" on Home and Bills, offering **End the bill** or **Keep it**.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Refund or reversal of a charge**                                        | Handled like a store's refund (above): tied to the one purchase from that store in the last 60 days that fits, worded as the bank's ("Your bank refunded $12.00 from Target to Groceries"), with an Undo.                                                                                                                                                                                                                                                                                                                                                                                 |
| **Money you sent someone** (Zelle, Venmo, Cash App "You sent $40 to Sam") | A purchase, named for the person. A bank's own "You sent $500 to your savings" or "You paid Capital One" is a move or a payment, never a purchase.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Declined charge, deposit, transfer, balance, statement, security**      | Labelled only. The email says why nothing was counted. A declined charge never happened, and a deposit or transfer reaches you through your bank link or an income day.                                                                                                                                                                                                                                                                                                                                                                                                                   |

While amounts are hidden, these warnings fold into "Something needs a look", like every other warning.

**Example.** Rent ($1,800, autopay, due Dec 1st) is marked paid at Track on Dec 1st. On Dec 2nd your bank emails "Your payment to Oakwood Apartments was returned". Things to fix shows "Your bank says Rent's Dec 1st payment didn't go through". You tap it and choose Mark not paid. Rent is unpaid again, and $1,800 is back in what is held for it.

## The code

- [`functions/src/apps/runway/email/`](../../../../functions/src/apps/runway/email/): takes the email in, reads it, and turns it into a purchase or a notice.
- [`storeOrders.ts`](../engine/storeOrders.ts), [`bankNotices.ts`](../engine/bankNotices.ts), [`receiptMatch.ts`](../engine/receiptMatch.ts) and [`emailTwins.ts`](../engine/emailTwins.ts): what an order, a bank's notice, a receipt or a second copy does to the plan.
- [`workers/email-router/`](../../../../workers/email-router/): passes mail sent to a Runway address to the server.
