# Waybi permissions and store forms

Every permission the app asks for or carries, every iPhone purpose text, and every store form that asks about them:
who asks, our answer, and where the app itself explains it. `npm run check:store-permissions` fails a PR that adds
one without a row here (`docs/conventions/mobile-release.md` "Permissions and store forms"). Checked against main and
the libraries' own manifests on Dec 28 (Waybi 0.1.7).

## Android permissions

| Permission | Comes from | Who asks for a reason | Our answer | Where the app explains it |
| --- | --- | --- | --- | --- |
| `ACCESS_FINE_LOCATION` | Waybi tracking module, MapLibre | Android prompt; Play Data safety (Precise location) | Shows the circles you pick where you are, and tells them when you arrive at or leave a saved place | **Waybi keeps an eye out**, before Android's prompt |
| `ACCESS_COARSE_LOCATION` | Waybi tracking module, MapLibre | Android prompt (same dialog); Play Data safety (Approximate location) | Android asks for both together; Waybi uses the precise one when given | Same screen |
| `ACCESS_BACKGROUND_LOCATION` | Waybi tracking module | Play **Location permissions** declaration, with a video | Keeps your spot up to date while the app is closed, which is the app's main feature | Same screen ("also when the app is closed"), then **One more step** before Android's settings page |
| `FOREGROUND_SERVICE` | Waybi tracking module | Nobody (normal permission) | Needed to run the location service | The sharing notification |
| `FOREGROUND_SERVICE_LOCATION` | Waybi tracking module | Play **Foreground service permissions** declaration, with a video | User-started location sharing; the notification shows while it runs | The sharing notification |
| `ACTIVITY_RECOGNITION` | Waybi tracking module, expo-sensors (which carries it for step counting, never used here) | Android prompt ("physical activity"); Play **Health apps** declaration (Google lists it as health-related) | Tells whether the phone is moving or still, so Waybi checks location less and saves battery. Never health or fitness. If someone says no, sharing still works from location alone | The battery line on **Waybi keeps an eye out** (see "Gap" below), and a reminder on the Sharing tab if it's off |
| `com.google.android.gms.permission.ACTIVITY_RECOGNITION` | Waybi tracking module, Android 9 and older only | Same as above | Same as above | Same as above |
| `POST_NOTIFICATIONS` | Waybi tracking module, Firebase messaging | Android prompt | Tells you when someone arrives, leaves or asks you to check in | **Know when they get home**, before Android's prompt |
| `RECEIVE_BOOT_COMPLETED` | Waybi tracking module | Nobody (normal permission) | Restarts sharing after the phone restarts, if it was on | Not shown; no form asks |
| `INTERNET`, `ACCESS_NETWORK_STATE`, `WAKE_LOCK` | Expo, Firebase, MapLibre, expo-updates | Nobody (normal permissions) | Sending spots and loading the map | Not needed |
| `VIBRATE` | Expo's starting template | Nobody (normal permission) | Notifications can buzz | Not needed |
| `SYSTEM_ALERT_WINDOW` | Expo's starting template | Nobody once blocked | Blocked in every build (`android.blockedPermissions` in `app.config.js`, [#2007](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2007)); Waybi never used it | Not shown |
| `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE` | Expo's template, expo-image-picker, expo-file-system, Android 12 and older only (`maxSdkVersion` 32) | Android prompt on old phones only; no Play form (the photo and video policy covers `READ_MEDIA_*`, which Waybi doesn't ask for) | Picking your photo on Android 12 and older | The photo step |
| `CAMERA` | expo-image-picker | Blocked (`cameraPermission: false`), so not in the app | | |
| `RECORD_AUDIO` | expo-image-picker | Blocked (`microphonePermission: false`), so not in the app | | |
| `com.google.android.c2dm.permission.RECEIVE` | Firebase messaging's own Android library | Nobody | Receiving push notifications | Not needed |

The last row comes from Firebase's Android library, which npm doesn't ship, so check it against the built app. The
same goes for anything Google Play services adds.

## iPhone purpose texts

| Key | Text | Apple's App Privacy answer |
| --- | --- | --- |
| `NSLocationWhenInUseUsageDescription` | Waybi shares where you are with the people you pick. | Precise location, App functionality, linked to you |
| `NSLocationAlwaysAndWhenInUseUsageDescription` | Waybi keeps sharing where you are with the people you pick when the app is closed, checking only as often as it needs to. | Same |
| `NSMotionUsageDescription` | Waybi uses motion to tell when you are still, so it checks your location less and saves battery. | Not collected: motion stays on the phone |
| `NSPhotoLibraryUsageDescription` | Waybi uses the photo you pick for your pin or a circle's picture. Only the people in your circles see it. | Photos, App functionality, linked to you |
| Notifications | No purpose text; iOS asks on its own | Device ID (push token), App functionality |

Shaking to report a problem reads the accelerometer while Waybi is open. Neither phone asks for that, and nothing it
reads is kept or sent. It works with physical activity turned off: in expo-sensors only step counting and device
motion ask for `ACTIVITY_RECOGNITION`, and Waybi uses neither. The library's own line can't be blocked with
`android.blockedPermissions`, which would take the permission from Waybi's tracking too. If tracking ever stops
needing it, block it then, so this library doesn't keep it in the app.

