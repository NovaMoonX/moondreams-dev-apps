import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { LATE_BILL_WORDS } from '@apps/runway/constants';
import { addUtcDays } from '@apps/runway/engine/dates';
import type { BillPayment } from '@apps/runway/engine/demands';
import { CLOSING_SETTLE_DAYS } from '@apps/runway/engine/engineConstants';
import type { FundedDay } from '@apps/runway/engine/progress';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import {
  getPaymentShortCents,
  type BillFillFacts,
} from '@apps/runway/utils/billFill';
import type { Cents, DateOnly, OpenMove } from '@apps/runway/types';

interface SplitPayment {
  dueOn: DateOnly;
  heldCents: Cents;
  totalCents: Cents;
}

export interface LateBillSplit {
  count: number;
  firstDueOn: DateOnly;
  lateHeldCents: Cents;
  lateTotalCents: Cents;
  late: (SplitPayment & { sources: FundedDay[] })[];
  /** The other unpaid payments, up to the one asked about. */
  upcoming: SplitPayment[];
  /** All the bill holds for the late payments and the upcoming ones. */
  heldCents: Cents;
  /** What the late payments lack once Free to Spend has done what it can, the figure every screen says. */
  shortCents: Cents;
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

export const getNextUnpaidDueOn = (
  payments: readonly BillPayment[],
  today: DateOnly,
): DateOnly | null =>
  payments.find((payment) => payment.paid === null && payment.dueOn >= today)
    ?.dueOn ?? null;

/** The newest mark made after its due day, while it can still be taken back from the bill's sheet. */
export const getLateMarked = (
  payments: readonly BillPayment[],
  moves: readonly OpenMove[],
  today: DateOnly,
): BillPayment | null => {
  const madeAt = (payment: BillPayment) =>
    moves.find((move) => move.id === payment.paid?.moveId)?.createdAt ?? 0;
  const [newest] = payments
    .filter(
      ({ paid, dueOn }) =>
        paid !== null &&
        paid.paidOn > dueOn &&
        paid.paidOn >= addUtcDays(today, -CLOSING_SETTLE_DAYS),
    )
    .sort((a, b) => madeAt(b) - madeAt(a));
  return newest ?? null;
};

/** Whether words about marking this payment have to name it: it is late, or another of the bill's payments is. */
export const isDueDateNeeded = (
  lateDueOns: readonly DateOnly[],
  lateMarked: BillPayment | null,
  dueOn: DateOnly,
  today: DateOnly,
) =>
  dueOn < today ||
  [...lateDueOns, lateMarked?.dueOn].some(
    (on) => on !== undefined && on !== dueOn,
  );

const getHeld = (payment: BillPayment) =>
  Math.max(0, Math.min(payment.fundedCents, payment.totalCents));

/** The money on a payment, oldest first, no more than the payment holds. */
const getSources = (payment: BillPayment): FundedDay[] =>
  [...(payment.funded ?? [])]
    .sort((a, b) => a.on - b.on)
    .reduce<{ room: Cents; list: FundedDay[] }>(
      ({ room, list }, entry) => {
        const cents = Math.min(entry.cents, room);
        return {
          room: room - cents,
          list: cents > 0 ? [...list, { ...entry, cents }] : list,
        };
      },
      {
        room: Math.max(0, getHeld(payment) - (payment.carriedInCents ?? 0)),
        list: [],
      },
    ).list;

/** How a bill's money splits between its late unpaid payments and the others up to `nextDueOn`; null when nothing earlier is late. */
export function getLateBillSplit(
  billId: string,
  facts: BillFillFacts,
  lateDueOns: readonly DateOnly[],
  nextDueOn: DateOnly | null,
): LateBillSplit | null {
  const { today } = facts;
  const payments = facts.payments[billId] ?? [];
  const lastPaidDue = Math.max(
    ...payments.flatMap((payment) => (payment.paid ? [payment.dueOn] : [])),
  );
  const unpaid = payments.filter(
    (payment) =>
      payment.paid === null &&
      (nextDueOn === null || payment.dueOn <= nextDueOn),
  );
  const isLate = (payment: BillPayment) =>
    lateDueOns.includes(payment.dueOn) && payment.dueOn !== nextDueOn;
  const late = unpaid.filter(isLate);
  if (late.length === 0) return null;
  const owed = unpaid.filter(
    (payment) =>
      !isLate(payment) &&
      nextDueOn !== null &&
      !(payment.dueOn < lastPaidDue && payment.dueOn < today),
  );
  // A surplus shows on a payment and on the one it carries to, so only the last keeps it.
  const upcoming = owed.map((payment, index) => ({
    dueOn: payment.dueOn,
    heldCents:
      index === owed.length - 1
        ? Math.max(0, payment.fundedCents)
        : getHeld(payment),
    totalCents: payment.totalCents,
  }));
  const lateHeldCents = late.reduce((sum, entry) => sum + getHeld(entry), 0);
  const result: LateBillSplit = {
    count: late.length,
    firstDueOn: late[0].dueOn,
    lateHeldCents,
    lateTotalCents: late.reduce((sum, entry) => sum + entry.totalCents, 0),
    late: late.map((payment) => ({
      dueOn: payment.dueOn,
      heldCents: getHeld(payment),
      totalCents: payment.totalCents,
      sources: getSources(payment),
    })),
    upcoming,
    heldCents:
      lateHeldCents + upcoming.reduce((sum, entry) => sum + entry.heldCents, 0),
    shortCents: late.reduce(
      (sum, payment) => sum + getPaymentShortCents(billId, payment, facts),
      0,
    ),
  };
  return result;
}

const getShort = (split: LateBillSplit) =>
  split.shortCents > 0 ? formatCents(split.shortCents) : null;

/** The one line that says what is late and whether its money is there. */
export const describeLateBill = (split: LateBillSplit) =>
  LATE_BILL_WORDS.late(
    split.count,
    formatDateOrdinalUTC(split.firstDueOn),
    getShort(split),
  );

export const isLateShort = (split: LateBillSplit) => split.shortCents > 0;

/** What the set-aside total covers, as the amount field's label. */
export const describeLateLabel = (split: LateBillSplit) => {
  const last = split.upcoming.at(-1) ?? split.late[split.late.length - 1];
  return LATE_BILL_WORDS.label(
    formatDateOrdinalUTC(split.firstDueOn),
    formatDateOrdinalUTC(last.dueOn),
    split.count + split.upcoming.length,
  );
};

/** The late payments, then each upcoming one, with where each would stand. */
export const describeLateRows = (split: LateBillSplit) => [
  {
    key: 'late',
    name: LATE_BILL_WORDS.rowName(
      split.count,
      formatDateOrdinalUTC(split.firstDueOn),
    ),
    text: LATE_BILL_WORDS.rowLate(getShort(split)),
  },
  ...split.upcoming.map((entry) => ({
    key: String(entry.dueOn),
    name: formatDateOrdinalUTC(entry.dueOn),
    text: LATE_BILL_WORDS.rowHeld(formatCents(entry.heldCents)),
  })),
];

export const describeLateToast = (
  split: LateBillSplit,
  isRaising: boolean,
  amount: string,
) =>
  LATE_BILL_WORDS.toast(
    isRaising,
    amount,
    split.count,
    formatDateOrdinalUTC(split.firstDueOn),
    getShort(split),
  );
