import { DEFAULT_PAY_LINE_NAME, PRIORITIES } from '@apps/runway/constants';
import { DAY_MS, daysInUtcMonth } from '@apps/runway/engine/dates';
import { buildComingDays } from '@apps/runway/engine/comingDays';
import { ENVELOPE_ORDER_STEP } from '@apps/runway/engine/engineConstants';
import { settleHourly } from '@apps/runway/engine/hourlyPay';
import { occurrences } from '@apps/runway/engine/schedule';
import { rollForward } from '@apps/runway/lib/budgetDraft';
import type { CreateIncomeInput } from '@apps/runway/store/actions/itemActions';
import { computeLookahead } from '@apps/runway/store/selectors/lookaheadSelectors';
import { computeDraftView } from '@apps/runway/store/selectors/runwaySelectors';
import { getWeekSpend } from '@apps/runway/utils/homeCards';
import {
  hasBankMoney,
  isPickReady,
  toNameKey,
  toPer,
  type SetupAnswers,
  type SetupPick,
} from '@apps/runway/utils/setupAnswers';
import type { DraftKind, StartDraft } from '@apps/runway/utils/startDraft';
import type {
  BillSealed,
  Cents,
  DateOnly,
  EnvelopeSealed,
  FundingRule,
  GoalSealed,
  Hourly,
  MoneyRange,
  OpenVersion,
  PlanItemDoc,
  Priority,
  Schedule,
  Stance,
} from '@apps/runway/types';

export type SetupDrafts = Pick<StartDraft, DraftKind>;

/** The name of an income whose payer was never said. */
export const SETUP_PAY_NAME = 'My pay';
const SETUP_INCOME_ID = 'setup-income';

/** The next date this day of the month falls on, a short month taking its last day. */
const nextMonthDay = (day: number, today: DateOnly): DateOnly => {
  const now = new Date(today);
  const inMonth = (offset: number) => {
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth() + offset;
    return Date.UTC(year, month, Math.min(day, daysInUtcMonth(year, month)));
  };
  const thisMonth = inMonth(0);
  return thisMonth >= today ? thisMonth : inMonth(1);
};

/** A bill's next due date for the day of the month answered. */
export const toBillDueOn = (day: number, today: DateOnly): DateOnly =>
  nextMonthDay(day, today);

/** A pay schedule from the next payday and how often; twice a month pairs that day with the one half a month away. */
export const toPaySchedule = (
  kind: 'weekly' | 'everyOtherWeek' | 'twiceMonthly' | 'monthly',
  nextOn: DateOnly,
): Schedule => {
  const day = new Date(nextOn).getUTCDate();
  if (kind === 'monthly') return { kind, anchor: nextOn, monthDays: [day] };
  if (kind !== 'twiceMonthly') return { kind, anchor: nextOn, monthDays: [] };
  const date = new Date(nextOn);
  const isMonthEnd =
    day === daysInUtcMonth(date.getUTCFullYear(), date.getUTCMonth());
  const pair =
    day <= 15
      ? [day, day === 15 ? 31 : day + 15]
      : isMonthEnd
        ? [15, 31]
        : [day - 15, day];
  return { kind, anchor: nextOn, monthDays: pair };
};

/** Monthly pay on a day of the month; 31 is the last day. */
export const toMonthlySchedule = (day: number, today: DateOnly): Schedule => ({
  kind: 'monthly',
  anchor: nextMonthDay(day, today),
  monthDays: [day],
});

/** The same schedule with its first date moved up to today or later, for answers given days ago. */
const toUpcoming = (schedule: Schedule, today: DateOnly): Schedule => {
  const { anchor, kind, monthDays } = schedule;
  if (anchor === null || anchor >= today) return schedule;
  const next =
    kind === 'twiceMonthly'
      ? Math.min(...monthDays.map((day) => nextMonthDay(day, today)))
      : kind === 'monthly'
        ? nextMonthDay(monthDays[0] ?? new Date(anchor).getUTCDate(), today)
        : rollForward(anchor, kind, today);
  return { ...schedule, anchor: next ?? anchor };
};

