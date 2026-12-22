import { getLineTitle } from '@apps/runway/engine/differences';
import type { Cents, RecordLine } from '@apps/runway/types';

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
  const shortCents = lines.reduce((sum, line) => sum + line.shortBy, 0);
  if (shortCents > 0) return { kind: 'short', cents: shortCents };
  const light = (expectedCents ?? arrivedCents) - arrivedCents;
  if (light > 0) {
    const planned = new Map(
      proposedLines.map((line) => [line.lineId, line.cents]),
    );
    const [mostCut] = lines
      .map((line) => ({
        name: getLineTitle(line),
        cut: (planned.get(line.lineId) ?? line.cents) - line.cents,
      }))
      .filter(({ cut }) => cut > 0)
      .sort((a, b) => b.cut - a.cut);
    const coveredBy = freeToSpendCents < 0 ? freeName : (mostCut?.name ?? null);
    return { kind: 'light', cents: light, coveredBy };
  }
  return {
    kind: 'allSet',
    hasBills: lines.some((line) => billIds.has(line.itemId)),
  };
}
