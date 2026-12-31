// Nothing Waybi draws sits under the system's bars (owner, Dec 23, every app: the tab bar's labels were under Android's
// buttons on a OnePlus 12 and cut off on a folded Galaxy Fold 8). Checks:
// 1. The tab bar's height fits its contents at every text size it follows, and the tabs layout adds the system's bottom
//    inset to both the height and the bottom padding.
// 2. Every screen file draws through `Screen` (or `AskScreen` or `ReportPage`, which use it), which owns the safe-area
//    padding, so no screen places its own content at the edge.
// 3. No app file pins anything to the bottom edge itself (`position: 'absolute'` with `bottom: 0`) outside
//    packages/native-ui, whose StickyFooter and Sheet add the inset.
// 4. Nothing behind the keyboard: a file that calls `useBringToTop` and also draws the `Screen` passes the hook's
//    `link` to that Screen. A hook above its Screen can't read the Screen's context, and with an empty default the
//    field never moves, without any error (#1843: Add a place and Places, six phone check runs).
// 5. Unfolded, a pinned footer's buttons line up with the rows above them: StickyFooter and Sheet both cap their footer
//    at FOOTER_WIDTH (a sheet's was 40 points wider than its rows on the unfolded Fold 8, Dec 28).
// 6. The shared Sheet hands the sheet library one footer function for as long as it's open. A new one on each draw makes
//    its buttons again, and a press halfway through is lost (very likely #1940's "Block Kai", tapped over a map that was redrawing).
// 7. A screen with no footer ends above Android's three buttons, so its text doesn't show faintly behind them while it
//    scrolls (What's sent on a OnePlus 12, Dec 28).
// 8. The shared full view of a picture keeps Close and the picture clear of the system's bars, and Android's Back closes it.
// Run by `npm run bars:check` and the Mobile checks workflow. docs/conventions/foldables.md has the rules behind it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buttonsRoom } from '../../../packages/native-ui/src/barRoom.ts';
import { bottomInset, LABEL_MAX_SCALE, TAB_BAR, tabBarContentHeight } from '../src/ui/tabBar.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'src/app');
const problems = [];

// 1. The bar's height.
const contents = (scale) => TAB_BAR.itemPad * 2 + TAB_BAR.icon + TAB_BAR.labelLine * Math.min(scale, LABEL_MAX_SCALE);
[1, 1.15, 1.3, 2].forEach((scale) => {
  const room = tabBarContentHeight(scale) - TAB_BAR.padTop - TAB_BAR.padBottom;
  if (room < contents(scale)) problems.push(`The tab bar is too short for its labels at text size ${scale}.`);
});
assert.equal(tabBarContentHeight(0.85), tabBarContentHeight(1), 'a smaller text size keeps the bar at its normal height');
const layout = fs.readFileSync(path.join(APP, '(tabs)/_layout.tsx'), 'utf8');
// The bottom room: the largest of the safe-area inset and what Android reports drawn there, never less than the inset,
// and never the gesture area (owner, Dec 24: labels under the buttons on her OnePlus 12).
assert.equal(bottomInset(48, null), 48, 'with no readings the bar keeps the safe-area inset');
assert.equal(bottomInset(48, { navigationBars: 48, tappableElement: 48 }), 48, 'a phone that reports right gets no gap');
assert.equal(bottomInset(24, { navigationBars: 24, tappableElement: 0 }), 24, 'gesture navigation gets no gap');
assert.equal(bottomInset(31, { navigationBars: 48, tappableElement: 48 }), 48, 'a short safe-area inset gives way to the bar');
if (!/bottom\s*=\s*bottomInset\(insets\.bottom,/.test(layout))
  problems.push('(tabs)/_layout.tsx: the bottom room must be bottomInset(insets.bottom, ...).');
if (!/height:\s*barHeight/.test(layout) || !/tabBarContentHeight\(.*\)\s*\+\s*bottom;/.test(layout))
  problems.push('(tabs)/_layout.tsx: the tab bar height must be tabBarContentHeight(...) + bottom.');
if (!/paddingBottom:\s*bottom\s*\+/.test(layout))
  problems.push("(tabs)/_layout.tsx: the tab bar's bottom padding must start from the bottom room.");
if (!/maxFontSizeMultiplier=\{LABEL_MAX_SCALE\}/.test(layout))
  problems.push('(tabs)/_layout.tsx: the tab label must cap its text size at LABEL_MAX_SCALE.');

// 2 and 3. Every screen.
const NOT_SCREENS = new Set(['_layout.tsx', '+native-intent.tsx', 'index.tsx', '+not-found.tsx']);
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : entry.name.endsWith('.tsx') ? [full] : [];
  });
