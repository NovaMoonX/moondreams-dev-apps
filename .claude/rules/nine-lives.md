---
paths:
  - "src/apps/nine-lives/**"
  - "functions/src/apps/nine-lives/**"
---

# Nine Lives rules

Applies on top of `CLAUDE.md` and `docs/conventions/` to everything under `src/apps/nine-lives/` and `functions/src/apps/nine-lives/`.

- **The redesign has a design reference: read it before working on any issue in the [Rethink 9 Lives milestone](https://github.com/NovaMoonX/moondreams-dev-apps/milestone/1) (#1542 to #1564), even when asked only to work the issue.** `docs/redesigns/nine-lives/walkthrough.html` is the owner's tappable prototype of the redesigned app (screens, copy, layout, flows), and `docs/redesigns/nine-lives/README.md` says how to read it and which journeys and screens each issue builds. Build what it shows unless the issue says otherwise; where they disagree the issue wins, and a PR that changes how a drawn screen looks or works updates the walkthrough too.

- **Nine Lives shares with other apps through `share/manifest.ts` and its adapter (`functions/src/apps/nine-lives/share/adapter.ts`), and only what the manifest lists.** Cats (name, then birth date, breed and food as one line), upcoming vet visits plus completed ones from the past year (at most 50 per household, with the doctor's name), vaccinations and preventives that have a next due date (with when the last dose was given), vet clinics (name, phone, address, doctors and whether it is open 24 hours for emergencies) and, offered off, conditions and symptoms (description clipped to 160 characters, severity, first noticed and quick tags, first noticed in the past six months; the app never writes a symptom's `resolvedAt`, so no resolved state is sent) are the whole of it; each household the person is a member of is read with only those fields selected, so an expense or vet cost, a weight, a litter log, an uploaded record, a note, a clinic's email or a microchip, tag or insurance detail never leaves, and a new private field stays out of the adapter. A birth date is date-only (UTC midnight) and is written with UTC fields; a dose's given day is date-only from the form but an instant from a tap's "log dose", in a zone the household doesn't store, so an instant reads as "around" its UTC day. It opens `/nine-lives`, which takes no parameter. `npm run connections:vendor` writes the server copy of the manifest.

<<<<<<< HEAD
- **A cat is drawn by `CatPicture` alone** (`src/apps/nine-lives/components/CatPicture.tsx`): their photo, or their initials, with their name beside it. Pass the photo wherever the cat has one, and make a list to pick cats from with `getCatOptions` (`utils/catOptions.ts`), which carries it. The "needs attention" rows use the shared `AvatarStack`, since a row can be about several cats. People are `UserAvatar`.
=======
- **A cat is drawn by `CatPicture` alone** (`src/apps/nine-lives/components/CatPicture.tsx`): their photo, or their initials, with their name beside it. Pass the photo wherever the cat has one. The "needs attention" rows use the shared `AvatarStack`, since a row can be about several cats. People are `UserAvatar`.
>>>>>>> origin/main
