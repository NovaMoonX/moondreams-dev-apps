# MoonDreams Beta Apps

A collection of beta apps built to fit whatever felt useful, fun, or simply interesting during a particular moment in life. Each app is built to feel focused, personal, and easy to explore together as part of one growing beta app library.

<img width="1728" height="960" alt="image" src="https://github.com/user-attachments/assets/aedaa6f6-8a96-4c3f-aefc-1a7187965bc4" />


## Current apps

- 💌 **Worth the Wait** — a private space for companions to place thoughts, feelings, hopes, and desires until the right moment to share them arrives.
- 🐱 **Nine Lives** — a private home base for cat owners to keep track of health records, visits, vaccinations, symptoms, and the everyday care that keeps a household organized.
- 🧭 **Waypoint** — a collaborative trip planner for shared itineraries, live travel coordination, and the details that keep a journey running smoothly.
- 🎟️ **A-List Tracker** — a personal companion for AMC Stubs A-List members that turns a calendar of movie nights into ticket savings, premium-format savings, and a clear answer on whether the membership is paying for itself.
- 🧂 **Pinch** — Bring in recipes from a chat, a photo or a link, plan your week and get a shopping list, with what it costs.
- 🛫 **Runway** — An income-first budget planner for money that does not arrive or leave on a tidy schedule: draft where each income day should go, look ahead to see how far the plan holds, and change it when life changes.
- 🔨 **Going Once** — Sell a lot of your things without answering every buyer yourself: add each thing once with photos and a price, bring in a co-seller you trust, and share one link that shows only what is still for sale.
- 🧭 **Helm** — A private companion for your whole life that you mostly talk to: tell its assistant what is on your mind and it keeps your tasks, people, places and notes in order, shows where each thing came from, and never changes anything without an Undo.
- 🦉 **Waybi** (Android and iPhone) — Share where you are with the people you pick, as much as you want. Its product page, privacy policy and account deletion page are at /waybi.

On a phone, Home shows your apps like a home screen; press and hold one to read about it or star it, and starred apps come first on Home and in the menu. Apps you don't have yet but can ask for are listed under "Ask for access", and apps you install on a device (Waybi) under "From the app stores", each opening its product page. Your avatar opens an account card, like Google's: switch to another account you've used on this device in one tap, add one or sign out (signing out takes that account off this device's list; switching and signing out both take you back to Home, in every open tab, where a signed-out Home or app page lists the accounts still on this device to continue as in one tap); "Manage your account" opens your account page (name, photo, the accounts on this device, and resetting this device's saved data). The header's menu (the hamburger, top left) slides in every app you can open, and apps that keep their place in the URL (A-List's tabs, Waypoint's trips) reopen where you last left them. Swipe right on the header to open it and left to close.

## Quick start

```bash
npm install
npm run dev
```

Then open the local Vite app in your browser to explore the collection.

To work on one app, run `npm run local:app -- helm` (any app id; it needs `VITE_USE_FIREBASE_EMULATORS=true` in `.env.local`). For each outside service that app uses it asks whether to use the real one: yes fetches the key from production for every service except Plaid (the firebase CLI first, then gcloud) and, if neither can, prints the `npx firebase functions:secrets:access` command to run and asks you to paste the result, hidden (Plaid's is never fetched: it needs sandbox keys) into the git-ignored `functions/.secret.local` or `functions/.env.local`, with a comment above it; no sets the service to fixtures and removes its local key (Plaid's keys are kept, since they can't be fetched back); key files are written owner-only. It tries the firebase CLI and then gcloud (checking its sign-in) when it fetches a key, checks your firebase sign-in before starting the emulators (offering a fresh one when expired), offers to restart running emulators when a choice needs it (their data is cleared and reseeded), starts the emulators and the dev server unless they are already running, refreshes that app's fixtures (`--no-seed` leaves the data alone, `--reset` wipes everything first, `--no-open` skips the browser), and opens the app signed in as the fixture account its seed gives the most data (Alex Rivera for most apps, Taylor Brooks for Nine Lives, Maya Okafor for Going Once). Before it starts it installs the site's and the functions' packages when their lockfiles changed, clears emulators left half-running by a crash or a closed terminal, so a port already in use never stops it, and pins the development master keys in `functions/.secret.local`, so the emulators never open seeded data with production keys. `--defaults` keeps the answer you gave last time for each question and asks only the ones you haven't answered on this computer (`npm run helm:setup -- --defaults` does the same for its optional steps). Ctrl+C stops what it started; `npm run emulators:kill` stops the rest. `npm run local:services` shows every service and switches one between real and fixtures.

`npm run dev` only listens on your machine. To try the app (and the emulators) from a phone on your home Wi-Fi, run `npm run lan:trust -- Home` once (`lan:list` and `lan:untrust` manage the list), then `npm run dev:lan` and `npm run emulators:lan`; they refuse to start on a network you haven't trusted. See [SEEDING.md](SEEDING.md#phone-testing). To let a friend try the app on their phone from anywhere, run `npm run share` (it starts everything and copies a private Tailscale link); setup and troubleshooting are in [SEEDING.md](SEEDING.md#sharing-with-a-friend).

For how an app leaves this site and becomes its own, see [GRADUATING.md](GRADUATING.md). For local Firebase emulator fixtures, see [SEEDING.md](SEEDING.md). For every Cloud Function (what it does, its secrets, and local testing), see [functions/README.md](functions/README.md).

For a production build:

```bash
npm run build
```

### Environment variables

Create a `.env.local` at the repo root (gitignored) with:

```bash
# Firebase web config — Firebase Console > Project Settings > General > Your apps. Public by design.
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN_CUSTOM=
VITE_FIREBASE_DATABASE_URL=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=

# Web Push key — Firebase Console > Project Settings > Cloud Messaging. Only for testing push locally.
VITE_FIREBASE_VAPID_KEY=

# Places API (New) key for place search; search is hidden when unset. See "Google API keys" below.
VITE_GOOGLE_PLACES_API_KEY=

# Pinch store logos: a publishable Logo.dev token (pk_…), sent only with a store's web domain. Logos fall back to a letter tile when unset.
VITE_STORE_LOGO_TOKEN=

# App Check (required by every Firebase AI Logic call: Pinch's recipe reading, Nine Lives' ingestion). Prod: the site key of a score-based (no challenge) reCAPTCHA Enterprise Website key that App Check is registered with. Also a GitHub Actions secret of the same name, which both hosting workflows pass to the build.
VITE_FIREBASE_APPCHECK_SITE_KEY=
# Local: the team's shared debug-token UUID (registered under App Check > Manage debug tokens) — ask a teammate.
VITE_FIREBASE_APPCHECK_DEBUG_TOKEN=

# Optional Gemini model override for Nine Lives ingestion (default gemini-2.5-flash-lite).
VITE_FIREBASE_AI_MODEL=

# true to use the local Firebase Emulator Suite (see SEEDING.md).
VITE_USE_FIREBASE_EMULATORS=

# Dev only: true to always show a sample reminder toast on load (stays until dismissed) for tweaking its design.
VITE_FORCE_REMINDER_TOAST=
```

#### Google API keys

- **Firebase web key / App Check:** no key restrictions needed — access is enforced by Security Rules and App Check.
- **Places (`VITE_GOOGLE_PLACES_API_KEY`):** called straight from the browser, so the key is public; lock it down in Google Cloud Console > APIs & Services > Credentials. Use two keys:
  - **Production** (GitHub secret `VITE_GOOGLE_PLACES_API_KEY`): API restriction = Places API (New) only; website restrictions:
    ```text
    https://apps.moondreams.dev/*
    https://moondreams-dev-apps.web.app/*
    https://moondreams-dev-apps.firebaseapp.com/*
    ```
  - **Local** (`.env.local`): Places API (New) only; website restriction `http://localhost:5173/*` (add `http://127.0.0.1:5173/*` if you open the app that way).
  - Set a daily quota on Places API (New) and a billing budget alert.
- Referrer patterns are literal prefixes: they need the trailing `/*` and don't accept regex, port wildcards (`:*`), or partial-label wildcards (`moondreams-dev-apps*.web.app`). The only way to cover PR preview channels (`moondreams-dev-apps--pr…web.app`) is `https://*.web.app/*`, which admits every Firebase site, so previews are left without place search. (The regex `cors` list in `functions/` is a different mechanism and is fine as-is.)

> [!IMPORTANT]
> This list must stay in sync with what the code actually reads. Whenever you add, rename, or
> remove a `VITE_*`/`import.meta.env` variable, update this section in the same change.

## Deployment

Merges to `main` trigger [`.github/workflows/firebase-hosting-merge.yml`](.github/workflows/firebase-hosting-merge.yml), which:

1. Builds the app and deploys Firebase resources (hosting, rules, indexes, functions) via `npm run fb:deploy:smart`, using the `FIREBASE_SERVICE_ACCOUNT_MOONDREAMS_DEV_APPS` and `VITE_FIREBASE_*` repo secrets.
2. Deploys the Cloudflare Worker (`cloudflare-worker.js`, the PWA OG-tag injector) via `npm run cf:worker` (`wrangler deploy`) — but **only if that push changed `cloudflare-worker.js` or `wrangler.toml`**, checked with a `git diff` against the `worker-deployed` tag, which marks the last commit whose worker deploy succeeded (no tag deploys it), so a worker change in a run that failed earlier goes out with the next one.

The worker rewrites link-preview tags per app from `APP_REGISTRY`. An app's `params` list gives query-param-specific copy (e.g. Waypoint's `inviteCode`, then `trip`); the first valid param in list order wins, and the app's default title/description is the fallback.

### Cloudflare Worker secret setup

The worker deploy step needs a `CLOUDFLARE_API_TOKEN` repo secret:

1. Cloudflare dashboard → profile icon → **My Profile → API Tokens → Create Token**.
2. Use the **"Edit Cloudflare Workers"** template, or a custom token with **Account → Workers Scripts → Edit** (add more permissions if `wrangler.toml` grows to touch routes/KV/etc.).
3. Scope **Account Resources** to the account this worker deploys to, then create and copy the token.
4. Add it to the repo: **Settings → Secrets and variables → Actions → New repository secret**, name `CLOUDFLARE_API_TOKEN` — or `gh secret set CLOUDFLARE_API_TOKEN`.

`wrangler.toml` has no `account_id` set, which is fine if the token/account is unambiguous. If a deploy ever fails with a "multiple accounts found" error, add a `CLOUDFLARE_ACCOUNT_ID` secret (from the Workers & Pages overview page in the dashboard) and reference it in the workflow's `env:` block next to `CLOUDFLARE_API_TOKEN`.

The worker deploy step runs with `continue-on-error: true`, so if it fails, the Action shows a yellow warning on that step instead of failing the whole run — Firebase hosting/resources will have already deployed successfully by that point regardless.

### New Cloud Functions & Cloud Run invoker access

A 2nd-gen `onCall` function reaches the browser only if its Cloud Run service lets anyone invoke it. The Firebase CLI grants that (`allUsers` → `roles/run.invoker`) on a function's *first* deploy only, and this project's organization policy (domain-restricted sharing) refuses every `allUsers` grant. So the first deploy of a new callable prints `Unable to set the invoker for the IAM policy`, the function is created anyway, and the deploy step fails. A re-run then goes green with the function still private, because a callable's grant isn't tried again on an update, and the browser shows a CORS error.

**What the deploy does about it.** `npm run fb:deploy:smart` reads the CLI's output. When it holds that message it runs `npm run fb:invoker -- --all`, which sets `--no-invoker-iam-check` on every callable's Cloud Run service (a setting on the service, not an IAM binding, so the policy has nothing to refuse), and deploys once more: the function the first run created is now an update, and an update doesn't ask for the grant again. A new callable needs nothing by hand. A second failure, or any failure without that message, fails the step as before. If the organization ever allows `allUsers` for this project, the CLI's own grant works and that path never runs.

**One-time setup:** the deploy account (the service account in the `FIREBASE_SERVICE_ACCOUNT_MOONDREAMS_DEV_APPS` secret) must be able to update Cloud Run services. If it can't yet, `roles/run.admin` is the simple grant:

```bash
gcloud projects add-iam-policy-binding moondreams-dev-apps \
  --member="serviceAccount:<the deploy account's email>" --role="roles/run.admin"
```

Without it the step fails on a PERMISSION_DENIED from `gcloud` and names the function; the merge workflow signs `gcloud` in as that account first. A re-run of the workflow won't fix the function after that, because it now exists and the deploy skips it without a message, so once the role is granted run `npm run fb:invoker -- --all` yourself.

**What it means:** every callable is reachable by anyone who has its address, exactly as with an `allUsers` grant, so each one checks the caller itself (`request.auth`) except the readers that exist for signed-out visitors (see [functions/README.md](functions/README.md)). The setting doesn't appear in the project's IAM policy, so a scan for `allUsers` won't find it, and the organization constraint `constraints/run.requireInvokerIam`, if it is ever turned on, would block it. It is kept to `onCall` functions and the HTTPS webhooks named in `PUBLIC_WEBHOOKS` (today Runway's Plaid webhook, which trusts only a request Plaid signed; Runway's email intake, which trusts only the email worker's shared secret; the voice stream, which trusts only a signed-in token with App Check; and Helm's MCP server). An `onRequest` function in neither `PUBLIC_WEBHOOKS` nor `PRIVATE_REQUESTS` fails the script, and CI runs it on every functions change: a scheduled or trigger function keeps its IAM check, and the script refuses it (it also stops if it can't read `functions/src/index.ts`, rather than guess). Only `fb:deploy:smart`, which the merge workflow runs, does this: `npm run fb:functions` and `npm run fb:deploy` call the CLI directly, so follow them with `npm run fb:invoker -- --all`.