## Store forms

| Form | Where | Our answer |
| --- | --- | --- |
| Health apps | Play, **App content**, **Health apps** | **My app doesn't provide any health features.** If Play asks about physical activity, the reason below |
| Financial features | Play, **App content**, **Financial features** | **My app doesn't provide any financial features** |
| Government apps | Play, **App content**, **Government apps** | No |
| Location permissions | Play, **App content**, **Sensitive app permissions** | One feature: sharing your location with the circles you pick |
| Foreground service | Play, **App content**, **Foreground service permissions** | User-initiated location sharing |
| Photo and video permissions | Play, only if the app asks for `READ_MEDIA_*` | Not asked for; Waybi uses Android's photo picker |
| Data safety | Play, **App content**, **Data safety** | The Play review prep doc |
| App Privacy | App Store Connect, **App Privacy** | The Apple column above, plus blocking and reports (`/mnt/project-files/waybi/block-report/store-privacy-forms.md`) |

**Physical activity reason** (Health form and anywhere Play asks): "Waybi uses physical activity only to tell whether
the phone is moving or still. It checks location often while someone is moving and rarely while they're still, which
saves battery. It isn't used for health or fitness."

**Gap:** Google asks apps with `ACTIVITY_RECOGNITION` to say plainly how they use it. **Waybi keeps an eye out** says
it checks only as often as it needs to, but doesn't name physical activity before Android asks for it.

## From the update with Report a problem

Not in 0.1.7. No new permission: shaking to report reads the motion sensor only while Waybi is open, and
`expo-sensors@~58.0.5` carries `ACTIVITY_RECOGNITION`, which Waybi already asks for and explains above. Add the
library to the list below in the PR that adds it.

| What a report holds | Google Play, Data safety | Apple, App Privacy |
| --- | --- | --- |
| Who sent it and their name | User IDs, Name | User ID, Name |
| Their words and answers | Other user-generated content | Customer Support |
| A screen picture, only if they add one | Photos | Photos or Videos |
| Phone model, version, signal, battery over 3 days, permissions, counts, the last error's code (never its message) | Diagnostics (not Crash logs: no crash data or stack traces) | Performance Data (the battery log is energy use), Other Diagnostic Data |

Optional, linked to the person, not used to track, encrypted on the way, kept a year (pictures 30 days) or until the
account is deleted. Firebase, Google Drive and Anthropic handle reports on Nova's behalf, which Google doesn't count as
sharing. Checked against Google's Data safety help (answer 10787469) and Apple's App Privacy Details page, Dec 28.

## Libraries checked

Each native app dependency, with the version its permissions were read at. A new or changed one needs its manifest
read again and this list updated.

`@expo-google-fonts/fredoka@^0.4.1`, `@expo-google-fonts/nunito@^0.4.2`, `@gorhom/bottom-sheet@^5.2.14`,
`@mapbox/vector-tile@3.0.0`, `@maplibre/maplibre-react-native@^11.5.2`,
`@react-native-async-storage/async-storage@2.2.0`, `@react-native-firebase/app@^27.2.0`,
`@react-native-firebase/app-check@^27.2.0`, `@react-native-firebase/auth@^27.2.0`,
`@react-native-firebase/database@^27.2.0`, `@react-native-firebase/firestore@^27.2.0`,
`@react-native-firebase/installations@^27.2.0`, `@react-native-firebase/messaging@^27.2.0`,
`@react-native-google-signin/google-signin@^17.0.0`, `expo@~58.1.4`, `expo-apple-authentication@~58.0.3`,
`expo-application@~58.1.2`, `expo-build-properties@~58.0.12`, `expo-constants@~58.0.16`, `expo-crypto@~58.0.9`,
`expo-dev-client@~58.0.23`, `expo-file-system@~58.0.18`, `expo-font@~58.0.12`, `expo-image-manipulator@~58.0.16`,
`expo-image-picker@~58.0.10`, `expo-linking@~58.0.17`, `expo-router@~58.1.1`, `expo-sensors@~58.0.5`,
`expo-sharing@~58.0.24`, `expo-splash-screen@~58.0.15`, `expo-status-bar@~58.0.6`, `expo-system-ui@~58.0.7`, `expo-updates@~58.0.24`,
`lucide-react-native@1.94.0`, `pbf@5.2.1`, `react@19.3.0`, `react-dom@19.3.0`, `react-native@0.88.2`,
`react-native-gesture-handler@~3.3.0`, `react-native-keyboard-controller@1.22.7`, `react-native-reanimated@4.7.1`,
`react-native-safe-area-context@~5.11.1`, `react-native-screens@~4.31.0`, `react-native-svg@15.16.0`,
`react-native-worklets@0.13.3`, `tailwindcss@^4.3.5`, `uniwind@^1.14.1`

`expo-dev-client` is left out of release builds, so its `CHANGE_WIFI_MULTICAST_STATE` never ships.
