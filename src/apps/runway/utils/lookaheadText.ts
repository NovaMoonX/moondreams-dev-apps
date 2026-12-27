import { formatDateOrdinalUTC, formatNearDayUTC } from '@/utils/formatUtils';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import type { BillShort } from '@apps/runway/utils/homeCards';
import {
  COVERAGE_WORDS,
  DAYS_WORDS,
  FIX_WORDS,
  HOME_CARD_WORDS,
  NEEDS_LOOK_WORDS,
  HORIZON_WARN_DAYS,
} from '@apps/runway/constants';
import { DAY_MS } from '@apps/runway/engine/dates';
import {
  isSameLookahead,
  type HorizonShort,
  sortProblems,
  type Lookahead,
  type LookaheadProblem,
} from '@apps/runway/engine/lookahead';

export { isSameLookahead, sortProblems };

/** A bill's or a cost's share a pay can't give is that pay's to say: whether it is whole by its due day is `getBillShort`'s and `horizonShort`'s. */
export const dropBillPayShorts = (problems: readonly LookaheadProblem[]) =>
  problems.filter(
    (problem) =>
      problem.kind !== 'short' || (!problem.isBill && !problem.costId),
  );

/** "today", "tomorrow", "in 3 days" or "on Nov 18": the day a problem falls on, counted from `today`. */
const onDay = (on: number, today: number) => {
  if (on <= today) return 'today';
  const near = formatNearDayUTC(on, today, formatDateOrdinalUTC);
  return near === formatDateOrdinalUTC(on) ? `on ${near}` : near;
};

/** How far the plan covers every bill, counted from today in words that need no year to read: "Your plan covers every bill for the next 12 months", "Your plan comes up short tomorrow". */
export function describeCoverage(
  lookahead: Lookahead,
  today: number,
  billShorts: readonly Pick<BillShort, 'openDueOn'>[] = [],
) {
  // A pay's short share of a bill or a cost counts only when its payment won't be whole.
  const shortDays = [
    ...dropBillPayShorts(lookahead.problems).map((problem) => problem.on),
    ...billShorts.map((short) => short.openDueOn),
    ...lookahead.horizonShort.flatMap((short) =>
      short.kind === 'pays' ? [short.dueOn] : [],
    ),
  ];
  if (shortDays.length > 0) {
    return {
      isClear: false,
      text: `${COVERAGE_WORDS.shortLead} ${onDay(Math.min(...shortDays), today)}`,
    };
  }
  if (lookahead.incomeEndsOn !== null) {
    return {
      isClear: true,
      text: COVERAGE_WORDS.untilIncomeEnds(
        formatDateOrdinalUTC(lookahead.incomeEndsOn),
      ),
    };
  }
  return { isClear: true, text: COVERAGE_WORDS.clear };
}

/** The bills past due: what every warning calls late, a put-off one included. */
export const getLateBills = (lookahead: Lookahead | null) =>
  (lookahead?.due ?? []).filter((bill) => bill.isOverdue);

export const isAnythingLate = (lookahead: Lookahead | null) =>
  getLateBills(lookahead).length > 0 ||
  (lookahead?.dueCosts ?? []).some((cost) => cost.isOverdue);

/** The line at the top of Days: a shortfall with its figure first, then anything late, so no all-clear is drawn over a late bill. */
export function describeDaysLine(
  lookahead: Lookahead | null,
  dueBills: Lookahead['due'],
  shorts: readonly BillShort[],
  isHidden: boolean,
  lateCostNames: readonly string[] = [],
) {
  const due = describeDueBills(dueBills, shorts, isHidden);
  const late = getLateBills(lookahead);
  const names = [...late.map((bill) => bill.name), ...lateCostNames];
  const hasLateCost = lateCostNames.length > 0;
  const isLateSaid =
    isHidden && !hasLateCost && dueBills.some((bill) => bill.isOverdue);
  if (names.length === 0 || due?.isShort || isLateSaid) return due;
  const isListed =
    hasLateCost ||
    late.some((bill) => dueBills.some((entry) => entry.billId === bill.billId));
  return {
    isShort: true,
    text: DAYS_WORDS.billsLate(names[0], names.length),
    // A put-off bill isn't in the due list, so its own page opens.
    claimedId: isListed ? null : late[0].billId,
  };
}

