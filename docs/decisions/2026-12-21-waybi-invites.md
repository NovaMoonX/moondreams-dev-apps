# Waybi's circle invites: a short code, a link that carries it, and a callable that checks it

## The question

How does someone join another person's circle ([#1597](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1597))? The owner picked an invite link plus a short code (Dec 21), and the canvas shows a six-character code read out as `K7Q-4MD`. The database rules can't count, can't expire anything by themselves and must never let a stranger add themselves to a circle (`docs/decisions/2026-12-21-waybi-sharing-grants.md`).

## What we considered

- **Invites the rules check** (a code node readable by anyone who knows it, a join allowed while it exists). Lost: a use limit needs a counter the rules can't keep safely, and a code anyone can read is one anyone can try in a loop.
- **A long token in the link and no code.** Lost: the owner wants something that can be read out, and a link alone fails where a message app doesn't open it.
- **The Functions native module for the callables.** Lost for now: a native module changes the app's native surface (its fingerprint) for two calls, and none of the installed packages has it; the callable protocol is a documented POST.
- **Callables that hold the codes, called over the protocol with the ID and App Check tokens.** Chosen.

## What we chose

- `waybi/invites/{code}`, `waybi/circleInvites/{cid}` and `waybi/inviteMisses/{uid}`, all with no client read or write. A code is six characters from 31 that don't read alike (no 0, O, 1, I, L), lasts 7 days and lets 20 people in; a circle has one code at a time, and asking again hands out the same one until it is used up or has under a day left.
- `createWaybiInvite` (members only; two members asking at once settle on one code through a transaction on `circleInvites/{cid}`) and `redeemWaybiInvite` (`preview` reads, otherwise one use in a transaction, then the record at Arrive & leave and the list entry in one update). The joiner's name is read from their account, not the ID token. The sharing trigger does the grants and is still the backstop for the caps; the callable checks them first, and when it removes an empty circle it removes the circle's code too. Every look-up takes a try in a transaction before any code is read and gives it back when the code matched, so after 10 wrong codes in an hour a person is refused (`too-many-tries`), even for look-ups sent all at once, which keeps guessing a live code out of reach.
- A circle is still made by the phone itself (the create rule allows only yourself in it), and leaving is the person's own delete; neither needs the server.
- The link is `waybi://join/{code}`, opened by `src/app/+native-intent.tsx` into **Join with an invite** with the code filled in; the shared message also carries the code, for a message app that doesn't open the link.
- The phone calls the callables with `fetch` (`src/lib/firebase/callable.ts`), reading the refusal's `details.reason`, never its message (`cloud-functions.md` "A device turns a callable's refusal into its own copy").

## Why

The server is the only place that can count uses and keep codes unreadable; keeping create and leave on the phone keeps the security path in the rules, where the matrix proves it. Leaving the native surface as it is is worth one small helper over the protocol.

## How it is held

`npm run check:waybi-invites` (issuing, reuse, replacement, two members issuing at once, refusals, the last use going to one person, the guess limit with thirty look-ups at once, the caps), `npm run check:waybi-sharing` (a removed circle's code goes with it), `npm run check:rtdb-rules` (codes unreadable and unwritable, leaving refusing the next read).

## When to revisit

When an https link is wanted that opens for people without the app and in every message app: that needs Android App Links and iOS universal links (a site page, `assetlinks.json` with the Play signing key, associated domains), a setup step for the owner. When a third callable arrives, or the SDK module comes with a store build anyway, move to `@react-native-firebase/functions`.
