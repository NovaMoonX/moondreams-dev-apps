# When something looks wrong

## Someone's phone isn't showing up on the map

Most of the time their phone isn't letting Waybi check where it is. On their phone:

1. **Let Waybi use location all the time.** Open **Settings**, then **Apps**, then **Waybi**, then **Permissions**, then **Location**, and pick **Allow all the time**. "Only while using the app" stops Waybi when the app is closed.
2. **On a Samsung phone, let Waybi run in the background.** Open **Settings**, then **Apps**, then **Waybi**, then **Battery**, and pick **Unrestricted**. Samsung can pause apps it thinks you aren't using.
3. **Check they're signed in to the same account they used to join.** Open Waybi, tap **Sharing**, then **Your account**, and check it's the account they joined with.
4. **Check their level for your circle.** At **Hidden** or **Arrive & leave**, they don't show a dot. They can change it on the circle's page.

Then have them open Waybi once, so it can send where they are.

## Why did my Live stop?

Live keeps going when Waybi is closed, but a few things can stop it. When it stops, your circle sees your last spot and how long ago it was, like "20 min ago". To start Live again, open Waybi.

- **No signal for a full day.** About once a day, an Android phone checks in to keep Live going. If yours can't for a whole day, Live stops.
- **On an iPhone.** Live lasts up to a day from the last time you opened Waybi. If you swipe Waybi away, your spot should start updating again once you move. While your iPhone sits still, your spot can be a few minutes old. We're working on making Live last longer on iPhones.
- **Android's battery limits.** If Waybi's battery use is set to **Restricted**, Android can stop Live. Open **Settings**, then **Apps**, then **Waybi**, then **Battery**, and pick **Unrestricted**. The words can be a little different on each phone.

If someone else's Live stopped, ask them to open Waybi.

<!-- The next two describe how Waybi works from 0.1.4 (#1853): publish them only with a release that has it. Approved by the owner, Dec 25, 12:03 AM ET. -->

## My phone is deep inside a building. Why isn't my spot updating?

Deep inside a building, your phone may only find rough spots. To save your battery, Waybi tries for a good one after 20 min, then less and less often, at most every 4 hours. To try right away, open Waybi. Until then, your circle sees your last good spot and how long ago it was.

## Why did my spot stop updating until I opened Waybi?

Your phone can stop Waybi in two ways: if you **Force stop** it in settings, or if a Samsung phone puts it in **Deep sleeping apps**. Open Waybi to start again. To stop Samsung from doing this, go to **Settings**, **Battery**, **Background usage limits**, **Never auto sleeping apps**, and add **Waybi**. Power saving is different: your spot comes back by itself in about 20 min, or right away when you open Waybi.

<!-- Describes "Last seen" from 0.1.4 (#1854): publish it only with a release that has it. -->

## Why does it say "Last seen" when they're probably still there?

"Last seen" means their phone hasn't sent Waybi their spot in longer than it normally would, so the spot you see may be old. Phones send more often when someone is on Live or on the move, so "Last seen" shows up sooner for them. A phone sitting still sends less often to save battery, so Waybi waits longer. If it stays that way, ask them to open Waybi.
