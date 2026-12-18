# native/

The mobile apps. One folder per app, named by its app id (`native/<app>/`), each its own Expo app with its own `package.json` and lockfile.

- **Not a root npm workspace, on purpose.** The site pins React `^19.2.x`; React Native pins one exact React. Installing both from the root risks two copies of React in one bundle, so each app installs inside its own folder (`cd native/<app> && npm ci`).
- **Shared TypeScript lives in `packages/shared`**, never copied into an app. An app's `metro.config.js` adds `../../packages/shared` to `watchFolders` and resolves React from the app's own `node_modules` only; its `tsconfig.json` maps `@shared/*` to the same folder.
- **The backend stays at the root.** Cloud Functions, `firestore.rules`, `storage.rules` and `database.rules.json` deploy from the site workflow (`firebase-hosting-merge.yml`) and must keep working for app versions still installed on phones.
- **Its own CI lane.** `Mobile checks` (`.github/workflows/mobile-checks.yml`) typechecks each app, checks it holds one React and bundles its Android JavaScript. A PR that only touches `native/**`, `packages/native-ui/**` (the shared mobile components) or a `.github/workflows/mobile-*.yml` file skips the site deploy, the site version bump and its `patch`/`minor` label, the browser checks, web screenshots and the Firestore index checks. A PR that also touches the site or the backend runs everything as before. The deploy works this out from `git diff` of the push; typecheck and web screenshots use a path filter, which reads only the first 300 files, so a native PR keeps its generated folders (`ios/`, `android/`) out of git.

| App | Folder | Bundle id |
|---|---|---|
| Waybi (location sharing, working name) | [`native/waybi/`](waybi/README.md) | `dev.moondreams.waybi` |
