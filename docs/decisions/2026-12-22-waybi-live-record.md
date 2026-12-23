# Waybi's Live level: its own record, its own grant

## The question

The owner settled on Dec 21 that a circle can be on **Live** (a dot that moves as the person does, updated every 2 seconds while moving), beside **On the map** (every few minutes) and **Arrive & leave** ([write-up](https://claude.ai/artifact/JmKRt5ZhEu1kMZgRqb3313), [#1673](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1673)). Every viewer with a spot grant reads one record, `waybi/live/{uid}`, so if one circle were on Live, everyone who sees the spot would get Live updates.

## What we considered

- **Speed up `waybi/live` whenever any circle is on Live.** Lost: everyone On the map would get a person's every move, against the level they were given.
- **Rename the stored level `live` to `map` and use `live` for Live.** Lost: installed versions read and write `live` as On the map, and every grant and rule names it; a rename moves every member record at once.
- **A new stored level `stream` and a second record, `waybi/stream/{uid}`, with its own grant.** Chosen.

## What we chose

- Stored levels are `stream` (shown as Live), `live` (shown as On the map, unchanged), `places` (Arrive & leave) and `nothing`.
- A circle on `stream` grants the spot and places too, so a person moved from On the map to Live loses nobody's view. `bestCircleGrant` adds a `stream` part from circles on `stream`; the spot comes from `stream` or `live`.
- The phone writes `waybi/stream/{uid}` in place (lat, lon, accuracy, time, speed, heading, battery, whether it is moving, and a `paused` reason: `battery`, `saver`, `closed` or `locationOff`), or only a pause when it has no fix yet. It keeps no history; kept points follow today's rule.
- While Live is slowed (low battery, Battery Saver), the phone keeps writing its spot to `waybi/stream` at the On the map pace with `paused` beside it (`src/live/liveState.ts`), since a Go Live from Arrive & leave lets its viewers read only that record.
- A reader that asks whether a member's spot is shared calls `sharesSpot(level)` (`src/data/sharing.ts`), never `=== 'live'`, since two stored levels now share it.
- Its read rule mirrors the spot's: the owner, a running direct share (one-to-one shares are Live and timed, owner Dec 21), or a viewer whose `stream` grant names a circle both are still in, where the owner's level is still `stream` and no break is running. The spot rule now accepts `live` or `stream`.

## Why

The same pointer-plus-re-check pattern as the spot (`2026-12-21-waybi-sharing-grants.md`), so a stale `stream` grant can only refuse; the cost is one more long rule. Keeping `live` as On the map means no migration and nothing changes for installed versions (none shows circles yet); the member reader drops a level it doesn't know, so any release that lets people pick Live also raises the update gate past every version without `stream`.

## How it is held

`firestore-rules.md` "The Realtime Database is private by default"; `npm run check:rtdb-rules` (the `live:` rows, with a stale Live grant seeded on every owner) and `npm run check:waybi-sharing` (the Live grant rows).

## When to revisit

A viewer's Live read can be refused for a moment after the owner moves one circle off Live while staying Live in another (until the sync points the grant at the other circle), so the Live reader (#1677) retries refused reads the way the map's spot reader does (`patientWatch`).


The `goLive` part is chosen when a member record is written, and a break or an end time passing writes nothing, so a viewer who shares two circles with running Go Lives can be refused for the rest of the later one once the earlier one ends (it was picked because the later one was on a break). If that shows up, rerun the pair's sync at the picked Go Live's end. When Go Live (#1678) lands, its own record lets the people it names read `waybi/stream` until it ends. If many viewers keep the map open on a moving Live sharer, check download costs against the estimate in the write-up (about 0.5 to 1 MB per viewer per hour of moving).

## Changes

- **Dec 22, Go Live ([#1678](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1678)).** Go Live with a circle is a `goLive` (`until` at most 24 hours out, `startedAt`, an optional `note` of 80 characters, left out when empty) on the person's own member record in that circle, so the note is readable by that circle's members only and the member sync reruns when it starts or stops. The sync writes it as its own grant part, `goLive`, pointing at the circle whose Go Live runs longest (one not on a break first), so the open-ended `stream` part never moves when a Go Live starts or ends, and an ended or paused Go Live leaves nothing stale behind it. The Live rule lets the circle's members read `waybi/stream` through that part while `goLive/until` is after `now`, on any level but Nothing, never during a break; a break or a switch to Nothing pauses a running Go Live, and it resumes if it is still running when the break ends or the level changes back. The spot rule is unchanged, so Go Live from Arrive & leave shows Live and nothing older. Go Live with one person is a direct share (already Live and timed) with a `note` on the owner's record, which the viewer reads there; `waybi/directTo` still mirrors only the end time. Weighed and dropped: a separate `waybi/goLive/{uid}` record, since a rule can't loop over the circles it names to find the reader's; and folding Go Live into the `stream` part, since an end time or a break passing writes nothing and the pick went stale.
