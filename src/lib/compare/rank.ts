import type { CompareCandidate, CompareCriterion } from '@/lib/compare/types';

export type CompareMarkState = 'MET' | 'NOT_MET' | null;

export interface RankItem {
  id: string;
  candidate: CompareCandidate;
  votes: number;
}

export interface RankContext {
  readFact: (item: RankItem, factKey: string) => number | null;
  timeTo: Record<string, Record<string, number | null>>;
}

export interface CompareStanding {
  mustTotal: number;
  mustMet: number;
  mustMissedIds: string[];
  mustUnknownIds: string[];
  niceTotal: number;
  niceMet: number;
  marks: Record<string, CompareMarkState>;
}

export type CompareGroup = 'MEETS' | 'UNKNOWN' | 'MISSES';

export interface RankedCandidate {
  item: RankItem;
  standing: CompareStanding;
  group: CompareGroup;
}

const GROUP_ORDER: Record<CompareGroup, number> = {
  MEETS: 0,
  UNKNOWN: 1,
  MISSES: 2,
};

const fromTest = (passes: boolean): CompareMarkState =>
  passes ? 'MET' : 'NOT_MET';

/** Whether one candidate meets one criterion; a value that is not known is `null` and never counts as met. */
export function markCandidate(
  item: RankItem,
  criterion: CompareCriterion,
  ctx: RankContext,
): CompareMarkState {
  if (criterion.kind === 'YES_NO') {
    const state = item.candidate.marks[criterion.id]?.state;
    return state === 'MET' || state === 'NOT_MET' ? state : null;
  }
  if (criterion.limit === null) return null;
  if (criterion.kind === 'TIME_TO') {
    const minutes = ctx.timeTo[item.id]?.[criterion.id];
    return minutes === null || minutes === undefined
      ? null
      : fromTest(minutes <= criterion.limit);
  }
  const value =
    criterion.factKey === null ? null : ctx.readFact(item, criterion.factKey);
  if (value === null) return null;
  return fromTest(
    criterion.kind === 'AT_MOST'
      ? value <= criterion.limit
      : value >= criterion.limit,
  );
}

export function describeStanding(
  item: RankItem,
  criteria: CompareCriterion[],
  ctx: RankContext,
): CompareStanding {
  const marks = Object.fromEntries(
    criteria.map((criterion) => [
      criterion.id,
      markCandidate(item, criterion, ctx),
    ]),
  );
  const musts = criteria.filter((criterion) => criterion.tier === 'MUST');
  const nices = criteria.filter((criterion) => criterion.tier === 'NICE');
  const idsWhere = (state: CompareMarkState) =>
    musts.filter((criterion) => marks[criterion.id] === state).map((c) => c.id);
  return {
    mustTotal: musts.length,
    mustMet: idsWhere('MET').length,
    mustMissedIds: idsWhere('NOT_MET'),
    mustUnknownIds: idsWhere(null),
    niceTotal: nices.length,
    niceMet: nices.filter((criterion) => marks[criterion.id] === 'MET').length,
    marks,
  };
}

const getGroup = (standing: CompareStanding): CompareGroup =>
  standing.mustMissedIds.length > 0
    ? 'MISSES'
    : standing.mustUnknownIds.length > 0
      ? 'UNKNOWN'
      : 'MEETS';

const comparePrice = (a: number | null, b: number | null) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a - b;

/** Candidates that meet every must first, then those with a must not known, then those that miss one; each group by musts met, nice met, votes, then price. */
export function rankCandidates(
  items: RankItem[],
  criteria: CompareCriterion[],
  ctx: RankContext,
  readPrice: (item: RankItem) => number | null,
): RankedCandidate[] {
  return items
    .map((item) => {
      const standing = describeStanding(item, criteria, ctx);
      return { item, standing, group: getGroup(standing) };
    })
    .sort(
      (a, b) =>
        GROUP_ORDER[a.group] - GROUP_ORDER[b.group] ||
        b.standing.mustMet - a.standing.mustMet ||
        b.standing.niceMet - a.standing.niceMet ||
        b.item.votes - a.item.votes ||
        comparePrice(readPrice(a.item), readPrice(b.item)) ||
        (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0),
    );
}
