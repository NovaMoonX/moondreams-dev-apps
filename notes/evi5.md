| Journey | Level | Walked | Result |
|---|---|---|---|
| Place what came in | Link | Jamie, 18 to place | One at a time to the end; Skip, Undo and "Always put it here" work; what's left is said at the end |
| Say which envelope for one purchase | Track, Link | From Spend and from Home's card | Two taps; the sheet says where a short envelope's money comes from |
| A purchase in twice | Link | From the purchase and from Needs a home | Kept once, at the bank's amount |
| A move between accounts | Link | Paired and unpaired a $480 card payment | Pairs in one tap; unpairing shows it at the top of Needs a home |
| Pay a card, and take it back | Plan, Link | Several cards, a payment over what's owed, a refund on the card | The figure drops at once; Undo brings it back |
| A short account | Plan, Link | Checking B | Says how short, why, and moves money in |
| See what an account holds, open one thing, come back | Link | From Accounts to a goal and to a payday | One Back closes it, the next returns to Accounts |
| Move money | Plan, Track, Link | Each step, leaving halfway, offline | Steps back one at a time; Back does nothing while it saves |
| Banks, email, notifications, tracking, deleting a plan | Link | Each screen opened | Every old action found |

<details><summary>Regression check: 11 rows, no access changed</summary>

| Area | What could go wrong | How it was checked | Result |
|---|---|---|---|
| Rules, indexes, functions | Access widened | None in the diff | Unchanged |
| Money figures | A figure changes | No engine, store write or stored field in the diff; Cards and Plan now read one selector for "to pay" | Same |
| Every old action | One disappears | Each old row listed and traced to its new door (table above) | All found |
| Placing | The wrong purchase is placed when the list changes under you | Reads the live list before each step; one placed on another device is passed over | Fine |
| Double taps | Saves twice | The step holds and Skip is off while a save runs | Fixed in review |
| Back | Leaves a screen, or does nothing | Driven from an account to a goal, to a payday, and out of a finished move | Fixed in review |
| Shared Back helper | Another app's sheets change | New option is off unless asked for; `check:back-layers` and `check:back-history` pass | Unchanged |
| Hidden amounts | A sentence gives one away | Read on Spend, Accounts, a card and an account with amounts hidden | None found |
| Colours | Two parts of a bar look the same | The bar never repeats a colour; past six it groups the rest | Fine |
| Older data | A plan with no accounts, cards or bank | Seeded Plan and Track people opened | Fine |
| Small and large screens | Rows wrap or overflow | 320, 390 and 1280 wide | Fine |

</details>

<details><summary>Debug view: every record keeps its row</summary>

- Purchases, cards, accounts, emails and banks keep "Behind the scenes" last under More, for debug viewers only.
- When an email was read in is now there rather than on the email itself.

</details>

<details><summary>Reviews: size L, REVIEW_LINE</summary>

- **Technical (three parts), product and design, then a lead review:** no blockers left. The lead review confirmed that nothing but presentation changed.
- **Fixed from them:** Back after a finished move and from a card's archive question; a door from inside Accounts to a goal or payday that opened underneath it; Home's count of purchases to sort against what the sheet walks; two figures for cards to pay; an unpaired move that looked lost because its group was folded.
- **Not taken:** none that change what you see; the rest are follow-ups below.

</details>

<details><summary>Not checked</summary>

- Linking a real bank, a real email arriving and a real push: these need the live services.
- A refund and a receipt photo from start to finish.
- A purchase split across two envelopes that both run out.

</details>

<details><summary>Written down</summary>

- A door inside a page-sized screen that leads to another tab closes that screen too.
- A finished view ends the steps before it; Back does nothing while a save runs.
- A row that asks a question is never in a group that starts folded.
- Parts of a bar never repeat a colour.

</details>
