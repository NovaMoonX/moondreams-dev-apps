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
