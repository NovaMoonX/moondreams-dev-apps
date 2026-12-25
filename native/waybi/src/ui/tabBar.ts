// The map tabs' bar height, above Android's buttons or the home indicator. The tab bar library sizes the bar for its
// default 49 points (an item's 5-point padding, a 28-point icon box and a 10-point label), but Waybi's bar adds 8 points
// of top padding and a 12-point label on a 16-point line, so the label was pushed down under Android's buttons (owner,
// Dec 23: OnePlus 12, and the Galaxy Fold 8 folded). This is the height that fits it, at the phone's text size (capped);
// the tabs layout adds the system's own inset on top. Pure: `npm run bars:check` runs it.

export const TAB_BAR = {
  /** The bar's own padding above the items. */
  padTop: 8,
  /** Room below the label, above the system's inset. */
  padBottom: 4,
  /** The library's padding inside each item, top and bottom. */
  itemPad: 5,
  /** The library's icon box (the lavender pill overflows it by a point each side, which is fine). */
  icon: 28,
  /** One line of the 12-point label. */
  labelLine: 16,
} as const;

/** The largest text size the tab labels follow, so a very large setting can't push them out of the bar. */
export const LABEL_MAX_SCALE = 1.3;

/** The bar's height without the system's inset, for the phone's text size. */
export function tabBarContentHeight(fontScale: number): number {
  const scale = Math.min(Math.max(fontScale, 1), LABEL_MAX_SCALE);
  const item = TAB_BAR.itemPad * 2 + TAB_BAR.icon + Math.ceil(TAB_BAR.labelLine * scale);
  return TAB_BAR.padTop + item + TAB_BAR.padBottom;
}

/** What Android reports drawn at the bottom of the screen, in dp (the tracking module's `getBottomBars`). */
export type ReportedBars = { navigationBars: number; tappableElement: number } | null;

/**
 * The room the bar leaves at the bottom: the largest of the app's safe-area inset and what Android reports as drawn
 * there (its navigation bar, and the buttons a person can tap). On a phone that reports correctly they're all the same
 * number, so nothing changes; on one whose safe-area inset comes back short (owner, Dec 24: the labels under the three
 * buttons on her OnePlus 12, which CI's emulator at her size didn't show), the larger reading wins. The gesture area
 * Android keeps for swipes (mandatory system gestures) is left out, since nothing is drawn there and it's taller than the
 * gesture bar, so it would leave a gap on every gesture phone.
 */
export function bottomInset(safeArea: number, bars: ReportedBars): number {
  if (!bars) return safeArea;
  return Math.max(safeArea, bars.navigationBars, bars.tappableElement);
}
