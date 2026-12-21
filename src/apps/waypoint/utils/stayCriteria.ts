import type { CompareCriterion, CompareTestKind } from '@/lib/compare/types';
import type { CompareStanding } from '@/lib/compare/rank';
import type { StayIdeaDetails, TripSpace } from '@apps/waypoint/types';
import { hasTripRole } from '@apps/waypoint/utils/roleGuards';
import {
  formatStayMoney,
  getFactsTypedBy,
  getStayFactValue,
  getStayPrice,
  type StayFactKey,
} from '@apps/waypoint/utils/stayCandidate';

export const MAX_STAY_CRITERIA = 12;

export const canAddStayCriteria = (trip: TripSpace, uid: string) =>
  hasTripRole(trip, uid, ['ADMIN', 'EDITOR', 'COMMENTER']);

export const canChangeStayCriterion = (
  trip: TripSpace,
  uid: string,
  criterion: Pick<CompareCriterion, 'createdBy'>,
) =>
  hasTripRole(trip, uid, ['ADMIN', 'EDITOR']) ||
  (criterion.createdBy === uid && canAddStayCriteria(trip, uid));

export const CRITERION_FACT_KEYS = [
  'priceEach',
  'sleeps',
  'bedrooms',
  'beds',
  'bathrooms',
] as const;
export type CriterionFactKey = (typeof CRITERION_FACT_KEYS)[number];

export const CRITERION_FACT_LABELS: Record<CriterionFactKey, string> = {
  priceEach: 'A night each',
  sleeps: 'Sleeps',
  bedrooms: 'Bedrooms',
  beds: 'Beds',
  bathrooms: 'Bathrooms',
};

export const STAY_CRITERION_WORDS = [
  'Free parking',
  'A bed each',
  'Pool',
  'Kitchen',
  'Walkable',
] as const;

export const PRICE_SUGGESTION = 'Up to $__ a night each';

export const TIME_TO_WORD = 'Time to a place';

export const MAX_CRITERIA_LINE =
  "That's 12, the most a trip keeps. Remove one to add another.";

export const isCriterionFactKey = (
  key: string | null,
): key is CriterionFactKey =>
  (CRITERION_FACT_KEYS as readonly string[]).includes(key ?? '');

const COUNT_PHRASES: Record<
  Exclude<CriterionFactKey, 'priceEach'>,
  (value: number, bound: 'At least' | 'At most') => string
> = {
  sleeps: (value, bound) => `Sleeps ${bound.toLowerCase()} ${value}`,
  bedrooms: (value, bound) =>
    `${bound} ${value} ${value === 1 ? 'bedroom' : 'bedrooms'}`,
  beds: (value, bound) => `${bound} ${value} ${value === 1 ? 'bed' : 'beds'}`,
  bathrooms: (value, bound) =>
    `${bound} ${value} ${value === 1 ? 'bathroom' : 'bathrooms'}`,
};

/** The words a criterion goes by: a yes-or-no's own text, or the limit written out. */
export function getCriterionText(
  criterion: Pick<
    CompareCriterion,
    'kind' | 'factKey' | 'limit' | 'place' | 'text'
  >,
  currency: string,
) {
  const { kind, factKey, limit, place } = criterion;
  if (kind === 'YES_NO' || limit === null) return criterion.text;
  if (kind === 'TIME_TO') {
    return place === null
      ? criterion.text
      : `At most ${limit} min to ${place.label}`;
  }
  if (!isCriterionFactKey(factKey)) return criterion.text;
  const bound = kind === 'AT_MOST' ? 'At most' : 'At least';
  if (factKey === 'priceEach') {
    return kind === 'AT_MOST'
      ? `Up to ${formatStayMoney(limit, currency)} a night each`
      : `At least ${formatStayMoney(limit, currency)} a night each`;
  }
  return COUNT_PHRASES[factKey](limit, bound);
}

/** The figure a stay has for a limit's fact: worked out for a night each, typed for the rest. */
export function readStayFact(
  trip: TripSpace,
  stay: StayIdeaDetails,
  factKey: string,
) {
  if (factKey === 'priceEach') {
    return getStayPrice(trip, stay)?.perUnitEachMinor ?? null;
  }
  return isCriterionFactKey(factKey)
    ? getStayFactValue(stay.candidate, factKey as StayFactKey)
    : null;
}

/** "$88", "4 bedrooms" or "15 min": a stay's own figure against a limit. */
export function getCriterionValueText(
  criterion: CompareCriterion,
  value: number,
  currency: string,
) {
  if (criterion.kind === 'TIME_TO') return `${value} min`;
  if (criterion.factKey === 'priceEach')
    return formatStayMoney(value, currency);
  if (criterion.factKey === 'sleeps') return `Sleeps ${value}`;
  const noun = String(criterion.factKey).replace(/s$/, '');
  return `${value} ${value === 1 ? noun : `${noun}s`}`;
}

export const isLimitKind = (kind: CompareTestKind) => kind !== 'YES_NO';

const nameOf = (criteria: CompareCriterion[], id: string) =>
  criteria.find((criterion) => criterion.id === id)?.text ?? '';

