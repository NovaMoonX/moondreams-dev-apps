# Each Cloud Function loads only its own code

## The question

How does a function start without loading every other function? `functions/src/index.ts` exports about 150, so each instance loaded Helm, Runway, `sharp` and the rest before it could answer. Function CPU was the largest charge in December 2026 ($6.29 of $13.32), and Waypoint's expense wrap-up started cold in 140 of 144 runs, 8.7 s at the median.

## What we considered

- **Move heavy imports into each handler** (`await import()`), which [Firebase's tips](https://firebase.google.com/docs/functions/tips) suggest. Lost as the main fix: about 150 handlers to change, and one new top-level import undoes it unseen.
- **Split the functions into several codebases.** Lost for now: each needs its own package, build and deploy, and the shared code would have to be published between them.
- **A hand-written lazy `index.ts`.** Lost: a module's exports must be static, so every function would be named twice, and the two lists would drift.
- **Generate the entry file from `index.ts` at build time.** Chosen.

## What we chose

- `index.ts` stays a list with one line per function. The build then writes `lib/index.js` from it (`functions/scripts/lazyEntry.mjs`).
- An instance with `FUNCTION_TARGET` set to a name in the list loads that function's file alone. Discovery at deploy, a missing target and an unknown one load everything, as before.
- Files are loaded with `require`, not `await import()`: the emulator loads the entry with `require`, which refuses a file with a top-level `await`.

## Why

- `FUNCTION_TARGET` holds the exported name on the live service (read from `sendExpenseWrapUp` on 2026-12-29). `K_SERVICE` is lower-cased, and the emulator sets it too.
- `require` of an ES module needs Node 22.12. Google's Node 22 image was on 22.24.0 on 2026-12-16.
- On a Mac, loading fell from about 460 ms and 135 MB to about 155 ms and 56 MB for the scheduled jobs, and to 240–300 ms for Helm's functions, whose own code is large. The saving on Cloud Run is measured after the deploy, in `docs/cost-efficiency.md`.

## How it is held

`docs/conventions/cloud-functions.md` "A function loads only its own module", and `npm run check:functions-load` in CI: every function loads alone with the same options as in a full load, and each file that uses Firebase Admin sets it up itself.

## When to revisit

- The runtime stops setting `FUNCTION_TARGET`: functions would still work, loading everything.
- One app's functions grow heavy enough to deserve a codebase of their own, or an app graduates.
