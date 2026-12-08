# How a trip's History is recorded

## The question

Waypoint's History lists every change to a trip's events, stays and rentals, and works out how the plan looked at any earlier moment. Who writes those entries, and how do we know a write was a person's and not the server's?

## What we considered

- **The app writes an entry beside each change.** Simple and works in the emulator, but every writer (forms, quick add, imports, a later undo) has to remember it, a failed second write leaves a change unrecorded, and a client could write an entry that never happened.
- **Extend the cached `changeHistory` on each event.** Already there, but it lives on the item, so a deleted item takes its history with it, stays and rentals have none, and the whole-trip "how did it look" needs every item read.
- **A server trigger on each collection (chosen).** One place records every write, whoever made it, with the before and after Firestore hands the trigger.

## What we chose

- `onDocumentWrittenWithAuthContext` triggers on `events`, `stays` and `rentals` write `trips/{tripId}/history/{cloudEventId}` in a transaction that creates the entry only if it is not there, so a retried delivery writes once.
- Only tracked fields are kept (`TRACKED_FIELDS`, shared with the client through a vendored copy), and a write that changes none of them is skipped.
- A write counts as a person's when its `authId` is a member of the trip, and is skipped when the event marks it as a server's (`service_account`, `system`, `admin`).
- A server function that moves items on a person's behalf (`shiftTripDates`) writes its own entries in its transaction, as one batch.
- Clients can read History and never write it.

## Why

- The trigger is the only place that sees every write, including ones a future feature adds.
- The membership gate, rather than one auth type: the firebase-functions SDK (7.3.2, `lib/v2/providers/firestore.d.ts`) lists Firestore's auth types as `"service_account" | "api_key" | "system" | "unauthenticated" | "unknown"`, with no type for a signed-in app user, while its Realtime Database and Data Connect types do list `app_user` ("an end user of an application"). The CloudEvent schema only names the `authtype` and `authid` extensions ([events.proto](https://github.com/googleapis/google-cloudevents/blob/main/proto/google/events/cloud/firestore/v1/events.proto)). Checking that the author is on the trip holds whichever type Google reports for a person, keeps server writes out (their principal is never a member) and keeps the emulator's stand-in author (`unknown`, a fake email) out too.
- The Firestore emulator reports every write as `unknown` with a fake author, so the recorder writes nothing locally; it is proven by calling the built trigger directly with each kind of event.

## How it is held

- `.claude/rules/waypoint.md`: History is recorded by the server, never written by the app.
- `firestore.rules`: `history` is member-read, `write: if false`.
- `check:waypoint-planat` holds the replay; `check:server-copies` keeps the tracked fields the same on both sides.

## When to revisit

- When the SDK adds an end-user type to Firestore's `AuthType`, or Google's docs say what `authid` holds for a signed-in user's write. The gate assumes `authid` is the user's uid; if it is not, entries stop appearing, and the fix is in the gate only.
- When a batch writer (moves, restores, undo) lands, check its stamp is fresh on every write it makes.
