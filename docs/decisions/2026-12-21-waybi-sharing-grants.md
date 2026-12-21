# Waybi's sharing: grants beside the spot, checked again at read time

## The question

Who may read a person's latest spot (`waybi/live/{uid}`)? Doc v0.4 §3 and §13 ask for circles with a choice per circle (Live, Places only, Nothing, a timed break), one-to-one shares that end at a set time, revocation that works, and all of it enforced by the backend ([#1596](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1596)). Realtime Database rules can't read Firestore and can't loop over a person's circles, so a read must be decided in a few fixed lookups.

## What we considered

- **Sharing facts in Firestore.** Lost: the spot is in the Realtime Database and its rules can't see Firestore.
- **Copying each spot to every viewer (fan-out).** Lost: a write per viewer on every fix, and revoking means chasing copies (the issue rules it out).
- **One derived grant per pair holding the best of every circle and the direct share** (the first plan). Lost: a single grant can't say "the direct share now, the circle once its break ends", nor a spot from one circle and places from another, without a timer to rewrite it.
- **Direct shares read by the rule itself, and a function-written grant per pair for circles only.** Chosen.

## What we chose

- `waybi/circles/{cid}` (meta, members with `level` and `breakUntil`), `waybi/userCircles/{uid}`, `waybi/direct/{owner}/{viewer}` (`until` at most 7 days out), all in `database.rules.json`.
- `waybi/access/{owner}/{viewer}` = `{ spot?: { via, from }, places?: { via, from } }`, written only by `syncWaybiCircleMember`: for each kind, the circle with the earliest start (a break's end, else 0). Circle grants are open-ended, so the earliest start is the best for all time, and nothing needs rewriting when a break ends.
- The live rule allows the owner; a viewer whose direct share's `until` is after `now`; or a viewer whose grant names a circle both are still in, where the owner's level there is Live and no break is running. So leaving, removal, a level change, a break and an end time all apply on the next read, before the function catches up, and a stale or wrong grant can only refuse.
- `waybi/directTo/{viewer}/{owner}` is the viewer's own list of direct shares that haven't ended, written only by `syncWaybiDirectShare`, which also clears ended entries (each in a transaction that gives up if the entry was renewed meanwhile); the app's reader also drops any whose `until` has passed.
- **How the sync runs.** One pass reads the written circle whole, the person's circle list and each of those circles' member lists once, works out every pair's grant in memory, and writes only the grants that changed. It then reads the same things again; when the grants, the membership or the circle's emptiness moved, it runs another pass, and after three it logs `waybi.sharing.notSettled` (ids only) and throws. The triggers have no retry policy, since the merge workflow deploys without `--force` and the CLI refuses a new one without it (the first deploy failed on it); the next write to the same person or circle runs the sync again, and the read-time re-check means a missed run only refuses. Every pass works from what is stored, never the event, so a rerun is safe.
- **Grant writes are plain writes, not transactions,** a choice against the Cloud Functions convention "A trigger that rewrites a derived document never brings one back". A Realtime Database transaction covers one location and its update function can't read anything else, so one that re-reads a grant's inputs (the circles' member lists) would have to be rooted at `waybi`, where every spot upload would contend with it. Two things make the plain write safe instead. The live rule trusts a grant only as a pointer and re-checks the circle, the level and the break at read time, so a stale grant (an older run writing last) can only refuse, never widen. And the read after writing catches the older run: whatever changed after its first read happened before that second read, so it sees the change and writes again (`npm run check:waybi-sharing` has the interleaving). A grant is wrong only for the length of a pass.
- **A circle nobody is left in is removed in a transaction** on `waybi/circles/{cid}` that gives up when anyone is in it by then (a join during the cleanup survives), after the sync writes `waybi/circleTombstones/{cid}: true` (no client read or write). The create rules refuse an id with a tombstone, so a removed circle's id is never made again and can't pick up a grant that still names it.
- **Caps: 20 circles per person, 50 people per circle.** Realtime Database rules can't count children, so the sync enforces them: on a new member record (the event's before is empty) that takes the person past 20 circles (their circle list) or the circle past 50 people, it removes that record in a transaction (only the one it read, by `joinedAt`) and logs `waybi.sharing.joinPastCap`; the removal's own run tidies the list and an emptied circle. The app checks before it creates or joins (the same limits are in `src/data/sharing.ts`), so the function is the backstop. Worst case per pass: one circle read, 20 member lists of at most 50, and two grant reads and up to two writes for each of at most 49 others (about 1,000 when someone who left still had grants across 20 full circles), all in parallel, so a run of three passes stays a few seconds against the 60 s timeout. A person whose list somehow holds more than 20 other circles is settled on the first 20 by id, with `waybi.sharing.circleListTruncated`.

## Why

A grant the rules trust only as a pointer, re-checked against the records it came from, keeps the function off the security path: its worst failure is a brief refusal. The cost is a long rule (the circle id is looked up inside each path) and one more lookup per read.

## How it is held

`firestore-rules.md` "The Realtime Database is private by default"; `npm run check:rtdb-rules` (the sharing rows, with stale grants seeded on purpose, and the tombstone rows) and `npm run check:waybi-sharing` (the best grant, and the sync against an in-memory database: interleaved runs, a join during cleanup, the caps, a run that never settles, the reads per pass).

## When to revisit

When circles can be deleted whole (#1597 or later): the circle's member list goes with it, so each member's own trigger clears the grants they gave from the ones they still hold, and a deleted circle's grants rely on every member's trigger running. When places (#1604) or day history (#1607) open, their rules reuse the same grant and re-check. If the caps (20 circles, 50 people) are raised, recount the worst case against the timeout. If the database ever moves out of us-central1, or a second instance is added, the triggers' `region` (and an explicit `instance`) must follow.
