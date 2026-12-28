// How the top of a tab sits on a wide screen, so your picture is in the same corner on every tab.

/** From this wide, Sharing uses two columns: an unfolded Fold 8 is about 730. */
export const WIDE_FROM = 700;
/** The space beside a tab's content on a wide screen, and inside `Screen`'s readable column. */
const WIDE_SIDE = 32;
const COLUMN_SIDE = 20;

/** How far the top of a tab reaches out of `Screen`'s readable column on each side, to sit where Sharing's does. */
export function topOutset(width: number, columnWidth: number): number {
  return width < WIDE_FROM ? 0 : Math.max(0, (width - columnWidth) / 2 + COLUMN_SIDE - WIDE_SIDE);
}
