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
