---
paths:
  - 'native/waybi/**'
---

# Waybi rules

Applies on top of `CLAUDE.md`, `docs/conventions/` and `.claude/rules/native.md` to everything under `native/waybi/`. This file is the one copy of these rules.

Waybi is the location sharing app (working name; the display name can change). Its product doc is the owner's location app doc (v0.4); its plan is the owner's [Native apps plan](https://claude.ai/artifact/Ai1kDjLj7TVXcXgyTf2TWC).

- **Its ids are permanent.** App id `waybi` (this folder), iOS bundle id and Android package `dev.moondreams.waybi`. Never change them in `app.config.js`; the App Store and Play records are tied to them. The display name (`name`) can change.
- **Live locations are private by default.** Every Realtime Database or Firestore path that holds a location adds its own rule and its rows to the rules matrix in the same PR (`firestore-rules.md` "The Realtime Database is private by default"); nothing is readable by a person the owner of the location hasn't chosen.
- **Sharing lives in the Realtime Database, next to the spot it guards** (rules can't read Firestore). A circle's members each pick a level for it (`live`, `places`, `nothing`) and may take a break (`breakUntil`); a direct share is owner-written with an end time at most 7 days out. The sharing function derives `waybi/access/{owner}/{viewer}` (the best circle for the spot and for places, each with when it starts) and `waybi/directTo`; the live-spot rule reads the direct share or re-checks the grant's circle, so an end time, a break, a level change or leaving takes effect at once and nothing expires by a cleanup job. A person is in at most 20 circles and a circle holds at most 50 people (rules can't count, so the sync undoes a join past either; the app checks first), and a removed circle's id is retired by a tombstone. Types and readers are `src/data/sharing.ts`; creating circles and joining them are the invite callable's (#1597). Day history (#1607) and places (#1604) read through the same `access` grant, with the same re-check, when they open. Why, what else was weighed and when to revisit: `docs/decisions/2026-12-21-waybi-sharing-grants.md`.
- **Sign-in is Google or Apple, through Firebase Auth** (`src/auth/`), never a password; Apple's rule 4.8 asks for the private option beside Google. Google's ids come from the Firebase config files at build time (`app.config.js`), never from source. Signed out, only `sign-in` is reachable (`Stack.Protected` in `src/app/_layout.tsx`); a new screen goes inside the signed-in group.
- **Every request carries App Check** (`src/lib/firebase/appCheck.ts`): Play Integrity and App Attest in release builds, the debug provider in development and on the emulators.
- **An install older than the version gate sees only the update screen** (`src/versionGate/`), from `appConfig/waybi` (`iosVersion`, `androidVersion`, `iosStoreUrl`, `androidStoreUrl`, the shape of Angelia's `appConfig/mobile`), which the release workflows write. A missing or unreadable gate never blocks.
- **It talks to the moondreams-dev-apps Firebase project**, and to the root's emulators locally (`npm run start:emulators` with the suite from the repo root's `firebase.json` ports).
- **Tracking rules live in the shared core**, `modules/waybi-tracking/core/` (Kotlin Multiplatform, `docs/decisions/2026-12-18-waybi-tracking-core.md`). The Android and iOS adapters carry out its commands and never decide when to track themselves. A change to the rules comes with a fixture in `core/fixtures/` that shows it, and `gradle jvmTest` passes.

## The look

The design board is the owner's [Waybi look and feel](https://claude.ai/artifact/Cbgxij72nzMy6iFwW8od38) canvas (source: `/mnt/project-files/waybi/look/project/`), the source of truth for colours, shapes, type and every screen it draws: each screen is checked against it before its PR is ready (owner, Dec 18).

- **Metaphor: a calm night owl keeping an eye out for your people.** The mascot and logo is Pip, a round brown owl with amber eyes (`assets/pip.svg`); the owner picked it over a pin-shaped owl and one in a moon. Night-watch mood, flat shapes, never a bat, mask or cape.
- **Palette roles** (tokens in `global.css`, light and dark, under the shared names: `primary` is the plum, `secondary` and `accent` the lavender mist, `muted` the soft gray surface, `popover` a sheet's surface; Pip's own colours in `src/theme/colors.ts`): dusky plum `#463A5E` for buttons and titles (light) with lavender `#C8BCE0` in dark; cool grays and lots of white; lavender mist `#ECE8F3` for chips and the selected state. Pip always sits on the flat dusk purple `#B4A8CC` (the owner's pick over a deeper plum, which was too dark behind the owl); Pip's browns, cream and amber are used for the owl only, so the owl is the one warm thing on a screen. Kept apart from 9 Lives' violet (`#4B2A86`).
- **How fresh a spot is** has its own colours (`live`, `live-ring`, `stale`, `paused` in `global.css`): live green, recent plum, a hollow gray ring for last known, a dashed amber ring for getting old (never drawn as live), gray for paused or taking a break.
- **Type:** Fredoka (600) for titles and the wordmark `waybi` in lower case (`font-title`); Nunito for everything else (`font-sans`, `font-sans-semibold`, `font-sans-bold`, and `font-sans-extrabold` for names and button labels, as the canvas sets them). Every text sets one of these classes. The root layout loads them while Pip's splash is up, so nothing draws in the system font first.
- **Splash:** Pip on a dusk purple disc (`assets/splash-icon.png`, drawn by `scripts/drawIcons.py`), on white in light and the dark background `#16131D` in dark.
- **Shapes:** pill buttons and chips (52pt for a screen's main button, 44pt for chips), 18 to 20px cards, sheets rounded 28px at the top with a 40×5 handle, 20px side margins, round avatars and map pins, no shadows (a sheet's top edge is the only lift).
- **Icons:** `scripts/drawIcons.py` draws the PNGs from Pip's shapes: the iOS icon, its dark variant, and Android's adaptive foreground and themed (monochrome) layer on the dusk purple. Change Pip there and in `pip.svg` together.
- **Light and dark follow the system on both platforms** (`userInterfaceStyle: 'automatic'`, and Uniwind follows the system theme); every screen takes its colours from the tokens' classes, never a hex of its own.
