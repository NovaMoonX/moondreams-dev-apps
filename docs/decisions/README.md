# Decisions

Why things are the way they are, for anyone who has to change them later. A convention in `docs/conventions/` says what to do; a record here says how we got there: what was on the table, what we weighed, what we chose and when to look again. When a rule's bullet links a record, read the record before changing the rule.

## When to write one

Write a record in the PR that makes the decision, without being asked (owner, assistant tools: "we may have to edit this in the future… include what we considered, our reasonings"), whenever a decision is:

- **key**: it shapes how many apps or files work (a contract, a data shape, how tools are offered, a platform choice), or would be costly to undo;
- **not straightforward**: there were real alternatives, the owner and the session went back and forth, or the obvious approach was turned down for a reason someone would otherwise rediscover the hard way;
- **resting on outside facts**: a provider's docs, limits or behaviour, which change and need re-checking.

A one-PR choice that the code and its convention already explain needs none. A light call made for the owner (`automerge` "Decisions I made for you") is listed in its PR, not here, unless it is also one of the above.

## How to write one

One file per decision, `YYYY-MM-DD-short-name.md`, kept short enough to read in five minutes:

1. **The question** in a line or two, and the situation that forced it (numbers where they exist).
2. **What we considered**: each option in a short paragraph, with what it gets right and why it lost (or won).
3. **What we chose** and how it works, in a few bullets.
4. **Why**: the reasoning, with each outside fact quoted and linked to the provider's own page, and the owner's words where they settled it.
5. **How it is held**: the convention bullet and the check that enforce it, by name.
6. **When to revisit**: what would change the answer (a fact still unconfirmed, a client feature arriving, a limit reached), so a later session knows when the reasoning has expired.

The convention or rule the decision produced links the record (`Why, what else was weighed and when to revisit: docs/decisions/…`), and the record names the convention, so either leads to the other. A later change to the decision edits the record, adding a dated line under **Changes** with what changed and why, rather than writing a second record that contradicts the first.

## Records

