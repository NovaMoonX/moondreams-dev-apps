# How Runway handles moving money between your accounts

When money for something changes accounts (an envelope topped up from another account, a payday hop, a card's money going to the account that pays it), Runway counts it in the plan at the tap and gives you the bank transfer to make. This page says when a move needs a transfer, when it gets a memo code, and how Runway knows the transfer happened.

## In order

1. **You move money.** From Move money (an account's sheet, or floating on Account moves), Set amount, Set aside or Put toward. The plan changes at once: Free to Spend and the item's figure move as soon as you save.
2. **Runway works out the route.** A move needs a bank transfer only when the money leaves one account and the thing it is for is kept in another. A move inside one account (from Free to Spend to an envelope kept in the same account) is only in the plan: nothing to do at the bank.
3. **A code, only within one bank.** When both accounts are at the same bank, the transfer gets its own memo code (`RW-` and four letters), shown when you save and on the to-do. Put it in the transfer's memo. A transfer between two different banks can't carry a memo, so it gets no code. An account with no bank name counts as another bank.
4. **It waits on Account moves.** Under "To move in your bank", with its two accounts, the amount and the code when it has one. Each account's What's in here shows it too: "Waiting to move to Wealthfront Cash" on the account it leaves (that money is held there, not free) and "Coming from Checking A" on the account it reaches (not in that balance yet). When the same money comes in from one account and goes on to another, the middle account shows one "Passing through" row until the first transfer is done.
5. **Runway sees the transfer.** At Link, a bank transfer reaches the to-do by its code when it has one. Without a code, it reaches the to-do when it is on the same route for the exact amount, on or after the move's day and within 7 days. When two moves share a route and amount, the older one is reached first. A transfer a move is still waiting for is never also counted as a payday transfer or a card's move.

6. **The code stays with the transfer.** Once a transfer between two accounts at one bank is matched, Account moves shows the code it went by, and opening it lets you copy it: the one in the bank's own text, else the one its payday or move gave it. When two moves fit it equally well, it shows none.

## Paydays and cards

- **A bill's money follows its transfer.** A bill can be kept in one account and paid from another. Once you tick the payday's transfer (or the bank shows it), what it carried for the bill counts in the account it went to until that payment is made, and anything it didn't carry stays where the bill is kept. Undo the tick and it goes back. A transfer ticked before the bank shows it already counts at the other end, as it does for goals. A tick made before Runway noted which bill each part was for is matched by the bill's name, when only one thing has that name.
- **Payday transfers** follow the same rule: a hop between two accounts at one bank has a code; a hop to another bank has none and is ticked by its route and the day's window. When a payday sends money A → B → another bank, B shows both: "Coming from A" and "Waiting to move to" the last account, so you can see what the money passing through B is for.
- **Card payments.** Money owed on a card waits where each charge's envelope is kept, then moves to the account the card is paid from. Those moves are on the card's sheet ("Move money for this card") and the payday checklist, and the money's row in What's in here says where it moves to; the account the card is paid from shows it as "Coming from". When both accounts are at one bank each route carries a memo code, which your bank's transfer shows back to Runway so it can mark the move reached; between banks there is no code.
- **Money moved for a card is used up by the payment.** A transfer into the account a card is paid from counts there for the charges made before it, until a card payment uses it up. A payday's transfer gives each card only what it carried for that card, so the part for bills never reads as card money. A payment takes the move of the same amount first, then the recent ones, oldest first, so money you already moved for the next statement is left alone. That happens once your account and the card both show the payment, or 14 days after it left. New charges then wait where their envelope is kept, not in the account you pay from. Money that has since left for a bill isn't counted for a card either.
- **A card payment you started counts until it leaves.** Some cards drop their balance before the payment has left your account. Once the card shows the payment, all of it is kept back as "Payment to X on its way" on the account it leaves, and lowers Free to Spend, until the bank shows it or 14 days pass. If you paid from another account, open that row, tap the payment and choose "Stop holding it". A typed balance is left alone, since it never shows a payment leaving.

## Per level

- **Plan.** A move is plan-only: no route, no code, no to-do, since Plan has no Account moves.
- **Track.** Moves between accounts are listed as to-dos. Runway can't see the bank, so a to-do drops once both accounts' typed balances are dated after it, or after 30 days.
- **Link.** The bank's own transfer reaches the to-do as above. "Outside the plan" isn't offered, since Free to Spend follows the bank. What each account holds is only split this way at Link, so a bill's money following its transfer shows here and not at Plan or Track.

## Examples

- You top up Vacation ($200), kept in Checking B, from Checking A's Free to Spend. Both are at Capital One: Free to Spend falls by $200 at once, and Account moves lists "Checking A → Checking B, $200, RW-K4TQ". The transfer with that memo ticks it.
- You top up Emergency cushion ($500), kept at Wealthfront, from Checking A. No code: the to-do reads "Checking A → Wealthfront Cash, $500". A $500 transfer on that route within a week ticks it; a $450 one doesn't.
- Payday puts $600 for Groceries and Emergency cushion through Checking B on its way to Wealthfront. Checking B reads "Coming from Checking A $600 · RW-Y3U4" and "Waiting to move to Wealthfront Cash $600", and its own Free to Spend doesn't change.
- Rent ($1,200) is kept in Checking A and paid from Checking B. Before payday's transfer Checking A counts it; once the transfer is ticked, Checking B does, until Rent is paid. Neither account's own share of Free to Spend changes when the money lands.
