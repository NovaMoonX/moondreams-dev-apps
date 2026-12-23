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
6. Tell Claude it's done.

Done Dec 22, 1:09 PM ET (the APNs key was already listed). The app's config sets the `aps-environment` entitlement, so the next iOS build (EAS refreshes the provisioning profile) asks Apple for push. iPhones on an older build save no token and get no push messages until they install it; nothing else changes for them.
6. Tell Claude it's done. The next PR adds the `aps-environment` entitlement and refreshes the provisioning profile on the next iOS build. Until then the iPhone app saves no token and gets no push messages, and nothing else changes.

## How it works

- The app saves the token when someone is signed in and again whenever FCM replaces it (`src/lib/notifications/deviceToken.ts`). It removes this phone's row before signing out.
- `claimWaybiDevice` keeps each install on one account: a token saved under a new account removes the old account's row for that install.
- `pushToWaybi` (`functions/src/apps/waybi/waybiDevices.ts`) sends to every phone of the accounts it's given and takes off tokens that FCM says are gone. Who gets a message, and what it says, is the caller's (alerts #1606, Ask to check in #1679).
- Whether a message shows is the phone's notification permission (the asks in #1654).
- The install id is Firebase's own (Installations), so a phone restored from another's backup gets its own row.
- Signing out waits at most 2.5 seconds for the row to go, so it never hangs offline. A row left behind is taken off by the claim when the phone next signs in, or by the first send once FCM reports the token gone.
- Each push has a lifetime (an hour unless the caller says otherwise), so a phone that was off never shows a stale alert.
- The last try to save the token, with its reason when it failed, is kept on the phone (`waybi:push-status`) for a debug row.

## Still to do

- The white status-bar icon and a Waybi channel on Android, checked on a build. The messaging plugin's icon option needs a drawable that only `expo-notifications` makes.
- A **Push messages** debug row on **Your account** that reads `waybi:push-status`.
- Delete account (#1660) removes `waybi/devices/{uid}`, and the server removes the matching `waybi/meta/deviceOwners` entries.
- An iPhone check on the first build with the entitlement: a token saved under `waybi/devices`, and a test push shown.
- The iPhone entitlement, after the owner's step above.
