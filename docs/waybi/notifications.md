# Waybi's phone notifications: what they say, and when

Waybi has two kinds of notification about your own sharing. One is always there on Android while Waybi runs. The other shows up only when there's something to do. Each is a title and a body, nothing more.

Notifications about other people (someone arrived, someone asks you to check in) aren't on this page.

## The one that's always there

Android asks every app that uses your location in the background to show a notification the whole time. Waybi's makes no sound. Its title changes with what's going on, so a glance tells you when to read the body, and the body says what people see. iPhones have no such notification.

The first line that's true is the one you get:

| When | Title | Body |
| ---- | ----- | ---- |
| Hidden or a break is picked, and still waits to be sent | Waybi is waiting to hide you | People still see your last spot. |
| In no circle, and no one-to-one share | Waybi is ready when you are | You're not in a circle yet. |
| Hidden from everyone | Waybi is keeping you hidden | Only you can see your spot. |
| On a break from everyone, ending on the hour today | Waybi is giving you space | Only you see your spot until 6 PM. |
| On a break from everyone, ending at any other time | Waybi is giving you space | Nobody sees you until 6:30 PM. |
| On a break from everyone, until they're back | Waybi is giving you space | Only you can see your spot. |
| Location is off | Waybi can't find you right now | You're not sharing your location. |
| No internet for 2 minutes, with spots waiting | Waybi is waiting for internet | New spots wait until then. |
| No new spot for 45 minutes | Waybi can't find you right now | People see your 2:10 PM spot. |
| No spot ever | Waybi is looking for you | People can't see you yet. |
| Live is slowed, for any reason | Waybi is taking it slow | New spots every few minutes. |
| Live | Waybi is keeping an eye out | You're Live. People see you move. |
| Arrive & leave only | Waybi is watching your places | Your spot isn't on the map. |
| Anything else | Waybi is keeping an eye out | People see your latest spot. |

- **It never says Waybi stopped.** Waybi keeps your own spots while you're Hidden or on a break, and only you can see them.
- **The most anyone sees counts.** Hidden from one circle and on the map for another, it says people see your spot.
- **A time on the hour today** fits in the longer line. Any other time, or another day, gets the shorter one.
- **On a locked phone** the words about Hidden and breaks stay off the screen.

## The ones that show up on their own

They come only when you need to do something, or when something you picked isn't true yet. Each goes away once it's fixed, and none says the opposite of the one that's always there.

| When | Title | Body |
| ---- | ----- | ---- |
| Location is off | Location is off | Tap to turn it back on. |
| No new spot for an hour, then 4 hours, then daily for 3 days | Your location isn't updating | It's been an hour. Tap to update it. |
| Power saving turns on | Sharing may pause | Tap when power saving is off. |
| Hidden still isn't sent after 2 minutes | You're not Hidden yet | It's sent once you're online. |
| A break still isn't sent after 2 minutes | Your break hasn't started yet | It's sent once you're online. |

- **Sound:** all but the power saving one.
- **Your location isn't updating** comes after an hour, after 4 hours, then once a day for 3 days, and says how long it's been. It starts over with your next spot. If your phone was in power saving, it waits for the morning.
- **Not sent yet:** the 2 minutes are there so a short gap in signal never notifies you. Nothing new gets out while it waits: people see only the spot they already had.
- **Turning them off:** **Tell me right away** turns off the first three. The last two are about your own pick not being true yet, so they stay on, and the phone's own settings can turn them off.
- **When nobody sees you**, the first three stay quiet.

## What's saved

What people see of you from now on is kept on your phone, so the notification stays true when a break ends with Waybi closed. It goes when you sign out. Nothing new goes to the server.

## The code

- `native/waybi/modules/waybi-tracking/notification-words.json`: every title and body. The checks read it, so a change to the words starts there.
- `native/waybi/src/tracking/sharingWindow.ts`: `whoSees` works out what people see from now on, and `usePowerSaveNotice.ts` hands it to tracking.
- `functions/src/apps/waybi/quietPhones.ts`: when the server notifies, and its words.
- `native/waybi/modules/waybi-tracking/android/`: `TrackingService.kt` shows the one that's always there, and `PowerSaveNotice.kt` the phone's own others.
- Checks: `npm run sharing-window:check` in `native/waybi`, and `npm run check:waybi-quiet-phones`.