/** The setup calculator's hours as a pay keeps them; only a pay that varies was worked out from them. */
const toPayHourly = ({ payKind, hours }: SetupAnswers): Hourly | null =>
  payKind !== 'varies' || !hours?.often
    ? null
    : {
        rateCents: hours.rateCents,
        minutesLow: Math.round(hours.lowHours * 60),
        minutesHigh: Math.round(hours.highHours * 60),
        keepPercent: hours.keepPercent,
      };

const toIncomes = (
  answers: SetupAnswers,
  today: DateOnly,
): SetupDrafts['incomes'] => {
  const { pay, schedule, payAccountId, carried } = answers;
  const payName = answers.payName.trim();
  const finish = (value: CreateIncomeInput) => {
    const upcoming = toUpcoming(value.schedule, today);
    return settleHourly({
      ...value,
      schedule: upcoming,
      startDate: upcoming.anchor ?? today,
    });
  };
  const hourly = toPayHourly(answers);
  const fromCarried = carried.incomes
    .map(({ id, value }, index) => ({
      id,
      value: finish(
        index === 0
          ? {
              ...value,
              sourceName: payName || value.sourceName,
              amount: pay ?? value.amount,
              schedule: schedule ?? value.schedule,
              accountId: payAccountId ?? value.accountId,
              hourly: hourly ?? value.hourly ?? null,
            }
          : value,
      ),
    }))
    .filter(({ value }) => value.amount.highCents > 0);
  if (carried.incomes.length > 0) return fromCarried;
  if (
    pay === null ||
    pay.lowCents <= 0 ||
    pay.highCents <= 0 ||
    !schedule?.anchor
  )
    return [];
  return [
    {
      id: SETUP_INCOME_ID,
      value: finish({
        sourceId: null,
        sourceName: payName || SETUP_PAY_NAME,
        payLineName: DEFAULT_PAY_LINE_NAME,
        amount: pay,
        stanceOverride: null,
        accountId: payAccountId,
        isKeptFree: null,
        hourly,
        schedule,
        ending: { onDate: null, afterCount: null },
        startDate: schedule.anchor,
      }),
    },
  ];
};

/** The funding for an amount answered each paycheck or each month, keeping a carried rhythm that still says the same. */
const toFunding = (
  pick: SetupPick,
  carried: FundingRule | null,
  today: DateOnly,
): FundingRule => {
  if (pick.cents === null && carried !== null) return carried;
  const cadence: FundingRule['cadence'] =
    carried !== null &&
    carried.cadence.kind !== 'none' &&
    toPer(carried) === pick.per
      ? carried.cadence
      : pick.per === 'pay'
        ? { kind: 'everyIncomeDay' }
        : { kind: 'calendar', period: 'monthly', startsOn: today };
  return {
    ...(carried?.sourceId ? { sourceId: carried.sourceId } : {}),
    amount: { kind: 'exact', cents: pick.cents ?? 0 },
    cadence,
  };
};

const toBill = (
  pick: SetupPick,
  carried: BillSealed | null,
  today: DateOnly,
): BillSealed => {
  const cents = pick.cents ?? 0;
  const own = carried?.timing.schedule ?? null;
  const isSameDay =
    own !== null &&
    (pick.dueOn === null ||
      (pick.dueOn === own.anchor &&
        (pick.dueDay === null || pick.dueDay === own.monthDays[0])));
  const kind = own?.kind ?? 'monthly';
  const schedule: Schedule = isSameDay
    ? own
    : {
        ...own,
        kind,
        anchor: pick.dueOn,
        monthDays:
          kind === 'monthly' && pick.dueOn !== null
            ? [pick.dueDay ?? new Date(pick.dueOn).getUTCDate()]
            : [],
      };
  return {
    emoji: null,
    orderIndex: 0,
    groupId: null,
    ending: { onDate: null, afterCount: null },
    fundedBy: { kind: 'suggested' },
    stanceOverride: null,
    ...carried,
    name: pick.name,
    ...(pick.emoji === null ? {} : { emoji: pick.emoji }),
    priority: pick.priority,
    amount:
      carried !== null && cents === carried.amount.highCents
        ? carried.amount
        : { lowCents: cents, highCents: cents },
    timing: { kind: 'date', schedule: toUpcoming(schedule, today) },
  };
};

