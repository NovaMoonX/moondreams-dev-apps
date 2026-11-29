Resolves #1275

## Overview

- **Readings finish a recipe like a cookbook (on by default).** The AI adds the steps a recipe implies but skips, at the point they're needed, such as melting the butter or chopping the onion. It splits a packed step into one action per step and pads prep and cook times for a home cook. It fills in a missing category, times and keeping details too. It never adds an ingredient or an amount.
  - `PinchSettings.isFinishingRecipes` (default `true`). The prompt and schema come from `getPrompt(isFinishing)` and `getResponseSchema(isFinishing)`. Additions are listed in `finished`, and estimated fields in `estimated` (`PREP`, `COOK`, `FRIDGE`, `FREEZER`, `REHEAT`).
  - **Off** means it reads only what you gave it. `normalizeExtractedRecipe(…, false)` drops anything the model admits it filled in.
- **Cook times always come back like a cookbook's.** A bake gets a duration even when the recipe gives the temperature only once, and that temperature carries to each later bake (the cornbread and the dressing both at 350°F, each with its own time).
  - Prompt rules in `lib/extractRecipe.ts`. No schema change.
- **Turning finishing off for one recipe or for all of them.** The reader has a "Finish it like a cookbook" switch, now in a padded card with the AI sparkle. It applies to that reading only. The setting is "Finish recipes like a cookbook" in Settings → Adding recipes.
- **The notice at the top of a read recipe is a friendly card, not a list of caveats.**
  - A sparkle disc and a headline: "We followed your notes", "Finished like a cookbook", "Filled in and finished for you" or "Filled in from your recipe".
  - Each detail is one plain line with its own emoji: ⚠️ couldn't read, 📝 your notes, 📌 your usual picks, 👩‍🍳 what finishing added, 🍽️ servings, ⏱️ time, 🧊 keeping.
  - Two details show. The rest are behind a "See all 5" pill that opens a "What we did" sheet. There's no chevron.
  - Anything it couldn't read comes first and says what to do: "Check it against your recipe."
  - Built by the pure `getReadNotice` (`utils/readNotice.ts`, now `{icon, text}` per detail) and checked in `pinchReadNotice.ts`.
- **Long measures sit under the name instead of wrapping beside it.** "enough to fill the pan about two thirds" gets its own line above the note, so the row never breaks mid-phrase. A measure that's cut short shows "more" and opens in place.
  - `RecipeIngredients`: measures over 10 characters move to `LongAmountLine`. The editor's "How much, in words" box grows with its text, up to 3 lines and 40 characters.
- **Pinch remembers your picks.** When a reading can't place a plain name and you pick one (flour → Bread flour), the next reading links it by itself, with no Choose chip. Pepper's revisions use your picks too. The matching is plain code, never the AI.
  - Stored in `PinchSettings.ingredientPicks`, keyed by the name minus filler words, at most 200. An exact match always wins over a pick, and a pick whose ingredient is archived is ignored.
- **Settings → What you see → "Your usual picks"** lists your picks, each with Forget and its own Undo. A search appears once there are eight picks. A pick that no longer applies is listed last, with the reason.
- **The Choose drawer is one field.** The name box is also the search.
- **Ingredient rows keep whole words.** "Meat" no longer breaks as "Me / at". **Steps in the form show up to six lines.** **Cooking spray** is in the catalog.
- **Emoji in intro cards are centred** beside their text, in Pinch and Going Once (the shared `IntroCard`).
- **A growing text box opened with text already in it now fits that text** (the shared `useGrowingTextarea`). The library resets the box's height on mount, so the hook fits a new box once more on the next frame. It does this once per box, not on every render, and it keeps refitting when the box's width changes.
- **Other reading fixes:** a description like "whatever meat you're cooking" goes in the note, answers in a conversation attach to the part they answer, and a page's published times replace estimated ones.

## What you need to do

**As an existing user:** readings now finish the recipe by default, with added steps, padded times and estimated keeping details, and the notice says so each time. To get the old behaviour, turn off Settings → Adding recipes → "Finish recipes like a cookbook", or use the reader's switch for one recipe. Picks start empty and fill in as you choose ingredients. Existing recipes are untouched.

After the merge, try this:
1. Read the cornbread dressing recipe. Each bake should come back with a time and 350°F.
2. Read a recipe that says "flour" and pick Bread flour, then read another that says "flour". It should link by itself, and the notice should show 📌.

**Decisions I made for you**
- **Long measures move under the name from 10 characters**, not the ~6 you suggested. At 6, "1 heaping cup" and "2 large" would move too, and they fit fine beside the name. (Other option: 6.)
- **The notice's extra details open a sheet** rather than growing the card, so the form doesn't jump. (Other option: expand in place.)
- **Cook times come from cooking knowledge in the prompt**, not a web search on each reading, which would make every reading slower and cost more. (Other option: search when a time is missing.)
- **What the notice puts first:** what it couldn't read, then your notes and picks, then what finishing added, then guesses.
- **When a pick is remembered:** at the tap, with no message. You can see and forget picks in Settings. (Other option: a "Remember this" switch.)
- **When a pick applies:** only when a reading finds no match. (Other option: picks override matches.)
- **What finishing adds:** never ingredients or amounts. (Other option: let it add missing staples.)
- **Cooking spray nutrition:** approximate, based on oil.

