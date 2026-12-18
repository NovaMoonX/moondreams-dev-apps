# @moondreams/native-ui

The React Native components every mobile app under `native/` uses, shaped like Dreamer UI so a name or prop known from the site means the same here. It lives in this repo for now and can move to its own later. Rules: `.claude/rules/native.md`; design: `docs/conventions/mobile-design.md`.

The hard parts come from established libraries, listed as **peer dependencies** (each app installs them once, so there is one copy of each): `react-native-keyboard-controller`, `react-native-safe-area-context`, `@gorhom/bottom-sheet`, Reanimated, gesture handler, and Uniwind for Tailwind classes (`docs/decisions/2026-12-18-mobile-styling-uniwind.md`).

## Setting up an app

1. Install the peers in the app with `npx expo install` (Waybi's `package.json` has the versions).
2. A `global.css` that sets every token in `theme.css` for light and dark (or imports `theme.css` for the site's look), with `@source '../../packages/native-ui/src'` so the classes used here are compiled.
3. Waybi's `metro.config.js` and `tsconfig.json` (the aliases, the one-copy resolver and the per-library type paths).
4. `NativeUIProvider` around the app in the root layout.

## The pieces

| Piece | What it does | Props |
|---|---|---|
| `NativeUIProvider` | Gestures, safe areas, keyboard tracking and the host sheets open in. Once, at the root. | `children` |
| `Screen` | A full screen. Owns the safe-area padding and the keyboard: the focused field scrolls above the keys, the footer rides on them, nothing is left behind when they close. | `children`, `scroll` (default true), `footer`, `className` |
| `StickyFooter` | The bottom bar `Screen` places for `footer`: pinned to the bottom, carried above the keyboard. | `children`, `className` |
| `Sheet` | A bottom sheet sized to its content; lifts above the keyboard while one of its fields is focused, closes on a drag down or a tap outside. | `isOpen`, `onClose`, `title`, `description`, `children`, `footer`, `scroll`, `className` |
| `FormSheet` | A `Sheet` for a short form: scrolls, and keeps `submit` on the keyboard. | `isOpen`, `onClose`, `title`, `description`, `children`, `submit` |
| `useIsInSheet()` | True inside a sheet; a text field uses it to switch to the sheet's own input. | |
| `cn()` | Joins class names, dropping empty ones. | |

## Differences from Dreamer UI

- `Sheet` stands in for Dreamer UI's `Modal` (`isOpen`, `onClose`, `title` keep their names): on a phone a panel slides up from the bottom.
- `Screen` and `StickyFooter` have no site counterpart; on the site the browser owns the keyboard and the safe areas.
- Buttons, fields, toasts and the confirm sheet arrive in [#1532](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1532).

## Checking it

`native/waybi` has a development screen, `waybi://dev/keyboard`, with a field at the bottom of a `Screen`, one in a `Sheet` and two in a `FormSheet`; `native/waybi/.maestro/keyboard.yaml` types into each and checks it stays visible and that nothing is left behind.