const toEnvelope = (
  pick: SetupPick,
  carried: EnvelopeSealed | null,
  fromGoal: GoalSealed | null,
  today: DateOnly,
): EnvelopeSealed => ({
  emoji: null,
  orderIndex: 0,
  groupId: null,
  maxCents: null,
  refillBelow: null,
  spillTo: [],
  startingCents: fromGoal?.startingCents ?? null,
  ...carried,
  name: pick.name,
  ...(pick.emoji === null ? {} : { emoji: pick.emoji }),
  priority: pick.priority,
  funding: toFunding(
    pick,
    carried?.funding ?? fromGoal?.funding ?? null,
    today,
  ),
});

const toGoal = (
  pick: SetupPick,
  carried: GoalSealed,
  today: DateOnly,
): GoalSealed => ({
  ...carried,
  name: pick.name,
  ...(pick.emoji === null ? {} : { emoji: pick.emoji }),
  priority: pick.priority,
  funding: toFunding(pick, carried.funding, today),
});

/** A carried item whose own rule needs no amount typed, such as a share of each pay. */
const hasOwnRule = (funding: FundingRule | undefined) =>
  funding !== undefined &&
  funding.cadence.kind !== 'none' &&
  funding.amount.kind !== 'exact';

const UNFUNDED: FundingRule = {
  amount: { kind: 'exact', cents: 0 },
  cadence: { kind: 'none' },
};

/** A name read twice from one document is numbered, since the plan takes each name once. */
const toDistinctNames = <T extends { value: { name: string } }>(
  list: T[],
): T[] => {
  const read = new Set(list.map(({ value }) => toNameKey(value.name)));
  return list.reduce<T[]>((made, entry) => {
    const taken = new Set(made.map(({ value }) => toNameKey(value.name)));
    if (!taken.has(toNameKey(entry.value.name))) return [...made, entry];
    const name = Array.from(
      { length: list.length },
      (_, index) => `${entry.value.name.trim()} ${index + 2}`,
    ).find(
      (next) => !taken.has(toNameKey(next)) && !read.has(toNameKey(next)),
    )!;
    return [...made, { ...entry, value: { ...entry.value, name } }];
  }, []);
};

/** The items the answers make: skipped and unfinished picks are left out, except a goal with a target, which is kept with nothing going into it. A goal with no target (every one not carried from a budget) is an envelope with no limit, which saves the same amount without inventing a target. */
export function toDrafts(answers: SetupAnswers, today: DateOnly): SetupDrafts {
  const { carried } = answers;
  const result: SetupDrafts = {
    incomes: toIncomes(answers, today),
    bills: [],
    envelopes: [],
    goals: [],
  };
  const sorted = answers.picks
    .map((pick) => {
      const find = <T extends { id: string }>(list: T[]) =>
        list.find((entry) => entry.id === pick.carriedId) ?? null;
      const entry = { id: pick.id };
      const goal = pick.kind === 'goal' ? find(carried.goals) : null;
      const hasTarget = goal !== null && goal.value.targetCents > 0;
      if (pick.isSkipped && !hasTarget) return null;
      if (pick.kind === 'bill') {
        const own = find(carried.bills);
        return !isPickReady(pick)
          ? null
          : {
              kind: 'bills' as const,
              entry: {
                ...entry,
                forName: own?.forName,
                forEmoji: own?.forEmoji,
                value: toBill(pick, own?.value ?? null, today),
              },
            };
      }
      const envelope = find(carried.envelopes);
      const own = goal ?? envelope;
      const meta = { forName: own?.forName, forEmoji: own?.forEmoji };
      if (goal !== null && hasTarget) {
        const value = toGoal(pick, goal.value, today);
        return {
          kind: 'goals' as const,
          entry: {
            ...entry,
            ...meta,
            value: pick.isSkipped ? { ...value, funding: UNFUNDED } : value,
          },
        };
      }
      if (pick.cents === null && !hasOwnRule(own?.value.funding)) return null;
      return {
        kind: 'envelopes' as const,
        entry: {
          ...entry,
          ...meta,
          value: toEnvelope(
            pick,
            envelope?.value ?? null,
            goal?.value ?? null,
            today,
          ),
        },
      };
    })
    .filter((made) => made !== null);
  const drafts = sorted.reduce<SetupDrafts>(
    (made, next) => ({
      ...made,
      [next.kind]: [...made[next.kind], next.entry],
    }),
    result,
  );
  return {
    incomes: drafts.incomes,
    bills: toDistinctNames(drafts.bills),
    envelopes: toDistinctNames(drafts.envelopes),
    goals: toDistinctNames(drafts.goals),
  };
}

