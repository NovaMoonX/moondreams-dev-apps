# Blocking someone in Waybi, and taking someone out of a circle

## The question

How does a person stop someone from seeing them, and how does a wrong person leave a circle, when everyone in a circle can see everyone else? Nothing in Waybi did either. Both stores ask for a way to block people who can reach each other, and an invite code can be passed on for 7 days. A block also has to be safe for the person who makes it: learning of it can put them at risk.

## What we considered

**Where a block is kept**
- **In the app only** (the blocker's phone hides them). Lost: the other person would still read the blocker's spot.
- **A level per person** (Hidden from Alex, On the map for the rest). Lost: it multiplies every rule and screen that reads a level, and says nothing about notifications or one-to-one shares.
- **One record per pair, checked first by the rules and by the server.** Chosen.

**What the blocked person sees**
- **A word that they were blocked, or their asks refused.** Lost: it tells them.
- **The blocker gone from the circle.** Lost: it tells them just as clearly, and it isn't true.
- **Exactly what Hidden shows, and silence.** Chosen (Nova, Dec 28, on the drawings: "Yes to all").

**Who can take someone out of a circle**
- **Anyone in it.** Lost: a family argument becomes people removing each other.
- **The person who made it.** Chosen, as for a circle's picture for now; roles can widen it later. If they've left, nobody can, and blocking still works for everyone.

**How the person taken out is told**
- **A record on the server.** Lost: it stores who was taken out of what, for one sentence.
- **Their phone notices.** Chosen: it remembers the names of the circles it has seen them in.

## What we chose

- `waybi/blocks/{owner}/{person}` = `{ at, name? }`, read and written only by the owner. The rules on `live` and `stream` refuse a blocked reader before anything else, so an open map is cut off at once, before any server code runs.
- Blocking is one update: the block, and the end of what the owner shares just with them. Unblocking brings back circles, never the one-to-one share.
- The sync takes away only the grant from the owner to the blocked person. What the blocked person shows the owner keeps its grant, and the owner's app hides it (no pin, no picture, a gray row at the end): were it removed, their own list of who sees them would lose a name.
- An ask from a blocked person is recorded, limited and answered like any other, with its push sent as Firebase's dry run. Only the person who made a block is ever refused.
- The app reads whether it holds a grant from each member (`waybi/access/{owner}/{me}`). Without one, a member shows as Hidden (`asSeen`), their break included, since a break that came and went would tell a block from Hidden. Until the grant is read everyone reads "Finding their spot…", the Hidden too, so nobody's own level flashes up first. A spot the rules refuse to the end, before the sync has taken the grant away, shows as Hidden too. Before this, a refused read was tried for 22 seconds and then said the spot couldn't load.
- Removing goes through `removeWaybiMember`, which checks who made the circle. No rule lets one person write another's record.
- When an account is deleted its blocks go, and so do blocks naming it. If the sign-in stays for the site's other apps, those blocks stay without the name: deleting Waybi and coming back must not be a way out of a block.

## Why

The rules decide who reads a spot on every version of the app, so the promise that matters ("they can't see you") doesn't wait on a sync or an update. The rest is about not telling: each place where a block could have looked different from Hidden was found by walking the blocked person's screens and asks.

What still gives it away, on purpose or not:
- Until its second step is in, the circle's member record can still be read by everyone in the circle, and holds the blocker's level, so someone reading Waybi's data by hand could work it out. The app never shows it. See "Closing the raw data" below.
- Someone else in the circle can still say "I can see them". Nothing Waybi stores changes that.
- An app from before this change (0.1.6 and older) keeps the old behavior: it tries for 22 seconds, then says the spot couldn't load. It gets no spot. Blocking starts with the first version that has the screens, and that release asks older ones to update.
- Because the two must look alike, a sync that is broken now also shows as Hidden rather than as an error. Its logs (`waybi.sharing.notSettled`) are where that is seen.
- A block that is sent but not confirmed shows on the blocker's phone at once; the app says it isn't sent yet and to stay open, since the database forgets it if Waybi closes first.
- Someone who leaves a circle on one phone is told on their other phone that they're no longer in it. True, though they know.

## Closing the raw data

A blocked person could read the blocker's real level, break and Go Live in `waybi/circles/{cid}/members`, beside a spot the rules refuse. The two don't match, so a block could be told from the data.

- **Refuse them that record.** Lost: a refusal no one else gets is itself the answer.
- **Move everyone's choices to a new, closed place.** Lost: a switch to **Hidden** picked with no signal is still on its way to the old place, from this version and older ones. Losing one would leave someone seen who chose not to be.
- **Leave the choices where they are, and give each person a list of what they may see.** Chosen: `waybi/circleViews/{cid}/{viewer}/{owner}`, written only by the server, where a block and Hidden are the same in every field. Nothing about how a choice is sent, or how the rules use it, changes.

It takes two steps, since the rules change for every phone the moment they merge, and a phone on an older version reads the old list:
1. The server writes the lists, once a day mends any that are missing, and the app reads them. The old list still opens.
2. Once every phone is on that version and the daily run finds nothing to mend, each person's record opens only for them.

A list can be a moment late. It never lets anyone read a spot: the rules on `live` and `stream` go by the real record, as before.

## How it is held

`.claude/rules/waybi.md` (the blocking bullet); `npm run check:rtdb-rules` (the block rows) and `check:waybi-cut-off` (open maps cut off, and the refusal word for word the same as Hidden's); `check:waybi-block-gate` (every rule, callable and notification asks about a block, or is on its list with a reason); `check:waybi-blocks`, `check:waybi-sharing`, `check:waybi-check-in`, `check:waybi-visit-alerts` and `check:waybi-deletion`; in the app `npm run blocks:check` and the screens flows `block`, `blocked-by-someone` and `remove-from-circle`.

## When to revisit

- A new screen that shows someone's level or break: it goes through `asSeen` with their grant, as the map, the person page and **Alerts about** someone do, or it gives a block away. A list of who can see or hear about you leaves out the people you blocked, and never the people who blocked you.
- A new way for one person to reach or see another (Look now, day history, place alerts in new forms): it asks `askDelivery` or `mayHearAbout`, or it is a hole.
- Roles in a circle: who may remove people.
- The Sharing tab ([#1900](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1900)): **Who sees you now** reads the same grants, and one-to-one shares get their screens. Someone you blocked must not be offered there, since the rules refuse the read and they would see a share that never loads. The removed person's sheet says "People there can't see you now", which a running one-to-one share makes untrue.
