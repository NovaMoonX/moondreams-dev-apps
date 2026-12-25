import { resolveVersion } from '@apps/runway/engine/resolve';
import type { BillPayment } from '@apps/runway/engine/demands';
import type { OpenVersion } from '@apps/runway/types';
import { getOldestLate, type BillFillFacts } from '@apps/runway/utils/billFill';

const getCents = (version: OpenVersion | null) =>
  version?.kind === 'bill' ? version.payload.amount.highCents : null;

/** $0 on that day after asking for something before it, so a bill that never had an amount is not paused. */
const isPausedOn = (
  versions: readonly OpenVersion[],
  billId: string,
  on: number,
) =>
  getCents(resolveVersion(versions, billId, on)) === 0 &&
  versions.some(
    (version) =>
      version.itemId === billId &&
      version.effectiveFrom <= on &&
      (getCents(version) ?? 0) > 0,
  );

/** Whether screens list a payment: all but the empty ones a pause leaves. No figure is worked out from this. */
export const isShownPayment = (
  payment: BillPayment,
  billId: string,
  versions: readonly OpenVersion[],
  today: number,
) =>
  payment.totalCents > 0 ||
  payment.paid !== null ||
  payment.fundedCents > 0 ||
  payment.parts.some(({ cents }) => cents > 0) ||
  !(
    isPausedOn(versions, billId, today) ||
    isPausedOn(versions, billId, payment.dueOn)
  );

export const toShownPayments = (
  payments: Record<string, BillPayment[]>,
  versions: readonly OpenVersion[],
  today: number,
): Record<string, BillPayment[]> =>
  Object.fromEntries(
    Object.entries(payments).map(([billId, list]) => [
      billId,
      list.filter((payment) =>
        isShownPayment(payment, billId, versions, today),
      ),
    ]),
  );

/** The payment a paused bill still has to show: late, or with money set aside inside the pause. */
export const getOwedPayment = (
  billId: string,
  facts: BillFillFacts,
  versions: readonly OpenVersion[],
) =>
  getOldestLate(billId, facts) ??
  (facts.payments[billId] ?? []).find(
    (payment) =>
      payment.paid === null &&
      payment.fundedCents > 0 &&
      isPausedOn(versions, billId, payment.dueOn),
  ) ??
  null;

/** A bill row's payment: what a paused bill still owes comes before the one the list passed. */
export const getRowPayments = (
  billId: string,
  passed: BillPayment | null,
  isPaused: boolean,
  facts: BillFillFacts,
  versions: readonly OpenVersion[],
) => {
  const owed = isPaused ? getOwedPayment(billId, facts, versions) : null;
  return { owed, shown: owed ?? passed };
};

/** While a bill is paused, only a payment from inside the pause is offered to be marked ahead. */
export const isOfferedToMark = (
  billId: string,
  dueOn: number,
  isPaused: boolean,
  versions: readonly OpenVersion[],
) => !isPaused || isPausedOn(versions, billId, dueOn);