/** The drafts a plan holding these names would be given: a name it has is skipped, and so is a second of the same name, though one income's lines share theirs. */
export const toNewEntries = (
  drafts: SetupDrafts,
  existing: Record<'sources' | 'bills' | 'envelopes' | 'goals', string[]>,
): SetupDrafts => {
  const unnamed = <T extends { value: { name: string } }>(
    list: T[],
    names: string[],
  ) => {
    const taken = new Set(names.map(toNameKey));
    return list.filter(({ value }, index) => {
      const key = toNameKey(value.name);
      return (
        !taken.has(key) &&
        list.findIndex((other) => toNameKey(other.value.name) === key) === index
      );
    });
  };
  const sources = new Set(existing.sources.map(toNameKey));
  return {
    incomes: drafts.incomes.filter(
      ({ value }) => !sources.has(toNameKey(value.sourceName)),
    ),
    bills: unnamed(drafts.bills, existing.bills),
    envelopes: unnamed(drafts.envelopes, existing.envelopes),
    goals: unnamed(drafts.goals, existing.goals),
  };
};

/** A rule drawing on an income still in the draft (`draft:<name>`), pointed at the source made for it. */
export const mapDraftSource = <F extends { sourceId?: string | null }>(
  funding: F,
  sourceIds: ReadonlyMap<string, string>,
): F => {
  const id = funding.sourceId ?? null;
  if (id === null || !id.startsWith('draft:')) return funding;
  return {
    ...funding,
    sourceId: sourceIds.get(id.slice('draft:'.length)) ?? null,
  };
};

export interface PlanSource {
  id: string;
  name: string;
  lines: { id: string; amount: MoneyRange; schedule: Schedule }[];
}

/** The plan's incomes that the drafts don't say again line for line, to be archived before theirs are written. Only for a plan holding nothing but incomes. */
export const findReplacedSources = (
  sources: PlanSource[],
  drafts: SetupDrafts,
  today: DateOnly,
): PlanSource[] => {
  if (drafts.incomes.length === 0) return [];
  const toLineKey = ({
    amount,
    schedule,
  }: Pick<PlanSource['lines'][number], 'amount' | 'schedule'>) =>
    JSON.stringify([
      amount.lowCents,
      amount.highCents,
      schedule.kind,
      [...schedule.monthDays].sort((a, b) => a - b),
      toUpcoming(schedule, today).anchor,
    ]);
  return sources.filter((source) => {
    const said = drafts.incomes
      .filter(
        ({ value }) => toNameKey(value.sourceName) === toNameKey(source.name),
      )
      .map(({ value }) => toLineKey(value))
      .sort();
    const held = source.lines.map(toLineKey).sort();
    return said.length === 0 || said.join() !== held.join();
  });
};

/** Whether saving these answers records the money already set aside: only a plan with a starting day can hold it. */
const recordsHoldings = ({ heldCents, level }: SetupAnswers) =>
  heldCents !== null || level === 'track' || level === 'link';

export const getCarriedCents = ({ envelopes, goals }: SetupDrafts): Cents =>
  [...envelopes, ...goals].reduce(
    (sum, { value }) => sum + (value.startingCents ?? 0),
    0,
  );

