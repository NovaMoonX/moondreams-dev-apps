# native/

The mobile apps. One folder per app, named by its app id (`native/<app>/`), each its own Expo app with its own `package.json` and lockfile.

- **Not a root npm workspace, on purpose.** The site pins React `^19.2.x`; React Native pins one exact React. Installing both from the root risks two copies of React in one bundle, so each app installs inside its own folder (`cd native/<app> && npm ci`).
- **Shared code lives in `packages/`**, never copied into an app: types and pure helpers in `packages/shared`, the mobile components every app uses in `packages/native-ui` (Screen, Sheet, FormSheet, StickyFooter; `packages/native-ui/README.md`). An app's `metro.config.js` watches both and resolves React and every library a shared file imports from the app's own `node_modules`; its `tsconfig.json` maps `@shared/*` and `@moondreams/native-ui` to the same folders.
- **The backend stays at the root.** Cloud Functions, `firestore.rules`, `storage.rules` and `database.rules.json` deploy from the site workflow (`firebase-hosting-merge.yml`) and must keep working for app versions still installed on phones.
- **Releases** follow `docs/conventions/mobile-release.md`: `mobile-pr-builds.yml`, `mobile-release.yml` and `mobile-version-gate.yml` take every app here with an `eas.json`, and each app's one-time setup is `npm run release:setup` in its folder, which turns the app's releases on last (the `<APP>_RELEASES` repository variable; until then the workflows skip the app with a notice). Waybi's `scripts/releaseSetup.sh` is the reference for the next app.
- **Its own CI lane.** `Mobile checks` (`.github/workflows/mobile-checks.yml`) typechecks each app, checks it holds one React and bundles its Android JavaScript. A PR that only touches `native/**`, `packages/native-ui/**` (the shared mobile components) or a `.github/workflows/mobile-*.yml` file skips the site deploy, the site version bump and its `patch`/`minor` label, the browser checks, web screenshots and the Firestore index checks. A PR that also touches the site or the backend runs everything as before. The deploy works this out from `git diff` of the push; typecheck and web screenshots use a path filter, which reads only the first 300 files, so a native PR keeps its generated folders (`ios/`, `android/`) out of git.

| App | Folder | Bundle id |
|---|---|---|
| Waybi (location sharing, working name) | [`native/waybi/`](waybi/README.md) | `dev.moondreams.waybi` |
