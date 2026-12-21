# Mobile styling: Uniwind

**Decided:** Dec 18, 2026, for [#1531](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1531). The owner's plan asked for Tailwind-style classes like the site, with Uniwind the likely pick, confirmed against NativeWind.

## The choice

The mobile apps and `packages/native-ui` style with Tailwind classes through **Uniwind** (1.14), on Tailwind 4 like the site. Colours are tokens under the site's names (`background`, `foreground`, `primary`, `muted`, `border`, `popover`…; `packages/native-ui/theme.css`), which each app sets for light and dark in its `global.css`, so `bg-primary` means the same on the site and on a phone.

## The trial

Both were set up on Waybi (Expo 58, React Native 0.88, React 19.3) with a component under `packages/native-ui` using `bg-plum px-6 dark:bg-black`, and bundled for Android:

| | Uniwind 1.14.1 | NativeWind 5.0 (rc.2, with react-native-css 4 rc) | NativeWind 4.2 |
|---|---|---|---|
| Tailwind | 4, like the site | 4 | 3 (the site is on 4) |
| Bundles on Expo 58 | Yes, first try | No: Metro stopped with "failed to deserialize; expected an object-like struct named Specifier" | Not tried: Tailwind 3 |
| A class in `packages/native-ui` | Compiled to a style (`bg-plum` → `backgroundColor` from `--color-plum`, `px-6` → `paddingHorizontal`) with one `@source` line | – | – |
| Light and dark | Theme variables per `@variant light` / `@variant dark`, following the system by default | – | – |
| Release state | Stable | Release candidate | Stable |

## What it costs

- Classes work on React Native's own components; a third-party component (a bottom sheet's input) takes them through `withUniwind`, and a prop that takes no class (a navigator's background colour) reads a token with `useCSSVariable`.
- Uniwind writes `uniwind-types.d.ts` in each app when Metro runs; it is committed so the type check in CI has it.
- If NativeWind 5 becomes stable and Uniwind falls behind Expo, the switch is contained: the class names and tokens are Tailwind's and the site's, and only each app's `global.css` and `metro.config.js` name the library.