- [2026-11-25 How apps offer tools to assistants](2026-11-25-assistant-tools.md): the same three tools per app (read, add, save), switched-off reads and changes listed and marked with the switch that opens them.
- [2026-11-25 How a spoken assistant hears, answers and speaks](2026-11-25-spoken-assistant-turns.md): the wake phrase on the device, Flux for the question, Claude Haiku streamed sentence by sentence, device tools and a capped web search.
- [2026-11-26 How an AI's changes are shown](2026-11-26-showing-ai-changes.md): one summary that names who changed what with its Undo, a tint-and-edge mark on each changed item in the app's own accent, one fade with no motion under reduced motion.
- [2026-11-26 Which AI model a feature uses](2026-11-26-choosing-an-ai-model.md): Claude Haiku for text, Gemini for audio and video, photo readers left on Gemini until one misses, priced against the $100 Anthropic credit.
- [2026-12-08 Runway's Google Wallet card](2026-12-08-runway-wallet-card.md): a Generic pass with amounts and envelope names (the owner's choice), pinned envelopes on the front in two rows of two, new purchases counted since Spend was last opened, blanked rather than deleted when turned off.
- [2026-12-16 How Runway learns a shop's website for everyone](2026-12-16-shared-merchant-websites.md): the website (not the logo image) learned by votes per name and by Plaid entity, compared by registrable domain, so a shared name recovers instead of staying unclear.
- [2026-12-18 How Back is kept closing the top layer](2026-12-18-back-closes-the-top-layer.md): a source scan of every file for dialogs with no layer, close-then-push doors and swapped views with no back step, an allow-list that fails when stale, and browser checks of the shared hooks for the rest.
- [2026-12-18 How the mobile apps style](2026-12-18-mobile-styling-uniwind.md): Tailwind classes through Uniwind, on Tailwind 4 like the site, against tokens under the site's names that each app sets for light and dark; NativeWind 5 failed to bundle on Expo 58.
- [2026-12-18 Waybi's tracking core](2026-12-18-waybi-tracking-core.md): the tracking rules written once in Kotlin Multiplatform (a JVM library for Android, an XCFramework for iOS) with JSON behaviour fixtures, kept until the iOS build or the battery runs say otherwise.
- [2026-12-20 An outside assistant can take back any change](2026-12-20-assistants-take-back-any-change.md): any change in a recipe's history, behind Edit recipes, confirmed with the person first and itself recorded and undoable.
- [2026-12-20 When a view stays built while hidden](2026-12-20-kept-views.md): React's `Activity` is the default for an app's tabs and a tool for slow views inside a screen, never for views opened per record, with its seven costs and what handles each.
- [2026-12-21 Waybi's sharing grants](2026-12-21-waybi-sharing-grants.md): circles, levels and breaks in the Realtime Database beside the spot, a function-written grant per pair for circles only, direct shares read by the rule itself, and every grant re-checked at read time so a stale one only refuses.
- [2026-12-21 Deleting a Waybi account](2026-12-21-waybi-delete-account.md): a server-written request in the Realtime Database dated 13 days 22 hours out, an hourly sweep, hidden from everyone while it waits, cancel until it starts, and the sign-in kept for someone who uses the site's other apps.
- [2026-12-21 Waybi's circle invites](2026-12-21-waybi-invites.md): a six-character code and a `waybi://join` link, held and counted by two callables the phone calls over the protocol; circles are made and left by the phone.
- [2026-12-21 Where the mobile store builds run](2026-12-21-store-builds-on-github-runners.md): `eas build --local` on GitHub's free runners for public repos, numbered from EAS's remote counter and submitted with `eas submit`, with Expo's cloud a backup kept for the last few builds of the Free plan's month.
- [2026-12-22 How the side menu opens from the edge](2026-12-22-side-menu-edge-pull.md): one page-wide touch listener that claims a sideways pull from the left 44px, giving way to anything with its own drag, with the outermost sliver left to the phone's Back.
- [2026-12-22 Waybi's Live level](2026-12-22-waybi-live-record.md): a stored level `stream` shown as Live, its own `waybi/stream` record and grant, `live` kept as On the map.
- [2026-12-21 Waybi's map](2026-12-21-waybi-map.md): MapLibre React Native on OpenStreetMap vector tiles from OpenFreeMap, styled from Waybi's tokens for light and dark, with the credit always on the map; OpenStreetMap's own raster tiles turned down by their usage policy for distributed apps.
- [2026-12-22 Waybi's places](2026-12-22-waybi-places.md): the maker's copy and one copy per circle, written in one update; the maker changes it while in the circle, anyone there once it's left with them; search through our server.
- [2026-12-23 How a Pinch recipe always says how it keeps](2026-12-23-pinch-keeping-details.md): filled in by every way a recipe comes in, the source first and a cautious estimate after, gaps only, with "doesn't freeze well" as its own answer.
- [2026-12-25 The owner answers in chat, and the admin board is off](2026-12-25-answers-in-chat.md): her words quoted on the PR settle an item, in place of the dashboard or a one-tap confirm; what is off, what stays, and how to turn it back on.
- [2026-12-27 Waybi's problem reports](2026-12-27-waybi-problem-reports.md): a form in the app, kept by the server where no phone can read it, pictures only when added and gone in 30 days, and news that never quotes a report; a Google Form and GitHub issues turned down.
- [2026-12-28 Blocking someone in Waybi](2026-12-28-waybi-blocking.md): one private record per pair, refused by the rules first; to the blocked person it looks like Hidden plus silence; the maker of a circle can take someone out, and that person's own phone tells them once.
- [2026-12-28 Reporting someone in Waybi](2026-12-28-waybi-person-reports.md): sent the way a problem is, with who it is about in place of the phone's details; a folder and sheet only the owner opens, the person never told, gone with either account.
- [2026-12-28 Waybi's rules](2026-12-28-waybi-rules.md): a screen of their own after signing in, with a copy of the yes on the phone; a small word check whose list stays out of the repo; live only after blocking and reporting.
- [2026-12-29 How Waybi's day history reads only new points](2026-12-29-waybi-history-reads.md): the day's walk kept on the server 10 minutes short of the newest point, with the whole day read again every 2 hours and once it ends, since late points can't be spotted without reading them.
- [2026-12-29 Each Cloud Function loads only its own code](2026-12-29-functions-load-their-own-code.md): the build writes an entry file from the one list in `index.ts`, so an instance loads the file its `FUNCTION_TARGET` names; separate codebases and a hand-kept lazy index turned down.
