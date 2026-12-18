---
paths:
  - 'native/waybi/**'
---

# Waybi rules

Applies on top of `CLAUDE.md`, `docs/conventions/` and `.claude/rules/native.md` to everything under `native/waybi/`. This file is the one copy of these rules.

Waybi is the location sharing app (working name; the display name can change). Its product doc is the owner's location app doc (v0.4); its plan is the owner's [Native apps plan](https://claude.ai/artifact/Ai1kDjLj7TVXcXgyTf2TWC).

- **Its ids are permanent.** App id `waybi` (this folder), iOS bundle id and Android package `dev.moondreams.waybi`. Never change them in `app.config.js`; the App Store and Play records are tied to them. The display name (`name`) can change.
- **Live locations are private by default.** Every Realtime Database or Firestore path that holds a location adds its own rule and its rows to the rules matrix in the same PR (`firestore-rules.md` "The Realtime Database is private by default"); nothing is readable by a person the owner of the location hasn't chosen.
- **It talks to the moondreams-dev-apps Firebase project**, and to the root's emulators locally (`npm run start:emulators` with the suite from the repo root's `firebase.json` ports).
- **Tracking rules live in the shared core**, `modules/waybi-tracking/core/` (Kotlin Multiplatform, `docs/decisions/2026-12-18-waybi-tracking-core.md`). The Android and iOS adapters carry out its commands and never decide when to track themselves. A change to the rules comes with a fixture in `core/fixtures/` that shows it, and `gradle jvmTest` passes.

## The look

The design board is the owner's [Waybi look and feel](https://claude.ai/artifact/Cbgxij72nzMy6iFwW8od38) canvas.

- **Metaphor: a calm night owl keeping an eye out for your people.** The mascot and logo is Pip, a round brown owl with amber eyes (`assets/pip.svg`); the owner picked it over a pin-shaped owl and one in a moon. Night-watch mood, flat shapes, never a bat, mask or cape.
- **Palette roles** (`src/theme/colors.ts`, light and dark): dusky plum `#463A5E` for buttons and titles (light) with lavender `#C8BCE0` in dark; cool grays and lots of white; lavender mist `#ECE8F3` for chips and the selected state. Pip always sits on the flat dusk purple `#B4A8CC` (the owner's pick over a deeper plum, which was too dark behind the owl); Pip's browns, cream and amber are used for the owl only, so the owl is the one warm thing on a screen. Kept apart from 9 Lives' violet (`#4B2A86`).
- **How fresh a spot is** has its own colours: live green, recent plum, a hollow gray ring for last known, a dashed amber ring for getting old (never drawn as live), gray for paused or taking a break.
- **Type:** Fredoka (600) for titles and the wordmark `waybi` in lower case; Nunito for everything else. The fonts arrive with the shared mobile set; until then screens use the system font.
- **Shapes:** pill buttons and chips, 20px cards, round avatars and map pins, no shadows (a sheet's top edge is the only lift).
- **Icons:** `scripts/drawIcons.py` draws the PNGs from Pip's shapes: the iOS icon, its dark variant, and Android's adaptive foreground and themed (monochrome) layer on the dusk purple. Change Pip there and in `pip.svg` together.
- **Light and dark follow the system on both platforms** (`userInterfaceStyle: 'automatic'`); every screen takes its colours from `useWaybiColors`, never a hex of its own.
