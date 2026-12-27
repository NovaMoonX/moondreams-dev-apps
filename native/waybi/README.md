# Waybi

The location sharing app (working name), for iOS and Android. Sign-in with Apple or Google, then four tabs: the map of your circle with how fresh each person's spot is (`src/app/(tabs)/map.tsx`, MapLibre on OpenStreetMap data: `docs/decisions/2026-12-21-waybi-map.md`), and Places, History and Sharing, which say what is coming. Sharing also holds **Your account**, the **Tracking test**, who is signed in, the Firebase project and the site's published version; development builds open the shared components and a keyboard check from there. Releases (PR builds, TestFlight, Play internal testing, over-the-air updates) follow `docs/conventions/mobile-release.md`, set up once with `npm run release:setup` here; the Maestro flows in CI follow in [#1533](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1533).

- **Ids:** app id `waybi`, iOS bundle id and Android package `dev.moondreams.waybi` (permanent once the store records exist).
- **Stack:** Expo SDK 58 with development builds (no Expo Go), expo-router (`src/app/`), React Native Firebase, the fingerprint runtime version (`fingerprint.config.js`), and `eas.json` profiles `development`, `preview`, `production` and `pr`.
- **Shared code:** `@shared/*` is `packages/shared` at the repo root, reached through `metro.config.js`, which also makes every `react` and `react-native` import resolve from this folder (one copy of React).

## Run it

Expo SDK 58 needs Node 22.13 or newer (`.nvmrc` says 22, as CI uses).

```bash
cd native/waybi
nvm use        # or any Node 22
npm ci
```

A Firebase config file is needed to build: `google-services.json` (Android) and `GoogleService-Info.plist` (iOS) from the Firebase console, saved in this folder, where git ignores them. `npm run firebase:config` copies the newest of each from `~/Downloads` (a browser's `(1)` suffix is fine), checks they're for `dev.moondreams.waybi`, and checks git ignores them. Store builds on GitHub's runners (`eas build --local`) get them from the repository's secrets, and Expo cloud builds from file environment variables, which `npm run release:setup` uploads; either way the pre-install hook (`scripts/easPreInstall.sh`) copies them to the same two paths, so the fingerprint matches everywhere.

```bash
npx expo run:android      # Android emulator or a plugged-in phone
npx expo run:ios          # iOS simulator, on a Mac
```

Against the local emulators: start them from the repo root, then `npm run start:emulators` here.

## Checks

```bash
npm run typecheck
npm run react:check       # one copy of React in this install
npm run freshness:check   # how fresh a spot is, on a fixed clock (src/data/freshness.ts)
npm run map-frame:check   # how the map frames a circle around the people sheet (src/map/frame.ts)
```

On a PR, `Mobile checks` (`.github/workflows/mobile-checks.yml`) runs them and bundles the Android JavaScript.

Background tracking is the local Expo module [`modules/waybi-tracking/`](modules/waybi-tracking/README.md): its rules are a Kotlin Multiplatform core in `core/`, tested on its own with `gradle jvmTest` (also in `Mobile checks`), and its Android side runs them in a foreground service. `Mobile Android build` (`.github/workflows/mobile-android.yml`) compiles the module with the Android SDK on PRs that touch it. The **Tracking test** screen (from the **Sharing** tab) starts and stops it and shows its counters; the battery runs on real phones are written up in `docs/waybi/tracking-results.md`.
