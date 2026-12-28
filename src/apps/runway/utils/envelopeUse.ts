import { DAY_MS } from '@apps/runway/engine/dates';
import { unspill } from '@apps/runway/engine/spill';
import type { DateOnly, OpenPurchase } from '@apps/runway/types';

/** A pick this many days old counts half as much as one made today. */
const HALF_LIFE_DAYS = 30;

export type EnvelopeUse = ReadonlyMap<string, number>;

/** How much the person has been picking each envelope or event: one point per purchase they placed there, fading with its age. A rule's placements, refunds and overflow are not picks. */
export function getEnvelopeUse(
  purchases: readonly OpenPurchase[],
  today: DateOnly,
): EnvelopeUse {
  return purchases.reduce<Map<string, number>>((use, purchase) => {
    if (
      purchase.needsHome ||
      purchase.amountCents <= 0 ||
      (purchase.ruleId ?? null) !== null
    ) {
      return use;
    }
    const ageDays = Math.max(0, (today - purchase.date) / DAY_MS);
    const points = 0.5 ** (ageDays / HALF_LIFE_DAYS);
    new Set(unspill(purchase.lines).map((line) => line.envelopeId)).forEach(
      (id) => {
        if (id !== null) use.set(id, (use.get(id) ?? 0) + points);
      },
    );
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
