# How Waybi's day history reads only new points

## The question

Every upload worked today's history out from all of the day's points, so each one downloaded the whole day so far. Late in a long drive on Live (a point a second) that is 5.8 MB per upload, and database downloads went from almost nothing to 2.56 GB in a day (Nova, Dec 29). How does an upload read only what it needs while the days stay exactly the same?

## What we considered

- **Working the day out less often.** Simple. Lost: it only shrinks the cost, and history lags.
- **Reading only the points after the cursor.** The smallest read. Lost: the phone dates a STOP back to the arrival, which it knows 3 minutes later, and sends it after MOVING points that are newer. The end of nearly every trip would fall behind the cursor and be missed.
- **A trigger on each point.** It would see a late point the moment it lands. Lost: Live keeps a point a second, so it would run thousands of times a day per person.
- **Having the phone say what is late.** Lost for now: phones already installed don't, and it needs a rule and a new build.
- **Keeping the day's walk on the server, a little short of the newest point, and reading the whole day now and then.** Chosen.

## What we chose

- `waybi/historyWork/{uid}` keeps the walk (`Walk` in `dayHistory.ts`) for today only, up to 10 minutes before the newest point. The next upload reads the points after that and carries on. Walking a day in parts gives the same walk as walking it at once.
- 10 minutes covers a STOP dated back over the 3 minutes the core waits to be sure. One dated further back, after a silence, is kept in the same step as the point that showed it, and uploads go oldest first, so the two arrive together.
- The whole day is read when the record is missing, from another day, zone or version of the code; when the uploaded spot is older than the record, which means the whole batch is (with nothing newer to work in, the record is replaced by an empty one, so the next upload reads the day whole); once every 2 hours; and always once the day has ended.
- When two runs finish at once, the record from the later whole read wins, then the one that got further. A stored day is never replaced by a run that started earlier on the same points, so one that began before midnight can't leave yesterday "here now".
- The record holds places. It has no rule, so no client can read or write it. Account deletion removes it, and `pruneWaybiPoints` removes one that ends more than 2 days ago.

## Why

A late point can't be noticed without reading it: the database has no count of a list, and the phone leaves the latest spot alone for a batch that is older than what it sent before, so nothing even runs. So the ordinary cases are read exactly (the last 10 minutes), a batch that says it is late is worked in at once, and the rare one that doesn't (a second phone on the same account catching up in one batch) waits for the next whole read, at most 2 hours of uploads, or the end of the day.

Late in a 12-hour drive, an upload went from 5.8 MB to 0.11 MB on Live, and from 588 KB to 16 KB at the normal pace; the whole day from 2,679 MB to 116 MB, and from 70 MB to 6 MB. These are the sizes of every database read on a made-up day, as JSON.

## How it is held

`check:waybi-history` feeds made-up days to the kept walk in batches (late, repeated, overlapping, with silences and rough points) and holds each stored day to the one worked out whole, and fails if an ordinary upload reads more than the last 10 minutes and its own points. `check:waybi-retention-emulator` does it once on the real database.

## When to revisit

- The phone's clock marks (`phoneClock.ts`, [#1895](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1895)) would date points by the server's clock. A mark that moves the clock changes points already in the walk, so whichever of the two merges second has to read the day whole when the offset changes. Nothing here does that yet.
- Whole reads are most of what is left at the normal pace. If phones come to say when a batch holds older points, the 2-hour read can go.
