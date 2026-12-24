# Setup steps Nova has done

Every console, account or settings step Nova has finished, for every app, so no session asks her for one again. **Before asking her for any setup step, look here.** When she says she has done one (in chat, on the dashboard or on GitHub), add a row the same turn: what, where, for which app, and when, in ET. Never write a key, password, code, token or any other secret value here: say only that it exists and where.

A step that is only waiting is not listed here; it stays on the app's status page or the PR that needs it.

| When (ET) | App | Step | Where | Notes |
|---|---|---|---|---|
| 2026-12-24, 4:36 AM | Waybi | **Associated Domains** turned on for the identifier `dev.moondreams.waybi` (her word: "Done") | Apple Certificates, Identifiers & Profiles | So iPhone opens invite links in Waybi (#1754); takes effect with the next iOS build |
| 2026-12-23, 12:08 AM | Waybi | Sent the Play **App signing key** certificate's SHA-256 fingerprint (a public hash; Firebase Hosting already lists it in the site's `/.well-known/assetlinks.json`) | Play Console, Test and release, Setup, App signing | For invite links that open the app (#1754); Play moved this page off App integrity |
| 2026-12-22, 1:15 PM | Waybi | The functions can read the Geoapify key (`npm run waybi:geoapify-secret`) | Google Cloud Secret Manager | For places search (#1685) |
| 2026-12-22, 1:09 PM | Waybi | **Push Notifications** capability ticked on the identifier `dev.moondreams.waybi` | Apple Certificates, Identifiers & Profiles | For iPhone push (#1705); the app still needs a new iOS build with the `aps-environment` entitlement |
| 2026-12-22 (confirmed) | Waybi | An **APNs authentication key** is listed for the Waybi iOS app | Firebase console, Cloud Messaging, Apple app configuration | Already set up before Dec 22; she checked it |
| 2026-12-21 | Waybi | Release setup, all 18 steps of `npm run release:setup` | Play Console, App Store Connect, Expo, Firebase | Steps 17 and 18 are phone sign-in and the APNs key |
| 2026-12-21, 8:13 PM | Waybi | Geoapify account made and its key saved as the Firebase secret `GEOAPIFY_API_KEY` | Geoapify, Firebase secrets | |
| 2026-12-21 | Waybi | Apple sign-in in Firebase, with the Services ID, its key and Apple's hidden email | Apple, Firebase Authentication | |
| 2026-12-21 | Waybi | Phone sign-in in Firebase, US numbers only, with the APNs key uploaded for iPhones | Firebase Authentication | |
| 2026-12-21 | Waybi | Support email alias `waybi-support@moondreams.dev` | Google Workspace | |
| 2026-12-21 | All | Firestore daily backups on, kept 14 days | Firebase console | Realtime Database backups showed an error on Dec 21; not done yet |
