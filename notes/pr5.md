Resolves #1588
Resolves #1684

📋 Status: STATUS_HERE

## Overview

Spend, cards, accounts and Settings now open with one figure and one thing to do. Everything else is a tile or one tap further in.

- **Placing purchases is one at a time.** "1 of 17 to place": the purchase, the envelopes it most likely belongs in, one tap. The sheet stays open until you've been through them all or close it.
  - Skip leaves one for later. Placing says where it went, with Undo, and offers a rule when the same shop comes up again.
- **Spend is a list by day** under what you've spent. Groups, rules and account moves share one row.
  - A purchase opens to its amount, its envelope and up to three tiles. Splitting, refunds, rules, the email and removing it sit under More.
- **A card opens to what's waiting to be paid,** with one main button: Pay, or Move money when the money isn't there yet. History, statement and changes are tiles.
- **Accounts open with a bar of what each holds,** in colours that never repeat, and the total. The blue text that was hard to read in the dark is gone.
  - An account shows what's in it as one bar. When it's short, the sheet says by how much and offers the ways to close it.
- **Banks, email purchases, notifications, tracking and deleting your plan** follow the same shape: what's true now at the top, one main action, the rest below.
- **These screens weren't in the walkthrough,** so they were drawn as they were built. The pictures below are the drawings to check.

## What you need to do

**As an existing user:** nothing to set up, and no figure changes. A few actions moved; the table under How it works says where each went.

**Try it:** Spend, then "See them all" or the card for purchases to place; a card; Settings, then Accounts.

**Merge order:** after [#1710](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1710) (setup) and [#1738](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1738) (Home), which this builds on.

### Decisions I made for you

- A sheet has one main button and at most three tiles; everything else is under More (other option: keep every action on the sheet as a row).
- Placing walks the list as it stood when you opened it, so a purchase arriving meanwhile waits for next time (other option: add it to the end).
- Account moves waiting for their other half stay open at the top of Needs a home, since they count as spent until you answer (other option: fold them to one line).
- Tapping an account or card listed under a bank now opens it (other option: leave the rows as plain text).

<details><summary>Minor calls (9)</summary>

- "See the rest" replaces Done at the end of placing when some are left.
- Email purchases list 10 before "See all".
- The "Pick every account" warning shows only when a bank is already linked.
- Tracking history shows dates only.
- At Link, Tracking no longer offers Track as a step back on its own; stopping the bank link does that.
- Rules are grouped by envelope rather than by card.
- "Refreshed 5 min ago" sits at the foot of a card or account.
- The main account is marked under its name when you haven't chosen one, under More once you have.
- Month headings became day headings on Spend.

</details>

## How it works

- **Presentation only.** No rule, index, function, stored field or money calculation changes.
- **Placing:** `PlaceSheet` keeps the list it opened with and reads the live one before each step, so something placed elsewhere is never offered.
- **Shared pieces:** `ActionTiles`, `SegmentedBar` and the More rows are the ones the site already has.

| Was | Is now |
|---|---|
| Spend: Groups, Account moves and Rules buttons | One row, "Groups, rules and moves" |
| Purchase: Change, Split, rules, refund, email, Remove | The purchase's More |
| Purchase: Add receipt, group | Tiles |
| Card: Change, link to bank, Archive, bills, bank data | The card's More |
| Card: History, Statement | Tiles |
| Card: Pay, Move money | The main button, or a tile when the other one leads |
| Account: Update balance, Refresh | Tiles |
| Account: Link to bank, Change, Choose what it holds, Archive | The account's More |
| Account: "What's in here" | The bar |
| Account: the route map and list | Behind "Change the route" |
| Bank: Reconnect | The main button when it's needed |
| Email: Read the whole email | Tap the email |

## Screenshots

SCREENSHOTS_HERE

## Journeys

JOURNEYS_HERE

EVIDENCE_HERE

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01XbCqTstiBFwzuBsra6Zxsr
