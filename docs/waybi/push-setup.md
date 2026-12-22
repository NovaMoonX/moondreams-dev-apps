# Waybi push messages: setup

Waybi sends its own push messages (alerts about someone's places, Ask to check in) through Firebase Cloud Messaging.
Each signed-in phone keeps its token at `waybi/devices/{uid}/{installId}` in the Realtime Database, apart from the web
apps' tokens. Android works as soon as a build with `@react-native-firebase/messaging` is installed. iPhones need the
steps below once, before a build that asks Apple for push permission.

## iPhone: turn on push for Waybi (owner, once)

1. Open [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list) and sign in with the Apple account for the Moondreams Dev team.
2. Click the identifier **dev.moondreams.waybi**.
3. Under **Capabilities**, tick **Push Notifications**. Leave its certificates alone, since Firebase uses the APNs key instead. Click **Save**, then **Confirm**.
4. Open the [Firebase console](https://console.firebase.google.com/project/moondreams-dev-apps/settings/cloudmessaging), go to **Project settings**, then **Cloud Messaging**.
5. Under **Apple app configuration**, find the Waybi iOS app (`dev.moondreams.waybi`). Check that an **APNs authentication key** is listed (the one uploaded for phone sign-in on Dec 21). If none is, click **Upload** and use the same key file and Key ID as for phone sign-in, with the team ID.
6. Tell Claude it's done. The next PR adds the `aps-environment` entitlement and refreshes the provisioning profile on the next iOS build. Until then the iPhone app saves no token and gets no push messages, and nothing else changes.

## How it works

- The app saves the token when someone is signed in and again whenever FCM replaces it (`src/lib/notifications/deviceToken.ts`). It removes this phone's row before signing out.
- `claimWaybiDevice` keeps each install on one account: a token saved under a new account removes the old account's row for that install.
- `pushToWaybi` (`functions/src/apps/waybi/waybiDevices.ts`) sends to every phone of the accounts it's given and takes off tokens that FCM says are gone. Who gets a message, and what it says, is the caller's (alerts #1606, Ask to check in #1679).
- Whether a message shows is the phone's notification permission (the asks in #1654).
