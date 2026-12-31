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
| `Screen` | A full screen. Owns the safe-area padding and the keyboard: the focused field scrolls above the keys, the footer rides on them, nothing is left behind when they close. | `children`, `scroll` (default true), `footer`, `className`, `inTabs` (a tab's screen: the tab bar keeps clear of the home indicator) |
| `StickyFooter` | The bottom bar `Screen` places for `footer`: pinned to the bottom, carried above the keyboard. | `children`, `className` |
| `Sheet` | A bottom sheet sized to its content; lifts above the keyboard while one of its fields is focused, closes on a drag down or a tap outside. Its buttons stay the same ones while the screen behind redraws, so a press is never lost, and new ones take taps only once they're in place. | `isOpen`, `onClose`, `title`, `description`, `children`, `footer`, `scroll`, `className` |
| `FormSheet` | A `Sheet` for a short form: scrolls, and keeps `submit` on the keyboard. | `isOpen`, `onClose`, `title`, `description`, `children`, `submit` |
| `Button` | Dreamer UI's Button. Every size keeps a 44pt target; `full` and `lg` are 52pt, the canvas's main button. Inside a `Form`, `type='submit'` sends the form. | `variant` (primary, secondary, tertiary, outline, link, destructive), `size` (sm, md, lg, full), `rounded` (pill by default), `loading`, `disabled`, `type`, `onPress` |
| `Disclosure` | A quiet row with a chevron that opens what it holds in place, for details only some people want (a debug viewer's rows, a trace). Starts closed every time; 48pt target; read as a button that says whether it is expanded. | `label`, `children`, `hint`, `className` |
| `PictureViewer` | A picture in full view over the screen it's on: what a tap on any small picture opens. Closes with its button, Android's Back or a screen reader's escape. With several, a swipe slides between them and the top says "2 of 3". | `pictures` (`uri` and `label` each, the whole set), `isOpen`, `onClose`, `startIndex` |
| `Input` | One line of text with its label and message; `type` picks the keyboard and autofill, a password gets Show and Hide. | `label`, `required`, `description`, `type`, `variant` (outline, solid, underline, transparent), `rounded`, `errorMessage`, `successMessage`, `displayOnlyMode`, `disabled`, and React Native's TextInput props |
| `Textarea` | Several lines; grows with its text or scrolls inside, with a character count. | as Input, plus `rows`, `autoExpand`, `characterLimit` |
| `Label` | A field's name, with a required marker and a description; Input and Textarea draw it from `label`. | `required`, `description`, `suffix`, `nativeID` |
| `Form` | Fields from `FormFactories` (`input`, `textarea`, `custom`), checked when sent or left; Done on the last field sends it. | `form`, `initialData`, `onDataChange`, `onSubmit`, `submitButton` |
| `useToast()` | `addToast`, `removeToast`, `toasts`, as on the site. Toasts sit under the status bar, where the keyboard and a sheet's footer never cover them, and are read out by the screen reader. | `title`, `description`, `type` (info, success, warning, error), `action`, `duration` |
| `useActionModal()` | `confirm` (resolves true or false) and `alert`, drawn as a sheet; closing it any other way counts as Cancel. | `title`, `message`, `confirmText`, `cancelText`, `destructive` |
| `useIsInSheet()` | True inside a sheet; Input and Textarea use it to switch to the sheet's own input. | |
| `cn()` | Joins class names, dropping empty ones. | |

## Differences from Dreamer UI

- `Sheet` stands in for Dreamer UI's `Modal` (`isOpen`, `onClose`, `title` keep their names): on a phone a panel slides up from the bottom.
- `Screen` and `StickyFooter` have no site counterpart; on the site the browser owns the keyboard and the safe areas.
- `Button` takes `onPress`, React Native's name for `onClick`, and has no `href`: a link is `router.push` in `onPress`. Its default shape is the pill every mobile app uses, and it has no `stripped`, `fitted` or `icon` sizes yet. `tertiary` text and the `outline` border use the ink and line colours (the Waybi canvas), where Dreamer UI uses the primary colour.
- `Input`'s `base` variant is called `solid` here.
- `Form` stacks its fields (no `columns` on a phone), its fields take no `variant`, `rounded` or `autoExpand` yet, Next on a field's keyboard moves to the next one, and it has `input`, `textarea` and `custom` fields so far; select, checkbox and radio arrive with the pickers they need. Its submit button is a label or your own `Button` with `type='submit'`.
- Toasts add a `success` type and have no `onRemove` yet; `duration: 0` keeps one until it is tapped, as on the site; `ToastProvider` and `ActionModalProvider` are inside `NativeUIProvider` rather than set up by the app.
- A field carries its label, "required" and its error in its own accessibility label, read on both platforms, where the site links them with `htmlFor` and `aria-describedby`.
- No `@rn-primitives` package is used yet: none of these pieces has a native primitive there (its Label pulls in Radix for the web), so they are built on React Native's own accessibility props.

## Checking it

`native/waybi` has two development screens: `waybi://dev/components` shows every piece in Waybi's look, and `waybi://dev/keyboard` with a field at the bottom of a `Screen`, one in a `Sheet` and two in a `FormSheet`; `native/waybi/.maestro/keyboard.yaml` types into each and checks it stays visible and that nothing is left behind.