## How it works

- **Data.** Two new keys on `apps/pinch/settings/{uid}`:
  - `ingredientPicks: { [key]: { name, ingredientId, pickedAt } }`, written by dotted field path, with `deleteField` on Forget.
  - `isFinishingRecipes: boolean`.
  - Older documents read them as `{}` and `true`.
- **Rules unchanged.** The settings document is owner-only. Neither key is shared (`share/fields.ts`: `notUseful`).
- **Readings.** `getRowFromRead(…, picks)` links a picked ingredient after `resolveReadName` finds nothing. `getDataFromExtracted` and Pepper's `RevisionContext.picks` pass the picks through. `getUsedPicks` feeds the notice.
- **Shared pieces.**
  - `IntroCard` centres its emoji.
  - `useGrowingTextarea` marks a newly mounted field in its layout effect. A passive effect fits that field on the next animation frame and clears the mark only once the frame has run. Its mount-only cleanup forgets the field, so the size watcher is set up again after a development double run.
- No new function, listener, index or secret.

## Screenshots

| Screen | Before | After |
|---|---|---|
| **Reading notice** — sparkle card, emoji per line | ![read-notice-mobile-before](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/71a92da285f53f8b0f9e8b19a557ffa43c7496b3/pr-1292/read-notice-mobile-before.png) | ![read-notice-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/1c0be12c5990e101c972bfcd8db99052ff97c153/pr-1292/read-notice-mobile-after.png) |
| **Long measure** — under the name, never wrapping | ![ingredient-long-amount-mobile-before](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/f19cc3db5361b6cd2657bdbb2466b4b3fe502e6c/pr-1292/ingredient-long-amount-mobile-before.png) | ![ingredient-long-amount-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/3af9c8bc394e7d3bc11b99a9239ece4dbd611560/pr-1292/ingredient-long-amount-mobile-after.png) |
| **Reader** — switch in a sparkle card | ![reader-mobile-before](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/71a92da285f53f8b0f9e8b19a557ffa43c7496b3/pr-1292/reader-mobile-before.png) | ![reader-finish-on-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/f19cc3db5361b6cd2657bdbb2466b4b3fe502e6c/pr-1292/reader-finish-on-mobile-after.png) |
| **Going Once intro card** — emoji centred | ![going-once-introcard-mobile-before](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/f19cc3db5361b6cd2657bdbb2466b4b3fe502e6c/pr-1292/going-once-introcard-mobile-before.png) | ![going-once-introcard-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/f19cc3db5361b6cd2657bdbb2466b4b3fe502e6c/pr-1292/going-once-introcard-mobile-after.png) |
| **Ingredient row at 375** — "Mea / t" before, whole after | ![ingredient-row-375-mobile-before](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/71a92da285f53f8b0f9e8b19a557ffa43c7496b3/pr-1292/ingredient-row-375-mobile-before.png) | ![ingredient-row-375-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/71a92da285f53f8b0f9e8b19a557ffa43c7496b3/pr-1292/ingredient-row-375-mobile-after.png) |
| **Choose drawer** — one field | ![choose-drawer-mobile-before](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/71a92da285f53f8b0f9e8b19a557ffa43c7496b3/pr-1292/choose-drawer-mobile-before.png) | ![choose-drawer-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/71a92da285f53f8b0f9e8b19a557ffa43c7496b3/pr-1292/choose-drawer-mobile-after.png) |
| **Long step** — up to six lines | ![long-step-mobile-before](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/71a92da285f53f8b0f9e8b19a557ffa43c7496b3/pr-1292/long-step-mobile-before.png) | ![long-step-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/71a92da285f53f8b0f9e8b19a557ffa43c7496b3/pr-1292/long-step-mobile-after.png) |

