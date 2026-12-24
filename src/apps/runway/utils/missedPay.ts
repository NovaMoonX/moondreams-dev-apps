import type { BillCover } from '@apps/runway/engine/billCover';
import type { BillPayment } from '@apps/runway/engine/demands';
import { addUtcDays } from '@apps/runway/engine/dates';
import {
  getPaymentShortCents,
  getPaymentStanding,
  isFundable,
  type BillFillFacts,
} from '@apps/runway/utils/billFill';
import type { DepositMatches } from '@apps/runway/engine/matching';
import type { Cents, DateOnly } from '@apps/runway/types';

/** The pay days a person may link a waiting deposit to; a clear pick counts too, since the server's pass leaves old ones. */
export const getOfferedDayKeys = (
  { clear, offers }: DepositMatches,
  depositId: string,
): string[] => {
  const picked = clear.get(depositId);
  return picked === undefined ? (offers.get(depositId) ?? []) : [picked];
};

/** How far ahead "until the next pay" reaches when no other pay is coming. */
const NO_NEXT_PAY_DAYS = 31;

export interface MissedBill {
  id: string;
  dueOn: DateOnly;
  /** What it still lacks; zero when it is already covered. */
  shortCents: Cents;
  isReachable: boolean;
  coveredBy: 'paid' | 'free' | 'setAside';
  heldCents: Cents;
  coveredCents: Cents;
}

/** The bills a pay that isn't coming leaves until the next one, with what each still lacks. `payments` and `cover` are the plan without that pay, so a bill Free to Spend already holds money for never asks twice. */
export function getMissedPay(
  missed: { dayKey: string; on: DateOnly },
  comingDays: readonly { dayKey: string; on: DateOnly }[],
  payments: Record<string, BillPayment[]>,
  cover: Pick<BillCover, 'payments'> | null,
  today: DateOnly,
  freeToSpendCents: Cents | null,
  held: Pick<BillFillFacts, 'isReady' | 'sinceByBill'>,
) {
  const next = comingDays.find(
    (coming) => coming.on > missed.on && coming.dayKey !== missed.dayKey,
  );
  const nextOn = next?.on ?? null;
  const until = nextOn ?? addUtcDays(missed.on, NO_NEXT_PAY_DAYS);
  const toMissedBill = (id: string, payment: BillPayment): MissedBill => {
    const { dueOn, paid, totalCents, parts } = payment;
    if (paid !== null)
      return {
        id,
        dueOn,
        shortCents: 0,
        isReachable: false,
        coveredBy: 'paid',
        heldCents: 0,
        coveredCents: 0,
      };
    const isReachable = isFundable(payment, payments[id], today);
    const facts: BillFillFacts = {
      isReady: held.isReady,
      today,
      billCover: cover,
      lookahead: null,
      payments,
      freeToSpendCents,
      sinceByBill: held.sinceByBill,
    };
    const standing = getPaymentStanding(id, payment, facts);
    const heldCents = standing.payment.fundedCents;
    if (dueOn < today) {
      const shortCents = getPaymentShortCents(id, payment, facts);
      const coveredCents = standing.cover?.coveredCents ?? 0;
      return {
        id,
        dueOn,
        shortCents,
        isReachable,
        coveredBy:
          coveredCents > 0 || (shortCents === 0 && heldCents < totalCents)
            ? 'free'
            : 'setAside',
        heldCents,
        coveredCents,
      };
    }
    const gapCents = Math.max(
      0,
      parts.reduce((left, { cents }) => left - cents, totalCents - heldCents),
    );
    const coveredCents = standing.cover?.coveredCents ?? 0;
    return {
      id,
      dueOn,
      shortCents: Math.max(0, gapCents - coveredCents),
      isReachable,
      coveredBy: coveredCents > 0 ? 'free' : 'setAside',
      heldCents,
      coveredCents,
    };
  };
  const bills = Object.entries(payments)
    .flatMap(([id, list]) =>
      list
        .filter(({ dueOn }) => dueOn >= missed.on && dueOn < until)
        .map((payment) => toMissedBill(id, payment)),
    )
    .sort((a, b) => a.dueOn - b.dueOn);
  return { nextOn, until, bills };
}

/** Bills due before the missed pay, still to be paid, whose money earlier pays already set aside. */
export const getStillSetAside = (
  missed: { on: DateOnly },
  payments: Readonly<Record<string, readonly BillPayment[]>>,
  sinceByBill: Readonly<Record<string, DateOnly>>,
): { id: string; dueOn: DateOnly }[] =>
  Object.entries(payments)
    .flatMap(([id, list]) =>
      list
        .filter(
          (payment) =>
            payment.paid === null &&
            payment.dueOn < missed.on &&
            payment.dueOn >= (sinceByBill[id] ?? 0) &&
            payment.fundedCents >= payment.totalCents,
        )
        .map(({ dueOn }) => ({ id, dueOn })),
    )
    .sort((a, b) => a.dueOn - b.dueOn);
