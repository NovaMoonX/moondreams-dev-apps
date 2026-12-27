# How Back is kept closing the top layer in every app

## The question

The phone's back gesture left the page, or skipped a step, in most apps: a Runway audit and a sweep of every app found close to a hundred places. The fixes are small, but the same four mistakes come back with each new screen and each new app, so the question is how to stop them coming back without a person testing every sheet by hand.

## What we considered

- **Browser checks of every screen.** The truest test, since Back is history plus timing. Rejected as the only guard: the apps have hundreds of sheets behind sign-ins and seeded data, a run would take hours, and a new screen is only covered once someone writes its journey.
- **One shared sheet that owns history, with Dreamer UI's dialogs banned.** Would make the first mistake impossible. Rejected for now: the apps use `Modal`, `Drawer` and `Panel` directly in about two hundred places with their own layouts, and moving all of them is a larger change than the bug.
- **A source scan, plus browser checks of the shared hooks (chosen).** The first three mistakes have a shape in the code, so a scan of every file under `src` can refuse them for new apps too. The fourth (an address write that pushes, or a replace that wipes the layer marks) has no reliable shape, so it is held by the browser harness driving the real hooks.

## What we chose

- `check:back-layers` (`scripts/checks/backLayers.ts`) reads every `.tsx` under `src` and fails CI on: a Dreamer UI `Modal`, `Drawer`, `Panel` or `ActionModal` (aliases and the local `Drawer` included) with no `id` from `useSheetHistory`, or a hand-made `role="dialog"` in a file with no layer hook; a close followed in the same tap by an address push (`navigate`, `setSearchParams`, `pushState`, or a parent's `onOpen…`/`onView…` door) outside `afterBackLayersClose`; and a sheet that swaps its view by state with no back step in it or in the app's own parts it draws.
- Its allow-list is keyed by file, rule and call, with a reason, and an entry that no longer matches fails the check, so a fixed site cannot stay excused.
- `check:back-history` drives `useBackHistory`, the site's confirm provider, the discard guard and `FormScreen` in Chromium, at normal speed and with the CPU slowed six times.
- Lint refuses Dreamer UI's own `ActionModalProvider`, `Popover` and `DropdownMenu`; the site's provider gives each confirm a back layer, and the site's `Popover` and `DropdownMenu` give each open menu one. A menu pick runs inside the tap (Safari only opens a file picker or writes the clipboard from a real tap, so a pick deferred past a Back step would fail there), and an address it pushes is cleared of the menu's mark, since a push that copies the closing layer's state is the same trap as rule 2.
- The question forms (`QuestionFlow`) step back one question per press while they are being filled in, and a question reopened mid-flow is one more step back to where the person was.
- Three choices the owner made after the first fix (Dec 18): a door from a sheet returns to that sheet on Back ("take them back to literally where they just came from"), so `useBackHistory` gained `markReturn`/`useReturnedSheet` and `stepBackFromLayer`; a way out that could lose work or be risky always asks first ("we always stop them to confirm"), so every form with typed or picked work in every app goes through `useDiscardGuard`; and Pinch's cook screen stays its own mode, so Back from it does not reopen the recipe drawer.

## Why

- Run against `main` before the fixes, the scan finds 80 dialogs with no layer, 11 close-then-push sites and 1 swapped view; on this branch it finds none but the five allowed, each with its reason. So it catches what broke, not a guess at it.
- A browser case settled what the third mistake really is: swapping one sheet for another by state in one tap works (the dead entry under the new sheet is stepped over on the next Back), while closing a sheet and pushing an address in the same tap makes Back skip the page. The scan's first version flagged every close-then-open and would have sent people to wrap harmless swaps.
- Dreamer UI's popover is drawn in place with `role="dialog"`, its id on the box that holds the trigger, and in held-open use it leaves the trigger's toggle to its caller. So `useBackHistory` finds a popover's dialog under its id as well as around it, and the wrapper toggles the trigger itself.
- Dreamer UI's dialog unlocks page scrolling as it unmounts, even with another dialog still open under it, and a router replace overwrites `history.state`. Both are outside facts about the libraries, held by the harness and by `keepScrollLocked` in `useBackHistory`.

## How it is held

- `docs/conventions/design-ux.md` "Back closes the top layer".
- `npm run check:back-layers` (in the Firestore-indexes workflow, with the other source checks) and `npm run check:back-history` (the browser-checks workflow, run when the shared history files or a caller of them changes).
- `eslint.config.js` `no-restricted-imports` for `ActionModalProvider`, `Popover` and `DropdownMenu`.

## When to revisit

- When most sheets go through the shared `FormSheet`, `DetailSheet` and `Drawer`: a ban on Dreamer UI's dialogs outside them would replace rule 1.
- When a new way to write the address appears (a router other than React Router and nuqs), rule 2's list of pushes needs it.
- If Dreamer UI fixes its scroll unlock or exposes a history hook, `keepScrollLocked` and parts of `useBackHistory` can go.
