| Journey | Level | Walked | Result |
|---|---|---|---|
| Home cards and notices | All | Alex, Jamie, Morgan and new plans | Each card opens what it names; closing one offers Undo and survives a reload |
| Pay didn't show up | Plan, Track | Moved the clock past a payday | "Running late" puts it away for the day; "It's not coming" records it |
| Payday, payday's coming | Plan | Two days before, on the day, a week late | The card changes with the day; the payday pages themselves come in the next PR |
| Check before buying | Plan, Track | From Free to Spend | Opens and answers |
| Customize Home | All | Yes | Sections turn on, off and move |
| Find Accounts and Settings | All | Yes | One tap from Home; every old row found |
| Money past what's free | Track | New plan, started with $60, spent $95 | A card, the Free to Spend page and "Take some back" |
| A big cost comes up short | Plan, Link | Alex, Jamie | One card with a count, opening the list |

<details><summary>Regression check: 12 rows, no access changed</summary>

| Area | What could go wrong | How it was checked | Result |
|---|---|---|---|
| Rules, indexes, functions | Access widened | No rule or index in the diff; the server's plan reader learns two fields (`check:server-copies`) | Unchanged |
| The plan document | Older plans trip on the new fields | Both read as empty when missing; seeded plans opened | Fine |
| Money figures | A figure changes | The engine's only change is the two empty defaults; figures compared before and after on seeded people | Same |
| Hidden amounts | Words give a figure away | One line stands for over, zero and any amount, and the check compares them | Fixed in review |
| "Already taken care of" | Said while something is wrong | False when anything is short, undated, due or skipped, or a pay waits; each case in `check:runway-home-cards` | Fixed in review |
| Old doors | A row nobody can reach | Every row of the old Plan "More" and Home header listed and found | None lost |
| Closing a card | Comes back, or is lost offline | Reload, Undo and a failed write | Stays, returns, says so |
| Bills due | Paid twice | The sheet uses the same write as Days | Same |
| Settings links from other screens | Dead links | Old addresses opened | Still land |
| Horizon, Goals | The nudge they share with Home | Closed on one, read on the other | Agree |
| Phones at 320, 340 and 360, and a 1280 screen | Cut or wrapped text | Measured | Fine |
| Light and dark | Unreadable text | Both looked at | Fine |

</details>

<details><summary>Debug view</summary>

"Why these cards" beside the dots lists every card considered and the rule that showed, held or closed it. The Free to Spend page keeps its breakdown.

</details>

<details><summary>Reviews: size L, every finding fixed or listed</summary>

- Technical, in three parts: the cards, stored marks and money lines.
- Product and design: all journeys above, at 320 to 1280, light and dark.
- A senior pass over the whole: no blocker. It found that the money line could say bills were taken care of while one was due, that the words under hidden amounts gave away a $0 and a shortage, and that All your money at Track opened balances it isn't built from. All fixed.

</details>

<details><summary>Not checked</summary>

- A real bank: reconnecting, and All your money from live balances.
- The New dot clearing on a second device.
- Closing a card while offline, on screen (the code path is checked).
- Reduced motion, and the keyboard open on the balance sheet.

</details>

<details><summary>Possible follow-ups</summary>

- Focus returns to the gear after closing Settings.
- The card payment sheet starts at the full amount, including payments still pending.
- A "finish setting up" card for payday reminders.
- Envelope tiles with a small bar.

</details>