/** The bills due today or late, or short because an older payment took their money, said in place of the coverage line so it never claims they are covered. Hidden amounts give no figure. */
export function describeDueBills(
  dueBills: Lookahead['due'],
  shorts: readonly BillShort[],
  isHidden: boolean,
) {
  const [first] = dueBills;
  if (isHidden && first) {
    const isPast = dueBills.some((bill) => bill.isOverdue);
    const getText = () => {
      if (dueBills.length > 1) {
        return HOME_CARD_WORDS[isPast ? 'billsPast' : 'billsToday'](
          dueBills.length,
        );
      }
      return HOME_CARD_WORDS[isPast ? 'billPast' : 'billToday'](first.name);
    };
    return { isShort: false, text: getText(), claimedId: null };
  }
  const dueShort = shorts.filter((entry) =>
    dueBills.some(
      (bill) => bill.billId === entry.itemId && bill.dueOn === entry.dueOn,
    ),
  );
  const unlisted = shorts.filter((entry) => entry.isUnlisted);
  // Anything short is said, so this never gives way to the all-clear line.
  const short = [dueShort, unlisted].find((list) => list.length > 0) ?? shorts;
  if (short.length === 0) return null;
  const claimedId = dueShort.length > 0 || first ? null : short[0].itemId;
  // Short bills that aren't all to pay today are listed only in Things to fix.
  const door: { isFixes?: true } =
    dueShort.length === 0 && (short.length > 1 || first)
      ? { isFixes: true }
      : {};
  if (isHidden)
    return { isShort: false, text: NEEDS_LOOK_WORDS.title, claimedId, ...door };
  const amount = formatCentsShort(
    short.reduce((sum, entry) => sum + entry.shortCents, 0),
  );
  return {
    isShort: true,
    text:
      short.length === 1
        ? COVERAGE_WORDS.billShort(short[0].name, amount)
        : COVERAGE_WORDS.billsShort(short.length, amount),
    claimedId,
    ...door,
  };
}

/** What a change does to how far the plan holds, as one sentence; null when there is nothing to say. */
export function describeHoldsChange(before: Lookahead, after: Lookahead) {
  const blocks = describeHoldsBlocks(before, after);
  const result =
    blocks.length === 0 ? null : blocks.map((block) => block.text).join(' ');
  return result;
}

/** The Horizon warnings Home counts: every payment the pays leave short, and the others due within `HORIZON_WARN_DAYS`. */
export const getHomeHorizonShort = (
  lookahead: Lookahead | null,
  today: number,
) =>
  (lookahead?.horizonShort ?? []).filter(
    ({ kind, dueOn }) =>
      kind === 'pays' || dueOn <= today + HORIZON_WARN_DAYS * DAY_MS,
  );

type ShortProblem = Extract<LookaheadProblem, { kind: 'short' }>;

/** One row of "Things to fix": every short line on one income day together, or one problem that is not tied to a day. */
export type ProblemGroup =
  | { kind: 'day'; on: number; dayKey: string; shorts: ShortProblem[] }
  | { kind: 'single'; on: number; problem: LookaheadProblem }
  | { kind: 'horizon'; on: number; short: HorizonShort }
  | { kind: 'afterIncome'; on: number; names: readonly string[] }
  | {
      kind: 'undated';
      bills: readonly { billId: string; name: string }[];
    };

export type DatedProblemGroup = Exclude<
  ProblemGroup,
  { kind: 'undated' | 'horizon' }
>;

/** The problems soonest first, one group per income day that runs short: the order the summary row and the list it opens both use. */
export function groupProblems(problems: readonly LookaheadProblem[]) {
  const sorted = [...problems].sort((a, b) => a.on - b.on);
  const result = sorted.reduce<DatedProblemGroup[]>((groups, problem) => {
    if (problem.kind !== 'short') {
      return [...groups, { kind: 'single', on: problem.on, problem }];
    }
    const index = groups.findIndex(
      (group) => group.kind === 'day' && group.dayKey === problem.dayKey,
    );
    if (index < 0) {
      return [
        ...groups,
        {
          kind: 'day',
          on: problem.on,
          dayKey: problem.dayKey,
          shorts: [problem],
        },
      ];
    }
    return groups.map((group, at) =>
      at === index && group.kind === 'day'
        ? { ...group, shorts: [...group.shorts, problem] }
        : group,
    );
  }, []);
  return foldAfterIncome(result);
}

