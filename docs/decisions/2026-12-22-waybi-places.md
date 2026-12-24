# Waybi's places: the maker's copy and one copy per circle, written together

## The question

Where does a saved place live, so that a person sees only their own places and those of the circles they're in, a place can be in several circles, its maker alone changes it while they're in the circle, anyone there can once the maker has left it with the circle, and leaving can take places away at once ([#1604](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1604); the owner moved circle places into the MVP on Dec 21, [Adding places in Waybi](https://claude.ai/artifact/T16YrnABjHGhK6TtdUM29A)). The rules are the Realtime Database's (circle membership lives there, `2026-12-21-waybi-sharing-grants.md`), and they can't loop over a list.

## What we considered

- **One record per place with a list of its circles.** Lost: a read rule would have to find a circle in the list that the reader is in, and rules can't loop.
- **One record per place, read through a server-written grant** (as the live spot is). Lost: places change rarely and are read by whole circles; a grant per pair and a trigger buy nothing a per-circle path doesn't, and add a window where a new place isn't readable yet.
- **The maker's copy, plus one copy under each circle it's in, written in one multi-path update.** Chosen.

## What we chose

- `waybi/userPlaces/{uid}/{pid}`: the maker's copy (name, kind, centre, radius 100 to 500 m, times, `circles/{cid}: true`), the maker's alone.
- `waybi/circlePlaces/{cid}/{pid}`: the circle's copy, with `createdBy`, `addedByName` (kept, so "Added by Mom" survives her leaving), `updatedBy`. Members read it. Written by its maker while they're a member, or by any member once the maker isn't one (left it with the circle); `createdBy`, `addedByName` and `createdAt` never change.
- `waybi/placeQuiet/{uid}/{cid}/{pid}: true`: the member's own "People can hear when I'm here" switch turned off (absent = on, the owner's default). Only for a place the circle has.
- The phone sends every change as one update (`src/places/placeModel.ts` builds it, `src/data/places.ts` sends it), so copies change together. Leaving sends its places part in the same update as the leave: "Take them with me" deletes the circle's copies of the person's places, "Leave them" keeps them.
- Address search goes through `searchWaybiPlaces` (Geoapify, owner's pick Dec 21), which sends only the typed text and an area rounded to 0.1°, or a spot rounded to 3 decimals (about 110 m) for a street name. Google's terms don't allow its Places results on a non-Google map (B.14.2) and limit kept coordinates to 30 days (B.14.3), as the page above quotes.

## Why

A circle's copy makes every read a single membership check, like the circle's own meta. Copies can drift only if a write is partial, and a multi-path update is atomic, so they can't. Leaving and deleting touch only the person's own copies and the circles' copies of their places, which the rules allow while they're still a member.

## How it is held

`.claude/rules/waybi.md` (the places bullet), the rows starting `places:` in `npm run check:rtdb-rules`, and `npm run check:waybi-places` (the writes) and `check:waybi-place-search` (what reaches Geoapify).

## When to revisit

- A circle copy edited after the maker left can differ from the maker's own copy, by design. If the owner wants the maker's later edits to reach a circle they left the place with, that needs a server sync.
- If circles get much bigger than 5 circles of 8 places, or the iPhone's 20 watched regions bite (#1605).
- Geoapify past 2,500 requests a day (the cap), or if the owner wants no outside company to see searches: run Photon ourselves (the page above).
