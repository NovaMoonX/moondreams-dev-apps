import type { CostPaidSealed, Cents, DateOnly } from '@apps/runway/types';

/** A cost payment's mark as it reads once it belongs to another purchase: that purchase's id, amount and day, the goal's share held to the new amount and Free to Spend taking up the difference, never past it. */
export function getMovedMark(
  paid: Required<Pick<CostPaidSealed, 'fromGoalCents' | 'goalId'>> &
    Omit<CostPaidSealed, 'fromGoalCents' | 'goalId'>,
  to: { purchaseId: string; amountCents: Cents; date: DateOnly },
): CostPaidSealed {
  const fromGoalCents = Math.min(paid.fromGoalCents, to.amountCents);
  return {
    costId: paid.costId,
    dueOn: paid.dueOn,
    amountCents: to.amountCents,
    paidOn: to.date,
    fromFreeCents: Math.min(
      Math.max(0, paid.fromFreeCents + to.amountCents - paid.amountCents),
      to.amountCents - fromGoalCents,
    ),
    mark: paid.mark,
    purchaseId: to.purchaseId,
    fromGoalCents,
    goalId: paid.goalId,
    isPart: paid.isPart ?? false,
  };
}
