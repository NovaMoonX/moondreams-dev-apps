# Deleting a Waybi account

## The question

Google Play asks every app that lets people make an account to let them delete it from inside the app, and Waybi can't go to public release without it. The owner approved the shape on Dec 21: **Delete account** on **Your account**; it runs within 14 days and can be cancelled until then; it removes the profile, places, the live spot, day history, shares and the phone number, and the Firebase Auth user. Three things were open: where the request lives, what happens to the person while it waits, and what "the Firebase Auth user" means when the site's other apps share it.

## What we considered

**Angelia's way: a Firestore request the client writes, deleted later by hand.** Angelia (the owner's other phone app) keeps `accountDeletionRequests/{uid}` with a status, written by the client on its own clock (the rules allow ±24 hours), and an admin script does the deleting after an emailed confirmation. The screen, the red confirm, the status card with its cancel and the "saved on this phone" handling are good and Waybi copies their shape. The rest doesn't fit: the date would rest on the phone's clock, a hand-run script misses the 14 days the day nobody runs it, and Waybi's rules live in the Realtime Database, which can't read Firestore, so a Firestore flag couldn't hide the person while they wait.

**Delete at once.** Simplest and what some apps do, but the owner asked for a window with a cancel, and one mistaken tap would end every circle's view of the person for good.

**A server-written flag in the Realtime Database, callables to set and clear it, and an hourly sweep (chosen).**

## What we chose

- `waybi/deletions/{uid}` holds `{ requestedAt, deleteAt, startedAt? }`. Only the Admin SDK writes it (`.write: false`); its owner reads it. `requestWaybiAccountDeletion` dates it on the server's clock, keeping a request already standing so asking twice never moves the day; `cancelWaybiAccountDeletion` removes it. Both enforce App Check, like every Waybi callable.
- `deleteAt` is two hours short of 14 days, and `deleteDueWaybiAccounts` runs every hour, so the deleting always finishes inside the 14 days the screen promises. The day shown is `deleteAt`'s local date.
- While it waits the person is hidden: the request removes their latest spot at once, and the rules refuse every read of `waybi/live/{uid}` but their own, and refuse new writes to it and to `waybi/points/{uid}` (day history), so an older install that keeps uploading is turned away. The phone also stops tracking when they ask. Circles, shares and day history stay untouched, so a cancel brings everything back as it was; the spot returns with the next upload.
- The sweep claims each due request (`startedAt`, in a transaction that gives up if it was cancelled), and from then on a cancel is refused (`already-deleting`). It takes the person out of every circle and runs the same sharing sync leaving runs, so grants settle both ways and a circle left empty is removed behind its tombstone; ends direct shares both ways with their mirrors; clears grants; removes everything under their uid; then deletes the Auth user. The request goes last, so a run that fails part way stays started and the next hour finishes it. Every step is idempotent.
- **The sign-in is kept for someone who uses the site's other apps.** The site's Firebase project is shared: deleting the Auth user of someone who also uses Runway or Pinch would lock them out of those. When `users/{uid}` exists (the site writes it at every site sign-in; Waybi never does), the sweep takes only the phone number off (it is Waybi's way in) and keeps the sign-in. The delete screen says so in a line. 🚩 The owner may prefer to always delete the Auth user.

## Why

- Google Play's [account deletion requirement](https://support.google.com/googleplay/android-developer/answer/13327111) (paraphrased; re-read the page before public release): an app that lets people make an account must let them ask for it to be deleted both inside the app and on the web, and the data tied to the account must be deleted, not only the account switched off. The web half is the companion page (`apps.moondreams.dev/waybi/delete-account`), which points into the app.
- The owner's words (Dec 21): delete account "runs within 14 days, can be cancelled until then" and removes "the profile, places, live spot, day history, shares and phone number (and the Firebase Auth user)".
- Rules can't read Firestore, so the flag that hides a person has to sit in the Realtime Database next to the spot it guards, the same reason sharing lives there (`2026-12-21-waybi-sharing-grants.md`).
- The repo's scheduled work is `onSchedule` with a claim in a transaction and a terminal write that re-checks it (`cloud-functions.md` "Every terminal write of a claimed job runs in a transaction that re-checks the claim").

## How it is held

- `.claude/rules/waybi.md` "Deleting an account" and `firestore-rules.md` "The Realtime Database is private by default".
- `npm run check:waybi-deletion` (in CI) runs the request, the cancel and the sweep against an in-memory database: a due account loses every path and its circles, the others keep each other, a cancelled one is left alone, a failed run refuses a cancel and the next finishes, the site sign-in is kept.
- `npm run check:rtdb-rules` rows `deletion: …`: hidden from a Live circle member with a direct share too, uploads refused, the request readable by its owner only and written by no client.

## When to revisit

- **Places (#1604), the profile and day history sharing (#1607)** add paths: each adds its path to the sweep's list (a marked TODO in `accountDeletion.ts`) and its case to the check, and places and day history reads by others also refuse while a request stands.
- **Circle invites (#1655)**: redeeming an invite while a request stands should be refused, so nobody joins a circle on their way out; and `waybi/inviteMisses/{uid}` is already swept.
- If the owner wants the Auth user always deleted, drop `usesOtherApps` and the screen's line.
- If more than 100 requests ever come due in an hour, the sweep's cap needs raising.
- A phone still holding an ID token can write a spot for up to an hour after the request is removed (Realtime Database rules don't see a deleted user until the token expires). Tracking stops when the person asks, so nothing should be uploading; if a spot ever turns up under a deleted uid, keep a permanent marker for deleted uids instead of removing the request (it would also stop a site user starting Waybi afresh, which is why it isn't done now).