/** What a new envelope or goal holds as a `start` move: with a starting day its own payload can't carry it. */
export const toStartHoldingCents = (
  { startingCents }: { startingCents?: Cents | null },
  startDate: DateOnly | null,
): Cents => (startDate === null ? 0 : (startingCents ?? 0));

export interface HeldItem {
  id: string;
  name: string;
  startingCents: Cents | null;
}

export interface SetupPlanState {
  sources: PlanSource[];
  bills: string[];
  envelopes: HeldItem[];
  goals: HeldItem[];
  startedIds: ReadonlySet<string>;
  isRetry: boolean;
}

/** What saving the drafts still has to do to a plan in this state: incomes to archive (each one's lines first), entries to write, and holdings an earlier try wrote the item for but not the money. */
export function planSetupWrites(
  drafts: SetupDrafts,
  state: SetupPlanState,
  today: DateOnly,
) {
  const isIncomeOnly = [state.bills, state.envelopes, state.goals].every(
    (list) => list.length === 0,
  );
  const replaced = isIncomeOnly
    ? findReplacedSources(state.sources, drafts, today)
    : [];
  const archive = replaced.flatMap(({ id, name, lines }) =>
    [...lines.map((line) => line.id), id].map((itemId) => ({ itemId, name })),
  );
  const kept = state.sources.filter((source) => !replaced.includes(source));
  const keptSources = kept.map(({ name }) => name);
  // A save run again makes no income twice, so rules drawing on one need the source the first try made.
  const sourceIds = new Map(kept.map(({ id, name }) => [toNameKey(name), id]));
  const fresh = toNewEntries(drafts, {
    sources: keptSources,
    bills: state.bills,
    envelopes: state.envelopes.map(({ name }) => name),
    goals: state.goals.map(({ name }) => name),
  });
  const toMissing = (
    holding: 'envelope' | 'goal',
    list: { value: { name: string; startingCents?: Cents | null } }[],
    held: HeldItem[],
  ) =>
    list.flatMap(({ value }) => {
      const found = held.find(
        (item) => toNameKey(item.name) === toNameKey(value.name),
      );
      const amountCents = value.startingCents ?? 0;
      return found &&
        amountCents > 0 &&
        (found.startingCents ?? 0) <= 0 &&
        !state.startedIds.has(found.id)
        ? [{ holding, refId: found.id, amountCents, name: value.name }]
        : [];
    });
  const missingHoldings = state.isRetry
    ? [
        ...toMissing('envelope', drafts.envelopes, state.envelopes),
        ...toMissing('goal', drafts.goals, state.goals),
      ]
    : [];
  return { archive, keptSources, sourceIds, fresh, missingHoldings };
}

/** Whether the money typed pays what falls short and every bill due before payday. A linked bank replaces the typed figure, so it promises nothing there. */
const isShortCovered = (
  answers: SetupAnswers,
  drafts: SetupDrafts,
  shortCents: Cents,
  payOn: DateOnly,
  today: DateOnly,
) => {
  if (answers.heldCents === null || hasBankMoney(answers)) return false;
  const dueCents = drafts.bills.reduce(
    (sum, { value }) =>
      sum +
      value.amount.highCents *
        occurrences(value.timing.schedule, value.ending, today, payOn - DAY_MS)
          .length,
    0,
  );
  return answers.heldCents - getCarriedCents(drafts) - dueCents >= shortCents;
};

/** The picks the plan would not get yet: skipped, or still missing an answer. */
export const getLeftOut = (
  answers: SetupAnswers,
  today: DateOnly,
): SetupPick[] => {
  const drafts = toDrafts(answers, today);
  const added = new Set(
    [...drafts.bills, ...drafts.envelopes, ...drafts.goals].map(({ id }) => id),
  );
  return answers.picks.filter((pick) => !added.has(pick.id));
};

export interface PaycheckRow {
  priority: Priority;
  pickId: string;
  name: string;
  emoji: string | null;
  cents: Cents;
  wantedCents: Cents;
}

