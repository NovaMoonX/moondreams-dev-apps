# packages/shared

Types, data contracts and pure helpers that the site (`src/`) and the mobile apps (`native/<app>/`) both use.

- **No runtime dependencies and no platform APIs.** Nothing here imports React, React Native, Firebase, the DOM or Node, so the same file compiles for a browser bundle and a Metro bundle. Its `tsconfig.json` has no `DOM` or `node` types, so a stray `window` or `process` fails the typecheck.
- **The site imports it as `@shared/*`** (Vite alias and TS path in `tsconfig.app.json`). A mobile app reaches it through Metro `watchFolders` and the same path in its own `tsconfig.json` (`native/README.md`).
- **It is checked by the site's `npm run typecheck` and `npx eslint .`**, on every PR that touches it.
- A type moves here when a second platform needs it; the old path re-exports it so existing imports keep working.
