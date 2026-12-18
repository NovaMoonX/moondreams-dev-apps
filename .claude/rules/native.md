---
paths:
  - 'native/**'
  - 'packages/shared/**'
  - 'packages/native-ui/**'
---

# Mobile apps rules

Applies on top of `CLAUDE.md` and `docs/conventions/` to everything under `native/`, `packages/shared/` and `packages/native-ui/`. App-specific rules for one mobile app go in its own `.claude/rules/<app>.md` with `paths: native/<app>/**`.

Read first: `native/README.md` (layout), `docs/conventions/mobile-design.md` (screens), `docs/conventions/mobile-release.md` (versions, updates, the backend and installed versions).

- **Each app is its own Expo app with dev builds.** Its own `package.json` and lockfile under `native/<app>/`, installed there (`npm ci` in that folder), never from the root. Expo Go is not used: React Native Firebase and the app's own native modules need a development build (`npx expo run:android`, `npx expo run:ios`, or an EAS `development` build).
- **One copy of React.** `metro.config.js` resolves `react` and `react-native` from the app's own `node_modules` only, and `npm ls react` inside the app lists one version. A shared package (`packages/shared`, `packages/native-ui`) declares React as a peer, never a dependency.
- **Shared code is reached, never copied.** Types, data contracts and pure helpers both platforms need live in `packages/shared` (no platform APIs, no runtime dependencies); mobile components every app uses live in `packages/native-ui`. A mobile app imports them through Metro `watchFolders` and its `tsconfig.json` paths.
- **Screens use the shared components first, and never set keyboard or safe-area padding themselves.** No `KeyboardAvoidingView`, raw `Keyboard` listeners or `useSafeAreaInsets()` padding outside `packages/native-ui` (`mobile-design.md` "A screen never sets its own keyboard or safe-area padding").
- **Kotlin and Swift live in local Expo modules** under `native/<app>/modules/<name>/`, each with a TypeScript API the app imports. No hand edits to generated `ios/` or `android/` folders: they are produced by `expo prebuild` and stay out of git.
- **No Firebase config file or key is committed.** `google-services.json` and `GoogleService-Info.plist` come from EAS environment file variables (`app.config.js` reads their paths), and local copies are gitignored.
- **The backend stays at the root and stays compatible with installed versions.** Functions and rules deploy from the site workflow on every merge and must work with every app version still on phones (`mobile-release.md` "The backend and installed versions").
- **Every plan for a mobile change says its platforms**, which of iOS and Android it touches, and covers the phone states (`mobile-design.md` "Phone states"): permissions and their refusal, background and killed, notifications, offline.
- **Cloud sessions check Android; the owner's Mac checks iOS.** `bash scripts/native/setupAndroidSdk.sh <app>` sets up the Android SDK and an emulator in a cloud session; `scripts/native/qa-run.sh` takes the screenshots (`pr-wrap-up` §1b). A PR says which platforms were built, run and screenshotted, and names what waits for the owner's Mac.
