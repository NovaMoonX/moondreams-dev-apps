/** "Each paid their own": a paid expense with no single payer, so nobody is owed for it. */
export const EACH_OWN = 'EACH_OWN';

/** A member's uid, or `EACH_OWN`. */
export type PayerChoice = string;

export interface BatchSharedExpense {
  id: string;
  amount: number | null;
  amountMin: number | null;
  amountMax: number | null;
  /** Older documents lack it. */
  earlyPayments?: Record<string, { isReturned: boolean }> | null;
}

export interface CloseOutBatches<S, P> {
  /** "Who paid these?": shared expenses with one known amount. */
  exact: S[];
  /** "What did these cost?": shared estimates. */
  estimates: S[];
  /** "Just yours": the viewer's own closed personal expenses. */
  yours: P[];
  /** In no batch: an early payment toward it is not yet returned, so it opens its own Mark paid sheet. */
  ownSheet: S[];
}

export function hasUnreturnedEarlyPayment(expense: Pick<BatchSharedExpense, 'earlyPayments'>): boolean {
  return Object.values(expense.earlyPayments ?? {}).some((payment) => !payment.isReturned);
}

export function isExactAmount(expense: Pick<BatchSharedExpense, 'amount' | 'amountMin' | 'amountMax'>): boolean {
  return expense.amount !== null || (expense.amountMin ?? 0) === (expense.amountMax ?? expense.amountMin ?? 0);
}

/** Sorts closed expenses into the close-out's batches. Never reads a payer: an expected expense has none. */
export function sortIntoBatches<S extends BatchSharedExpense, P>(
  closedShared: ReadonlyArray<S>,
  closedPersonal: ReadonlyArray<P>,
): CloseOutBatches<S, P> {
  const ownSheet = closedShared.filter(hasUnreturnedEarlyPayment);
  const answerable = closedShared.filter((expense) => !hasUnreturnedEarlyPayment(expense));
  return {
    exact: answerable.filter(isExactAmount),
    estimates: answerable.filter((expense) => !isExactAmount(expense)),
    yours: [...closedPersonal],
    ownSheet,
  };
}

/** "each" for a per-person price, "total" for a whole bill; a personal expense is always "total". */
export function getBasisLabel(isPerPerson: boolean): 'each' | 'total' {
  return isPerPerson ? 'each' : 'total';
}

export interface BatchPayerDraft {
  batchPayer: PayerChoice | null;
  rowPayers: Readonly<Record<string, PayerChoice>>;
}

/** A row's own pick, else the batch's; `null` while neither is set. */
export function getRowPayer(id: string, draft: BatchPayerDraft): PayerChoice | null {
  return draft.rowPayers[id] ?? draft.batchPayer;
}

export interface BatchSave {
  /** The rows that would be written, in the order given. */
  rows: Array<{ id: string; payer: PayerChoice }>;
  /** "3 by Theo, 1 by Sam, 1 each their own"; empty when nothing would be written. */
  splitLine: string;
}

/**
 * What one tap of a section's button writes, and the line that says how it splits; the button's
 * count and the line both come from here so neither disagrees with the write.
 */
export function describeBatchSave(
  tickedIds: ReadonlyArray<string>,
  draft: BatchPayerDraft,
  nameOf: (uid: string) => string,
  isReady: (id: string) => boolean = () => true,
): BatchSave {
  const rows = tickedIds.flatMap((id) => {
    const payer = getRowPayer(id, draft);
    return payer !== null && isReady(id) ? [{ id, payer }] : [];
  });
  const counts = rows.reduce<Map<PayerChoice, number>>(
    (tally, row) => new Map(tally).set(row.payer, (tally.get(row.payer) ?? 0) + 1),
    new Map(),
  );
  const splitLine = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([payer, count]) => (payer === EACH_OWN ? `${count} each their own` : `${count} by ${nameOf(payer)}`))
    .join(', ');
  return { rows, splitLine };
}

/** The one update a settled row writes: amount and payer together; `isPerPerson` is never touched. A `null` payer is each paid their own. */
export function getSettleChanges(
  current: { amount: number | null; splitAmounts?: Record<string, number> | null },
  amount: number,
  payerUid: string | null,
  now: number,
) {
  const rounded = Math.round(amount * 100) / 100;
  return {
    status: 'PAID' as const,
    payerUid,
    amount: rounded,
    amountMin: null,
    amountMax: null,
    paidAmount: null,
    // Custom shares add up to the old price, so a new price splits evenly again.
    ...(rounded !== current.amount && (current.splitAmounts ?? null) !== null ? { splitAmounts: null } : {}),
    reopenedAt: null,
    lastEditedAt: now,
  };
}