const nameList = (names: string[]) => {
  const more = names.length - 2;
  return `${names.slice(0, 2).join(', ')}${more > 0 ? ` +${more}` : ''}`;
};

const getMustsParts = (
  standing: CompareStanding,
  criteria: CompareCriterion[],
) => {
  const { mustTotal, mustMet, mustMissedIds, mustUnknownIds } = standing;
  if (mustTotal === 0) return [];
  if (mustMissedIds.length > 0) {
    return [
      `Misses ${nameList(mustMissedIds.map((id) => nameOf(criteria, id)))}`,
    ];
  }
  if (mustMet === mustTotal) {
    return [
      mustTotal === 1 ? 'Meets the must' : `Meets all ${mustTotal} musts`,
    ];
  }
  return [
    mustMet === 0
      ? null
      : `Meets ${mustMet} of ${mustTotal} ${mustTotal === 1 ? 'must' : 'musts'}`,
    mustUnknownIds.length === 0
      ? null
      : `${nameList(mustUnknownIds.map((id) => nameOf(criteria, id)))} not known`,
  ].filter((part): part is string => part !== null);
};

/** The parts of "Meets 2 of 3 musts · Pool not known · 2 of 4 nice", for the caller to join. */
export function getStandingLine(
  standing: CompareStanding,
  criteria: CompareCriterion[],
) {
  return [
    ...getMustsParts(standing, criteria),
    ...(standing.niceTotal === 0
      ? []
      : [`${standing.niceMet} of ${standing.niceTotal} nice`]),
  ];
}

/** The note under a stay's standing: what is missing for a fair rank, or whose facts these are. */
export function getFactsLine(
  trip: TripSpace,
  stay: StayIdeaDetails,
  criteria: CompareCriterion[],
  typedByName: string | null,
) {
  const missingFacts = criteria.flatMap((criterion) => {
    if (criterion.kind === 'YES_NO') return [];
    if (criterion.kind === 'TIME_TO') {
      return stay.candidate.location === null ? ['Area'] : [];
    }
    return criterion.factKey === null ||
      readStayFact(trip, stay, criterion.factKey) === null
      ? [
          isCriterionFactKey(criterion.factKey)
            ? CRITERION_FACT_LABELS[criterion.factKey]
            : criterion.text,
        ]
      : [];
  });
  const unmarked = criteria.flatMap((criterion) =>
    criterion.kind === 'YES_NO' &&
    !['MET', 'NOT_MET'].includes(
      stay.candidate.marks[criterion.id]?.state ?? '',
    )
      ? [criterion.text]
      : [],
  );
  const names = [...missingFacts, ...unmarked];
  if (names.length > 0) {
    const verb =
      unmarked.length === 0
        ? 'missing'
        : missingFacts.length === 0
          ? 'not marked'
          : 'not known';
    return `${nameList(names)} ${verb}: add ${names.length === 1 ? 'it' : 'them'} to rank it fairly`;
  }
  const sources = Object.values(stay.candidate.facts).map(
    (fact) => fact.source,
  );
  if (sources.length === 0) return null;
  if (getFactsTypedBy(stay.candidate) !== null && typedByName !== null) {
    return `Facts from ${typedByName}`;
  }
  return sources.some((source) => source.kind === 'LINK_PREVIEW')
    ? 'Facts from the link'
    : null;
}

/** "A bed each, Up to $110 a night each, Pool + 3 nice". */
export function getCriteriaRowMeta(criteria: CompareCriterion[]) {
  if (criteria.length === 0) return "Add what you'd compare stays on";
  const byOrder = [...criteria].sort((a, b) => a.order - b.order);
  const musts = byOrder
    .filter((criterion) => criterion.tier === 'MUST')
    .map((criterion) => criterion.text)
    .join(', ');
  const niceCount =
    criteria.length - byOrder.filter((c) => c.tier === 'MUST').length;
  if (niceCount === 0) return musts;
  return musts === '' ? `${niceCount} nice` : `${musts} + ${niceCount} nice`;
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const PACIFIC_MONTH = new Intl.DateTimeFormat('en-US', {
  month: 'numeric',
  timeZone: 'America/Los_Angeles',
});

export type DriveTimeSkip = 'NO_KEY' | 'MONTH_CAP' | 'PERSON_CAP' | 'FAILED';

/** The line under "Ranked by" when drive times could not be asked for. */
export function getTimePauseLine(skipped: DriveTimeSkip, now: number) {
  if (skipped === 'MONTH_CAP') {
    const next = Number(PACIFIC_MONTH.format(now)) % 12;
    return `Drive times are paused until ${MONTHS[next]} 1 to stay inside the free amount, so they read Not known.`;
  }
  if (skipped === 'PERSON_CAP') {
    return "You've looked up a lot of drive times today. They come back tomorrow.";
  }
  if (skipped === 'NO_KEY') {
    return "Drive times aren't set up yet, so they read Not known.";
  }
  return "Couldn't work out drive times right now, so they read Not known.";
}
