import type { MoneyRange } from '@apps/waypoint/utils/splitCalculators';

/** Every figure on the close-out card and screen: whole dollars read without cents ("$1,400"), a range wraps before its en dash. */
export function formatCloseOutRange(
  { min, max }: MoneyRange,
  currency: string,
): string {
  const format = (value: number) =>
    new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    }).format(value);
  return min === max ? format(min) : `${format(min)}\u200B\u2013\u2060${format(max)}`;
}