export interface PaycheckPreview {
  payOn: DateOnly;
  payCents: Cents;
  isRange: boolean;
  parts: Record<Priority | 'free', Cents>;
  rows: PaycheckRow[];
  /** Only what Home will report as short once saved. */
  shortfalls: { pickId: string; name: string; shortCents: Cents }[];
  /** Gets less than it asks, which Home says nothing about. */
  lesser: { pickId: string; name: string }[];
  isShortCovered: boolean;
  /** Bills due before this payday, which no pay covers. */
  dueBeforePayday: {
    pickId: string;
    name: string;
    cents: Cents;
    dueOn: DateOnly;
  }[];
  /** About what a monthly pay leaves to spend each week: Free to Spend and the Want envelopes over the days to the next. */
  weekCents: Cents | null;
}

/** The documents `commitStartDraft` would write for these drafts, opened. */
const toPlanDocs = (drafts: SetupDrafts, today: DateOnly) => {
  const toItem = (
    id: string,
    kind: PlanItemDoc['kind'],
    parentId: string | null,
    createdAt: number,
  ): PlanItemDoc => ({
    id,
    kind,
    parentId,
    createdAt,
    endedAt: null,
    archivedAt: null,
    heldReleasedOn: null,
    becameItemId: null,
  });
  const toVersion = (
    itemId: string,
    kind: string,
    effectiveFrom: DateOnly,
    createdAt: number,
    payload: unknown,
  ) =>
    ({
      id: `${itemId}-version`,
      itemId,
      kind,
      createdAt,
      effectiveFrom,
      effectiveUntil: null,
      changeId: `${itemId}-change`,
      payload,
    }) as OpenVersion;

  const sourceIds = new Map<string, string>();
  const incomes = drafts.incomes.flatMap(({ id, value }, index) => {
    const key = toNameKey(value.sourceName);
    const isNew = !sourceIds.has(key);
    if (isNew) sourceIds.set(key, `source-${id}`);
    const sourceId = sourceIds.get(key)!;
    const source = {
      item: toItem(sourceId, 'source', null, index),
      version: toVersion(sourceId, 'source', value.startDate, index, {
        name: value.sourceName,
        pairings: [],
      }),
    };
    const line = {
      item: toItem(id, 'payLine', sourceId, index),
      version: toVersion(
        id,
        'payLine',
        value.startDate,
        index,
        settleHourly({
          name: value.payLineName,
          schedule: value.schedule,
          amount: value.amount,
          ending: value.ending,
          stanceOverride: value.stanceOverride,
          accountId: value.accountId,
          pairings: [],
          isKeptFree: null,
          hourly: value.hourly ?? null,
        }),
      ),
    };
    return isNew ? [source, line] : [line];
  });

  const entries = [
    ...drafts.bills.map((entry) => ({ kind: 'bill' as const, ...entry })),
    ...drafts.envelopes.map((entry) => ({
      kind: 'envelope' as const,
      ...entry,
    })),
    ...drafts.goals.map((entry) => ({ kind: 'goal' as const, ...entry })),
  ];
  const items = entries.map(({ id, kind, value }, index) => {
    const orderIndex =
      ENVELOPE_ORDER_STEP *
      entries
        .slice(0, index + 1)
        .filter((other) => other.value.priority === value.priority).length;
    const createdAt = drafts.incomes.length + index;
    return {
      item: toItem(id, kind, null, createdAt),
      version: toVersion(id, kind, today, createdAt, {
        ...value,
        ...('funding' in value
          ? { funding: mapDraftSource(value.funding, sourceIds) }
          : {}),
        orderIndex,
      }),
    };
  });
  const all = [...incomes, ...items];
  return {
    items: all.map(({ item }) => item),
    versions: all.map(({ version }) => version),
  };
};

