import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { LATE_BILL_WORDS } from '@apps/runway/constants';
import { addUtcDays } from '@apps/runway/engine/dates';
import type { BillPayment } from '@apps/runway/engine/demands';
import { CLOSING_SETTLE_DAYS } from '@apps/runway/engine/engineConstants';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import type { Cents, DateOnly } from '@apps/runway/types';

export interface LateBillSplit {
  count: number;
  firstDueOn: DateOnly;
  lateHeldCents: Cents;
  lateTotalCents: Cents;
  /** Money moved in today still goes to every late payment before the next one. */
  isFirstInLine: boolean;
  next: { dueOn: DateOnly; heldCents: Cents; totalCents: Cents } | null;
  /** All the bill holds for the late payments and the next one. */
  heldCents: Cents;
  moved: { key: string; on: DateOnly; dueOn: DateOnly; cents: Cents }[];
}

/** The due dates of a bill's payments that are past due and still to be marked paid, oldest first. */
export const getLateDueOns = (
  lookahead: Lookahead | null,
  billId: string,
  today: DateOnly,
): DateOnly[] => {
  const due = lookahead?.due.find((entry) => entry.billId === billId);
  return due
    ? [due.dueOn, ...due.laterDueOn].filter((dueOn) => dueOn < today)
    : [];
};

const getHeld = (payment: BillPayment) =>
  Math.max(0, Math.min(payment.fundedCents, payment.totalCents));

const getMoved = (payment: BillPayment): LateBillSplit['moved'] => {
  const moved = (payment.funded ?? []).filter((entry) => entry.isMoved);
  const movedCents = moved.reduce((sum, entry) => sum + entry.cents, 0);
  return [...moved]
    .sort((a, b) => a.on - b.on)
    .reduce<{ room: Cents; list: LateBillSplit['moved'] }>(
      ({ room, list }, entry) => {
        const cents = Math.min(entry.cents, room);
        return {
          room: room - cents,
          list:
            cents > 0
              ? [
                  ...list,
                  {
                    key: entry.dayKey,
                    on: entry.on,
                    dueOn: payment.dueOn,
                    cents,
                  },
                ]
              : list,
        };
      },
      {
        room: Math.max(
          0,
          payment.totalCents - (payment.fundedCents - movedCents),
        ),
        list: [],
      },
    ).list;
};

/** How a bill's money splits between the late unpaid payments before `nextDueOn` and that one; null when nothing earlier is late. */
export function getLateBillSplit(
  payments: readonly BillPayment[],
  lateDueOns: readonly DateOnly[],
  nextDueOn: DateOnly | null,
  today: DateOnly,
): LateBillSplit | null {
  const late = payments.filter(
    (payment) =>
      payment.paid === null &&
      lateDueOns.includes(payment.dueOn) &&
      (nextDueOn === null || payment.dueOn < nextDueOn),
  );
  if (late.length === 0) return null;
  const next = payments.find(
    (payment) => payment.paid === null && payment.dueOn === nextDueOn,
  );
  const lateHeldCents = late.reduce((sum, entry) => sum + getHeld(entry), 0);
  const nextCents = next ? Math.max(0, next.fundedCents) : 0;
  const result: LateBillSplit = {
    count: late.length,
    firstDueOn: late[0].dueOn,
    lateHeldCents,
    lateTotalCents: late.reduce((sum, entry) => sum + entry.totalCents, 0),
    isFirstInLine: late.every(
      ({ dueOn }) =>
        today <= addUtcDays(dueOn, CLOSING_SETTLE_DAYS) &&
        !payments.some((other) => other.paid !== null && other.dueOn > dueOn),
    ),
    next: next
      ? {
          dueOn: next.dueOn,
          heldCents: nextCents,
          totalCents: next.totalCents,
        }
      : null,
    heldCents: lateHeldCents + nextCents,
    moved: late.flatMap(getMoved),
  };
  return result;
}

/** What the late payments hold, as the bill's sheet says it. */
export const describeLateBill = (split: LateBillSplit) => {
  const date = formatDateOrdinalUTC(split.firstDueOn);
  if (split.lateHeldCents >= split.lateTotalCents)
    return LATE_BILL_WORDS.covered(split.count, date);
  return (split.isFirstInLine ? LATE_BILL_WORDS.first : LATE_BILL_WORDS.unpaid)(
    split.count,
    date,
    formatCents(split.lateHeldCents),
    formatCents(split.lateTotalCents),
  );
};

/** Where the bill's money sits between the late payments and the next one. */
export const describeLateSplit = (split: LateBillSplit) =>
  LATE_BILL_WORDS.split(
    formatCents(split.lateHeldCents),
    LATE_BILL_WORDS.name(split.count, formatDateOrdinalUTC(split.firstDueOn)),
    split.next === null
      ? null
      : {
          amount: formatCents(split.next.heldCents),
          date: formatDateOrdinalUTC(split.next.dueOn),
        },
  );