| New screen | After |
|---|---|
| **Reading notice, folded** — "See all 5" pill | ![read-notice-folded-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/1c0be12c5990e101c972bfcd8db99052ff97c153/pr-1292/read-notice-folded-mobile-after.png) |
| **Reading notice, folded, dark** | ![read-notice-folded-mobile-dark-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/1c0be12c5990e101c972bfcd8db99052ff97c153/pr-1292/read-notice-folded-mobile-dark-after.png) |
| **"What we did" sheet** — every detail | ![read-notice-sheet-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/1c0be12c5990e101c972bfcd8db99052ff97c153/pr-1292/read-notice-sheet-mobile-after.png) |
| **Long measure at 320** | ![ingredient-long-amount-320-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/3af9c8bc394e7d3bc11b99a9239ece4dbd611560/pr-1292/ingredient-long-amount-320-after.png) |
| **Measure editor** — the box grows with the words | ![ingredient-long-amount-editor-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/3af9c8bc394e7d3bc11b99a9239ece4dbd611560/pr-1292/ingredient-long-amount-editor-mobile-after.png) |
| **Measure editor at 320** | ![ingredient-long-amount-editor-320-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/3af9c8bc394e7d3bc11b99a9239ece4dbd611560/pr-1292/ingredient-long-amount-editor-320-after.png) |
| **Reader, switch off** — this recipe only | ![reader-finish-off-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/f19cc3db5361b6cd2657bdbb2466b4b3fe502e6c/pr-1292/reader-finish-off-mobile-after.png) |
| **Choose drawer, typed** — "In your ingredients" | ![choose-drawer-typed-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/71a92da285f53f8b0f9e8b19a557ffa43c7496b3/pr-1292/choose-drawer-typed-mobile-after.png) |
| **Your usual picks** | ![settings-picks-open-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/b64a33ad3329986b2fcd7d8dcc319c96621e031e/pr-1292/settings-picks-open-mobile-after.png) |
| **Forget keeps its place** — with its own Undo | ![settings-picks-undo-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/49aeafbb4657485178a250a8cc3ecaf29f63ceaa/pr-1292/settings-picks-undo-mobile-after.png) |
| **A pick that no longer applies** | ![settings-picks-unused-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/49aeafbb4657485178a250a8cc3ecaf29f63ceaa/pr-1292/settings-picks-unused-mobile-after.png) |
| **Settings → Adding recipes** | ![settings-adding-recipes-mobile-after](https://raw.githubusercontent.com/NovaMoonX/moondreams-dev-apps/b64a33ad3329986b2fcd7d8dcc319c96621e031e/pr-1292/settings-adding-recipes-mobile-after.png) |

Phone, 390px unless noted. The notice is also shown in dark, and the rows and the editor at 320. There are no desktop shots, because every changed surface is a drawer or row that keeps its layout. The readings use a canned reply.

<details><summary><b>Regression check</b>: settings doc gains two keys, rules unchanged; two shared pieces checked</summary>

| Area | What could regress | How it was checked | Result |
|---|---|---|---|
| Rules | Access to settings | No rules change. The doc stays owner-only. | Unchanged |
| Settings doc | Older docs without the new keys | Default to `{}` and `true`; `check:pinch-math` settings cases | Pass |
| Sharing | Picks or the switch leaking into a share | `share/fields.ts` marks both `notUseful`; `check:share-fields`, `check:server-copies` | Pass |
| Readings | Schema and normalizer keys, the strict net | `check:pinch-ingest` | Pass |
| Picks after merging main | Picks still reach readings and Pepper | `check:pinch-ingest`, the new `pinchPepperRevision` pick case | Pass |
| Notice | Headline, order, fold, footer, emoji | `pinchReadNotice.ts` | Pass |
| Shared `IntroCard` | Going Once's intro moving | Before/after of Going Once's card | Pass: only the emoji centring changed |
| Shared `useGrowingTextarea` (11 callers) | An extra fit on every render (found in review), a box that doesn't fit when it opens, or a lost size watcher | One extra fit per new box, kept through the development double run, which also sets the watcher up again. Re-measured the editor: 32 of 32px at 390, 56 of 56px at 320. | Pass |
| Typecheck and lint | Types, scripts, vendored copies | Validator: typecheck, eslint and every Pinch check | Pass |
</details>

<details><summary><b>Reviews</b>: size L. Validator, technical, product, design and lead reviewers. Every real finding was fixed.</summary>

- **This round** (notice, long measures, sparkle row, picks in Pepper, the text-box fix):
  - Design: the dark-mode pill was invisible, the unread line was buried, and a long measure couldn't be expanded. The amount and note now look different.
  - Product: the lines shown now match the headline, the count reads "See all N", and the unread line says what to do.
  - Technical:
    - Pepper didn't apply picks.
    - The text-box fix's "once per box" mark reset itself in its own cleanup, so the box was fitted again after every render. It now has one mark that clears only once the fit has run.
    - The size watcher was lost after a development double run. That was the case before this PR too.
    - The lesson is written into `code.md`.
  - All fixed.
- **Earlier rounds:** picks search, Undo on Forget, picks marked as not used, the strict-mode net, and stale docs. All fixed.
- **Not changed:** picks are frozen at mount if settings haven't loaded yet. This was already the case before this PR.
</details>

<details><summary><b>Not checked</b>: a real Gemini reading, including the new cook-time rules</summary>

The readings in the screenshots and reviews used a canned reply, because Gemini can't be reached from the sandbox. How the model behaves in strict and finishing modes, and whether it now gives each bake a time, is untested.
</details>

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01XbCqTsQZGaHfKjZ5yA7iRA