/** The first payday as Days will show it once the answers are saved: the engine's own draft of it. Null until a pay and a payday are known. */
export function previewFirstPaycheck(
  answers: SetupAnswers,
  today: DateOnly,
  stance: Stance = 'conservative',
): PaycheckPreview | null {
  const drafts = toDrafts(answers, today);
  const { items, versions } = toPlanDocs(drafts, today);
  const coming = buildComingDays(items, versions, today);
  const first = coming[0];
  if (!first) return null;
  const heldByItem = !recordsHoldings(answers)
    ? {}
    : Object.fromEntries(
        [...drafts.envelopes, ...drafts.goals].flatMap(({ id, value }) =>
          (value.startingCents ?? 0) > 0 ? [[id, value.startingCents!]] : [],
        ),
      );
  const view = computeDraftView(
    items,
    versions,
    stance,
    [],
    first.dayKey,
    today,
    heldByItem,
    new Set(),
    '',
    {},
    { isCached: false },
  );
  if (!view) return null;
  const { lines, freeToSpend, moneyCents } = view.draft;
  const entries = [...drafts.bills, ...drafts.envelopes, ...drafts.goals];
  const rows = PRIORITIES.flatMap((priority) =>
    entries
      .filter(({ value }) => value.priority === priority)
      .flatMap(({ id, value }): PaycheckRow[] => {
        const own = lines.filter((line) => line.itemId === id);
        const wantedCents = own.reduce(
          (sum, line) => sum + line.demandCents,
          0,
        );
        const cents = own.reduce((sum, line) => sum + line.cents, 0);
        return wantedCents === 0
          ? []
          : [
              {
                priority,
                pickId: id,
                name: value.name,
                emoji: value.emoji,
                cents,
                wantedCents,
              },
            ];
      }),
  );
  const toPart = (priority: Priority) =>
    lines
      .filter((line) => line.tier === priority)
      .reduce((sum, line) => sum + line.cents, 0);
  const parts = {
    must: toPart('must'),
    should: toPart('should'),
    want: toPart('want'),
    free: freeToSpend.cents,
  };
  const wantSpending = rows
    .filter(
      (row) =>
        row.priority === 'want' &&
        drafts.envelopes.some(({ id }) => id === row.pickId),
    )
    .reduce((sum, row) => sum + row.cents, 0);
  // Home's own walk, so a second pay on the same date is counted as Home counts it.
  const { problems } = computeLookahead(
    { items, versions, openDays: [] },
    {
      stance,
      today,
      heldByItem,
      waitingIds: new Set(),
      settledKey: '',
      billProgress: {},
      startDate: null,
      recentFrom: null,
      comingDays: coming,
      bills: [],
      payments: {},
    },
  );
  const shortfalls = PRIORITIES.flatMap((priority) =>
    entries.filter(({ value }) => value.priority === priority),
  ).flatMap(({ id, value }) => {
    const shortCents = problems.reduce(
      (sum, problem) =>
        problem.kind === 'short' &&
        problem.on === first.on &&
        problem.itemId === id
          ? sum + problem.shortBy
          : sum,
      0,
    );
    return shortCents > 0 ? [{ pickId: id, name: value.name, shortCents }] : [];
  });
  const lesser = rows
    .filter(
      (row) =>
        row.cents < row.wantedCents &&
        !shortfalls.some((entry) => entry.pickId === row.pickId),
    )
    .map(({ pickId, name }) => ({ pickId, name }));
  return {
    payOn: first.on,
    payCents: moneyCents,
    isRange: first.amount.lowCents !== first.amount.highCents,
    parts,
    rows,
    shortfalls,
    lesser,
    isShortCovered: isShortCovered(
      answers,
      drafts,
      shortfalls.reduce((sum, entry) => sum + entry.shortCents, 0),
      first.on,
      today,
    ),
    dueBeforePayday: drafts.bills.flatMap(({ id, value }) => {
      const dueOn = value.timing.schedule.anchor;
      return dueOn !== null && dueOn < first.on
        ? [
            {
              pickId: id,
              name: value.name,
              cents: value.amount.highCents,
              dueOn,
            },
          ]
        : [];
    }),
    weekCents:
      answers.payKind === 'monthly'
        ? getWeekSpend({
            payOn: first.on,
            nextOn: coming.find((day) => day.on > first.on)?.on ?? null,
            freeCents: freeToSpend.cents,
            wantCents: wantSpending,
          })
        : null,
  };
}