**By hand** (a function that skipped the above, or a browser CORS error whose Cloud Run request log shows a `403` on the `OPTIONS` preflight with "The request was not authenticated"). Names are any case; the script lowercases them for Cloud Run, which rejects mixed-case names:

```bash
npm run fb:invoker -- getCalendarShare findShowtimes
npm run fb:invoker -- --all
npm run fb:invoker -- findShowtimes --dry   # prints the gcloud command without running it
```

It runs `gcloud run services update <lowercase-name> --no-invoker-iam-check --region=us-central1 --project=<.firebaserc default>` for each function and carries on if one fails. It needs `gcloud` signed in with a role that can update Cloud Run services.

### Storage CORS for reading sealed files

Runway's receipt photos are sealed on the device, so the app reads their bytes (`getBytes`) instead of showing a picture URL, and a browser only allows that when the bucket's CORS lists the site. It is a one-off bucket setting, kept in `storage-cors.json` (GET only, the production origins); apply it once, and again whenever that file changes:

```bash
gcloud storage buckets update gs://moondreams-dev-apps.firebasestorage.app --cors-file=storage-cors.json
```

Symptom without it: a receipt uploads, but its thumbnail never opens and the console shows a CORS error on `firebasestorage.googleapis.com`. A PR preview channel (`moondreams-dev-apps--pr…web.app`) is not listed, so receipts don't open there.

## PWAs & push notifications

