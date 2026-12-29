import { DAY_MS } from '@apps/runway/engine/dates';
import { unspill } from '@apps/runway/engine/spill';
import type { DateOnly, OpenPurchase } from '@apps/runway/types';

/** A pick this many days old counts half as much as one made today. */
const HALF_LIFE_DAYS = 30;

/** One purchase the person placed: its day and the envelopes or events they chose. */
export interface EnvelopePick {
  date: DateOnly;
  ids: string[];
}

export type EnvelopeUse = ReadonlyMap<string, number>;

/** The purchases the person placed themselves. A rule's placements, refunds and overflow are not picks. */
export const listPicks = (purchases: readonly OpenPurchase[]): EnvelopePick[] =>
  purchases.flatMap((purchase) => {
    if (
      purchase.needsHome ||
      purchase.amountCents <= 0 ||
      (purchase.ruleId ?? null) !== null
    ) {
      return [];
    }
    const ids = [
      ...new Set(
        unspill(purchase.lines).flatMap((line) =>
          line.envelopeId === null ? [] : [line.envelopeId],
        ),
      ),
    ];
    return ids.length === 0 ? [] : [{ date: purchase.date, ids }];
  });

/** How much each envelope or event has been picked: one point per pick, fading with its age. */
export function getEnvelopeUse(
  picks: readonly EnvelopePick[],
  today: DateOnly,
): EnvelopeUse {
  return picks.reduce<Map<string, number>>((use, pick) => {
    const ageDays = Math.max(0, (today - pick.date) / DAY_MS);
    const points = 0.5 ** (ageDays / HALF_LIFE_DAYS);
    pick.ids.forEach((id) => use.set(id, (use.get(id) ?? 0) + points));
    return use;
  }, new Map());
}

/** The same entries with the most picked first; ones never picked keep their order after them. */
export function sortByUse<T>(
  entries: readonly T[],
  idOf: (entry: T) => string,
  use: EnvelopeUse,
): T[] {
  return [...entries].sort(
    (a, b) => (use.get(idOf(b)) ?? 0) - (use.get(idOf(a)) ?? 0),
  );
}
