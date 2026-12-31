# How day history works

Waybi turns each person's path into their day: where they stopped and the trips between, with each trip's route. They see their own day for 30 days. They can also share it with their circles, or with one person who asks. Each person they share it with gets their own copy, cut to what that person could see of them at the time. The plan the owner said yes to (Dec 31, "Yes to all") is in `/mnt/project-files/waybi/feedback/for-nova/day-history/plan.md`, with its drawings. The help answers are in [help/day-history.md](help/day-history.md).

**In short:** the phone uploads spots. The server works out the day from them and keeps it for its owner. When the owner has said yes to sharing, the server also writes one copy of each changed day for each person they share a circle with, cut by the level and break they had in that circle at each moment, any block, and the day they said yes. Viewers read only their own copy. Copies are written again when anything that cuts them changes, and they go after 30 days.

## Who does what

| Step | The person | Their phone | The server |
| --- | --- | --- | --- |
| Spots taken and sent | Nothing to do | Uploads in batches. Holds them while a level change or break picked with no signal waits | |
| The day worked out | | | On each upload: stops, trips and routes, kept at `history/{uid}/days` |
| First yes to share | Says yes on **Share your day** | | Keeps the day of the yes. Nothing before it is shared |
| Copies written | | | On each upload: one copy per viewer for each changed day |
| Someone asks to see a day | Says yes or **Not now** | | A yes shares through a circle that is turned off, for that person |
| A level, break or block changes | Picks it | Sends it, with an offline stretch if there was no signal | Keeps when it changed, and writes the copies again on a join, leave, block or stretch |
| Clean-up | | | Daily: copies older than 30 days, records older than 31 days |

## The person

- **Their own day:** the **History** tab shows each day with its map and routes. A stop that isn't a saved place has **Save as a place**. Only they see it.
- **Someone else's day:** **Their day** on a person's page opens it. It's read once when opened, and again every two minutes while it shows today, since each read downloads the whole day.
- **Sharing it:** on **Share your day** they say yes once, then pick circles or people. They can turn it off for a circle or a person at any time. Their copies for that person go at once.
- **Being asked:** someone they share a circle with can ask to see their day. A yes shares with that one person even where the circle is turned off. "Not now" tells the asker nothing. A blocked person's ask is answered "Not now" by the server, with no notification.
- **What a viewer sees** of each moment, by the most any shared circle showed them then:

| What the viewer had | What their copy shows |
| --- | --- |
| Live, On the map, or Go Live | Stops, trips and each trip's route |
| Arrive & leave | "At Home" for that circle's places they don't keep quiet, "Away from Family's places" otherwise. No coordinates, streets, trips or routes |
| A break | "Took a break" |
| Hidden, or a block | "Hidden" |
| Not in a circle together, or before the yes | Nothing |

A block works as on the map: it cuts only what the blocker shows. The person blocked gets no copy of the blocker's days, even from before the block, and the time of the block reads "Hidden" after an unblock. The blocker still gets the other person's days, if that person said yes, as they still see them on the map (`syncBlock` in sharingSync.ts leaves that side as it is).

## The server

- **The days:** `updateWaybiHistoryOnUpload` ([syncHistory.ts](../../functions/src/apps/waybi/syncHistory.ts)) works out the day ([dayHistory.ts](../../functions/src/apps/waybi/dayHistory.ts)), keeps its place in the path so the next upload reads only new points ([historyDays.ts](../../functions/src/apps/waybi/historyDays.ts)), and then shares the changed days.
- **Routes:** each trip keeps up to 150 points, thinned to within 15 m of the real path.
- **The copies:** [historyShare.ts](../../functions/src/apps/waybi/historyShare.ts) cuts each copy. It reads the owner's and the viewer's level records in every circle they share, the owner's offline stretches, blocks, and the owner's yes and turn-offs. An upload's run reads each path once. Nobody has said yes: one read, and nothing more.
- **What cuts them, kept by the server only:**
  - `historyTimes/{uid}/{cid}`: each change of level, break or Go Live, and old offline stretches. The member trigger writes it ([syncSharing.ts](../../functions/src/apps/waybi/syncSharing.ts), [syncDaySharing.ts](../../functions/src/apps/waybi/syncDaySharing.ts)). Someone in a circle from before it was kept has nothing shared from before their first record.
  - `historyBlocks/{owner}/{person}`: when each block started and ended.
  - `historyPicks/{uid}/{cid}`: the phone's newest offline stretch, below.
