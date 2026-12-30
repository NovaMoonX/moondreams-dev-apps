# How a bill's payment gets marked paid

A bill has a payment for each due day. A payment is paid when something marks it. This page lists every way that can happen, and what it does to your money.

## What "paid" does

Marking a payment paid takes its amount out of what the bill holds. If the bill hasn't been fully set aside yet, the missing part comes out of Free to Spend (see [free-to-spend.md](free-to-spend.md)). Taking a payment back puts it all back.

## By hand

- Open the bill and mark a payment paid. It is paid today, at the planned amount. If part of it isn't set aside yet, the sheet says so first: "$300 of it is not set aside yet and comes out of Free to Spend". You confirm or cancel.
- A bill with a range ("$80 to $120") asks what it really was. It never guesses.

## The checklist and Home

- The payday checklist lists the bills a confirmed day set money aside for. A row is ready, waiting (not fully set aside yet) or autopay.
- Ticking a ready row marks it paid at once, with no question. The toast says so, with an Undo. Home's "To pay now" card works the same way.
- A waiting row asks first, like the bill's sheet, because part of it would come from Free to Spend.

## Mark all

"Mark all" on the checklist marks every ready row paid in one go, with one Undo and the real count in the toast. It skips ranged bills (they need an amount), waiting rows and autopay rows. If some fail, it tells you how many were marked and leaves the rest.

## Autopay at Track

A bill set to pay itself is marked paid for you at Track, on its pay day:

- It marks unpaid payments whose pay day has come, at the planned amount (the top of the range for a ranged bill).
- It never reaches back before you turned autopay on, or before tracking began, so it never pays old months.
- A payment you took back is yours from then on and is never marked again.
- A ranged bill's mark is an estimate: Home asks "Enter what it charged" and you give the real amount.

## At Link: a charge matched

At Link, Runway doesn't guess. It waits for the bank's charge, for an autopay bill and for any bill you matched to a charge once. A charge matches a payment when all of this holds:

- It is a posted charge from the bank, not already used by anything, and sitting in Needs a home.
- It is on the bill's card or account, or one Runway learned from a charge you picked for it. A bill not on autopay never reads your main bank account as its own.
- It is within 3 days of the due day.
- Its amount is within the payment's range (exact for a fixed bill).
- Its name looks like the bill's: a merchant name Runway learned from earlier matches, or, for an autopay bill only, the bill's name inside the charge's.
- It is the only such charge, and no other payment wants it.

Then the payment is marked paid at the charge's amount, on the due day. The charge stops counting as spending (the bill already counted it) and Runway learns the merchant name for next time. Done for you shows it with an Undo. On an autopay bill, a payment you marked by hand is never matched; on any other bill, one you marked by hand with no charge yet takes its charge the same way.

## Telling Runway which bill a charge paid

Any charge that hasn't gone anywhere yet offers "It's a bill" on its sheet (at Track and Link). Pick the bill: its payment closest to the charge's day (5 days after it back to 10 before) is marked paid with the charge, with an Undo. No bill for it yet? Make a new bill from the charge: its name, amount, day and card or account are filled in, you say how often it repeats, and the charge is its first payment. One Undo takes both back. A pending charge can be said to be a bill once it posts. That pick teaches the bill the store's name and the card or account the charge was on, so at Link its next charges match on their own, as above. The purchase then says which bill it paid and opens it; the bill's History shows each payment with its charge, and a paid payment with no charge offers "Which charge was this?". The bill's More lists what it remembers, with Forget.

## "Which charge was this?"

If an autopay payment at Link is 3 to 45 days past due with no match, Home asks which charge it was. The list shows posted charges from 5 days before to 10 days after the due day, on the bill's card or account, closest amount first.

- Pick one: it is matched as above.
- "Not here yet" hides the question for 3 days, on this device.
- After 45 days with no match the payment goes back to your to-pay list as a normal bill, to mark by hand.

## "Enter what it charged"

At Track, an autopay ranged bill was marked at the top of its range. Home asks what it actually charged. You give the amount, and the payment is corrected. Money you had set aside and didn't use goes back to Free to Spend.

## Taking a payment back

- If a charge settled it, the charge goes back to Needs a home and the payment is open again. Runway won't match that charge to that bill again.
- Otherwise a reversing entry is written, and the payment is open.
- A payment you take back is never marked again by autopay. At Track, taking back an autopay payment you entered restores the estimate.
- Undoing something Runway matched itself is not a take-back; that charge is free to match again.

## Per level

- **Plan.** By hand and the checklist only.
- **Track.** Adds autopay marks and "Enter what it charged".
- **Link.** Adds charge matching and "Which charge was this?" in place of autopay marks.

## Example

Netflix, $15.99, autopay, due Dec 3 at Link. On Dec 3 the bank posts "NETFLIX" for $15.99 on the card. It is the only candidate, so Netflix is marked paid at $15.99 and the charge leaves Needs a home. Home shows it in Done for you. If the bank had posted two $15.99 Netflix charges, Runway wouldn't choose, and on Dec 6 Home would ask "Which charge was this?".

## From your bank's emails

- **Payment sent (Track).** When your bank emails that it sent a bill's payment and exactly one bill matches, the payment is marked paid, with Done for you and an Undo. At Link the bank's charge does this instead.
- **Payment failed or cancelled.** A payment already marked paid stays paid, but Things to fix asks: Mark not paid, or It went through. Nothing is unmarked without you.
- **Scheduled or due.** Shown on the bill's sheet as what the bank says it will take. It is never written as the amount.
- **Subscription cancelled.** Offers to end the bill, or keep it.

How an email is matched to a bill is in [email.md](email.md#bank-emails-that-are-not-purchases).

Related: [free-to-spend.md](free-to-spend.md), [email.md](email.md), [paychecks.md](paychecks.md).
