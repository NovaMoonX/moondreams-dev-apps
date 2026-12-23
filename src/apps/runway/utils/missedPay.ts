import type { BillCover } from '@apps/runway/engine/billCover';
import type { BillPayment } from '@apps/runway/engine/demands';
import { addUtcDays } from '@apps/runway/engine/dates';
import { getPaymentShortCents } from '@apps/runway/utils/billFill';
import type { Cents, DateOnly } from '@apps/runway/types';

/** How far ahead "until the next pay" reaches when no other pay is coming. */
const NO_NEXT_PAY_DAYS = 31;

export interface MissedBill {
  id: string;
  dueOn: DateOnly;
  /** What it still lacks; zero when it is already covered. */
  shortCents: Cents;
  coveredBy: 'paid' | 'free' | 'setAside';
}

/** The bills a pay that isn't coming leaves until the next one, with what each still lacks. `payments` and `cover` are the plan without that pay, so a bill Free to Spend already holds money for never asks twice. */
export function getMissedPay(
  missed: { dayKey: string; on: DateOnly },
  comingDays: readonly { dayKey: string; on: DateOnly }[],
  payments: Record<string, BillPayment[]>,
  cover: Pick<BillCover, 'payments'> | null,
  today: DateOnly,
  freeToSpendCents: Cents | null,
) {
  const next = comingDays.find(
    (coming) => coming.on > missed.on && coming.dayKey !== missed.dayKey,
  );
  const nextOn = next?.on ?? null;
  const until = nextOn ?? addUtcDays(missed.on, NO_NEXT_PAY_DAYS);
  const toMissedBill = (id: string, payment: BillPayment): MissedBill => {
    const { dueOn, paid, totalCents, heldNowCents, parts } = payment;
    if (paid !== null) return { id, dueOn, shortCents: 0, coveredBy: 'paid' };
    if (dueOn < today) {
      const shortCents = getPaymentShortCents(id, payment, {
        today,
        billCover: cover,
        lookahead: null,
        payments,
        freeToSpendCents,
      });
      return {
        id,
        dueOn,
        shortCents,
        coveredBy:
          shortCents === 0 && heldNowCents < totalCents ? 'free' : 'setAside',
      };
    }
    const gapCents = Math.max(
      0,
      parts.reduce(
        (left, { cents }) => left - cents,
        totalCents - heldNowCents,
      ),
    );
    const coveredCents =
      cover?.payments.find(
        (entry) => entry.billId === id && entry.dueOn === dueOn,
      )?.coveredCents ?? 0;
    return {
      id,
      dueOn,
      shortCents: Math.max(0, gapCents - coveredCents),
      coveredBy: coveredCents > 0 ? 'free' : 'setAside',
    };
  };
  const bills = Object.entries(payments)
    .flatMap(([id, list]) =>
      list
        .filter(
          ({ dueOn, paid }) =>
            dueOn >= missed.on &&
            dueOn < until &&
            (paid !== null || dueOn >= today || freeToSpendCents !== null),
        )
        .map((payment) => toMissedBill(id, payment)),
    )
    .sort((a, b) => a.dueOn - b.dueOn);
  return { nextOn, until, bills };
}
