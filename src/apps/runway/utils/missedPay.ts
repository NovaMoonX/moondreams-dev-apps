import type { BillPayment } from '@apps/runway/engine/demands';
import type { Cents, DateOnly } from '@apps/runway/types';

/** How far ahead "until the next pay" reaches when no other pay is coming. */
export const NO_NEXT_PAY_DAYS = 31;

export interface MissedBill {
  id: string;
  dueOn: DateOnly;
  /** What it still lacks; zero when it is already covered. */
  shortCents: Cents;
  isPaid: boolean;
}

/** Each bill payment due from one day up to the next pay, with what it still lacks. */
export function listBillsDue(
  payments: Record<string, BillPayment[]>,
  from: DateOnly,
  until: DateOnly,
): MissedBill[] {
  return Object.entries(payments)
    .flatMap(([id, list]) =>
      list
        .filter(({ dueOn }) => dueOn >= from && dueOn < until)
        .map((payment) => ({
          id,
          dueOn: payment.dueOn,
          shortCents:
            payment.paid !== null
              ? 0
              : Math.max(0, payment.totalCents - payment.heldNowCents),
          isPaid: payment.paid !== null,
        })),
    )
    .sort((a, b) => a.dueOn - b.dueOn);
}
