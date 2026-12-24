import { getLineTitle } from '@apps/runway/engine/differences';
import { getOldestLate, type BillFillFacts } from '@apps/runway/utils/billFill';
import type { BillPayment } from '@apps/runway/engine/demands';
import type { Cents, DateOnly, RecordLine } from '@apps/runway/types';

// Each late bill is told on one pay, so a list of pays never counts it twice.
function isLateOnPay(
  late: BillPayment | null,
  day: { dayKey: string; on: DateOnly },
  paidPays: readonly { dayKey: string; on: DateOnly }[],
) {
  if (late === null) return false;
  const fundedBy = new Set(
    (late.funded ?? []).flatMap((entry) =>
      entry.isMoved ? [] : [entry.dayKey],
    ),
  );
  const pays = [day, ...paidPays].sort((a, b) => b.on - a.on);
  const owner =
    pays.find((pay) => fundedBy.has(pay.dayKey)) ??
    pays.find((pay) => pay.on <= late.dueOn) ??
    pays[pays.length - 1];
  return owner.dayKey === day.dayKey;
}

/** The bills a confirmed pay was for that are still unpaid: whether any is, and the names of the late ones by the warnings' own test. */
export function getUnpaidFromPay(
  day: { dayKey: string; on: DateOnly },
  lines: readonly RecordLine[],
  billIds: ReadonlySet<string>,
  facts: BillFillFacts,
  paidPays: readonly { dayKey: string; on: DateOnly }[],
) {
  // Unread payments can't call a bill paid or late.
  if (!facts.isReady) return { hasUnpaid: true, lateNames: [] };
  const open = lines
    .filter(
      (line) =>
        billIds.has(line.itemId) && (line.cents > 0 || line.shortBy > 0),
    )
    .map((line) => {
      const list = facts.payments[line.itemId] ?? [];
      const next = list.find((payment) => payment.dueOn >= day.on);
      const ofPay = list.filter(
        (payment) =>
          payment === next ||
          (payment.funded ?? []).some((entry) => entry.dayKey === day.dayKey),
      );
      return {
        name: getLineTitle(line),
        isUnpaid: ofPay.some(
          (payment) =>
            payment.paid === null &&
            payment.dueOn >= (facts.sinceByBill[line.itemId] ?? 0),
        ),
        isLate: isLateOnPay(getOldestLate(line.itemId, facts), day, paidPays),
      };
    });
  return {
    hasUnpaid: open.some(({ isUnpaid }) => isUnpaid),
    lateNames: [
      ...new Set(open.filter(({ isLate }) => isLate).map(({ name }) => name)),
    ],
  };
}

export type DayOutcome =
  | { kind: 'short'; cents: Cents }
  | { kind: 'light'; cents: Cents; coveredBy: string | null }
  | { kind: 'allSet'; hasBills: boolean };

interface OutcomeInput {
  expectedCents: Cents | null;
  arrivedCents: Cents;
  freeToSpendCents: Cents;
  lines: readonly RecordLine[];
  /** What the plan had each line getting before the person confirmed. */
  proposedLines: readonly RecordLine[];
  freeName: string;
  billIds: ReadonlySet<string>;
}

/** How a confirmed pay ended up, read from its records: short, light and what made up for it, or all set. */
export function getDayOutcome({
  expectedCents,
  arrivedCents,
  freeToSpendCents,
  lines,
  proposedLines,
  freeName,
  billIds,
}: OutcomeInput): DayOutcome {
  // A Want or Should trimmed to fit a light pay is how it was covered, not a shortfall.
  const shortCents = lines
    .filter((line) => line.tier === 'must' || billIds.has(line.itemId))
    .reduce((sum, line) => sum + line.shortBy, 0);
  if (shortCents > 0) return { kind: 'short', cents: shortCents };
  const light = (expectedCents ?? arrivedCents) - arrivedCents;
  if (light > 0) {
    const planned = new Map(
      proposedLines.map((line) => [line.lineId, line.cents]),
    );
    const cuts = lines
      .map((line) => ({
        name: getLineTitle(line),
        cut: (planned.get(line.lineId) ?? line.cents) - line.cents,
      }))
      .filter(({ cut }) => cut > 0);
    const cutCents = cuts.reduce((sum, { cut }) => sum + cut, 0);
    // What the plan's lines didn't give came out of what the pay would have left free; an older record has no plan to tell by.
    const freeCents =
      proposedLines.length > 0 ? light - cutCents : -freeToSpendCents;
    const sources = [...cuts, { name: freeName, cut: freeCents }]
      .filter(({ cut }) => cut > 0)
      .sort((a, b) => b.cut - a.cut);
    const [most] = sources;
    const several = sources.length > 1 ? `${sources.length} places` : null;
    const coveredBy = several ?? most?.name ?? null;
    return { kind: 'light', cents: light, coveredBy };
  }
  return {
    kind: 'allSet',
    hasBills: lines.some((line) => billIds.has(line.itemId)),
  };
}