let screens = 0;
walk(APP).forEach((file) => {
  const rel = path.relative(APP, file);
  const source = fs.readFileSync(file, 'utf8');
  if (rel.startsWith(`dev${path.sep}`) || NOT_SCREENS.has(path.basename(file))) return;
  screens += 1;
  if (!/<(Screen|AskScreen|ReportPage)\b/.test(source)) problems.push(`${rel}: draw the screen through Screen, which keeps clear of the system's bars.`);
});
walk(path.join(ROOT, 'src')).forEach((file) => {
  const source = fs.readFileSync(file, 'utf8');
  if (/position:\s*'absolute'[^}]*\bbottom:\s*0\b/.test(source) && !/insets\.bottom/.test(source))
    problems.push(`${path.relative(ROOT, file)}: something is pinned to the bottom edge without the system's inset.`);
});

// 4. A screen that brings a field to the top is really connected to its Screen.
let lifting = 0;
walk(path.join(ROOT, 'src')).forEach((file) => {
  const source = fs.readFileSync(file, 'utf8');
  const hooks = source.match(/=\s*useBringToTop\(\)/g) ?? [];
  if (hooks.length === 0) return;
  lifting += 1;
  const screens = source.match(/<(Screen|AskScreen|ReportPage)\b[^>]*>/g) ?? [];
  if (screens.length > 0 && !screens.some((tag) => /\blink=\{/.test(tag)))
    problems.push(
      `${path.relative(ROOT, file)}: calls useBringToTop and draws its Screen, so pass the hook's link to the Screen (<Screen link={…}>); otherwise the field never moves.`,
    );
});
assert.ok(lifting >= 3, 'useBringToTop is used on Add a place, Places and the phone steps');

// 5. Both pinned footers share one width.
const SHARED = path.join(ROOT, '../../packages/native-ui/src');
[
  ['StickyFooter.tsx', 'readable', '<View style={styles.readable}>{children}</View>'],
  ['SheetButtons.tsx', 'footer', 'style={[styles.footer, isUnseen && styles.unseen]}'],
].forEach(([file, style, use]) => {
  const source = fs.readFileSync(path.join(SHARED, file), 'utf8');
  const capped = new RegExp(`\\b${style}: \\{[^}]*maxWidth: FOOTER_WIDTH\\b`).test(source);
  const used = source.includes(use);
  if (!capped || !used)
    problems.push(`packages/native-ui ${file}: cap the pinned footer at FOOTER_WIDTH, so its buttons line up with the rows above unfolded.`);
});

// 6. A sheet's buttons survive a redraw.
const sheet = fs.readFileSync(path.join(ROOT, '../../packages/native-ui/src/Sheet.tsx'), 'utf8');
const footerDeps = sheet.match(/const renderFooter = useCallback\([\s\S]*?\n {4}\[([^\]]*)\],\n {2}\);/)?.[1];
assert.ok(footerDeps !== undefined && /footerComponent=\{footer \? renderFooter : undefined\}/.test(sheet), "Sheet's footer function was found");
if (/\bfooter\b/.test(footerDeps))
  problems.push("packages/native-ui/src/Sheet.tsx: renderFooter changes with the buttons, so every redraw makes them again and a press is lost. Pass them through the store (SheetButtons.tsx).");

// 7. Nothing shows behind Android's three buttons.
assert.deepEqual([48, 31, 24, 0].map((inset) => buttonsRoom('android', inset)), [48, 31, 0, 0]);
assert.equal(buttonsRoom('ios', 34), 0, "an iPhone's content passes under its line");
const screenSource = fs.readFileSync(path.join(SHARED, 'Screen.tsx'), 'utf8');
if (!/barRoom = footer \|\| inTabs \? 0 : buttonsRoom\(Platform\.OS, insets\.bottom\)/.test(screenSource) || !/paddingBottom: barRoom\b/.test(screenSource))
  problems.push("packages/native-ui/src/Screen.tsx: a screen with no footer must end above Android's three buttons (buttonsRoom).");

// 8. A picture in full view.
const viewer = fs.readFileSync(path.join(SHARED, 'PictureViewer.tsx'), 'utf8');
if (!/paddingTop: insets\.top, paddingBottom: Math\.max\(insets\.bottom, \d+\), paddingLeft: insets\.left, paddingRight: insets\.right/.test(viewer))
  problems.push("packages/native-ui/src/PictureViewer.tsx: the full view must keep Close and the picture inside the system's bars (insets on all four sides).");
if (!/<Modal\b[^>]*onRequestClose=\{onClose\}/.test(viewer))
  problems.push("packages/native-ui/src/PictureViewer.tsx: Android's Back must close the full view (Modal's onRequestClose).");

if (problems.length > 0) {
  problems.forEach((line) => console.error(`::error::${line}`));
  process.exit(1);
}
console.log(`System bars OK: the tab bar fits at every text size, ${screens} screens draw through Screen, nothing pinned under the bars, ${lifting} screens that bring a field above the keyboard are connected, both pinned footers line up unfolded.`);
