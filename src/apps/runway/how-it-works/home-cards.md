# The cards at the top of Home

Coming with [#1574](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1574) and [#1576](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1576); not built yet. Today Home stacks its warnings and to-dos one above another.

Home shows one row of cards, one card at a time, all the same size. Swipe sideways or tap a dot; "2 of 5" says where you are. Nothing below moves as cards come and go.

## The order

Cards that need you come first:

1. Payday, on the day. A late pay, or a payday left half done, takes the same place.
2. To-dos from a pay, and a card payment that is due.
3. Purchases to place (Link).
4. Warnings: a Horizon cost coming up short, or a plan that asks more than your pay.

Then cards you only need to know about, each with a close button:

- Payday in two days.
- A heads-up, such as the phone bill that pays itself.
- Purchases since yesterday (Track).
- A one-time notice about something new.
- A setup step, such as a payday reminder.

## What clears each card

| Card | Cleared by |
|---|---|
| Payday, today or half done | Going through it. Finish later keeps the card, at the step you reached |
| A late pay | Saying it came, that it is running late (asked again tomorrow) or that it is not coming |
| A to-do | Done, or Paid. At Link, a payment your bank shows clears it |
| Purchases to place | Placing the last one |
| A warning | Covering the gap, or making the plan fit |
| Anything you only need to know | The close button, or the day passing |

A closed card stays closed on every device. When a card goes, the next slides into its place.

## By level

- **Plan:** never a card about purchases.
- **Track:** adds purchases since yesterday.
- **Link:** adds purchases to place, and the payday card reads your pay from the bank.

## For example

On Jan 2, at Link, you might see: "Payday · $2,140 from Acme is in Capital One", then "2 purchases to place · Amazon and Venmo", then "Moving is $230 short · Around Jan 15, before your next pay". After those comes "Phone, Jan 10 · $34 is set aside. It pays itself, so nothing to do." with its close button.
