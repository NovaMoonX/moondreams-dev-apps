import type { MoneyRange } from '@apps/waypoint/utils/splitCalculators';
import type { PersonalExpense } from '@apps/waypoint/types';

/** A personal expense's amount as a range; an exact one, or an older document with no pair, has min equal to max. */
export function readPersonalAmount(
  expense: Pick<PersonalExpense, 'amount'> & Partial<Pick<PersonalExpense, 'amountMin' | 'amountMax'>>,
): MoneyRange {
  const { amount, amountMin, amountMax } = expense;
  if (amount === null || amount === undefined) {
    return { min: amountMin ?? 0, max: amountMax ?? amountMin ?? 0 };
  }
  return { min: amount, max: amount };
}

/** Every personal figure (a row, the chip, its sum, the heading, the editor) is written by this one function. */
export function formatPersonalRange({ min, max }: MoneyRange, currency: string): string {
  const formatter = new Intl.NumberFormat(undefined, { style: 'currency', currency });
  // A long range wraps before its en dash, never after it, so a second line reads as the upper end.
  return min === max ? formatter.format(min) : `${formatter.format(min)}\u200B\u2013\u2060${formatter.format(max)}`;
}