const isAfterIncome = (group: DatedProblemGroup) =>
  group.kind === 'single' &&
  group.problem.kind === 'noIncome' &&
  group.problem.reason === 'noIncome';

function foldAfterIncome(groups: DatedProblemGroup[]): DatedProblemGroup[] {
  const after = groups.filter(isAfterIncome);
  if (after.length < 2) return groups;
  const folded: DatedProblemGroup = {
    kind: 'afterIncome',
    on: after[0].on,
    names: after.flatMap((group) =>
      group.kind === 'single' ? [getName(group.problem)] : [],
    ),
  };
  const first = groups.indexOf(after[0]);
  return groups.flatMap((group, at) => {
    if (at === first) return [folded];
    return isAfterIncome(group) ? [] : [group];
  });
}

const getName = (problem: LookaheadProblem) =>
  problem.name === '' ? 'A bill' : problem.name;

/** A day's short lines as one sentence: three in full, then "and N more". With amounts hidden it names what runs short and gives no figure. */
function listShorts(shorts: readonly ShortProblem[], isHidden: boolean) {
  const shown = shorts
    .slice(0, 3)
    .map((item) =>
      isHidden
        ? getName(item)
        : `${getName(item)} ${formatCentsShort(item.shortBy)}`,
    );
  const rest = shorts.length - shown.length;
  const joined =
    rest > 0
      ? `${shown.join(', ')} and ${rest} more`
      : shown.length > 1
        ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`
        : shown[0];
  return `${joined} short`;
}

/** A group as a list row: the day, and what runs short on it. */
export function describeGroupRow(
  group: ProblemGroup,
  today: number,
  isHidden = false,
) {
  if (group.kind === 'undated') {
    return {
      title: FIX_WORDS.needsDate(group.bills.map(({ name }) => name)),
      detail: FIX_WORDS.nothingSetAside(group.bills.length),
    };
  }
  if (group.kind === 'single') return describeProblemRow(group.problem, today);
  if (group.kind === 'horizon') {
    const { short } = group;
    const on = formatDateOrdinalUTC(short.dueOn);
    return short.kind === 'fronted'
      ? {
          title: FIX_WORDS.frontedShort(short.name),
          detail: FIX_WORDS.frontedOn(on, formatDateOrdinalUTC(short.payOn)),
        }
      : {
          title: isHidden
            ? `${short.name} short`
            : FIX_WORDS.short(short.name, formatCentsShort(short.shortCents)),
          detail: FIX_WORDS.runsShortOn(on),
        };
  }
  if (group.kind === 'afterIncome') {
    return {
      title: FIX_WORDS.noIncomeMany(group.names),
      detail: FIX_WORDS.firstDueOn(
        formatNearDayUTC(group.on, today, formatDateOrdinalUTC),
      ),
    };
  }
  const result = {
    title: formatDateOrdinalUTC(group.on),
    detail: listShorts(group.shorts, isHidden),
  };
  return result;
}

/** The first group in a few words, split around its one figure so only the figure is masked: "The plan leaves Rent [$30] short on Nov 1". */
export function describeGroupShort(group: ProblemGroup, isHidden = false) {
  if (group.kind === 'undated') {
    return {
      before: FIX_WORDS.needsDate(group.bills.map(({ name }) => name)),
      figure: null,
      after: '',
    };
  }
  const on = formatDateOrdinalUTC(group.on).replace(/ /g, '\u00a0');
  if (group.kind === 'horizon') {
    const { short } = group;
    if (short.kind === 'fronted') {
      return {
        before: FIX_WORDS.frontedSummary(
          short.name,
          on,
          formatDateOrdinalUTC(short.payOn).replace(/ /g, '\u00a0'),
        ),
        figure: null,
        after: '',
      };
    }
    return isHidden
      ? {
          before: `The plan leaves ${short.name} short on ${on}`,
          figure: null,
          after: '',
        }
      : {
          before: `The plan leaves ${short.name} `,
          figure: formatCentsShort(short.shortCents),
          after: ` short on ${on}`,
        };
  }
  if (group.kind === 'afterIncome') {
    return {
      before: `${group.names[0]} on ${on} and ${group.names.length - 1} more have no income before them`,
      figure: null,
      after: '',
    };
  }
  if (group.kind === 'single') {
    const problem = group.problem;
    if (problem.kind === 'noIncome' && problem.reason === 'short') {
      return isHidden
        ? {
            before: `The plan leaves ${getName(problem)} short on ${on}`,
            figure: null,
            after: '',
          }
        : {
            before: `The plan leaves ${getName(problem)} `,
            figure: formatCentsShort(problem.shortBy),
            after: ` short on ${on}`,
          };
    }
    const before =
      problem.kind === 'noIncome' && problem.reason === 'noPick'
        ? `${getName(problem)} on ${on} comes from a pay that is not before it`
        : `${getName(problem)} on ${on} has no income before it`;
    return { before, figure: null, after: '' };
  }
  if (group.shorts.length > 1) {
    return {
      before: `The plan leaves ${group.shorts.length} things short on ${on}`,
      figure: null,
      after: '',
    };
  }
  const only = group.shorts[0];
  if (isHidden) {
    return {
      before: `The plan leaves ${getName(only)} short on ${on}`,
      figure: null,
      after: '',
    };
  }
  return {
    before: `The plan leaves ${getName(only)} `,
    figure: formatCentsShort(only.shortBy),
    after: ` short on ${on}`,
  };
}

export interface HoldsBlock {
  tone: 'success' | 'warning' | 'info';
  text: string;
  /** The amount inside `text`, so it can be drawn in the warning colour. */
  figure: string | null;
  /** The text says why a one-time pay leaves the bill short. */
  hasNote?: boolean;
  /** A shortfall the plan already had, not one this change causes: drawn as a warning, never counted as the change's. */
  isStanding?: boolean;
  /** The item a standing shortfall is of, so a note about that same item can stand in for it. */
  standingItemId?: string | null;
  /** The item a shortfall this change causes is of. */
  itemId?: string;
  /** The day a warning names, so the card that lists the days can keep it in view. */
  namedOn?: number | null;
  /** The warning is that no pay comes before a bill is due, so a door to the pay that ends sits under it. */
  isIncomeFix?: boolean;
}

/** A problem as the end of "With this change, ...": lower case after the comma, the day short. */
function describeChangeProblem(
  problem: LookaheadProblem,
  more: number,
  isHidden: boolean,
  note: string | null,
  wasCents = 0,
  nowCents = 0,
  incomeEndsOn: number | null = null,
) {
  const name = problem.name === '' ? 'A bill' : problem.name;
  const on = formatDateOrdinalUTC(problem.on);
  const tail =
    more > 0
      ? ` ${more} more ${more === 1 ? 'item needs' : 'items need'} a look.`
      : '';
  if (
    problem.kind === 'noIncome' &&
    problem.reason === 'noIncome' &&
    incomeEndsOn !== null &&
    incomeEndsOn < problem.on
  ) {
    return {
      text: `With this change, ${name} on ${on} falls after your last income day, ${formatDateOrdinalUTC(incomeEndsOn)}.${tail}`,
      figure: null,
    };
  }
  if (problem.kind === 'noIncome' && problem.reason !== 'short') {
    return {
      text: `With this change, ${name} on ${on} ${problem.reason === 'noPick' ? 'is set to come from a pay that is not before it is due' : 'has no income before it is due'}.${tail}`,
      figure: null,
    };
  }
  if (isHidden) {
    return {
      text: `With this change, the plan leaves ${name} short on ${on}.${tail}`,
      figure: null,
    };
  }
  const why = note === null || problem.kind !== 'short' ? '' : `: ${note}`;
  // Already short without the change: only the difference is the change's doing.
  if (wasCents > 0) {
    const figure = formatCents(nowCents);
    return {
      text: `With this change, ${name} goes from ${formatCents(wasCents)} to ${figure} short on ${on}${why}.${tail}`,
      figure,
      hasNote: why !== '',
    };
  }
  const figure = formatCents(problem.shortBy);
  return {
    text: `With this change, the plan leaves ${name} ${figure} short on ${on}${why}.${tail}`,
    figure,
    hasNote: why !== '',
  };
}

const getProblemKey = (problem: LookaheadProblem) =>
  `${problem.kind}:${problem.kind === 'short' ? `${problem.itemId}:${problem.costId ?? ''}` : problem.billId}`;

/** Everything one item is short of under one kind of problem. */
const getShortTotal = (
  problems: readonly LookaheadProblem[],
  of: LookaheadProblem,
) =>
  problems.reduce(
    (sum, problem) =>
      getProblemKey(problem) === getProblemKey(of) && 'shortBy' in problem
        ? sum + problem.shortBy
        : sum,
    0,
  );

export interface CreatedProblem {
  problem: LookaheadProblem;
  /** For a shortfall that already existed and grew: how much more it is short; null for a problem that is new. */
  grewBy: number | null;
}

/**
 * The problems a change creates or makes worse, matched one to one against what the plan already had:
 * a problem is old only when the same item has the same kind on the same day or earlier with at least
 * the same shortfall. A problem on an earlier day, an extra day or a bigger shortfall is the change's.
 */
export function getCreatedProblems(
  before: readonly LookaheadProblem[],
  after: readonly LookaheadProblem[],
): CreatedProblem[] {
  const isAmount = (problem: LookaheadProblem) =>
    problem.kind === 'short' || problem.reason === 'short';
  const shortOf = (problem: LookaheadProblem) =>
    isAmount(problem) && 'shortBy' in problem ? problem.shortBy : 0;
  const biggestFirst = [...after].sort((a, b) => shortOf(b) - shortOf(a));
  const matched = biggestFirst.reduce<{
    used: readonly LookaheadProblem[];
    results: Map<LookaheadProblem, CreatedProblem | null>;
  }>(
    (acc, candidate) => {
      const key = getProblemKey(candidate);
      const open = before
        .filter(
          (entry) =>
            !acc.used.includes(entry) &&
            getProblemKey(entry) === key &&
            entry.on <= candidate.on,
        )
        .sort((a, b) => shortOf(a) - shortOf(b));
      const covers = open.find(
        (entry) => !isAmount(candidate) || shortOf(entry) >= shortOf(candidate),
      );
      const grown = covers ? undefined : open[open.length - 1];
      const taken = covers ?? grown;
      return {
        used: taken ? [...acc.used, taken] : acc.used,
        results: new Map(acc.results).set(
          candidate,
          covers
            ? null
            : {
                problem: candidate,
                grewBy:
                  grown && isAmount(candidate) && isAmount(grown)
                    ? shortOf(candidate) - shortOf(grown)
                    : null,
              },
        ),
      };
    },
    { used: [], results: new Map() },
  );
  return after.flatMap((problem) => matched.results.get(problem) ?? []);
}

/** What a change does to how far the plan holds, as separate blocks: the plan holding is one idea, a shortfall another. */
export function describeHoldsBlocks(
  before: Lookahead,
  after: Lookahead,
  isHidden = false,
  /** Why a pay is short, by its day key ("Freelance payment is one-time and brings $120"). */
  notes: Readonly<Record<string, string>> = {},
): HoldsBlock[] {
  const holds = (): HoldsBlock => {
    const [first] = sortProblems(after.problems);
    if (first) {
      return {
        tone: 'info',
        text:
          first.kind === 'short'
            ? COVERAGE_WORDS.stillShortOf(
                first.name,
                formatDateOrdinalUTC(first.on),
              )
            : COVERAGE_WORDS.stillShort(formatDateOrdinalUTC(first.on)),
        figure: null,
        isStanding: true,
        standingItemId: first.kind === 'short' ? first.itemId : null,
        namedOn: first.on,
      };
    }
    const ends = after.incomeEndsOn;
    const isSame =
      isSameLookahead(before, after) ||
      (before.problems.length === 0 && before.incomeEndsOn === ends);
    const coverage =
      ends === null
        ? COVERAGE_WORDS.clearTail
        : COVERAGE_WORDS.untilIncomeEndsTail(formatDateOrdinalUTC(ends));
    const movedFrom =
      ends !== null &&
      before.problems.length === 0 &&
      before.incomeEndsOn !== null &&
      before.incomeEndsOn !== ends
        ? ` instead of ${formatDateOrdinalUTC(before.incomeEndsOn)}`
        : '';
    return {
      tone: 'success',
      text: isSame
        ? `Your plan still ${coverage}.`
        : `With this change your plan ${coverage}${movedFrom}.`,
      figure: null,
    };
  };
  // "Your plan covers every bill" is never said while a bill or cost is late.
  const settled = () => {
    const block = holds();
    return block.tone === 'success' && isAnythingLate(after) ? [] : [block];
  };
  if (isSameLookahead(before, after)) {
    return after.holdsThrough === null && after.problems.length === 0
      ? []
      : settled();
  }
  const measure = (entry: LookaheadProblem) => ({
    problem: entry,
    wasCents: getShortTotal(before.problems, entry),
    nowCents: getShortTotal(after.problems, entry),
  });
  const found = getCreatedProblems(before.problems, after.problems);
  // A shortfall the change only moves to another day is not news.
  const created = sortProblems(found.map((entry) => entry.problem))
    .map(measure)
    .filter(
      ({ wasCents, nowCents }) => wasCents === 0 || wasCents !== nowCents,
    );
  // One the change shrinks is said too, after anything it makes worse.
  const shrunk = isHidden
    ? []
    : sortProblems([...after.problems])
        .map(measure)
        .filter(({ wasCents, nowCents }) => nowCents < wasCents);
  const isWorse = (entry: (typeof created)[number]) =>
    entry.wasCents === 0 || entry.nowCents > entry.wasCents;
  const worse = created.filter(isWorse);
  const [first] = worse.length > 0 ? worse : shrunk;
  const problem: HoldsBlock[] = first
    ? [
        {
          tone: isWorse(first) ? 'warning' : 'info',
          ...describeChangeProblem(
            first.problem,
            Math.max(0, worse.length - 1),
            isHidden,
            first.problem.kind === 'short'
              ? (notes[first.problem.dayKey] ?? null)
              : null,
            first.wasCents,
            first.nowCents,
            after.incomeEndsOn,
          ),
          namedOn: first.problem.on,
          itemId:
            first.problem.kind === 'short'
              ? first.problem.itemId
              : first.problem.billId,
          isIncomeFix:
            first.problem.kind === 'noIncome' &&
            first.problem.reason === 'noIncome',
        },
      ]
    : [];
  if (problem.length > 0 || after.problems.length > 0) return problem;
  return after.holdsThrough === null && after.problems.length === 0
    ? []
    : settled();
}

/** One problem in a few words, in the plan's terms: "The plan leaves Rent $30 short on Nov 1". */
export function describeProblemShort(problem: LookaheadProblem) {
  const name = problem.name === '' ? 'A bill' : problem.name;
  const on = formatDateOrdinalUTC(problem.on).replace(/ /g, '\u00a0');
  if (problem.kind === 'noIncome' && problem.reason === 'noIncome')
    return `${name} on ${on} has no income before it`;
  if (problem.kind === 'noIncome' && problem.reason === 'noPick')
    return `${name} on ${on} comes from a pay that is not before it`;
  const result = `The plan leaves ${name} ${formatCentsShort(problem.shortBy)} short on ${on}`;
  return result;
}

/** One problem as a list row: what is short or missing, and on which day. */
export function describeProblemRow(problem: LookaheadProblem, today: number) {
  const name = problem.name === '' ? 'A bill' : problem.name;
  const on = formatDateOrdinalUTC(problem.on);
  if (problem.kind === 'noIncome' && problem.reason !== 'short') {
    return {
      title:
        problem.reason === 'noPick'
          ? FIX_WORDS.noPick(name)
          : FIX_WORDS.noIncome(name),
      detail: FIX_WORDS.dueOn(
        formatNearDayUTC(problem.on, today, formatDateOrdinalUTC),
      ),
    };
  }
  return {
    title: FIX_WORDS.short(name, formatCentsShort(problem.shortBy)),
    detail: FIX_WORDS.runsShortOn(on),
  };
}
