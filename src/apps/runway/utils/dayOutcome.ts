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
