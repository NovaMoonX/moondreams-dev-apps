# Who looked at you today

## The question

Someone who shares where they are can't tell whether anyone looks. Nova wanted them to know, with a number for each person (Dec 23, [#1771](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1771)), and said yes to the drawing on Dec 29. What counts as a look, who may read the counts, and how do they go away?

## What we considered

- **A look is any time a pin is on the screen.** Lost: opening Waybi would count as a look at everyone nearby, and at a whole state at once.
- **A look is only opening someone's page.** Lost: most people read a map without tapping it, so the list would say nobody looked when they had.
- **Opening someone, or 5 seconds with them in clear view on a map close enough to tell where they are.** Chosen.

For who writes the count:

- **The phone of the person who looks, under a rule.** Lost: a rule can't add one, so a changed app could write any number, and a refused write would tell someone that they were blocked.
- **The server, asked by the phone.** Chosen. It checks everything again and always gives the same answer.

For how the day ends:

- **The app hides what isn't from today.** Not enough by itself: who looked at whom would stay on the server.
- **A deletion once a day, as day history has.** Lost: midnight comes at a different hour in each place, so some counts would stay most of another day.
- **A deletion every hour, by each person's own midnight, and the app shows today's only.** Chosen.

## What we chose

- `noteWaybiLooks` takes who was in view or opened. For each it reads again that the caller can see their spot now, and that neither blocked the other. Looks less than 5 minutes apart are one look.
- The count is at `waybi/whoLooked/{person}/{viewer}`: the day, how many times, when the last one was, and when it last notified. Nothing says where either of them was, or what the map showed. Only `{person}` reads it, and no phone writes it.
- The day is the day of the person looked at, from the time zone their phone keeps.
- The hourly `deleteDueWaybiAccounts` first deletes the counts from days that are over (`clearOldLooks`). It's a step in a job that already ran every hour, since a job of its own would cost a start each time. If it can't reach one, the others still go, and it tries again an hour later. If that goes on for a day, the check on Waybi's jobs opens an issue. Meanwhile the app doesn't show the old count, and a new look replaces it.
- Counts go with an account, both ways: who looked at them, and their looks at others.
- **Nobody can turn off being counted**, also while Hidden: seeing others without being seen is what the list is for. So everyone is told once, the first time a look of theirs would count, on the map or by opening someone. That look counts only once they close the message, and nothing before it does.
- **Neither the list nor the answer tells of a block.** Neither one's looks at the other count from then on, and the server's answer is the same. The person who blocked stops seeing the other in their list at once. The person blocked keeps the looks already there until the day ends, because a name that disappears would tell them.
- **One weak sign of a block stays.** Once Kai blocks Sam, Kai's looks at Sam stop for good, while the looks of someone Hidden still count. Sam can't tell that from Kai not looking, so we leave it: a made-up look would be a lie.
- The notification is off until someone turns it on. It makes no sound, comes only when someone opens you, and at most once in 5 minutes for each person.

## What this rules out

- A history of who looked, or "looked at you this week". It would need its own yes from Nova, since it keeps what people were told is gone.
- Showing anyone how often they looked at others, or telling a viewer who sees their looks beyond the one-time message.

## Look at this again if

- People say that a look they didn't mean to take was counted, or that the list says nobody looked when someone had.
- **Look now** ([#1795](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1795)) goes live: asking for a fresh spot is a look too, and `canSeeSpot` has to know that way of seeing someone.
- Others can see in some other way that someone opened Waybi, like a "last opened" line. The weak sign of a block above would get stronger.
