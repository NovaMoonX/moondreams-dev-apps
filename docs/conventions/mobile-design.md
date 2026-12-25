# Mobile design (native apps)

Part of the repo conventions (see `CLAUDE.md` "Read before you touch"). These files are the source of truth; nothing else keeps a copy.

How a mobile app's screens look and sit, for every app under `native/`. It sits on top of `design-ux.md` and `product.md`, which hold for mobile too (copy, states, undo, one primary action); this file adds what a phone app on two platforms needs. Ported from the owner's Angelia React Native repo (`apps/mobile/docs/design-ux.md`), with Angelia's misses kept as examples. Each rule is a bold title and a line or two, so a reviewer lists the titles (`grep -n '^- \*\*' docs/conventions/mobile-design.md`) and reads the ones that apply.

## Built from the shared set

- **Screens are built from the shared mobile components first.** `packages/native-ui` ([#1531](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1531), [#1532](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1532)) holds the pieces every app uses (Screen, Sheet, StickyFooter, Button, Input, Label, Form, toast, confirm sheet), with Dreamer UI's names and props where they fit, so a person who knows one app knows the next. A piece an app needs that the set lacks is added to the set when a second app could use it, not drawn inside the app.
- **A screen never sets its own keyboard or safe-area padding.** `Screen`, `Sheet` and `StickyFooter` own the top and bottom insets and how content moves above the keyboard, so a screen adds no `KeyboardAvoidingView`, raw `Keyboard` listener, keyboard height state or `useSafeAreaInsets()` padding of its own. Angelia hand-wrote keyboard handling in 14 files and each one drifted (a sheet on Android hid its input under the keyboard).
- **An outside product or a sign-in way is shown by its mark, on a phone too** (`app-look.md` "An outside product is shown by its own mark"; owner, Waybi Your account, Dec 21). Google and Apple use their own logos (Waybi's `src/auth/ProviderButtons.tsx`), a phone number, an email or any other UI idea a `lucide-react-native` icon, never a hand-drawn one; a row takes it as its `mark`, a `Button` as its `icon`. The shared lint rules (`native/eslint.native.cjs`) refuse a sign-in row or button named without one.
- **Colours, type and spacing come from the set's tokens**, in light and dark, never a hard-coded colour in a screen: Tailwind classes on the token names of `packages/native-ui/theme.css`, which each app sets in its `global.css` (`.claude/rules/native.md` "Styling is Tailwind classes through Uniwind").

## Alignment

Misalignment is what people notice first, so it is measured, never eyeballed. "Lines up" means within 1pt; 2pt or more is a finding.

- **Every edge sits on a guide line.** Text in a list starts on one left edge, trailing controls (counts, chevrons, switches, ⋯) end on one right edge, and a row's detail line starts under its title, not under its icon. A glyph has built-in padding, so measure its ink, not its box.
- **Text side by side shares a baseline.** Two `Text`s in one row sit on the same baseline as the first line of the wrapping one: one shared `lineHeight` and no per-`Text` `paddingTop`, or `alignItems: 'baseline'`.
- **Numbers in a column line up on the right with tabular figures** (`fontVariant: ['tabular-nums']`), in a column sized for the widest value.
- **Centre what the eye sees, not the box.** Emoji and icons don't fill their boxes, so a row of mixed items is centred on its ink and a glyph in a round button on its visible mass.
- **A connector reaches what it connects.** A line, rail or stub ends on the dot, avatar or card it points to, its length derived from the same layout constants as the rows it joins.
- **A centred column centres every child**, including children with their own `alignSelf`.
- **Equal things get equal gaps**, and a card's inner padding is the same on both sides.
- **Optical nudges are per platform.** Apple and Noto (Android) draw the same emoji with different side bearings, so a nudge is measured on each and set with `Platform.select`.

## Fit

- **Narrowest phone first, longest real content.** Every changed screen is checked at 375pt (iPhone SE) and on a mid-size Android phone with the longest names and texts the seed has. Nothing clips, overlaps or scrolls sideways; a name that truncates is one tap from its full text, and a tag beside a name lets the name shrink (`flexShrink: 1`, `numberOfLines={1}`).
- **Screens are checked at 16:9 as well as tall phones.** A 1080×1920 phone (`adb shell wm size 1080x1920`, `wm density 480`) is about 640dp tall, a fifth shorter than the tall phones the boards are drawn on, so a screen with a pinned footer shrinks its drawing or scrolls before any words slip under the buttons; a "visible" check doesn't see words covered by the footer, so the screenshot is read for it (owner, Waybi welcome: the line under the title sat under **Get started**).
- **Large text doesn't break the layout.** At the largest Dynamic Type and Android font scale, text wraps and rows grow instead of clipping, and tap targets stay reachable. A sheet's only action is pinned in its footer while the body scrolls.
- **A row of choices fits its container.** Chips, tabs and pickers are sized to the measured width: shrink to a floor, then show fewer rather than scroll with the last item half hidden.
- **A row of fixed boxes (a code's characters, digits) shrinks with the width it's given.** Each box is `flex-1` with a max width and an aspect ratio, never a fixed width, and is checked at 360dp and 375pt: six 46px boxes, a dash and their gaps clipped there (Waybi's invite code).
- **A scrolling list in a sheet shows that it scrolls**: its height is not a whole number of rows, so a part row peeks out.
- **Emoji text gets an explicit `lineHeight`**, or iOS clips the taller glyph at large text.
- **Nothing sits under the system's bars, and foldables are checked folded and unfolded** (`foldables.md`): a bar or footer that adds padding or bigger contents sets its height to fit them, and every check runs with gesture and three-button navigation and on a Galaxy Fold 8 folded and unfolded.
- **A map fills its space and keeps its controls clear of the system's.** The person's own location, the zoom and the attribution stay visible above sheets and the home bar, and nothing the app draws sits under the status bar or the notch.

## Links people share

- **A link the app shares is a real https link on the site, never the app's own scheme** (owner, Dec 22, every phone app: "so that sharing these out in the messages shows up actual links. Users can click it"). Messages and chat apps only make `https://` tappable, so an invite, a shared item or anything sent to another person is `https://apps.moondreams.dev/<app>/...`, built in one helper in `packages/shared` that the app and the site both use (Waybi's `packages/shared/src/waybi/invite.ts`). The link carries an id or code and nothing private: a message can be forwarded.
- **The link opens the app when it's installed.** Android gets an intent filter with `autoVerify` for the path; iOS gets the `applinks:` associated domain. Firebase Hosting serves both verification files itself from the apps registered in the Firebase project: `/.well-known/assetlinks.json` needs the Play app signing key's SHA-256 added to the Android app there (Play Console, **Test and release**, **Setup**, **App signing**), and the iPhone file claims every path on the site, so the Cloudflare worker answers `/.well-known/apple-app-site-association` with only the app's own paths (#1755). Until both are served and the app build that claims the links is out, a tap opens the page below, so the page has to work on its own.
- **Without the app, the link opens a page on the site** that says what the link is, shows any code to type in by hand, offers **Open in &lt;app&gt;** (an Android intent link that comes back to the page if the app is missing, the app's scheme on iPhone, with a line saying it only works once the app is installed, since Safari can't fall back) and says how to get the app (store badges, or how to join the beta). It is a public page: it shows nothing the link's owner didn't choose to send, and it's left out of search (`useNoIndex`, the worker's unlisted headers).
- **The link previews with the app's brand.** The app gets an entry in `cloudflare-worker.js`'s `APP_REGISTRY` with its banner (`public/banners/by-app/banner-<id>.png`, at the address `make:banner` prints, `brand.md`) and a `pages` entry for the shared path, whose title and description name what was shared but never private details, since a preview shows to anyone the message reaches.
- **The fallback page breathes like a landing page.** It is the first thing someone sees of the app, often on a phone, so its parts sit well apart (about 40 px between groups, 12 to 16 px inside one), body text has relaxed line height, the main button is at least 56 px tall, and secondary content sits below a divider. The design review measures these on the 500 px screenshot, since a page with all its parts can still read as cramped.

## Phone states

What a web screen never has, every mobile plan and review covers.

- **Every permission has its moment and its refusal.** The app asks for location, notifications, contacts or the camera at the point where the person is about to use it, with a sentence of its own before the system prompt, never on first launch. Each permission has a designed screen for "denied" and "only while using" (and "approximate" on both platforms) that says what still works and opens the system settings. **Each permission is required or encouraged, and the plan says which.** A required one is what the app's core can't work without (Waybi's location all the time and precise location): without it the app stays on its ask screen, which says why and opens settings, and does nothing that needs it. An encouraged one makes the experience fuller (notifications, motion): the app works without it and gives one warm line on what it adds and a way to settings, never a block or a repeated nag. What is granted is re-read every time the app comes to the front, not only at the ask, so a setting turned down later (or reset by Android for an unused app) brings back the ask screen or the line; when other people see the result (a shared location), they are told the reason, not only that it went stale (owner, Waybi: "we should block based on what's necessary… encourage users to set what leads to a full experience").
- **A phone-wide switch is a refusal too.** The phone's own Location switch (Android's **Use location**) turns location off while the app's permission still reads as granted, so the read checks both, the people watching get the same reason as for a refused permission, and the screen opens the phone's location page rather than the app's settings (Waybi's `isPhoneLocationOn`; iOS reports its Location Services switch as a refusal by itself). Maestro can't flip the switch, so it is a device check: `adb shell cmd location set-location-enabled false` before the flow (`.maestro/device/`).
- **Background and killed are states.** A plan says what the app does when it is in the background, killed, or the phone restarts (a location update, a timer, a pending upload), and what the person sees when they come back.
- **Notifications are designed like screens.** Each push has its words, its grouping, what a tap opens (the exact screen, not the home screen) and what it says when the thing it points to is gone.
- **Offline and slow are designed.** A cached screen says how old its data is; an action taken offline either queues with a visible pending mark or is refused with a reason.
- **iOS and Android each get their own shot.** Back gestures, the hardware back button on Android, sheets, pickers, fonts, shadows and ripple differ, so both platforms are checked (Android in a cloud session, iOS on the owner's Mac; `mobile-release.md` "Who checks which platform").
- **A Back handler on a tab registers only while that tab is focused** (`useFocusEffect`), since tabs stay mounted: one added in a plain effect keeps catching Back on every other tab (Waybi's map folded its hidden list while Places was in front). A Maestro flow presses Back on a second tab with the first one's sheet open.
- **A sheet's resting snap is read from its animated index, never from `onChange` alone.** `@gorhom/bottom-sheet` skips `onChange` when an animation doesn't finish, so one drag from folded to the top left Waybi's map thinking the list was folded and Back closed the app; a Back handler or anything else keyed to the snap follows `animatedIndex` once it settles, with `onAnimate` and `onChange` beside it. A Maestro flow drags across a middle snap in one go before it presses Back.
- **A map loads its style once; light and dark repaint it.** On Android MapLibre draws a `ViewAnnotation` into the style as a picture, and a new `mapStyle` replaces the style and drops every pin, so the theme's colours go to `<Layer>` children with the style's own layer ids (painted in place), never into a new style object, and pins are keyed on the colour scheme so their pictures take the new colours. A pin's view sits off screen on Android, so no selector sees it: a Maestro flow switches the theme with pins on the map and asserts the development build's style-load count stays at one.

## Both themes

- **Light and dark follow the system**, and text keeps 4.5:1 contrast on its own background in both, including a small tag on a filled button.
- **Tinted surfaces keep text neutral.** A notice or badge on a light tint uses the theme's text colours and carries its accent in one small element (an icon, a left rule).

## Weight and calm

- **One primary per screen or sheet**; destructive actions are red and confirmed with the shared confirm sheet.
- **Tap targets are at least 44pt (iOS) and 48dp (Android)**, even when the drawn mark is smaller (`hitSlop` or padding), and neighbouring targets don't overlap.
- **Every state is designed:** loading (the shape of the content), empty (with the next step), error (what happened and what to do), pressed and disabled.
- **Long-press is a shortcut, never the only way to an action.**
- **A second action on a row sits beside the row's own press, never inside it.** A pressable row is one element to TalkBack and VoiceOver, so a button nested in it can't be reached; the row becomes a plain `View` holding the row's `Pressable` and the action's own, 48dp wide (Waybi's **Open in maps** on a person's row).

## How to measure

- Screenshots and flows: `scripts/native/qa-run.sh` and Maestro ([#1526](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1526), [#1533](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1533)). iOS simulator screenshots are 3 px per point; Android's are pixels (`adb shell wm density` ÷ 160 = px per dp).
- Element bounds: `maestro hierarchy`. Android reports every view; iOS merges a pressable row into one element, so measure inside it from pixels.
