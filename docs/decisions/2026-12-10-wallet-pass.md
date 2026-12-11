# How a Wallet pass is made and handed to the phone

## The question

Waypoint's trip card (Issue 90) goes onto an iPhone's lock screen as an Apple Wallet pass: a signed `.pkpass` file. How do we build and sign it, and how does the file reach Wallet from a web app? The pass is a frozen snapshot until Issue 91 adds updates, and Google Wallet is not built until Issue 92.

## What we considered

- **A pass library (passkit-generator) or `node-forge` directly.** A library hides the manifest and signature, but pulls in its own dependencies and model of a pass, and our card is built wallet-neutral on the server and written to a `generic` pass in one small file. Writing the pass, manifest and signature ourselves is about 200 lines and the only crypto call is `node-forge`'s PKCS #7. Direct won; the library stays the reference for what a signature needs.
- **A callable that returns the file, or a one-use download link.** A callable answers with JSON, and Safari only offers "Add to Apple Wallet" when it opens a URL that serves `application/vnd.apple.pkpass`. The callable therefore returns a link, and an HTTP function serves the file.
- **An authenticated download, or a one-use 5-minute token.** The browser opens the link itself and sends no Firebase sign-in, so a header-checked download cannot work. The token is random, stored hashed, spent in the same transaction that finds it and expires after five minutes, so a leaked link is useless once used or late, and every refusal is the same 410 that never says whose card it was.
- **Google answering something for now.** The Google button would have led nowhere, so `GOOGLE` answers `NOT_AVAILABLE` until Issue 92 and the client offers only Apple.

## What we chose

- `getWaypointWalletCard` builds the card, makes `walletCards/{tripId}_{uid}` (server-only) and returns a `passDownload` link; `passDownload` rebuilds the card for that person, signs it and serves it.
- `functions/src/wallet/applePass.ts` writes the `generic` pass, the manifest of SHA-1 hashes and a detached PKCS #7 signature with `node-forge`, zipped with `yazl`. The certificate, key and Apple's WWDR certificate are one Secret Manager secret read at run time, so the deploy never needs it.
- `walletCardAddedAt` is written by `passDownload` after the file has gone out, never by the call that makes the link.

## Why

- The pass format: Apple's [Building a pass](https://developer.apple.com/documentation/walletpasses/building-a-pass) says "The manifest is a JSON object that contains a dictionary of the SHA1 hashes for each of the source files for the pass" and to "Create a PKCS #7 detached signature for the manifest that uses the private key of the pass identifier signing certificate".
- The pass type ID and certificate come from Apple's [Create Wallet identifiers and certificates](https://developer.apple.com/help/account/capabilities/create-wallet-identifiers-and-certificates); `npm run waypoint:wallet-setup` saves them.
- The signature's digest: [passkit-generator](https://github.com/alexandercerutti/passkit-generator/blob/master/src/Signature.ts), a widely used pass library, signs with `digestAlgorithm: forge.pki.oids.sha1`, so we sign with SHA-1 as well.
- Licence: node-forge is licensed "BSD-3-Clause OR GPL-2.0"; we use it under BSD-3-Clause.

## How it is held

- `.claude/rules/waypoint.md` and `src/apps/waypoint/TECHNICAL.md` ("Wallet card (Issues 90 and 91, server)").
- `check:waypoint-wallet-card` builds a pass, verifies its manifest and signature and scans every output for codes and emails.

## When to revisit

- On the first real-device test: **unverified** that an iPhone accepts the SHA-1 signing digest, and the production function URL form (`https://us-central1-{project}.cloudfunctions.net/passDownload`) has not been opened from a phone.
- When Issue 91 adds the pass web service (updates, `authenticationToken`): the card stops being a snapshot and the download link may move.
- If Apple changes its signing requirements.

## Changes

### Issue 91: the pass updates itself

The card stops being a snapshot. The pass carries `webServiceURL` (`applePassService`) and an `authenticationToken`; devices register, ask which passes changed, fetch the rebuilt pass and unregister; a scheduled refresher wakes them with an empty push.

- **The token is derived, not stored.** Apple: "You can update any type of pass and any information in the pass, except for the authentication token and the serial number." ([Adding a web service to update passes](https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes)). A rebuilt pass must therefore carry the token the device already holds. `passAuthToken(signing, serial)` is the first 40 hex characters of HMAC-SHA256 over `pass-auth:{serial}` keyed by the signing private key with its whitespace removed (so re-saving the same key with other line breaks keeps every token), so nothing secret is stored and the server needs no lookup to check a call. Each call is compared with `timingSafeEqual`. The same page names two secrets: "Use the value of `authenticationToken` for the pass to authenticate the calls that register and unregister a pass, and to send an updated pass. The other shared secret is the device library ID … Use this secret to authenticate the call for the serial numbers of updated passes." The list call carries no pass token, so it answers only with serials the device itself registered. The first release leaves `apple.authTokenHash` out of the record.
- **The update token is keyed by the signing key, so renewal keeps the key.** `npm run waypoint:wallet-setup -- --restart` asks whether to keep the saved key and, on yes, makes the new certificate request from it, so cards already on phones keep updating. Answering no (a new key) ends updates for cards made before it: they keep showing what they last showed, and adding the card again fixes it.
- **Endpoints** follow Apple's pages: [register](https://developer.apple.com/documentation/walletpasses/register-a-pass-for-update-notifications) (`POST`, 201 new, 200 known, 401), list serial numbers (`GET`, 200 with `serialNumbers` and `lastUpdated`, or 204), [get the latest pass](https://developer.apple.com/documentation/walletpasses/send-an-updated-pass) (`GET`, 200, 304 on `If-Modified-Since`, 401), unregister (`DELETE`, 200, 401) and log (`POST`, 200).
- **The push** is an empty `{}` to APNs over HTTP/2 at `api.push.apple.com:443`, path `/3/device/{token}`, `apns-topic` the pass type identifier, authenticated with the pass certificate as client certificate ([Sending notification requests to APNs](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns)). Apple: it "uses the same certificate and private key that the creator of the pass used to sign the original, the push token registered by the device, and an empty JSON dictionary for the payload. Delete a device if the Apple Push Notification service (APNs) returns an error that the push token is invalid.", and "A push notification for a pass update works only in the production environment." An invalid token (410, or 400 `BadDeviceToken`) deletes the device. No `apns-push-type` is sent.
- **Emulators never connect to APNs.** Under the emulator the pusher logs `waypoint.wallet.pushSkipped` and reports success, since the sandbox cannot reach Apple; the service is reachable over plain HTTP there, which Apple allows while testing.
- **Lock-screen messages** are a back field's `changeMessage` (`%@`); only one field, "Latest change", has one, so an update that changes nothing else never notifies. The count (three per trip-local day, none from 10 PM to 8 AM) lives on the card record, not in the app's push budget. A change during the quiet hours still updates the card; its message is dropped, not held for the morning, since by then the card already shows it.
- **Revisit** on the first real-device test: that an iPhone registers, receives the empty push and shows the message; that the production function URL is accepted as `webServiceURL`; and when the signing certificate is next renewed.
