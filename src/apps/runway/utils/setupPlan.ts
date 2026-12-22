import { DEFAULT_PAY_LINE_NAME, PRIORITIES } from '@apps/runway/constants';
import { daysInUtcMonth } from '@apps/runway/engine/dates';
import { buildComingDays } from '@apps/runway/engine/comingDays';
import { ENVELOPE_ORDER_STEP } from '@apps/runway/engine/engineConstants';
import { allocate } from '@apps/runway/engine/money';
import { rollForward } from '@apps/runway/lib/budgetDraft';
import type { CreateIncomeInput } from '@apps/runway/store/actions/itemActions';
import { computeDraftView } from '@apps/runway/store/selectors/runwaySelectors';
import {
  isPickReady,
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

const toIncomes = (
  answers: SetupAnswers,
  today: DateOnly,
): SetupDrafts['incomes'] => {
  const { pay, schedule, payAccountId, carried } = answers;
  const payName = answers.payName.trim();
  const finish = (value: CreateIncomeInput) => {
    const upcoming = toUpcoming(value.schedule, today);
    return {
      ...value,
      schedule: upcoming,
      startDate: upcoming.anchor ?? today,
    };
  };
  const fromCarried = carried.incomes.map(({ id, value }, index) => ({
    id,
    value: finish(
      index === 0
        ? {
            ...value,
            sourceName: payName || value.sourceName,
            amount: pay ?? value.amount,
            schedule: schedule ?? value.schedule,
            accountId: payAccountId ?? value.accountId,
          }
        : value,
    ),
  }));
  if (fromCarried.length > 0) return fromCarried;
  if (pay === null || pay.lowCents <= 0 || !schedule?.anchor) return [];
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
  const carriedPer =
    carried?.cadence.kind === 'everyIncomeDay' ? 'pay' : 'month';
  const cadence: FundingRule['cadence'] =
    carried !== null &&
    carried.cadence.kind !== 'none' &&
    carriedPer === pick.per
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
    own !== null && (pick.dueOn === null || pick.dueOn === own.anchor);
  const kind = own?.kind ?? 'monthly';
  const schedule: Schedule = isSameDay
    ? own
    : {
        ...own,
        kind,
        anchor: pick.dueOn,
        monthDays:
          kind === 'monthly' && pick.dueOn !== null
            ? [new Date(pick.dueOn).getUTCDate()]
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
  today: DateOnly,
): EnvelopeSealed => ({
  emoji: null,
  orderIndex: 0,
  groupId: null,
  maxCents: null,
  refillBelow: null,
  spillTo: [],
  startingCents: null,
  ...carried,
  name: pick.name,
  ...(pick.emoji === null ? {} : { emoji: pick.emoji }),
  priority: pick.priority,
  funding: toFunding(pick, carried?.funding ?? null, today),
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

/** The items the answers make: skipped and unfinished picks are left out. A goal with no target (every one not carried from a budget) is an envelope with no limit, which saves the same amount without inventing a target. */
export function toDrafts(answers: SetupAnswers, today: DateOnly): SetupDrafts {
  const { carried } = answers;
  const result: SetupDrafts = {
    incomes: toIncomes(answers, today),
    bills: [],
    envelopes: [],
    goals: [],
  };
  const sorted = answers.picks
    .filter((pick) => !pick.isSkipped)
    .map((pick) => {
      const find = <T extends { id: string }>(list: T[]) =>
        list.find((entry) => entry.id === pick.carriedId) ?? null;
      const entry = { id: pick.id };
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
      const goal = pick.kind === 'goal' ? find(carried.goals) : null;
      const envelope = find(carried.envelopes);
      const own = goal ?? envelope;
      if (pick.cents === null && !hasOwnRule(own?.value.funding)) return null;
      const meta = { forName: own?.forName, forEmoji: own?.forEmoji };
      return goal !== null && goal.value.targetCents > 0
        ? {
            kind: 'goals' as const,
            entry: {
              ...entry,
              ...meta,
              value: toGoal(pick, goal.value, today),
            },
          }
        : {
            kind: 'envelopes' as const,
            entry: {
              ...entry,
              ...meta,
              value: toEnvelope(pick, envelope?.value ?? null, today),
            },
          };
    })
    .filter((made) => made !== null);
  return sorted.reduce<SetupDrafts>(
    (drafts, made) => ({
      ...drafts,
      [made.kind]: [...drafts[made.kind], made.entry],
    }),
    result,
  );
}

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
  shortfalls: { pickId: string; name: string; shortCents: Cents }[];
  /** Bills due before this payday, which no pay covers. */
  dueBeforePayday: {
    pickId: string;
    name: string;
    cents: Cents;
    dueOn: DateOnly;
  }[];
  /** What is left to spend each week of a monthly pay: Free to Spend and the Want envelopes over four. */
  weeks: Cents[] | null;
}

const WEEKS = 4;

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
    const key = value.sourceName.trim().toLowerCase();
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
      version: toVersion(id, 'payLine', value.startDate, index, {
        name: value.payLineName,
        schedule: value.schedule,
        amount: value.amount,
        ending: value.ending,
        stanceOverride: value.stanceOverride,
        accountId: value.accountId,
        pairings: [],
        isKeptFree: null,
      }),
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
      version: toVersion(id, kind, today, createdAt, { ...value, orderIndex }),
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
  const first = buildComingDays(items, versions, today)[0];
  if (!first) return null;
  const heldByItem =
    answers.heldCents === null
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
  const weekKeys = Array.from({ length: WEEKS }, (_, index) => `${index}`);
  return {
    payOn: first.on,
    payCents: moneyCents,
    isRange: first.amount.lowCents !== first.amount.highCents,
    parts,
    rows,
    shortfalls: rows
      .filter((row) => row.cents < row.wantedCents)
      .map((row) => ({
        pickId: row.pickId,
        name: row.name,
        shortCents: row.wantedCents - row.cents,
      })),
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
    weeks:
      answers.payKind === 'monthly'
        ? allocate(
            freeToSpend.cents + wantSpending,
            weekKeys.map(() => 1),
            weekKeys,
          )
        : null,
  };
}
