# Waypoint redesign

A planned redesign of Waypoint: a calmer, itinerary-first look (one job and one filled button per screen), ideas that lead to a plan, close-out of expected expenses at scale, real flight and boat legs between stops, and a Wallet card for the day. Screens sit behind the `easier-planning` gate (the Wallet card behind `wallet-card`); a gate changes screens, never data or who can read it. Nothing here is built yet unless its issue is merged.

## How it is built

Issues 40 onward in [`../ISSUES.md`](../ISSUES.md), one small PR each, in the step order below. Each issue's last two criteria move what it ships into the app's own docs.

| Step | Issues, in order | Gate | Next step starts when |
|---|---|---|---|
| 1. Fixes and money | 40 → 41 → 104 → 105; 106 → 107 → 117 | **None** (the close-out, the payer per row, estimates and every money form ship to everyone) | 41 and 105 are merged: the close-out is what everyone's totals read |
| 2. Start and Overview | 102 (icons, before 67); 42 → 43 → 44 → (45, 46) → 47 → 48 → 49 → 50 → 51 → 52 → 53; forms 116 → 109, 110, 111, 112 (needs 51), 115 (needs 47) | **`easier-planning`** (`testing`, registered by 42 or 102, whichever is first). Restyled forms ship to everyone; a gated control inside one shows only with the gate open | 42 and 47 are merged (the start flow and the trip so far that steps 3 and 3b build on) |
| 3. The fast itinerary | 54 → 55 → 56 → 57 → 58; 59 → 60 → 61; 62 → 63 → 64; 65; 66; 67; 68; 69; 70; 71; 72 | `easier-planning` | 56, 58 and 59 are merged (quick add, pencil in, the history batches) |
| 3b. Ideas, stays, from ideas to a plan | 73 → 74 → 75 → 76 → 77; 118 (needs 47, 48, 58, 59, 70, 74); 113 (needs 75); 114 (needs 74); 78 (tags, needs 42) | `easier-planning`; 118's push and its two trip fields are data and ungated | the MVP tier (steps 1 to 3) is on for the owner's next real trip |
| 4. Travel | 79 → 80 → 81 → 82 → 89 | `easier-planning`; entering your own travel is ungated, only the flight lookup is gated | 79 is merged (the Wallet card reads a person's way there and home) |
| 5. Places and travel between stops | 83 → 84 → 85 → 86 → 87 → 88; 108 (needs 79, 80, 85) | `easier-planning` | — |
| 6. The Wallet card | 90 → 91 → 92; 119 only once the owner has a Samsung partner account; 93 (album ask, ungated, here by order) | **`wallet-card`** (`everyone`, registered by 90) | — |
| 7. AI help with planning | on hold (`redesign/ISSUES-ON-HOLD.md`) | `plan-with-me`, not registered | the owner lifts the hold |

## On hold

The owner approved the plan on Dec 4 with three things held: AI help with planning a trip (Plan with me, Find stays that fit, Read this listing, Copy for an assistant), several payers on one bill, and turning a shared expense into a personal one or back. None of it is built, stubbed or given a GitHub issue until the owner lifts the hold. Its drafted issues are in [`ISSUES-ON-HOLD.md`](ISSUES-ON-HOLD.md), which `npm run issues:create` does not read.

## Top-level docs describe what is built

`../PRODUCT.md`, `../UX.md`, `../TECHNICAL.md` and `../NOMOS.md` describe the app as it is today and are not edited ahead of the code. The files here are the plan; when an issue ships, it moves its part into the top-level docs.

## Files here

| File | What it holds |
|---|---|
| [`PRODUCT.md`](PRODUCT.md) | What each step does for the person, the journeys, what was cut or kept and why |
| [`UX.md`](UX.md) | App rules, sitemap, components, journeys and form fields |
| [`canvas.md`](canvas.md) | Board-by-board screen spec and the design language (the ALL and WAYPOINT rules) |
| [`TECHNICAL.md`](TECHNICAL.md) | Data shapes, rules, functions, costs, seeds and checks |
| [`NOMOS.md`](NOMOS.md) | What the redesign changes in what Nomos can read |
| [`DECISIONS.md`](DECISIONS.md) | The planning log: calls made and what the owner answered |
| [`ISSUES-ON-HOLD.md`](ISSUES-ON-HOLD.md) | Drafted issues for the held work |