The site installs as **one** Progressive Web App: `index.html` links `public/manifest-main.json` (`id`/`start_url`/`scope` `/`; its installed icon is `public/logos/logo-pwa.svg`, with PNG copies `pwa-icon-192.png`, `pwa-icon-512.png` and a padded `pwa-icon-maskable-512.png` for Android and `apple-touch-icon.png` for iOS, because phones don't take an SVG icon when installing; regenerate the PNGs from the SVG if it changes; the build gives each icon an address that changes with its picture, since Chrome [downloads an installed site's icons again only when their address changes](https://developer.chrome.com/blog/improvements-to-web-app-updates), and an iPhone keeps the icon it was added with), and every route, apps included, uses it. Apps are not installable on their own: several PWAs on one origin with nested scopes aren't supported by Chrome on Android, and a root app's scope covers every app URL anyway, so people reach an app from the installed hub. Don't add per-app manifests or `scope_extensions`. Because the hub is installed, its ways home (the menu's Home row, header icon, entry and error screens) stay visible everywhere. An installed window (`IS_INSTALLED_APP` in `src/utils/pwaUtils.ts`: `display-mode` standalone, minimal-ui or window-controls-overlay, or iOS `navigator.standalone`) shows no scrollbar anywhere, at any width (`data-installed-app` on `<html>`, set in `main.tsx`, hides them with `!important` in `src/index.css`); scrolling itself is unchanged. `src/ui/Layout.tsx` swaps only the tab icon and title to the current app's `public/logos/by-app/logo-<app-id>.svg` (the hub keeps its light/dark logos from `index.html`).

Despite that, there is only **one Workbox service worker** for the whole origin (registered once in `src/main.tsx`, `scope: "/"`), shared by the whole site, which is a single installed app. This matters for anything that touches the service worker:

- **Don't register a second service worker.** Two workers both trying to control `scope: "/"` fight for control of the origin; the browser only lets one worker actually control a given scope at a time. Firebase Cloud Messaging's push notifications (see [Nine Lives' `src/lib/notifications`](src/apps/nine-lives)) merge their background-message handler into the existing worker instead, via `workbox.importScripts` in `vite.config.ts` — `public/firebase-messaging-sw-additions.js` gets `importScript`'d into the Workbox-generated `sw.js` at build time, alongside a `firebase-messaging-sw-config.js` that same build step generates from the `VITE_FIREBASE_*` secrets already used by the client bundle (those values aren't secret — Firebase's web config is safe to ship publicly).
- **A new version reaches an installed app in two steps, and the second is the person's.** The new worker takes over at once (`skipWaiting` + `clientsClaim`), but the open page keeps running the old code, and a reload is served by the old worker while the next one downloads. So every open page asks which version the site serves (`/version.json`, written by the build and published with it, never precached) when it loads, on coming back to the foreground or reconnecting, and every 15 minutes (`src/lib/app/appUpdate.ts`), and starts the new worker's download. Once a newer version is out the top strip (`OfflineBanner`) and the account view offer **Update**, together, from one state (`useAppUpdate`) and through one action (`updateToLatest`), which waits for the newest worker and reloads once; when the newest version can't be fetched, both say so and offer **Try again**. `npm run check:app-update` holds both. The Realtime Database's `appVersion` is still published for Waybi and for pages that predate `/version.json`. Nothing reloads the page on its own: `registerSW` gets `onNeedReload` (without it the register helper reloads the page itself the moment an update takes over), and a lazy chunk that the old page can no longer fetch (`vite:preloadError`) raises the same strip, in a browser tab too, and the person decides when to update. Updating asks before throwing away typed work: a form whose `useDiscardGuard` is dirty, a form that reports its own dirtiness (`useUnsavedWork`: Pinch's recipe and cooking edits, Waypoint's receipt split and personal expenses, Pinch's notes, meal builder and put-away sheet, Runway's line-up, A-List's membership settings, the admin app drafts), or any text field typed into that is still on screen with text in it (`src/lib/app/unsavedWork.ts`). A phone can still close the app in the background to free memory; a form holding unsaved work keeps a copy on the device while it is dirty (`useFormDraft` / `useKeepFormDraft`, `src/lib/app/formDrafts.ts`: under the account, a day at most, cleared when the form closes and on sign-out, never a picked photo or file), and the same form opened again starts from it with "We kept what you typed before the app closed · Start over" (`DraftRestoredNotice`, whose Start over asks first; Pinch's tabs also offer "Pick up your unsaved recipe?"). The strip's colors are the theme's `primary` pair, and its button is that pair swapped (not a `secondary` button, which Pinch's theme makes see-through), so `npm run check:apps` fails any theme whose primary text is under 4.5:1 in light or dark. `firebase-messaging-sw-additions.js` must never throw while loading: it runs before `skipWaiting`, so a throw (an unreachable `gstatic.com`) leaves every update stuck waiting.
- **PWA/service-worker behavior is production-only by default.** `vite-plugin-pwa` doesn't register a worker in `npm run dev` unless `devOptions.enabled` is turned on, so push notifications can't be exercised locally without a production-style build (`npm run build && npm run preview`, or a deploy preview).
- **Push notifications need one more secret Firestore doesn't require:** `VITE_FIREBASE_VAPID_KEY` (see [Environment variables](#environment-variables)) isn't part of the standard `firebaseConfig` object, so it also has to be added to the `VITE_FIREBASE_*` repo secrets used by the deploy workflows before `requestPushPermission()` can mint a real device token.

## Troubleshooting

Problems we've hit before, so we don't hit them again.

### Signing out just reloads the page and leaves you signed in

Symptom: on a phone (an Android with two accounts on it), Sign out on the account card reloaded the page and the same account was still signed in; it worked on a fast computer. Cause: sign-out clears Firestore's saved copy and then tells the other tabs to reload, but a `BroadcastChannel` message also reaches other channels of that name in the sending tab, and the tab's own "another tab reset its data" listener reloaded it while sign-out was still ending the account's kept session, before `signOut` ran. On a slow phone the reload won the race; on a fast desktop `signOut` usually did. Fix: `src/lib/firebase/localData.ts` sends and listens on one channel object, which never hears its own post. Tell it apart: reproduce with Playwright at CPU ×6 against the emulators; the main session's `firebase:authUser` entry in IndexedDB is still there after the reload.

### A mobile iOS store build fails with "Runtime version mismatch" in Configure expo-updates

Symptom: in the release run, Android builds and iOS fails. EAS says "Unknown error. See logs of the Configure expo-updates build phase", and that phase prints two different runtime versions with a fingerprint diff. Cause (Waybi 0.1.0, Dec 21): `pod install` builds `WaybiTrackingCore.xcframework` into `modules/waybi-tracking/ios`, a folder the fingerprint hashes, so EAS's fingerprint differed from the runner's. Fix: `native/waybi/fingerprint.config.js` ignores the built framework. An `ios` entry with a null hash in the same diff is harmless: it doesn't change the hash. To tell it apart, a diff entry for anything other than `ios` or `android` is a file a build step wrote; ignore it there. Check locally with `createFingerprintAsync` from `@expo/fingerprint` before and after creating that file.

### Every deploy fails with "Quota exceeded for total allowable CPU per project per region"

Symptom: the merge deploy says "Deploy complete!" for the functions, then the step that opens callables (`fb:invoker -- --all`) fails for a few functions with this `gcloud run services update` error, so Hosting never deploys and merged work isn't live. Cause (likely, not confirmed from the console): 64 of 120 functions set no `maxInstances`, so each claimed Cloud Run's default of 100 copies at 1 CPU against the region's CPU quota (`run.googleapis.com/cpu_allocation`, which also caps the max instances a revision may pick), and new revisions were refused once those claims filled it. Fix: `functions/src/globalOptions.ts` caps every function at 10 unless it sets its own; if it comes back, look for a function that dropped its cap, or raise the quota under IAM & Admin > Quotas & System Limits. Tell it apart: a real outage of a function shows in its own logs, while this error appears only on a revision update and names the quota.

### A-List: an AMC cancellation email leaves the showing on the calendar ("…wasn't on your calendar, so nothing changed")

Symptom: a forwarded "Your A-List Reservation Cancelation" email shows 🔍 "Couldn't find … on your calendar" while the showing is plainly there, and its "View the email" showed only CSS (`body, p{margin:0; …}`). Cause (confirmed against the real email, now the `cancellation-refund-details` fixture, which both readers read correctly): the showing was saved before showings carried an AMC confirmation number, so its document has no `amcConfirmation` key. The server cast each document straight to its type, the missing key read as `undefined`, and the guard "a showing holding another confirmation is never taken" (`undefined !== null`) refused it before the title, theater and time were compared. The CSS was AMC's plain-text part starting with its style sheet, of which only 300 characters were kept. Fix: the server's reader and the app's listener fill the email fields with `null` when a showing lacks them, the guard reads `?? null`, `check:a-list-email` covers a showing without the key, and the event keeps the showings it weighed with why each lost; the kept text drops style rules and keeps 1,200 characters, and a cancellation that left its likely showing planned is flagged until it is taken off. To tell it apart: the email's Behind the scenes sheet (debug viewers) lists each nearby showing with its verdict; "Holds another confirmation (#undefined)" was this bug, a real number there means the showing came from another reservation, "Another theater" or "Starts N min apart" is a different cause, and an empty list means the showing was more than 12 hours away. Emails that came in before the fix stay as they are: take the showing off from the email's sheet, where it is offered.

### Debug viewers see "no snapshot after a restart" (listener catch-up) right after a change

Symptom: a fallback notice "Using The last data the screen had instead of Live updates from the server", step `listener catch-up`, about 15 seconds after a tap that saved something, usually twice in the same minute; the change itself had saved. Cause: the screen shows its own write over the live list until the list delivers a copy whose written fields match; when the server rewrites the same record moments later (a server pass, a bank sync) or the opened copy differs in one field, the match never comes, and the 15-second let-go was only checked on the list's next delivery, so after the watchdog's restart (which delivers once, early) nothing let it go and the watchdog reported a stall that wasn't one. Fix: the watchdog now lays the holds again once 15 seconds have passed, so a hold the list has delivered past lets go and shows the server's copy, and Runway's notice lists which kind still waits and whether its list delivered since the write. To tell it apart: `nothing delivered since the write` is a real stalled connection; `delivered since the write` means a copy came that never matched, which this fix now clears without a notice. Not yet confirmed: which kind of record mismatched; Runway's facts name it the next time.

### Locally, every account in Helm (or Runway) says "Your things can't be opened right now"

Symptom: in a local run, every seeded account shows the locked card, and switching accounts doesn't help. Cause (strongly suspected, not reproduced on the owner's machine): when `functions/.secret.local` has no `HELM_MASTER_KEYS`, the functions emulator fetches the secret from Secret Manager, and once `npm run helm:setup` has created the production keyring, a signed-in machine gets that one, while the seed seals every account's key with the development keyring. Fix: `npm run local:app` and every emulator start now write the development keyring for each app master key the file lacks (`scripts/appKeys/pinDevKeyrings.ts`) and restart running emulators when they had to. To tell it apart: the card's Error details (local builds and debug viewers) show `functions/failed-precondition`, and the functions log says `helm.keys.unwrapFailed`; any other code is a different problem.

### `gcloud` says your project is another one, or the keyring canary fails with "API has not been used in project …"

Every script here passes `--project=moondreams-dev-apps` to `gcloud` itself, so a different default (`gcloud config get project`) changes nothing for them. The part that follows the machine is the application default credentials: Firestore calls from the canary bill the quota project saved in `~/.config/gcloud/application_default_credentials.json`, and a login run for another repo leaves that file on the other project. `npm run helm:setup` now offers to switch both; by hand: `gcloud config set project moondreams-dev-apps` and `gcloud auth application-default set-quota-project moondreams-dev-apps`.

### Google says "Access blocked: … hasn't completed the Google verification process", or a Google connection asks to reconnect every week

The project's consent screen (Google Cloud console, Google Auth Platform, Audience) is in **Testing**. It is one screen for the whole project, so it blocks every app's Google sign-in for anyone not listed as a test user and expires refresh tokens after 7 days. Click "Publish app", then "Confirm", so it says "In production". An "unverified app" screen with Advanced then Continue is expected until Google verifies the scopes; the rules and the verification plan are in `docs/conventions/connections.md` ("Google's consent screen is one for the whole project").

### Runway lists the same bank twice in Settings

- **Symptom:** Settings → Your bank shows one bank (Capital One for the owner) on two rows, each with slightly different accounts or counts.
- **Cause:** signing in at a bank that was already linked (through Link a bank rather than the bank's Add more accounts) makes Plaid create a second Item for the same login. Each Item has its own account and transaction ids, so Runway kept two links to one bank, and both were billed by Plaid.
- **Fix:** a repeat sign-in is now caught before it is exchanged (the accounts Plaid's window reports, by mask and name, against links already finished) and again on the server, and the person is sent to Add accounts on the link they have. A pair made before the fix shows "Combine your two {bank} links" on the bank's sheet, which keeps one link, moves every placed account onto it and removes the other at Plaid; purchases stay as they were.
- **Telling it apart:** two logins at one bank (a personal and a joint login) share no account mask, are not offered Combine and stay as two rows on purpose. A pair whose links each brought in their own copy of an account shows a note to unlink one instead of Combine.

### Runway's "Agree at {bank}" for a card's minimum fails every time

- **Symptom:** tapping Agree at OnePay on "See your minimum payment" said the bank connection did not work, every time; Error details showed `INVALID_FIELD` from `/link/token/create`, and Plaid's own line read "Update mode: liabilities not supported by OnePay".
- **Cause:** Plaid's liabilities read for that login answered "needs consent", so the card offered the agreement, but the bank doesn't offer liabilities at all, so Plaid refuses the update-mode ask for it. A reconnect of the same link asked for it too and would have failed the same way.
- **Fix:** that refusal now marks the link's card details `unsupported` and the grant `isCardConsentUnsupported`, so the card says the bank doesn't share its minimum, a later sync's "needs consent" is read as unsupported, and a reconnect opens without asking for liabilities.
- **Telling it apart:** any other `INVALID_FIELD`, or one whose "Provider says" line names another field, is a different problem; look the request id up in the Plaid Dashboard (Activity → Logs).

### Runway asks to sign in to a bank again right after "Combine your two links"

- **Symptom:** Combine says it worked, then Home shows "Sign in to Capital One again" for the link that was kept.
- **Cause (inferred, not confirmed):** both links synced fine in the combine's own catch-up, and the kept one only failed after the other was removed at Plaid. At an OAuth bank (Capital One for the owner) the two Plaid Items for one login appear to share one consent at the bank, so removing one signs the other out too. Plaid's docs describe Chase, PNC and Schwab invalidating the older Item when a new one is made, but say nothing about removal reaching a sibling; the function logs `runway.sync.needsAttention` with the provider code for the kept link right after `runway.link.combined`, which confirms it.
- **Fix:** nothing is lost. Tap the reconnect row and sign in once; the kept link picks up from where it stopped. Combine now warns that the bank may ask for one more sign-in, reports `needsSignIn` when the kept link was signed out, and opens the bank's window on it straight away.
- **Telling it apart:** a link that asks to sign in again weeks later is the bank's yearly consent refresh (Capital One asks after a year), not this.

### A change shows, but the rest of the screen stays old until a reload

- **Symptom:** on a phone (Runway, the installed app), setting what an envelope holds showed its success toast, but the envelope kept its old figure; after a reload the old figure showed for a couple of seconds and then the new one.
- **Cause (a hypothesis, not reproduced):** the device's live Firestore stream had stalled while writes still reached the server, so the saved change never came back to the screen; on reload the persistent cache showed the old value until the server's copy arrived. A transaction (most Runway writes) shows nothing until a listener delivers it, unlike a plain write. The emulators use a memory cache and never stall on their own, so this could not be reproduced there.
- **Fix:** a transaction's writes now show at once and stay until a listener shows them (`runRecordedTransaction`, `applyHeldWrites`), and after a write the server accepted, `watchWriteLanded` restarts the connection if the listeners haven't caught up in 4 s (`docs/conventions/state-data.md` "A tap shows its result at once"). The restart is proven against a blocked listen channel in the emulator browser, not yet seen on a real phone, so if the symptom comes back with no notice for a debug viewer, the cause is something else.
- **Telling it apart:** a debug viewer sees a notice "Live updates from the server → A restart of the connection" when the watchdog fires; a second notice saying it still had not caught up after a restart means the stream is down for good (offline, or blocked by the network). To drive it locally, block the listen channel after load in Playwright (`route(/Listen\/channel/, abort)`, then `setOffline` true and false to drop the open stream) and save a change.

### Voice in Pinch or Helm says the microphone is blocked, and the installed app's settings have no microphone

- **Symptom:** on a phone, the installed app (added to the Home Screen) never asked for the microphone, Pinch's cooking voice and Helm's talk said it was blocked, and the app's own settings listed no microphone to switch on.
- **Cause:** Pinch started the browser's speech recognition without first asking for the microphone through `getUserMedia`. In an installed app that can fail as "not allowed" without a prompt, so the phone never records a request. Every app shares one site (`apps.moondreams.dev`), so one refusal blocks the microphone for all of them. Helm also reported "the browser's speech service is off" as a blocked microphone.
- **Fix:** every notice for a refused microphone is now `MicrophoneAccess`: an Allow microphone button that asks through `getUserMedia` (the request the browser and phone record as this site's permission), then, once refused, Try again and a tap-to-open How to allow it for that device, and it clears itself when the permission changes. Recognition still starts inside the tap with no request before it, since an iPhone only lets it start straight from a tap. On Android an installed app's microphone is under Chrome › Settings › Site settings › Microphone (the app icon's App info doesn't list it), and Chrome's own microphone permission is under the phone's Settings › Apps › Chrome. On an iPhone it is Settings › Apps › Safari › Microphone, and if that doesn't help, remove the app from the Home Screen and add it again.
- **Telling it apart:** `navigator.permissions.query({ name: 'microphone' })` reads `denied` for a real refusal and `prompt` when nothing was ever asked. Pinch's "speech service is off" is Siri or Dictation turned off on an iPhone, not the microphone.
- **Follow-up (Helm's Talk flickered on an Android installed app):** the permission read `prompt` while recognition was refused at once without a prompt, so each tap started listening, hid the dock's status and the composer, and fell back a frame later with nothing said; the second tap jumped into typing. Now a refusal while the permission is not granted is remembered on the device (`speech:recognition-refused`, cleared once the permission reads `granted`), and every listener checks `needsMicrophoneAsk` before it starts, so the tap shows `MicrophoneAccess` above the dock (or in the open text box) instead. Until the microphone is known to be allowed, Listening shows only once the browser starts (or after 400 ms in Helm), so even a first refusal doesn't flash; only one slower than that could. Whether Android Chrome's installed app refuses recognition without prompting is a hypothesis from this report, not from documentation; listed debug emails now see "What went wrong" with the permission, the device, what the browser offers and its last errors, with Copy.
- **Follow-up (the owner's copied details, Android installed app):** Allow microphone's `getUserMedia` was refused at once with `NotAllowedError`, the permission flipped to `denied` and straight back to `prompt`, Chrome's Site settings for the site had no Microphone row, and the installed app's App info listed only Notifications. The site was never asked: the phone keeps the microphone from Chrome itself (the installed app runs on Chrome, so the switch is Chrome's under the phone's Settings › Apps › Chrome › Permissions). `requestMicrophone` now re-reads the permission after a refusal and returns `system-denied` when it still reads `prompt` in a Chromium browser and the refusal wasn't a dismissed prompt (Chrome's "Permission dismissed" also leaves `prompt`; Safari reads `prompt` until the person chooses), and `MicrophoneAccess` then says the phone (or computer) may be keeping the microphone from the browser, with the device's steps first and the site's after. Telling it apart: a refusal that leaves the permission at `prompt` and no Microphone row in the site's settings is the device's; `denied` is the site's.

### Helm stops listening mid-sentence, especially right after "Hey Nomos"

- **Symptom:** on an Android phone, Helm sent only the first words ("add milk" of "add milk and eggs"), or the words right after the wake phrase were missing.
- **Cause:** the wake phrase sent what came with it at the recognizer's first final (Android ends a recognition session at every short pause, the on-device model after 0.8 s of quiet), and a phrase said alone started a fresh listen after stopping the recognizer, losing the first command words in the gap. A listener error also threw away the words heard so far. A cloud listen did the opposite: Deepgram's empty interim results kept re-arming the 8 s quiet timer, so only the 59 s cap or a tap ended it.
- **Fix:** a turn ends when the heard words stop changing for about 1.5 s (2.5 s after "and", "um", a comma and the like; `readTurnEndDelay` in `src/lib/speech/turnEnd.ts`, up from 0.9 s), the wake phrase hands its running listener or open microphone to the turn instead of sending or restarting, and an error sends the words already heard.
- **Telling it apart:** a turn that ends a second or two after the person stops, with all the words, is this fix working; one that ends while they are still talking points at the recognizer itself (Android Chrome's backoff after repeated empty sessions, shown in the voice debug details as `Recognition error: no-speech`).

### Helm's first listen uses the browser's listening, with "token wait timed out"

- **Symptom:** the fallback notice said "Using the browser's listening instead of the cloud listener … (token wait timed out)", Error "No token within 1500 ms", usually on the first listen after Helm sat unused, and later listens were fine ("Working again").
- **Cause:** the phone waited only 1.5 s for `mintVoiceToken`, and a cold Cloud Function plus the App Check token takes 2 to 4 s.
- **Fix:** the wait is 6 s (`TOKEN_WAIT_MS` in `deepgramStream.ts`). What is said meanwhile is buffered (up to 10 s) and sent once the socket opens, so nothing is lost, and a token slower than 1.5 s is noted in the speech trace as "Cloud listening token took N ms".
- **Telling it apart:** a trace line "token took 3000 ms" and no fallback is a cold start, handled. A timeout at 6 s points at App Check or the network, not a cold start. A fallback with Step "token request" or "token refused by the server" is a different cause, and its Error names it.

### A tapped read-aloud starts a few words in, or the first line uses the device voice

- **Symptom:** tapping the speaker on one of Helm's typed answers, the voice began about six words in (then two or three after a first fix). Separately, the first line after opening Helm used the device voice, with the notice Step "speech request timed out", Error "No response within 6000 ms".
- **Cause:** the words are cut because phone speakers and Bluetooth headphones sleep after a few seconds of silence and drop the start of the sound that wakes them. A replay plays kept audio with no request first, so it started straight into the sleeping output. A 1.5 s wake halved the loss, which puts the wake near 2.5 s on that phone. The device voice is a cold start: the speech server had sat idle and took longer than 6 s to answer.
- **Fix:** `wakeAudioOutput` (`src/lib/speech/audioContext.ts`) starts an inaudible looping hiss when the speakers have been quiet, holds the first word 2.5 s after it, and keeps the hiss a minute after each line, so only the first line after a quiet minute waits. `useVoiceConversation` warms the speech server and the listening token server when a voice screen opens and every 10 minutes while it shows (`{ warm: true }`: nothing spoken, minted or counted). The speech trace notes "Speakers were quiet; woke them before speaking", and a failed warm-up is noted too.
- **Telling it apart:** a start still cut with that trace line means the output needs more than 2.5 s (raise `WAKE_SECONDS`). A cut with no trace line means the speakers weren't idle. A device-voice notice after a warm-up points at App Check or the network, and its Error says which.

### Music stops when Helm opens with "Hey Nomos" on

- **Symptom:** on an Android phone, music from another app paused or went quiet as soon as Helm was open with the wake phrase switched on.
- **Cause:** two routes, two causes. With "Hear me offline" downloaded, the wake listener opened the microphone with echo cancellation, and Chrome on Android puts the phone in call mode (`MODE_IN_COMMUNICATION`) for any page microphone with platform effects, which pauses or muffles other apps' music (Chromium's `AudioManagerAndroid::MakeAudioInputStream`; its comment says a stream with all input processing off leaves the mode alone). Without it, Chrome hands listening to the phone's own speech service (Android's `SpeechRecognizer`, `SpeechRecognitionImpl.java`), which can pause music each time it starts, and a page can't steer that.
- **Fix:** the on-device wake listener opens the microphone without echo cancellation (nothing plays while it listens; RNNoise still cleans it). The switch's line on the browser route says music may pause while it waits for the phrase and that Hear me offline avoids that. The wake phrase stays off by default.
- **Telling it apart:** if music still stops with Hear me offline downloaded, check when: a tapped listen, the few seconds after a spoken reply (the follow-up window) and talking over a reply keep echo cancellation, since a reply may play into them, so a dip then is expected and ends with them. Stopping while Helm just sits open is the bug. A pause that comes back every few seconds is the browser route restarting its recognition. This fix is from Chromium's source, not yet confirmed on the owner's phone.

### Every app shows "Uh oh" on a phone, and Restart only shows it again

- **Symptom:** on a phone's installed app, opening an app (Runway each time) flickered, then showed "Uh oh, something went wrong". Restart, and later "Update to the latest", led back to the same screen. Home worked and showed the latest version, and the same account on a computer opened every app. The error was `TypeError: Failed to fetch dynamically imported module: https://apps.moondreams.dev/assets/RunwayPage-….js` (read with debug details, Admin › Members › Debug details). It came back on 1.265.1 with that build's own file name.
- **Cause:** Hosting sent every path it had no file for to `index.html`, missing build files included, as a `200 text/html`. Cloudflare keeps anything ending in `.js` at the edge and tells browsers to keep it for 4 hours (`max-age=14400`, its Browser Cache TTL, which also overrode `sw.js`'s `no-cache`). So once a phone asked for a screen file while it was missing, for example a file removed by a deploy or a request that reached Hosting mid-release, the page was stored under the file's name. Every later load, reload and Restart got the page back, and Chrome reports a module answered with HTML as "Failed to fetch dynamically imported module". Clearing the worker's cache couldn't help, because the stored copy sat in the edge and browser caches. The page itself was kept for an hour, so a phone could also start an old build whose files the deploy had removed. Not proven: which request first stored the page for 1.265.1's file.
- **Fix:** Hosting no longer rewrites `/assets/**`, so a missing file is a 404. The worker turns any page answered for a build file into a `404` with `no-store`, fetches once past the edge's cache to get a real file it finds stored as a page, marks build files `immutable`, and marks the page, `sw.js` and the manifests `no-cache`. Restart drops the worker's cached files when online, and asking for an update no longer also raises the "New version ready" strip. `npm run check:serving` holds the rules and the worker to this on every PR, and `-- --live <origin>` checks the deployed site at the end of each deploy. With debug details on, the error screen now adds a "File check" line: the status and type the device gets for the file, through the worker and fresh.
- **It came back on 1.265.2** with the File check reading `200 text/javascript` both ways for the screen file itself. A module fails when any file it imports fails, and the error names only the top one, and the shared files under a screen keep their names across deploys, so a page stored under one of them on the phone or in the worker's cache outlived the fix. The automatic reload now re-fetches the files the screen imports that came back wrong, Restart re-fetches all of them past every cache, and the File check covers every file under the screen.
- **Telling it apart:** read the File check line. `all JavaScript` while the error stays means a device fault (remove the app from the Home Screen and add it again). `text/html` means a page stored under the file's name: this entry. A `404` means the file is gone after a deploy, and the automatic reload into the new version handles that.

### No offline strip on a plane's Wi-Fi, and Runway won't open there

- **Symptom:** on in-flight Wi-Fi with no internet behind it, the site showed no "You're offline" strip, and opening Runway showed "Your plan cannot be opened right now".
- **Cause:** the strip only checked the connection when the browser fired `offline` or reported `navigator.onLine` false, and a joined Wi-Fi with no internet (a plane, a hotel portal) does neither. Runway is separate: its data is sealed, and the key that opens it comes from the `getRunwayKey` callable on every launch and is deliberately never kept on the device, so a cold start without internet cannot open the plan. A Runway tab that was already open keeps working offline, since the key stays in memory and Firestore answers from its cache.
- **Fix:** the connection is now probed on load, whenever the tab comes back into view and every 30 seconds while it is visible, and a failed probe is confirmed once more before the strip says offline. Runway's failure card says it needs a connection when the strip says offline.
- **Telling it apart:** `navigator.onLine` is `true` while `HEAD /favicon.svg` fails. Runway opening offline after a cold start would need the key kept on the device, which is a privacy decision, not a bug.

### The merge deploy fails with `Release … cloud.firestore already exists`

- **Symptom:** "Deploy to Firebase Hosting on merge" stops in "Deploy Firebase resources" with `Error: Request to https://firebaserules.googleapis.com/v1/projects/…/releases had HTTP Error: 409, Release projects/…/releases/cloud.firestore already exists.`, after the log has already shown the Database and Storage rules released. Re-running fails identically, so Hosting and Functions never deploy, and the app can call a Function or a rule that the merge expected. The Firestore indexes, uploaded earlier, did deploy.
- **Cause:** the 409 is a decoy. The Firebase CLI updates the `cloud.firestore` release first, hides any error from that, then tries to create it, and the create is what answers 409. The real answer is `400 INVALID_ARGUMENT: Total size of compiled executables must be smaller than 256000 bytes (actual: 258960 bytes)`. Neither the CLI's compile check nor the emulator applies that limit. The compiled size is the rules' own text: two real answers gave 1.73775 bytes per character of code (comments removed, whitespace collapsed), 149,020 characters to 258,960 bytes and 148,773 to 258,529. A function's body counts once however many rules call it, so merging the create and update rules of seven collections (#477, thought to save 24 KB) saved 431 bytes and the next deploy failed the same way. #395 grew the rules by 2,449 characters and crossed the limit.
- **Fix:** write less rules text. The repeated clauses (an unchanged `createdAt` or `createdBy`, `isTimestampNumber(request.resource.data.createdAt)`, the Waypoint trip `get(...)`) became ten helper functions at the top of the rules and two unused functions were deleted, which took the estimate from 258,530 to 242,656 bytes. Behaviour was checked by running every seeded document's writes (update unchanged and with each identity field changed, create a copy, an extra key, a read) as each of the four seeded users and signed out against the old and the new rules in the emulator and diffing the results.
- **Telling it apart:** `scripts/fbDeploySmart.ts` repeats the release update on this 409 and prints the Rules API's own answer under "Repeating its update to read the answer"; a 400 naming a size is this problem, anything else is a different one. `npm run check:rules-size` estimates the size on every PR that touches `firestore.rules` and fails at 250,000 bytes (warns from 240,000); it matched the real 258,529 for the old rules at 258,530.
- **Verified:** the estimate for the failing rules is 258,530 against the real 258,529. After the change it was 242,656, and the merge deploy of #480 is the real proof. The rules were later cut to the beta tier (about 54,000), which leaves most of the limit free; the strict version is in git history at `c784e89`.

### "Uh oh, something went wrong" on the next screen after a new version ships

- **Symptom:** in a tab opened before a deploy (often with the update strip showing), moving to another app (Waypoint → Runway) lands on the error screen. The console shows `Failed to load module script: … the server responded with a MIME type of "text/html"` for files such as `Waypoint-*.js` or `AuthRequiredState-*.js`.
- **Cause:** each screen's code is a separate file whose name changes with every build. The new service worker takes over at once and drops the old version's cached files, so the old page asks the server for files the deploy removed; Hosting's catch-all rewrite answers with `index.html`, which the browser refuses as a script.
- **Fix:** the error screen recognises a screen file that failed to load (`isStaleChunkError`) and reloads once into the new version on the address that was asked for, showing Loading meanwhile. A second failure within half a minute is a real fault, so it shows the error screen with Restart rather than reloading again.
- **Telling it apart:** the error message names a dynamically imported module (Chrome: "Failed to fetch dynamically imported module"; Safari: "Importing a module script failed"), and `sessionStorage.staleChunkReloadAt` holds the time of the reload it made. Offline, nothing reloads.

### A door in a drawer leaves the app for the site's home after an update's Restart

- **Symptom:** on the owner's Android phone (the site installed as an app), Runway's "Things to fix" → the bills-with-no-due-date row opened the site's home page instead of Bills. It started right after tapping Restart for 1.223 and stopped once the app was closed and reopened, then came back after the next Restart.
- **Cause:** a door in a drawer steps back over the drawer's history entries before it navigates (`afterBackLayersClose`), and an entry pushed to keep a closing layer's place (`keepEntryFor`) is marked in `history.state`. Restart reloads the page, which keeps the whole history and those marks, and URL writes copy them onto later entries. The reloaded code read the earlier load's marks as its own dead entries and kept stepping back, past Runway's first entry, to the site's home. Closing the app starts a clean history, so the bug went away until the next Restart.
- **Fix:** each page load stamps its marks with its own id and ignores marks without it, and opening Bills always clears a day the address may still hold.
- **Telling it apart:** `npm run check:back-history` restarts a stand-in app after a long session and taps a door; it fails on the old hook with the landing on `/home`. In a session, `history.state` on the entries behind the app holding `keptFor` with a `keptLoad` that isn't the current load's is this problem.

### Runway's Home tab loads the whole app again after it reopens on another tab

- **Symptom:** the owner's phone reopened Runway on Plan, Days or Spend after the app had been in the background, and tapping Home showed the site's loading spinner and then "Getting your plan ready" (a full load) instead of switching tabs.
- **Cause:** only leaving Home adds a history entry, and the tab entry it leads to is marked so that tapping Home steps back to it (`showTab`). `history.state` survives a reload or a phone restoring a page it threw away, so the reopened page read the earlier load's mark as its own and stepped back onto Home's entry, which belonged to the earlier page, and the browser loaded the app for it. The spinner followed by "Getting your plan ready" is a full page load, which only that step back explains; desktop Chromium keeps those entries live across a plain reload, so the reload itself could not be reproduced in the sandbox.
- **Fix:** every Back step mark is written with `markHistoryStep` and read with `isHistoryStep` (`useBackHistory`), stamped with this page load's id, so a mark from an earlier load switches to Home in place; the admin dashboard and Going Once's sale page had the same `true` mark and moved onto it. ESLint refuses a `true` mark, and `check:back-history` checks one across a reload.
- **Telling it apart:** on the reopened tab, `history.state.runwayTabStep` is `true` (old build) or holds another load's id; `isHistoryStep('runwayTabStep')` is false there. A reload that happens without tapping Home is the system throwing the page away, not this.

### Pinch-zoom on a full-screen photo works on one phone and not another

- **Symptom:** in a full-screen photo (Going Once's thing photos, the admin's screenshots) two fingers do nothing on a OnePlus 12, while the same page zooms on a Galaxy Fold.
- **Cause:** the viewer's picture area had `touch-action: pan-y` (for its sideways swipe), which tells the browser that pinching there is not allowed. Chrome follows it. Samsung Internet's "zoom on all pages" setting overrides it, so that phone zoomed the whole page. This is a hypothesis from the two browsers' documented behaviour: neither phone was in reach to confirm which browser or setting each used.
- **Fix:** `ImageViewer` zooms the picture itself (pinch, double-tap, pan, `+`/`-`/`0`) on an area with `touch-action: none`, so it no longer depends on the browser's page zoom.
- **Telling it apart:** if a phone still can't zoom, check the computed `touch-action` of the viewer's picture area (`none`) and whether the page in the browser is the current version.

### Every link preview for an app shows another app's banner

- **Symptom:** a shared Going Once link previewed with Waypoint's picture, though `cloudflare-worker.js` named `banner-going-once.png`.
- **Cause:** the new app's placeholder banner was a byte-for-byte copy of Waypoint's.
- **Fix:** a real banner (made with `npm run make:banner -- <id>`, which every new app now runs), and `check:apps` (run before every build) now fails when an app's banner is missing, is the same image as another app's, or isn't the one its worker entry names. Chat apps cache a preview, so a link already shared may keep the old picture for a while.

### A link preview still shows an app's old banner after a rebrand

- **Symptom:** on December 24 a newly shared Pinch recipe link previewed with the black salt-shaker banner that [#1619](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1619) had replaced on December 20, though the banner's address already served the new picture.
- **Cause (the caching half is inferred, since no chat app shows its cache):** the picture was swapped under the same file name, so the preview named the same address as before, and a chat app that had saved the picture at that address had no reason to fetch it again. Runway, A-List Tracker, Waypoint and Going Once had changed the same way the next day.
- **Also found:** the worker looked for `name="twitter:image"` and `name="twitter:title"`, while `index.html` writes `property=`, so apps that read the Twitter tags were given the site's own banner and title for every app.
- **Fix:** every picture's address ends in a hash of the picture (`banner-pinch.png?v=570a5f19`), so a new picture is a new address: banners first, then logos, tab icons, home-screen icons and the pictures inside the apps (`docs/conventions/brand.md` "A new picture gets a new address"). The build writes the addresses inside the site, `make:banner` and `stamp:pictures` the ones other services read, and `check:apps` fails a pull request that misses one. `check:serving` asks for every app's preview as a chat app would, the worker's own on a pull request and the live site's after each deploy, and reads the live icons too. Hosting deploys before the worker, so the new address never answers with the old picture.
- **Telling it apart:** if a **new** link shows an old picture, read the `og:image` the site sends (`curl -A WhatsApp https://apps.moondreams.dev/pinch`): an address with the current `?v=` means the chat app is showing its own copy. A link shared before the change may keep its old preview, and nothing on our side can clear it.

### Every AI call fails with `401 Firebase App Check token is invalid`

- **Symptom:** on the deployed app, Pinch's recipe reading, Nine Lives' ingestion and any other Firebase AI Logic call fail with `[401 ] Firebase App Check token is invalid. (AI/fetch-error)` on `firebasevertexai.googleapis.com/.../generateContent`. The console also shows `@firebase/vertexai: Unable to obtain a valid App Check token: AppCheck: ReCAPTCHA error. (appCheck/recaptcha-error)`, and Realtime Database logs "Provided AppCheck credentials ... are invalid". There is no `firebaseappcheck.googleapis.com/...:exchangeRecaptchaEnterpriseToken` request. The failing call's `X-Firebase-AppCheck` header is `eyJlcnJvciI6IlVOS05PV05fRVJST1IifQ==`, which decodes to `{"error":"UNKNOWN_ERROR"}`: the SDK's placeholder, sent when no real token could be made.
- **Causes (three, in the order they showed up):**
  1. The hosting workflows never passed `VITE_FIREBASE_APPCHECK_SITE_KEY` to the build, so deployed builds skipped `initializeAppCheck` altogether.
  2. App Check was registered with reCAPTCHA Enterprise while `src/lib/firebase/config.ts` used `ReCaptchaV3Provider`, the classic flow.
  3. **The reCAPTCHA key was created with the checkbox challenge.** App Check needs a score-based key, and Google's Enterprise endpoint rejects a checkbox key for this use: the `.../recaptcha/enterprise/anchor?...&size=invisible` response is an error page (`recaptcha.anchor.ErrorMain.init(["ainput", ... "Invalid input" ...])` instead of `Main.init`), so no `reload` request follows and no token is ever made. It looks like a domain or key-type problem but isn't: the key and `apps.moondreams.dev` were both accepted, and opening the anchor URL by hand shows a blank page for both the good and the bad case.
- **Fix:** the hosting workflows pass the key from the `VITE_FIREBASE_APPCHECK_SITE_KEY` repository secret, `config.ts` uses `ReCaptchaEnterpriseProvider`, and the key is a new Enterprise key in Google Cloud Console > Security > reCAPTCHA: type **Website**, domain `apps.moondreams.dev`, **"Will you use challenges?" off** (score-based; challenge is a locked setting that cannot be changed after creation, so a wrong key means a new key). Put the **site** key (not the secret) in both the secret and Firebase Console > App Check > Apps > the web app > reCAPTCHA Enterprise, then re-run "Deploy to Firebase Hosting on merge", since the key is baked in at build time. Preview hosts (`*.web.app`) are separate domains and need adding to the key if AI should work in previews.
- **Telling it apart (record a HAR with the type filter on All and Disable cache on, since the reCAPTCHA requests are not fetch/XHR):**
  - No `enterprise.js` request: the key is missing from the build (secret empty or not set when the build ran).
  - `anchor` answers with `ErrorMain.init`, or there is no `reload` request: the key is the wrong kind (a checkbox or classic key) or not an Enterprise key; the anchor's own text, "Invalid domain for site key", is the domain case.
  - `reload` succeeds but `exchangeRecaptchaEnterpriseToken` returns 403: the Firebase API key's restrictions need **Firebase App Check API**, or the key registered in App Check differs from the one in the build.
  - `exchangeRecaptchaEnterpriseToken` returns 200 and `generateContent` still fails: a different problem (model name, quota); read the response body.
- **Locally** with emulators the debug token (`VITE_FIREBASE_APPCHECK_DEBUG_TOKEN`) bypasses the provider, so none of this shows up there.
- **Verified:** after swapping to a score-based key and redeploying, recipe reading works in production.

### A recipe from a link always says "We couldn't read a recipe from that page"

- **Symptom:** Pinch's "From a link" fails every time with that sentence, although the network panel shows `fetchPageContent` answering 200. The console shows `Reading the recipe failed Error: Data cannot be decoded from JSON: [object Object]`, with no `AIError` and no call to the AI.
- **Cause:** the response holds the page's schema.org Recipe data, whose nodes have `"@type": "Recipe"`. The client of a Firebase callable reads an object with an `@type` key as its own type marker (`type.googleapis.com/...`) and throws on any other value, so the call fails after the server succeeded. A page with no Recipe data (and so no `@type`) read fine, which made it look like a bad page. The reader sorted every error it did not recognise as "unread".
- **Fix:** `functions/src/linkMetadata/wireNodes.ts` writes every key's leading `@` as `_` before the function returns (`@type` becomes `_type`); `scripts/checks/pageContentWire.ts` runs a response through the real callable client, once raw (refused) and once rewritten (read).
- **Telling it apart:** an `AIError` in the same console line, or no `fetchPageContent` request at all, is the reader or the connection, not this.
- **Not verified:** the live AI answer for a real page (the sandbox cannot fetch pages), only the decode and the flow up to the AI call.

### Google sign-in fails in a browser that has visited the site before

- **Symptom:** the sign-in popup opens as a page showing the app's "Page not found" (the URL is `apps.moondreams.dev/__/auth/handler?...`), then the console logs `auth/cancelled-popup-request`. Works in a fresh Incognito window or a profile that never loaded the site. Visiting `/__/auth/handler` directly in Incognito shows "missing initial state", which is normal.
- **Cause:** `authDomain` is `apps.moondreams.dev`, the same origin as the service worker. Workbox's default navigation fallback answered the popup's `/__/auth/handler` request with `index.html`, so Firebase's handler never ran. It never showed up before the custom auth domain because the handler lived on `firebaseapp.com`, an origin the worker didn't control.
- **Fix:** `navigateFallbackDenylist: [/^\/__\//]` in `vite.config.ts`. Keep every `/__/*` path (Firebase Hosting's reserved auth and init routes) out of the worker's fallback. The worker sets `skipWaiting` + `clientsClaim` so a fix like this reaches open tabs on their next load instead of waiting for every window to close, without reloading the page under someone who is typing. An already-open tab that then hits a missing lazy chunk gets the Restart strip, or, when the route itself fails to load, a Restart button on the error screen, and never reloads on its own (`vite:preloadError` in `src/main.tsx`); if a browser is still stuck, unregister the worker in DevTools → Application → Service Workers.
- **Cloudflare can serve a stale worker.** `apps.moondreams.dev` is proxied, and Cloudflare cached `sw.js` for hours (`cf-cache-status: HIT`, `max-age=14400`), so browsers kept the old worker after the fix deployed. `firebase.json` now sends `Cache-Control: no-cache` for `sw.js` and the `firebase-messaging-sw-*.js` helpers. If a worker change doesn't reach browsers, check `curl -sI https://apps.moondreams.dev/sw.js` and purge that URL in Cloudflare (Caching → Configuration → Custom Purge).
- **Check after any change to the worker or `authDomain`:** open `/__/auth/handler` in a profile that has loaded the site before; it should be blank, not the app.

### The app restarts by itself, and what someone was typing is gone

- **Symptom:** people come back to the app (often an installed one) after a minute away, and the page reloads under them, losing a half-filled form, though nobody tapped Restart.
- **Cause:** `vite-plugin-pwa`'s `registerSW` in prompt mode calls `window.location.reload()` itself when a newer worker takes over the page, unless it is given `onNeedReload`. Coming back to the app runs `registration.update()` (`src/lib/app/appUpdate.ts`); any update found more than 60 seconds after the page loaded counts as "external" to Workbox, and with `skipWaiting` + `clientsClaim` it takes over at once, so the helper reloaded. The earlier fix removed our own reloads but not this one.
- **Fix:** `registerSW` in `src/main.tsx` is given an `onNeedReload` that does nothing, and `watchForAppUpdates` sees the same takeover and raises the update strip instead. Checked with a production build: load the page, build again, wait past 60 seconds, call `update()`; before, the page's state was gone, after, it stayed.
- **Still open:** a phone that kills the app in the background to free memory reopens it fresh. Forms that keep a draft on the device bring their work back (see the update paragraph above); a picked photo or file and a form that keeps no draft are still lost; Runway's and Worth the Wait's forms keep theirs sealed with each app's own key.
- **Tell it apart:** a reload right after a deploy, on coming back, is this; a reload long after any deploy, after the phone has been busy with other apps, is the system discarding the page.

### The update button in the account view shows without the top strip, or Restart has to be tapped twice

- **Symptom:** the account view offers "Update to the latest" while the top of the screen says nothing; or Restart reloads, and "New version ready" is back a moment later.
- **Cause:** each offer had its own signal. The strip waited for a new service worker to finish downloading and take over (installed apps only), and gave way to "Slow connection"; the account view compared a published version number, which changes minutes earlier. Restart was a plain reload, which shows whatever build the worker holds: with two releases close together that is the in-between one, and the newest is then offered again. A worker that finished downloading after the page had already loaded the newest build raised the strip too.
- **Fix:** one state and one action for both (`src/lib/app/appUpdate.ts`), and a worker taking over offers nothing when the page already runs the live version. `npm run check:app-update` replays each case; the old Restart lands on the middle release there.
- **Tell it apart:** a second offer minutes later is a newer release. Compare the version under the button with `https://apps.moondreams.dev/version.json`.

### Scheduled reminders never arrive and `sendScheduledReminders` logs a 500

- **Symptom:** Cloud Run logs for `sendscheduledreminders` show `9 FAILED_PRECONDITION: The query requires an index` every 5 minutes, and no push reminders are delivered.
- **Cause:** the function queries `reminders` for `status == 'pending'` and `scheduledFor <= now + 5 min`. Equality on one field plus a range on another needs a composite index, and `firestore.indexes.json` was empty. The emulator never enforces indexes, so nothing failed locally.
- **Fix:** the index is in `firestore.indexes.json` and deploys with `npm run fb:deploy:smart` on merge. It builds for a few minutes after deploy (Firebase console → Firestore → Indexes shows Building, then Enabled); the next 5-minute run after that succeeds. `npm run check:indexes` now fails any PR with a query that needs an index the file doesn't have.
- **Tell it apart:** an index error names `requires an index` with a console link; a missing-secret or permission error does not.

### Old reminders arrive all at once, and their in-app toasts come back after every reload

- **Symptom:** right after the missing-index fix, phones got push reminders for events from a week earlier, and in-app reminder toasts reappeared on every page reload even after being swiped away.
- **Cause:** two things. While the index was missing nothing was sent, so every reminder since stayed `pending` and the first working run sent them all. And the toast hook only skipped reminders that were already `sent` when it mounted, but the first Firestore snapshot arrives after mount, so every `sent` reminder looked newly sent on each reload. Swiping a toast away only removes it from the page; it never changes the reminder.
- **Fix:** `sendScheduledReminders` marks a reminder more than 30 minutes overdue `expired` instead of sending it (a yearly one rolls forward), and `useReminderToasts` only toasts a reminder it saw as not yet sent.
- **Tell it apart:** a late push for something old is the function; a toast that returns after reload is the hook. Neither touches a reminder that is still ahead.

### An app shows empty or first-run screens for an existing account on one device

- **Symptom:** one phone (Chrome, Android) showed A-List's setup modal for an account whose membership doc exists, with the same account fine on desktop and fine in Waypoint and Nine Lives on that phone. Reloading, signing out and in, and clearing Chrome's site data did not help. No error, no denied read.
- **Cause (not fully established):** the Firestore SDK on that device answered "document missing" from its own state while the backend had the doc. A raw REST read of the same path with the same ID token returned 200, and so did every other device; the SDK's listener and `getDocFromServer` both said `exists=false`, `fromCache=false`. Before it started the owner had uninstalled three app PWAs, cleared Chrome's cache and site data, and reinstalled one app. All apps share one origin, so they share one Firestore IndexedDB, and `persistentMultipleTabManager` (`src/lib/firebase/config.ts`) lets one tab or window lead and others follow. Our best guess is a stale leader or leftover persisted state from that uninstall and clear sequence; this is a hypothesis, not a proven cause.
- **Reproduces on demand:** on that phone, Chrome → Settings → Site settings → `apps.moondreams.dev` → Clear data brings it back every time, so clearing site data while the app's storage is in use is the trigger. Nothing in our code was reproduced against a real persistent cache; the emulators use a memory cache, so they never show it.
- **Fix on the device:** terminate the Firestore instance, call `clearIndexedDbPersistence(db)` and reload (`resetFirestoreLocalData` in `src/lib/firebase/localData.ts`). That immediately returned the right answer, even though Chrome had already cleared the site's data. Server data is untouched; only the local cache and any writes still queued offline are dropped.
- **Built-in recovery:** your account page (the avatar, then **Manage your account**) has **Reset saved data** (confirm, then the reset above, bounded to a few seconds if another tab holds the database open) in every app. Clearing the saved data stops Firestore in every other tab or PWA window of the origin, so the reset also broadcasts a reload to them (`reloadOnFirestoreReset` in `src/main.tsx`). It is deliberately manual: we don't know why the SDK gets into this state, so nothing resets itself behind someone's back, and any app's screens (a first-run gate, an empty list) can be affected, not just one.
- **How to tell it apart from a data or rules problem:** a rules denial shows an error screen, not an empty one. Compare the SDK against a plain `fetch` to `https://firestore.googleapis.com/v1/projects/<project>/databases/(default)/documents/<path>` with `Authorization: Bearer <ID token>`: if REST finds the doc and the SDK does not, the problem is the device's SDK state, not the account or rules. Check the same account on another device first.
- **Don't re-run setup to "fix" it.** Setup writes the membership again; the update rule should reject it for an existing doc, but a missing-looking doc invites a second membership.

### A door to a record on another tab shows that tab for a moment, then lands back where it started

- **Symptom:** in Runway, "Open the purchase" in Done for you (and in an emailed purchase's sheet) switched to Spend, showed a spinner and a flash of the chart, and never opened the purchase. It happened on a phone; a desktop browser usually recovered.
- **Cause:** the door made two URL updates in a row, first the tab, then the purchase. nuqs applies its updates inside a React transition, so a render could land between them that still read the old tab, unmount Spend and the purchase sheet, and leave a dead Back entry that the next update then raced. A slower device hits it more often.
- **Fix:** the tab and the record are written in one update (`showPurchaseOnSpend` in `useRunwayUrlState`). When the tab needs its own Back entry, it is pushed by hand first, so the record's entry sits above it and Back closes the record before leaving the tab.
- **How to tell it apart:** log the tab on each render. If a render shows the old tab between the two writes and no code set it back, it is this race, not a closed layer or a missing record.

## Tech Stack

- [React](https://react.dev/)
- [TailwindCSS](https://tailwindcss.com/)
- [Dreamer UI](https://www.npmjs.com/package/@moondreamsdev/dreamer-ui)

### Runway's evening push says purchases need a home, and Needs a home is empty

- **Symptom:** the push said "6 purchases need a home"; opening Runway showed none waiting.
- **Cause:** the push did its own count on the server, a rough copy of the screen's rules. It counted every waiting charge it could open, including card payments and transfers between the person's own accounts that the bank names as such (the screen puts those under Account moves), and it read lost pairs, history duplicates, refunds and pay-day offers differently. We could not see the owner's real purchases, so which of these made the 6 is not confirmed; bank-named card payments are the likeliest.
- **Fix:** the list Needs a home draws is one pure function (`listNeedsHome` in `src/apps/runway/engine/needsHomeList.ts`) that the phone and the server both call. Each server run stores its row count at `apps/runway/server/{uid}/figures/needsHome`, and the push sends that number.
- **How to tell it apart:** the push sends a stored count only when its `computedAt` equals the rework's `lastRunAt` and the plan's midnight hasn't passed, so a count from a failed or older run is never sent. If the push and the screen disagree again, compare the doc's `computedAt` with the newest purchase's `createdAt`. A purchase newer than the run is still being checked against the rules (the screen's "Checking N purchases" line), and the next run settles it. A count that stays wrong after a run means the screen added a filter outside `listNeedsHome`.
