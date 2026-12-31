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
// 8. Every up-and-down scroll area fades at the bottom while there's more below, and the fade is gone at the end (owner,
//    Dec 31: Your account's pinned buttons hid that there was more). Screen and Sheet do it for every screen; a scroll
//    area of its own takes useScrollFade, and a new one without it fails here.
// Run by `npm run bars:check` and the Mobile checks workflow. docs/conventions/foldables.md has the rules behind it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buttonsRoom } from '../../../packages/native-ui/src/barRoom.ts';
import { fadeImage, isMoreBelow, moreBelowStore } from '../../../packages/native-ui/src/fadeModel.ts';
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

// 8. The fade shows while there's more, is gone at the end, and is on every scroll area.
const reading = (offset, viewport = 600, content = 1000) => ({ offset, viewport, content });
assert.equal(isMoreBelow(reading(0)), true, 'more below');
assert.equal(isMoreBelow(reading(400)), false, 'the end');
assert.equal(isMoreBelow(reading(397)), false, 'a rounded point is not more');
assert.equal(isMoreBelow(reading(380), 24), false, 'only the empty room at the end is left');
assert.equal(isMoreBelow(reading(370), 24), true, 'the last row is still partly below');
assert.equal(isMoreBelow(reading(0, 600, 580)), false, 'everything fits');
assert.equal(isMoreBelow(reading(0, 0, 580)), false, 'not measured yet');
let told = 0;
const area = moreBelowStore();
area.subscribe(() => (told += 1));
area.read({ viewport: 600 });
area.read({ content: 5_000 });
for (let offset = 0; offset <= 4_400; offset += 10) area.read({ offset });
assert.equal(area.get(), false);
assert.equal(told, 2, 'scrolling from top to end redraws the fade twice, not on every step');
const solid = /^linear-gradient\(to bottom, (#[0-9a-f]{6})00 0%, \1[0-9a-f]{2} \d+%, \1ff 100%\)$/i;
['--color-background', '--color-popover'].forEach((name) => {
  const colors = [...fs.readFileSync(path.join(ROOT, 'global.css'), 'utf8').matchAll(new RegExp(`${name}: ([^;]+);`, 'g'))];
  assert.equal(colors.length, 2, `${name} in light and dark`);
  colors.forEach(([, color]) =>
    assert.match(fadeImage(color) ?? '', solid, `${name} ${color}: from the same color with no strength, never plain transparent, to solid`),
  );
});
let scrolls = 0;
[...walk(path.join(ROOT, 'src')), ...walk(SHARED)].forEach((file) => {
  const source = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  // Each opening tag up to its first child: `=>` inside a prop is not its end, so read to the next line that ends it.
  const areas = [...source.matchAll(/<(?:\w*ScrollView|\w*(?:Flat|Section)List)\b(?!>?\()[\s\S]*?\n?\s*\/?>(?=\s*\n)/g)]
    .map(([tag]) => tag)
    .filter((tag) => !/\bhorizontal\b/.test(tag));
  scrolls += areas.length;
  const missing = areas.filter((tag) => !tag.includes('{...scrollProps}')).length;
  if (missing > 0 || (areas.length > 0 && !/<ScrollFade\b/.test(source)))
    problems.push(
      `${path.relative(path.join(ROOT, '../..'), file)}: a scroll area with no fade. Spread useScrollFade's scrollProps on it and draw <ScrollFade fade={fade} /> after it, so it's clear there's more below.`,
    );
});
assert.ok(scrolls >= 5, `the scroll areas were found (${scrolls})`);

if (problems.length > 0) {
  problems.forEach((line) => console.error(`::error::${line}`));
  process.exit(1);
}
console.log(`System bars OK: the tab bar fits at every text size, ${screens} screens draw through Screen, nothing pinned under the bars, ${lifting} screens that bring a field above the keyboard are connected, both pinned footers line up unfolded, all ${scrolls} scroll areas fade while there's more below.`);
