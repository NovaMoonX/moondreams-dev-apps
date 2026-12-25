import { formatCentsShort } from '@/utils/moneyUtils';
import { DAYS_WORDS } from '@apps/runway/constants';
import { getLineTitle } from '@apps/runway/engine/differences';
import { getOldestLate, type BillFillFacts } from '@apps/runway/utils/billFill';
import { CLOSED_DAY_KEY } from '@apps/runway/engine/closings';
import { START_DAY_KEY } from '@apps/runway/engine/engineConstants';
import type { FundedDay } from '@apps/runway/engine/progress';
import type { BillPayment } from '@apps/runway/engine/demands';
import type { Cents, DateOnly, RecordLine } from '@apps/runway/types';

interface PaidPay {
  dayKey: string;
  on: DateOnly;
  lines: readonly RecordLine[];
}

const isOpenLineOf = (itemId: string) => (line: RecordLine) =>
  line.itemId === itemId && (line.cents > 0 || line.shortBy > 0);

// A closed month keeps what each pay set aside under the pay's date alone.
const isFromPay = (entry: FundedDay, pay: PaidPay) =>
  entry.dayKey === CLOSED_DAY_KEY
    ? entry.on === pay.on
    : entry.dayKey === pay.dayKey;

// Each late bill is told on one listed pay that shows it, so the list never drops it or counts it twice.
function isLateOnPay(
  itemId: string,
  late: BillPayment | null,
  day: PaidPay,
  listedPays: readonly PaidPay[],
) {
  if (late === null) return false;
  const funding = (late.funded ?? []).filter(
    (entry) => !entry.isMoved && entry.dayKey !== START_DAY_KEY,
  );
  const pays = [day, ...listedPays]
    .filter((pay) => pay.lines.some(isOpenLineOf(itemId)))
    .sort((a, b) => b.on - a.on || a.dayKey.localeCompare(b.dayKey));
  const lastBeforeDue = pays.find((pay) => pay.on <= late.dueOn);
  // A funding pay that isn't listed hands the bill to the newest one that is.
  const owner =
    pays.find((pay) => funding.some((entry) => isFromPay(entry, pay))) ??
    (funding.length > 0 ? pays[0] : (lastBeforeDue ?? pays[pays.length - 1]));
  return owner.dayKey === day.dayKey;
}

/** The bills a confirmed pay was for that are still unpaid: whether any is, and the names of the late ones by the warnings' own test. */
export function getUnpaidFromPay(
  day: { dayKey: string; on: DateOnly },
  lines: readonly RecordLine[],
  billIds: ReadonlySet<string>,
  facts: BillFillFacts,
  listedPays: readonly PaidPay[],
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
        isLate: isLateOnPay(
          line.itemId,
          getOldestLate(line.itemId, facts),
          { ...day, lines },
          listedPays.filter((pay) => pay.dayKey !== day.dayKey),
        ),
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

/** What a pay leaves short, the same before it is confirmed and after. */
export function getShortCents(
  lines: readonly Pick<RecordLine, 'tier' | 'itemId' | 'shortBy'>[],
  billIds: ReadonlySet<string>,
): Cents {
  // A Want or Should trimmed to fit a light pay is how it was covered, not a shortfall.
  return lines
    .filter((line) => line.tier === 'must' || billIds.has(line.itemId))
    .reduce((sum, line) => sum + line.shortBy, 0);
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
  const shortCents = getShortCents(lines, billIds);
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

/** What a pay with nothing short says under an Earlier heading: no all-clear while any bill is late. */
export function getSettledNote({
  late,
  isAnyLate,
  untickedCount,
  hasUnpaid,
  hasBills,
}: {
  late: string | null;
  isAnyLate: boolean;
  untickedCount: number;
  hasUnpaid: boolean;
  hasBills: boolean;
}): {
  words: 'late' | 'asPlanned' | 'billsCovered' | 'allBills' | 'allSet';
  mark: 'late' | 'unticked' | 'plain' | 'done';
} {
  if (late !== null) return { words: 'late', mark: 'late' };
  const mark = untickedCount > 0 ? 'unticked' : 'done';
  if (isAnyLate)
    return { words: 'asPlanned', mark: mark === 'done' ? 'plain' : mark };
  if (mark === 'unticked')
    return { words: hasBills ? 'billsCovered' : 'asPlanned', mark };
  if (hasUnpaid) return { words: 'billsCovered', mark };
  return { words: hasBills ? 'allBills' : 'allSet', mark };
}

/** A past pay's row says at most two facts, the worst first; what is not ticked off waits for its page. */
export function describePayEnding({
  outcome,
  late,
  isAnyLate,
  untickedCount,
  hasUnpaid,
  isHidden,
}: {
  outcome: DayOutcome;
  late: string | null;
  isAnyLate: boolean;
  untickedCount: number;
  hasUnpaid: boolean;
  isHidden: boolean;
}): {
  text: string;
  mark: 'short' | 'light' | 'late' | 'unticked' | 'plain' | 'done';
} {
  if (outcome.kind === 'allSet') {
    const note = getSettledNote({
      late,
      isAnyLate,
      untickedCount,
      hasUnpaid,
      hasBills: outcome.hasBills,
    });
    const text = late ?? (note.words === 'late' ? '' : DAYS_WORDS[note.words]);
    return { text, mark: note.mark };
  }
  const figure = isHidden ? null : formatCentsShort(outcome.cents);
  if (outcome.kind === 'short') {
    const text = [DAYS_WORDS.short(figure), late].filter(Boolean).join(' · ');
    return { text, mark: 'short' };
  }
  const rest =
    late ??
    (outcome.coveredBy === null
      ? DAYS_WORDS.nothingElse
      : DAYS_WORDS.coveredBy(outcome.coveredBy));
  return { text: DAYS_WORDS.light(figure, rest), mark: 'light' };
}