- **Offline stretches** (the owner's yes, Dec 31): a level or break picked with no signal reaches the server only when the signal returns, after the spots it should hide. The phone keeps one stretch per circle, from the first pick that showed the circle less to when that stopped. It sends it with the pick, or on its own when the picks cancelled out, and only then sends the spots it held. It writes how long ago the stretch began and ended, so a phone clock that is set wrong can't move it. The server works it back from its own time, never past the moment it arrived and never more than 31 days back. A stretch is hidden for its whole time. When a newer one replaces it, the old one is copied into `historyTimes`, and every copy of the owner's is written again.
- **Refreshes:** a join or leave writes both people's copies again. So do a block or unblock, a yes, a turn-off and a stretch.

## What's saved

| What | Who can read it | What deletes it |
| --- | --- | --- |
| The owner's days, `history/{uid}/days` | The owner | 30 days, or the account |
| A viewer's copy, `historyShared/{owner}/{viewer}` | That viewer, and never while blocked or turned off for them | 30 days, a turn-off, no circle together, a block, either account |
| Level records, blocks and stretches | The server only | 31 days, leaving the circle (the stretch), or the account |
| The first yes, turn-offs, asks and yeses | The owner, and the asker for their own ask's time | The account |

If a clean-up fails, the next day's run removes it. Account deletion lists every one of these ([accountDeletion.ts](../../functions/src/apps/waybi/accountDeletion.ts)).

## When something goes wrong

- **No signal:** the phone keeps level changes, breaks and their stretch, and holds its spots until the server has them. Nothing from that time can reach a copy first.
- **A phone still on 0.1.8:** it sends no stretch. Days are shared only after a yes on a screen it doesn't have, so it never shares a day.
- **A refresh fails:** it's logged as a warning. The next upload or change writes the copies again.

## The code

- [`dayHistory.ts`](../../functions/src/apps/waybi/dayHistory.ts), [`historyDays.ts`](../../functions/src/apps/waybi/historyDays.ts) and [`syncHistory.ts`](../../functions/src/apps/waybi/syncHistory.ts): working out and keeping the owner's days.
- [`historyShare.ts`](../../functions/src/apps/waybi/historyShare.ts) and [`syncDaySharing.ts`](../../functions/src/apps/waybi/syncDaySharing.ts): each viewer's copy, what cuts it, and when it's written again.
- [`historyAsk.ts`](../../functions/src/apps/waybi/historyAsk.ts) and [`historyAskCallables.ts`](../../functions/src/apps/waybi/historyAskCallables.ts): asking to see someone's day, and the answer.
- [`pendingModel.ts`](../../native/waybi/src/data/pendingModel.ts) and [`pendingChoices.ts`](../../native/waybi/src/data/pendingChoices.ts), with [`WaitingChoice.kt`](../../native/waybi/modules/waybi-tracking/core/src/commonMain/kotlin/dev/moondreams/waybi/tracking/WaitingChoice.kt): a pick made with no signal and its offline stretch.
- [`native/waybi/src/app/`](../../native/waybi/src/app/) (the **History** tab, `day/[uid].tsx`), [`history-map.tsx`](../../native/waybi/src/app/history-map.tsx), [`share-day.tsx`](../../native/waybi/src/app/share-day.tsx) and `day-ask/[uid].tsx`: the screens.
- [`dayRows.ts`](../../native/waybi/src/history/dayRows.ts), [`peopleDays.ts`](../../native/waybi/src/history/peopleDays.ts) and [`dayChoices.ts`](../../native/waybi/src/history/dayChoices.ts): what each row says, reading a copy, and the yes, turn-offs and asks.
- [`database.rules.json`](../../database.rules.json): who reads and writes each record above.
