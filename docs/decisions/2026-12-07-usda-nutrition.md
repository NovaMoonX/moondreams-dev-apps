# Where an ingredient's nutrition comes from

## The question

Pinch's catalog had USDA numbers from a one-time fill, but a person's own ingredients (typed, read from a recipe by an AI, or added by an outside assistant) had none unless typed from a label. The owner wanted a reliable fill, with people confirming only _which food_ was matched and never the amounts, and asked whether results should be kept on our server so people share them.

## What we considered

- **Ask an AI for the numbers.** Quick, covers any name, but the numbers are a guess the person can't check, which is the reverse of "how we fill it in should be reliable". Lost.
- **USDA's FoodData Central API, cached per name on our server.** Always the current release, but every first lookup costs a request against a per-IP limit shared by every Function instance, and its search alone ranks poorly ("rice" finds rice crackers first). Lost to the bulk file.
- **Open Food Facts.** Branded products by barcode and store brand; right for "Great Value whole milk", wrong for "garlic". Kept as its own later story ([#1401](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1401)).
- **USDA's bulk download, bundled into Functions, with an AI choosing among its rows.** Chosen.

## What we chose

- Foundation Foods and SR Legacy (8,210 foods, about 1.3 MB, 265 KB gzipped) are built into `functions/src/foodData/usdaFoods.data.ts` by `npm run fooddata:build`.
- Our own word search finds 15 candidates; Gemini (`askGeminiJson`) returns only an index, or -1 for none, so every number comes from the table.
- A decided match is kept in the server-only `foodMatches/{hash}` (no uid, no words), tied to the table's release; a no-match for 7 days. AI picks are capped at 3000 a day for everyone and 150 attempts a day per person, counted on every path (the callable and the fill on create).
- A new custom ingredient is filled once by a Firestore trigger, so every way in (the form, a reading, an import, an outside assistant) gets it. Existing ingredients are offered, never changed silently. `nutritionSource` says where numbers came from and is dropped by any other write.

## Why

- USDA's data is public domain and USDA asks to be cited as "USDA FoodData Central" ([download page](https://fdc.nal.usda.gov/download-datasets), [API guide](https://fdc.nal.usda.gov/api-guide)). The credit is in Pinch's "About the numbers" and on each sourced ingredient.
- The API goes through api.data.gov, limited to 1,000 requests an hour per IP ([API guide](https://fdc.nal.usda.gov/api-guide)). Functions share outgoing addresses, so that limit would be shared too.
- SR Legacy is final (April 2018) and Foundation Foods changes a few times a year, so a rebuild with each release keeps up at no running cost, and lookups take no network round trip.
- The owner: "if 2 different users end up needing the same ingredient, then we already have the result"; the cache does that for the AI's choice, the only part that costs anything.

## How it is held

- `docs/conventions/cloud-functions.md` "Third-party results are cached carefully, and shared when every person would ask the same thing" and `docs/conventions/connections.md` "What the app adds to a record on its own happens on the server's write path".
- `.claude/rules/pinch.md` "Nutrition numbers come from USDA's table or from the person, never from an AI".
- `npm run check:food-data` checks the search and the bridges against the bundled table.

## When to revisit

- A new Foundation Foods release (rebuild with `npm run fooddata:build`; the cache moves on by release).
- The data file grows enough to matter for cold starts, or the day's cap is reached often (`foodData.match.overCap` in the logs).
- Branded products land (Open Food Facts) and need the same picker.
