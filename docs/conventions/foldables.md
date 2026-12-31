# System bars and foldables

Rules for every mobile app (owner, Dec 23, after Waybi's tab bar sat under Android's buttons on her OnePlus 12 and was cut off on a folded Galaxy Fold 8). `mobile-design.md` "Fit" links here; design review and every device check apply them.

## Nothing under the system's bars

- **The app never draws its controls under the status bar, a notch or camera hole, the gesture bar or Android's three buttons.** Android draws apps edge to edge, so the system's bars sit on top of whatever the app puts there. Backgrounds may run under them; text, icons and buttons may not.
- **The shared pieces own the insets.** `Screen`, `StickyFooter` and `Sheet` in `@moondreams/native-ui` add the safe-area padding; a screen never adds its own, and `useSafeAreaInsets` is restricted to them by lint. The one other place is a tab bar, which sizes itself for its contents plus the bottom inset (Waybi: `src/ui/tabBar.ts`), because the tab library's default height fits only its plain icon and label.
- **A bar or footer that adds padding, a bigger icon or a bigger label also sets its height to fit them.** Padding added inside a fixed height pushes the content down toward the edge (the Waybi tab bar's 8 points of top padding did exactly that).
- **Checked with both kinds of navigation.** Every device check runs once with gesture navigation and once with three-button navigation, the taller of the two, and reads the screenshot's bottom edge for anything under the buttons.

## Foldables

The **Galaxy Fold 8 is the baseline foldable**: checked folded (its cover screen: tall and narrow) and unfolded (its inner screen: close to square, as wide as a small tablet).

- **Layouts scale by the window's width, not the device.** Use the width the app is given: compact (under 600dp) is the phone layout; medium (600 to 840dp) and expanded (over 840dp) may place two panes side by side. An unfolded foldable is usually medium: a phone and tablet mix, so a screen can keep its phone layout with wider margins, or show a list beside its detail where that saves a tap.
- **Content keeps a readable width.** Text lines and forms stop at about 600dp wide and centre (or sit in their pane) instead of stretching across an unfolded screen; a map or a picture may fill it. `Screen` and `StickyFooter` in `@moondreams/native-ui` do this for every screen (`READABLE_WIDTH`, 600); a screen that is a map passes `wide` (Waybi's map tab).
- **Bottom controls stay in reach and stay one set.** A tab bar stays at the bottom unfolded (a side rail is a later choice per app); a pinned footer button keeps its phone width, centred, rather than stretching edge to edge. It lines up with the rows above it: `StickyFooter` and `Sheet` share `FOOTER_WIDTH` (`bars:check`).
- **Nothing important sits on the fold.** On an unfolded book-style screen, the middle can be creased or hinged: a two-pane split puts the divider there, and a single centred element (a dialog, the map's own dot when framing) is fine, but no text column runs across it in two half-lines.
- **Folding and unfolding keeps the person's place.** The app is resizable and never locks to portrait on a large screen; a screen, a typed draft, an open sheet and the scroll position survive the change of size, the same as a rotation.
- **Nothing behind the keyboard.** What the person types into, and what they need next, stays readable and tappable with the keyboard up: a search's results, a field's own button, an error under it. `Screen` keeps the focused field above the keyboard; when answers appear below a field, or its button sits under it rather than in the footer, the field goes to the top of the screen (`useBringToTop` in `@moondreams/native-ui`). A screen that calls the hook and draws its own `Screen` passes the hook's `link` to it, since the hook can't reach the Screen from above it (`bars:check` fails otherwise). Checked on the folded Fold 8, the shortest screen, and with large text (#1843: Add a place's address results sat behind the keyboard there).
- **The cover screen is narrow.** Folded, the Fold's cover screen is narrower than most phones, so the narrowest-phone rule in `mobile-design.md` "Fit" applies to it: names truncate with a tap to the full text, rows of chips shrink then show fewer, and a pinned footer leaves the content its room.

- **A screen opened on top of another starts with its title.** Back and the title share one row close under the status bar (Waybi's `PageHeader`), never a tall gap and a Back button on a row of its own (owner, Dec 24: Add a place's old top read as a "horrible layout"). Waybi's `.maestro/screens/page-tops.yaml` photographs each such screen folded and unfolded.

## Checks

- Waybi: `npm run bars:check` (in Mobile checks) holds the tab bar's height to its contents at each text size, every screen to `Screen`, nothing pinned to the bottom edge outside the shared pieces, and the fade on every scroll area.
- Waybi's keyboard check: `.maestro/screens/keyboard-fields.yaml` types into each field with answers or a button under it and, with the keyboard still up, checks they're on screen. It runs on the folded Fold 8 whenever a PR runs screens flows. A new field like that adds its step there.
- On the CI emulator: a Fold 8 folded and unfolded profile and a three-button pass are the ci lane's to add to `mobile-qa.yml`; until then the build lane checks a screen change on an emulator sized to each (`adb shell wm size` and `wm density`) and with three-button navigation (`adb shell cmd overlay enable com.android.internal.systemui.navbar.threebutton`).
