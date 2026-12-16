import { markCandidate, type RankContext, type RankItem } from './rank';
import type { CompareCriterion } from '@/lib/compare/types';

export type CompareCellState = 'MET' | 'NOT_MET' | 'UNKNOWN';

export interface CompareCell {
  state: CompareCellState;
  /** The fact's value, or the minutes a limit tested; `null` for a yes/no row or when it is not known. */
  figure: number | null;
}

export interface CompareRow {
  criterion: CompareCriterion;
  cells: CompareCell[];
  differs: boolean;
}

/** Whether any two of the values differ; a value that is not known counts as one value. */
export const valuesDiffer = (values: readonly (string | number | null)[]) =>
  new Set(values).size > 1;

const readFigure = (
  item: RankItem,
  criterion: CompareCriterion,
  ctx: RankContext,
): number | null => {
  if (criterion.kind === 'YES_NO') return null;
  if (criterion.kind === 'TIME_TO') {
    return ctx.timeTo[item.id]?.[criterion.id] ?? null;
  }
  return criterion.factKey === null
    ? null
    : ctx.readFact(item, criterion.factKey);
};

const TIER_ORDER = { MUST: 0, NICE: 1 } as const;

/** One row per criterion, musts first and then nices, each by its order; the cells follow the order of the items. */
export function buildComparison(
  items: RankItem[],
  criteria: CompareCriterion[],
  ctx: RankContext,
): CompareRow[] {
  return [...criteria]
    .sort(
      (a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier] || a.order - b.order,
    )
    .map((criterion) => {
      const cells = items.map((item): CompareCell => {
        const mark = markCandidate(item, criterion, ctx);
        return {
          state: mark ?? 'UNKNOWN',
          figure: readFigure(item, criterion, ctx),
        };
      });
      return {
        criterion,
        cells,
        differs:
          valuesDiffer(cells.map((cell) => cell.state)) ||
          valuesDiffer(cells.map((cell) => cell.figure)),
      };
    });
}
