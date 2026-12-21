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
- `waybi/directTo/{viewer}/{owner}` is the viewer's own list of direct shares, written only by `syncWaybiDirectShare`.

## Why

A grant the rules trust only as a pointer, re-checked against the records it came from, keeps the function off the security path: its worst failure is a brief refusal. The cost is a long rule (the circle id is looked up inside each path) and one more lookup per read.

## How it is held

`firestore-rules.md` "The Realtime Database is private by default"; `npm run check:rtdb-rules` (the sharing rows, with stale grants seeded on purpose) and `npm run check:waybi-sharing` (the best grant and the sync against an in-memory database).

## When to revisit

When circles can be deleted whole (#1597 or later): the circle's member list goes with it, so each member's own trigger clears the grants they gave from the ones they still hold, and a deleted circle's grants rely on every member's trigger running. When places (#1604) or day history (#1607) open, their rules reuse the same grant and re-check. If a person ever has many circles, the sync's reads (two circle lists and two records per circle per pair) may want a cap.
