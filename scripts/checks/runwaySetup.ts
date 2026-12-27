import assert from 'node:assert/strict';

import { PRIORITIES } from '@apps/runway/engine/engineConstants';
import { buildComingDays } from '@apps/runway/engine/comingDays';
import { runwaySlice } from '@apps/runway/store/runwaySlice';
import { selectLookahead } from '@apps/runway/store/selectors/lookaheadSelectors';
import { computeDraftView } from '@apps/runway/store/selectors/runwaySelectors';
import {
  applyFoundMoney,
  findRegularMoney,
} from '@apps/runway/utils/findRegularMoney';
import {
  EMPTY_SETUP_ANSWERS,
  dropUnusedWay,
  addPick,
  getAskedPicks,
  getFirstOpenStep,
  getNextStep,
  getPreviousStep,
  getResumeStep,
  getSection,
  getSetupSteps,
  isStepAnswered,
  keepCommitMarks,
  parseSetupAnswers,
  readDeviceSetup,
  removePick,
  setHeld,
  setHours,
  setPay,
  setLevel,
  setPayKind,
  setSchedule,
  setStep,
  setWay,
  toRange,
  togglePick,
  updatePick,
  withCarried,
  type SetupAnswers,
  type SetupHours,
  type SetupPick,
} from '@apps/runway/utils/setupAnswers';
import {
  findReplacedSources,
  getLeftOut,
  mapDraftSource,
  planSetupWrites,
  previewFirstPaycheck,
  toBillDueOn,
  toDrafts,
  toPaySchedule,
  toStartHoldingCents,
  type HeldItem,
  type PlanSource,
  type SetupDrafts,
} from '@apps/runway/utils/setupPlan';
import {
  START_DRAFT_VERSION,
  type StartDraft,
} from '@apps/runway/utils/startDraft';
import {
  toBillValue,
  toEnvelopeValue,
  toGoalValue,
} from '@apps/runway/lib/budgetDraft';
import type {
  BudgetBill,
  BudgetEnvelope,
  BudgetGoal,
} from '@apps/runway/lib/normalizeBudgetReading';
import type {
  DateOnly,
  OpenPurchase,
  OpenVersion,
  PlanItemDoc,
  Priority,
} from '@apps/runway/types';
import type { RootState } from '@/store';

const day = (key: string) => Date.parse(`${key}T00:00:00Z`);
const today = day('2026-12-22');
const open = { canLink: true, isSignedIn: true };

const base = (patch: Partial<SetupAnswers>): SetupAnswers => ({
  ...EMPTY_SETUP_ANSWERS,
  way: 'questions',
  level: 'plan',
  ...patch,
});

const add = (
  answers: SetupAnswers,
  name: string,
  priority: Priority,
  kind: SetupPick['kind'],
  patch: Partial<SetupPick>,
) => {
  const next = addPick(answers, { name, priority, kind });
  return updatePick(next, next.picks.at(-1)!.id, patch);
};

// Steps per path.
(['plan', 'track', 'link'] as const).forEach((level) => {
  (['steady', 'varies', 'monthly'] as const).forEach((payKind) => {
    const steps = getSetupSteps(base({ level, payKind }), open);
    assert.deepEqual(steps, [
      'welcome',
      'use',
      ...(level === 'link' ? ['bank'] : []),
      'payKind',
      'pay',
      ...(payKind === 'monthly' ? [] : ['payday']),
      'first',
      'amounts',
      'have',
      'paycheck',
      ...(level === 'track' ? ['track'] : []),
    ]);
  });
});
assert.ok(
  !getSetupSteps(base({ level: 'link' }), {
    canLink: false,
    isSignedIn: true,
  }).includes('bank'),
);
assert.ok(
  !getSetupSteps(base({ level: 'link', payAccountId: 'a' }), open).includes(
    'have',
  ),
);
assert.equal(getNextStep(base({ level: 'plan' }), open, 'use'), 'payKind');
assert.equal(getPreviousStep(base({ level: 'plan' }), open, 'payKind'), 'use');
assert.equal(getNextStep(base({}), open, 'paycheck'), null);
assert.equal(getSection('welcome'), 0);
assert.equal(getSection('track'), 5);

const budget: SetupAnswers['carried'] = {
  incomes: [
    {
      id: 'i1',
      value: {
        sourceId: null,
        sourceName: 'Cafe',
        payLineName: 'Paycheck',
        amount: { lowCents: 120000, highCents: 120000 },
        stanceOverride: null,
        accountId: null,
        isKeptFree: null,
        schedule: toPaySchedule('everyOtherWeek', day('2027-01-01')),
        ending: { onDate: null, afterCount: null },
        startDate: day('2027-01-01'),
      },
    },
  ],
  bills: [
    {
      id: 'b1',
      value: {
        name: 'Rent',
        emoji: null,
        priority: 'must',
        orderIndex: 0,
        groupId: null,
        amount: { lowCents: 90000, highCents: 90000 },
        timing: {
          kind: 'date',
          schedule: toPaySchedule('monthly', day('2027-01-15')),
        },
        ending: { onDate: null, afterCount: null },
        fundedBy: { kind: 'suggested' },
        stanceOverride: null,
      },
    },
  ],
  envelopes: [],
  goals: [
    {
      id: 'g1',
      value: {
        name: 'Trip',
        emoji: null,
        priority: 'should',
        orderIndex: 0,
        targetCents: 100000,
        targetDate: null,
        funding: {
          amount: { kind: 'exact', cents: 10000 },
          cadence: { kind: 'everyIncomeDay' },
        },
        startingCents: 5000,
        groupId: null,
        state: 'active',
      },
    },
  ],
};

const fromBudget = withCarried(base({ way: 'budget' }), budget);
assert.equal(fromBudget.payKind, 'steady');
assert.equal(fromBudget.picks.length, 2);
assert.deepEqual(getSetupSteps(fromBudget, open), [
  'welcome',
  'budget',
  'use',
  'first',
  'have',
  'paycheck',
]);
assert.equal(toDrafts(fromBudget, today).goals.length, 1);
assert.equal(setWay(fromBudget, 'questions').picks.length, 0);
assert.equal(setWay(fromBudget, 'questions').pay, null);
const withoutRent = removePick(fromBudget, 'b1');
assert.equal(withoutRent.carried.bills.length, 0);

// Going back to the welcome with nothing given offers both ways again.
const onlyBudgetPicked = setWay(EMPTY_SETUP_ANSWERS, 'budget');
assert.equal(dropUnusedWay(onlyBudgetPicked).way, null);
assert.equal(dropUnusedWay(fromBudget).way, fromBudget.way);
const levelPicked = setLevel(onlyBudgetPicked, 'plan');
assert.equal(dropUnusedWay(levelPicked).way, 'budget');

// Resume.
assert.equal(getFirstOpenStep(EMPTY_SETUP_ANSWERS, open), 'welcome');
assert.equal(getFirstOpenStep(base({}), open), 'payKind');
assert.equal(getResumeStep(base({ step: 'pay' }), open), 'pay');
assert.equal(
  getResumeStep(base({ payKind: 'monthly', step: 'payday' }), open),
  'pay',
);

// Coherence.
let changed = setSchedule(
  setPay(base({ payKind: 'steady' }), {
    lowCents: 100000,
    highCents: 100000,
  }),
  toPaySchedule('weekly', day('2026-12-25')),
);
assert.equal(setPayKind(changed, 'varies').pay, null);
assert.equal(setPayKind(changed, 'monthly').schedule, null);
assert.ok(setPayKind(changed, 'monthly').pay);
changed = setHours(setPayKind(changed, 'varies'), {
  often: 'everyOtherWeek',
  rateCents: 1550,
  lowHours: 30,
  highHours: 40,
  keepPercent: 85,
});
assert.deepEqual(changed.pay, { lowCents: 79100, highCents: 105400 });
assert.equal(setPayKind(changed, 'steady').hours, null);

// Hours are a week's; hours saved without how often are still one paycheck's.
const byWeek = { rateCents: 2000, lowHours: 10, highHours: 20 };
const hoursFor = (often: SetupHours['often']) =>
  toRange({ ...byWeek, often, keepPercent: 100 });
assert.deepEqual(hoursFor(null), { lowCents: 20000, highCents: 40000 });
assert.deepEqual(hoursFor('weekly'), { lowCents: 20000, highCents: 40000 });
assert.deepEqual(hoursFor('everyOtherWeek'), {
  lowCents: 40000,
  highCents: 80000,
});
assert.deepEqual(hoursFor('twiceMonthly'), {
  lowCents: 43300,
  highCents: 86700,
});
assert.deepEqual(hoursFor('monthly'), { lowCents: 86700, highCents: 173300 });
const byHours = setHours(base({ payKind: 'varies' }), {
  ...byWeek,
  often: 'weekly',
  keepPercent: 100,
});
assert.deepEqual(byHours.schedule, {
  kind: 'weekly',
  anchor: null,
  monthDays: [],
});
assert.ok(!isStepAnswered('payday', byHours));
const dated = toPaySchedule('weekly', day('2027-01-01'));
assert.equal(
  setHours({ ...byHours, schedule: dated }, byHours.hours!).schedule,
  dated,
);
const oldHours = parseSetupAnswers(
  JSON.stringify({
    ...base({ payKind: 'varies' }),
    savedAt: today,
    hours: { ...byWeek, keepPercent: 85 },
  }),
  today,
);
assert.equal(oldHours?.hours?.often, null);

// A found item takes the lane the setup suggests its name for.
const readItem = {
  amountCents: 1000,
  highCents: null,
  dueOn: null,
  dayOfMonth: 1,
  repeats: null,
  period: null,
  currentCents: null,
  targetCents: null,
  targetDate: null,
  monthlyCents: null,
  forName: null,
  forEmoji: null,
};
const billLane = (name: string) =>
  toBillValue({ ...readItem, name } as unknown as BudgetBill, today).priority;
const envelopeLane = (name: string) =>
  toEnvelopeValue({ ...readItem, name } as unknown as BudgetEnvelope, today)
    .priority;
const goalLane = (name: string) =>
  toGoalValue({ ...readItem, name } as unknown as BudgetGoal, today).priority;
assert.equal(billLane('Gym'), 'want');
assert.equal(billLane('Phone bill'), 'must');
assert.equal(billLane('Water'), 'must');
assert.equal(envelopeLane('Groceries'), 'must');
assert.equal(envelopeLane('eating out'), 'want');
assert.equal(envelopeLane('Gas'), 'should');
assert.equal(goalLane('Emergency fund'), 'should');
assert.equal(goalLane('New bike'), 'want');
const rentChip = { name: 'Rent', emoji: '🏠', kind: 'bill' as const };
const chosen = togglePick(base({}), rentChip, 'must');
assert.equal(chosen.picks.length, 1);
assert.equal(togglePick(chosen, rentChip, 'must').picks.length, 0);
assert.equal(addPick(chosen, { name: ' rent ', priority: 'want' }), chosen);
assert.equal(
  addPick(chosen, { name: 'Car payment', priority: 'want' }).picks[1].kind,
  'bill',
);
assert.equal(
  addPick(chosen, { name: 'Records', priority: 'should' }).picks[1].kind,
  'goal',
);

// Stored answers and the old draft.
const stored = JSON.stringify({ ...chosen, savedAt: today });
assert.equal(parseSetupAnswers(stored, today)?.picks.length, 1);
assert.equal(parseSetupAnswers(stored, today + 8 * 86_400_000), null);
assert.ok(parseSetupAnswers(stored, null));
assert.equal(parseSetupAnswers('{"version":2}', today), null);
assert.equal(parseSetupAnswers('nope', today), null);
const draft: StartDraft = {
  version: START_DRAFT_VERSION,
  step: 'income',
  ...budget,
  savedAt: today,
};
const migrated = readDeviceSetup(null, JSON.stringify(draft), today)!;
assert.equal(migrated.pay?.lowCents, 120000);
assert.equal(migrated.payName, 'Cafe');
assert.equal(migrated.picks.length, 2);
assert.equal(migrated.carried.incomes.length, 1);
assert.equal(getFirstOpenStep(migrated, open), 'have');
assert.ok(parseSetupAnswers(JSON.stringify(migrated), today));
assert.equal(readDeviceSetup(null, null, today), null);

/** The draft of a payday from documents numbered the way `commitSetup` writes them, over the incomes the plan already has. */
const savedPlan = (answers: SetupAnswers, planSources: PlanSource[] = []) => {
  const drafts = toDrafts(answers, today);
  const { fresh, keptSources } = planSetupWrites(
    drafts,
    {
      sources: planSources,
      bills: [],
      envelopes: [],
      goals: [],
      startedIds: new Set(),
      isRetry: false,
    },
    today,
  );
  const kept = planSources.filter(({ name }) => keptSources.includes(name));
  const items: PlanItemDoc[] = [];
  const versions: OpenVersion[] = [];
  const write = (
    id: string,
    kind: PlanItemDoc['kind'],
    parentId: string | null,
    from: DateOnly,
    payload: object,
  ) => {
    items.push({
      id,
      kind,
      parentId,
      createdAt: items.length,
      endedAt: null,
      archivedAt: null,
      heldReleasedOn: null,
      becameItemId: null,
    });
    versions.push({
      id: `v-${id}`,
      itemId: id,
      kind,
      createdAt: versions.length,
      effectiveFrom: from,
      effectiveUntil: null,
      changeId: `c-${id}`,
      payload,
    } as OpenVersion);
  };
  const writeLine = (id: string, parentId: string, value: object) =>
    write(id, 'payLine', parentId, today, {
      name: 'Paycheck',
      ending: { onDate: null, afterCount: null },
      stanceOverride: null,
      accountId: null,
      pairings: [],
      isKeptFree: null,
      ...value,
    });
  kept.forEach((source) => {
    write(source.id, 'source', null, today, {
      name: source.name,
      pairings: [],
    });
    source.lines.forEach((line) =>
      writeLine(line.id, source.id, {
        schedule: line.schedule,
        amount: line.amount,
      }),
    );
  });
  const sourceIds = new Map<string, string>();
  fresh.incomes.forEach(({ id, value }) => {
    const key = value.sourceName.trim().toLowerCase();
    if (!sourceIds.has(key)) {
      sourceIds.set(key, `s-${id}`);
      write(`s-${id}`, 'source', null, value.startDate, {
        name: value.sourceName,
        pairings: [],
      });
    }
    writeLine(id, sourceIds.get(key)!, {
      name: value.payLineName,
      schedule: value.schedule,
      amount: value.amount,
    });
  });
  const ranks: Record<Priority, number> = { must: 0, should: 0, want: 0 };
  const writeAll = (
    kind: 'bill' | 'envelope' | 'goal',
    list: {
      id: string;
      value: { priority: Priority; funding?: { sourceId?: string | null } };
    }[],
  ) =>
    list.forEach(({ id, value }) => {
      ranks[value.priority] += 1;
      write(id, kind, null, today, {
        ...value,
        ...(value.funding
          ? { funding: mapDraftSource(value.funding, sourceIds) }
          : {}),
        orderIndex: ranks[value.priority],
      });
    });
  writeAll('bill', fresh.bills);
  writeAll('envelope', fresh.envelopes);
  writeAll('goal', fresh.goals);
  const isRecorded = answers.heldCents !== null || answers.level !== 'plan';
  const held = Object.fromEntries(
    [...fresh.envelopes, ...fresh.goals].flatMap(({ id, value }) =>
      isRecorded && value.startingCents ? [[id, value.startingCents]] : [],
    ),
  );
  return { items, versions, held };
};

const afterCommit = (answers: SetupAnswers, planSources: PlanSource[] = []) => {
  const { items, versions, held } = savedPlan(answers, planSources);
  const first = buildComingDays(items, versions, today)[0];
  return computeDraftView(
    items,
    versions,
    'conservative',
    [],
    first.dayKey,
    today,
    held,
    new Set(),
    '',
    {},
    { isCached: false },
  )!.draft;
};

const assertMatchesDays = (
  answers: SetupAnswers,
  planSources: PlanSource[] = [],
) => {
  const preview = previewFirstPaycheck(answers, today)!;
  const draftDay = afterCommit(answers, planSources);
  assert.equal(preview.payCents, draftDay.moneyCents);
  PRIORITIES.forEach((tier) =>
    assert.equal(
      preview.parts[tier],
      draftDay.lines
        .filter((line) => line.tier === tier)
        .reduce((sum, line) => sum + line.cents, 0),
    ),
  );
  assert.equal(preview.parts.free, draftDay.freeToSpend.cents);
  assert.equal(
    preview.parts.must +
      preview.parts.should +
      preview.parts.want +
      preview.parts.free,
    preview.payCents,
  );
  return preview;
};

/** What Home's own selector lists as short on the first pay once the answers are saved. */
const homeShorts = (answers: SetupAnswers) => {
  const { items, versions, held } = savedPlan(answers);
  const runway = {
    ...runwaySlice.getInitialState(),
    items,
    versions,
    isItemsLoaded: true,
    isVersionsLoaded: true,
  };
  const { problems } = selectLookahead(
    { runway } as unknown as RootState,
    today,
    held,
  );
  const [first, next] = buildComingDays(items, versions, today);
  const listed = problems.reduce<Record<string, number>>(
    (acc, problem) =>
      problem.kind === 'short' && problem.on === first.on
        ? {
            ...acc,
            [problem.itemId]: (acc[problem.itemId] ?? 0) + problem.shortBy,
          }
        : acc,
    {},
  );
  const beforeNext = problems.flatMap((problem) =>
    problem.on < (next?.on ?? Infinity) && problem.kind !== 'short'
      ? [problem]
      : [],
  );
  return { listed, beforeNext };
};

const assertSaysWhatHomeSays = (answers: SetupAnswers) => {
  const preview = previewFirstPaycheck(answers, today)!;
  const { listed, beforeNext } = homeShorts(answers);
  assert.deepEqual(
    Object.fromEntries(
      preview.shortfalls.map((entry) => [entry.pickId, entry.shortCents]),
    ),
    listed,
  );
  // A bill due before payday has its own line in setup, and Home lists it as a payment no pay comes before.
  const dueEarly = new Set(
    preview.dueBeforePayday.map((entry) => entry.pickId),
  );
  preview.lesser
    .filter((entry) => !dueEarly.has(entry.pickId))
    .forEach((entry) =>
      assert.ok(
        !beforeNext.some(
          (problem) => 'billId' in problem && problem.billId === entry.pickId,
        ),
        `${entry.name} is on Home`,
      ),
    );
  return preview;
};

const weeklyFrom = (pay: number, picks: [string, Priority, number][]) =>
  picks.reduce(
    (answers, [name, priority, cents]) =>
      add(answers, name, priority, 'envelope', { cents }),
    setSchedule(
      setPay(base({ payKind: 'steady' }), { lowCents: pay, highCents: pay }),
      toPaySchedule('everyOtherWeek', day('2027-01-01')),
    ),
  );
const namesOf = (preview: ReturnType<typeof assertSaysWhatHomeSays>) => [
  preview.shortfalls.map((entry) => entry.name),
  preview.lesser.map((entry) => entry.name),
];
const onlyWants = weeklyFrom(100000, [
  ['Groceries', 'must', 85000],
  ['Cat fund', 'should', 20000],
  ['Fun money', 'want', 10000],
]);
assert.deepEqual(namesOf(assertSaysWhatHomeSays(onlyWants)), [
  [],
  ['Cat fund', 'Fun money'],
]);
const onlyMust = weeklyFrom(100000, [['Groceries', 'must', 168000]]);
assert.deepEqual(namesOf(assertSaysWhatHomeSays(onlyMust)), [
  ['Groceries'],
  [],
]);
const bothShort = weeklyFrom(100000, [
  ['Groceries', 'must', 120000],
  ['Cat fund', 'should', 10000],
  ['Fun money', 'want', 10000],
]);
assert.deepEqual(namesOf(assertSaysWhatHomeSays(bothShort)), [
  ['Groceries'],
  ['Cat fund', 'Fun money'],
]);
const billBeforeNext = add(
  weeklyFrom(100000, [['Groceries', 'must', 100000]]),
  'Streaming',
  'want',
  'bill',
  { cents: 5000, dueOn: day('2027-01-10') },
);
assert.deepEqual(namesOf(assertSaysWhatHomeSays(billBeforeNext)), [
  ['Streaming'],
  [],
]);
const nothingShort = weeklyFrom(100000, [['Groceries', 'must', 20000]]);
assert.deepEqual(namesOf(assertSaysWhatHomeSays(nothingShort)), [[], []]);

// Two pays on one date: a bill Home marks short on the second is not one that only "gets less".
const twoPays = withCarried(
  add(
    weeklyFrom(100000, [['Groceries', 'must', 100000]]),
    'Streaming',
    'want',
    'bill',
    { cents: 5000, dueOn: day('2027-01-10') },
  ),
  {
    // The first takes the typed pay; the second keeps its own amount, on the same dates.
    incomes: [
      budget.incomes[0],
      {
        id: 'second',
        value: {
          ...budget.incomes[0].value,
          sourceName: 'Side job',
          amount: { lowCents: 10000, highCents: 10000 },
        },
      },
    ],
    bills: [],
    envelopes: [],
    goals: [],
  },
);
const twoPaysSaved = savedPlan(twoPays);
assert.equal(
  buildComingDays(twoPaysSaved.items, twoPaysSaved.versions, today).filter(
    (entry) => entry.on === day('2027-01-01'),
  ).length,
  2,
);
assert.deepEqual(namesOf(assertSaysWhatHomeSays(twoPays)), [
  ['Groceries', 'Streaming'],
  [],
]);

// Random plans: setup warns about exactly what Home lists for that pay.
const nextRandom = (() => {
  const state = { seed: 20261224 };
  return (below: number) => {
    state.seed = (state.seed * 48271) % 2147483647;
    return state.seed % below;
  };
})();
const seen = { short: 0, lesser: 0, both: 0 };
Array.from({ length: 500 }, () => {
  const payKind = (['steady', 'varies', 'monthly'] as const)[nextRandom(3)];
  const lowCents = 20000 + nextRandom(200000);
  const paid = setSchedule(
    setPay(base({ payKind }), {
      lowCents,
      highCents: payKind === 'varies' ? lowCents + 20000 : lowCents,
    }),
    payKind === 'monthly'
      ? { kind: 'monthly', anchor: day('2026-12-31'), monthDays: [31] }
      : toPaySchedule(
          (['weekly', 'everyOtherWeek'] as const)[nextRandom(2)],
          day('2026-12-25') + nextRandom(10) * 86_400_000,
        ),
  );
  const picked = Array.from({ length: 1 + nextRandom(6) }).reduce<SetupAnswers>(
    (answers, _, index) => {
      const kind = (['bill', 'envelope', 'goal'] as const)[nextRandom(3)];
      return add(answers, `Item ${index}`, PRIORITIES[nextRandom(3)], kind, {
        cents: 1000 + nextRandom(120000),
        ...(kind === 'bill'
          ? { dueOn: today + (1 + nextRandom(60)) * 86_400_000 }
          : {}),
        ...(kind === 'goal' ? { per: 'month' as const } : {}),
      });
    },
    paid,
  );
  const answers =
    nextRandom(3) === 0 ? setHeld(picked, nextRandom(200000)) : picked;
  const preview = assertSaysWhatHomeSays(answers);
  if (preview.shortfalls.length > 0) seen.short += 1;
  if (preview.lesser.length > 0) seen.lesser += 1;
  if (preview.shortfalls.length > 0 && preview.lesser.length > 0)
    seen.both += 1;
});
assert.ok(seen.short > 50 && seen.lesser > 50 && seen.both > 20);

// A steady pay that falls short, with a bill due before it.
let short = setSchedule(
  setPay(base({ payKind: 'steady' }), {
    lowCents: 100000,
    highCents: 100000,
  }),
  toPaySchedule('everyOtherWeek', day('2027-01-01')),
);
short = add(short, 'Rent', 'must', 'bill', {
  cents: 180000,
  dueOn: day('2027-01-15'),
});
short = add(short, 'Phone', 'must', 'bill', {
  cents: 5000,
  dueOn: day('2026-12-28'),
});
short = add(short, 'Groceries', 'must', 'envelope', { cents: 30000 });
short = add(short, 'Savings', 'should', 'goal', {
  cents: 20000,
  per: 'month',
});
short = add(short, 'Gym', 'want', 'bill', { isSkipped: true });
const shortPreview = assertMatchesDays(short);
assert.equal(shortPreview.payOn, day('2027-01-01'));
assert.deepEqual(
  shortPreview.rows.map((row) => [row.name, row.cents, row.wantedCents]),
  [
    ['Rent', 90000, 90000],
    ['Phone', 2500, 2500],
    ['Groceries', 7500, 30000],
    ['Savings', 0, 6667],
  ],
);
assert.deepEqual(
  shortPreview.shortfalls.map((entry) => entry.shortCents),
  [22500],
);
assert.deepEqual(
  shortPreview.lesser.map((entry) => entry.name),
  ['Savings'],
);
assert.deepEqual(
  shortPreview.dueBeforePayday.map((entry) => entry.name),
  ['Phone'],
);
assert.equal(shortPreview.weekCents, null);
assert.equal(toDrafts(short, today).envelopes.length, 2);
assert.equal(toDrafts(short, today).goals.length, 0);

// A range is planned at its low end.
let ranged = setSchedule(
  setPay(base({ payKind: 'varies' }), { lowCents: 80000, highCents: 110000 }),
  toPaySchedule('weekly', day('2026-12-25')),
);
ranged = add(ranged, 'Groceries', 'must', 'envelope', { cents: 10000 });
ranged = add(ranged, 'Fun', 'want', 'envelope', { cents: 5000 });
const rangedPreview = assertMatchesDays(ranged);
assert.ok(rangedPreview.isRange);
assert.equal(rangedPreview.payCents, 80000);
assert.equal(rangedPreview.parts.free, 65000);

// Monthly pay, with a week's share.
let monthly = setSchedule(
  setPay(base({ payKind: 'monthly' }), {
    lowCents: 300000,
    highCents: 300000,
  }),
  { kind: 'monthly', anchor: day('2026-12-31'), monthDays: [31] },
);
monthly = add(monthly, 'Rent', 'must', 'bill', {
  cents: 120000,
  dueOn: toBillDueOn(1, today),
});
monthly = add(monthly, 'Eating out', 'want', 'envelope', {
  cents: 20000,
  per: 'month',
});
const monthlyPreview = assertMatchesDays(monthly);
// 1,800 to spend over the 31 days to the next pay.
assert.equal(monthlyPreview.weekCents, 40600);

// A budget with money already set aside.
assertMatchesDays(setHeld(fromBudget, 200000));

assert.equal(previewFirstPaycheck(base({}), today), null);
assert.deepEqual(
  toPaySchedule('twiceMonthly', day('2027-01-01')).monthDays,
  [1, 16],
);
assert.deepEqual(
  toPaySchedule('twiceMonthly', day('2026-12-31')).monthDays,
  [15, 31],
);
assert.equal(
  setStep(monthly, 'have').step,
  getResumeStep(setStep(monthly, 'have'), open),
);

// Regular money in a linked account.
const charge = (
  merchant: string,
  date: string,
  amountCents: number,
  category: string,
  patch: Partial<OpenPurchase> = {},
) =>
  ({
    id: `${merchant}-${date}`,
    merchant,
    label: null,
    date: day(date),
    amountCents,
    category,
    source: 'link',
    status: 'posted',
    accountId: 'checking',
    pairedWithId: null,
    refundOfId: null,
    paidByCardId: null,
    incomeDayId: null,
    billRef: null,
    needsHome: true,
    assignedBy: null,
    ...patch,
  }) as OpenPurchase;

const pay = (date: string, cents = 214000) =>
  charge('ACME PAYROLL', date, -cents, 'INCOME_WAGES');
const history = [
  pay('2026-11-06'),
  pay('2026-11-20', 209000),
  pay('2026-12-04'),
  pay('2026-12-18'),
  charge('Netflix', '2026-11-09', 1599, 'ENTERTAINMENT_TV_AND_MOVIES'),
  charge('Netflix', '2026-12-09', 1599, 'ENTERTAINMENT_TV_AND_MOVIES'),
  charge('Corner Cafe', '2026-11-09', 900, 'FOOD_AND_DRINK_COFFEE'),
  charge('Corner Cafe', '2026-12-09', 900, 'FOOD_AND_DRINK_COFFEE'),
  charge('Visa', '2026-11-12', 40000, 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT'),
  charge('Visa', '2026-12-12', 40000, 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT'),
  charge('Target', '2026-11-03', 2000, 'GENERAL_MERCHANDISE_SUPERSTORES'),
  charge('Target', '2026-12-03', 9000, 'GENERAL_MERCHANDISE_SUPERSTORES'),
  charge('Shoes', '2026-12-01', -5000, 'GENERAL_MERCHANDISE_SUPERSTORES'),
];
const found = findRegularMoney(history, today);
assert.deepEqual(found.pay, {
  name: 'Acme Payroll',
  amount: { lowCents: 209000, highCents: 214000 },
  schedule: {
    kind: 'everyOtherWeek',
    anchor: day('2027-01-01'),
    monthDays: [],
  },
  accountId: 'checking',
});
assert.deepEqual(found.bills, [
  { name: 'Netflix', cents: 1599, dueOn: day('2027-01-09'), dueDay: 9 },
]);
const applied = applyFoundMoney(
  base({ level: 'link' }),
  found,
  'checking',
  today,
);
assert.equal(applied.payKind, 'varies');
assert.equal(applied.picks.length, 1);
assert.equal(applied.payAccountId, 'checking');
assert.equal(
  findRegularMoney(
    ['2026-10-15', '2026-10-30', '2026-11-15', '2026-11-30', '2026-12-15'].map(
      (date) => pay(date),
    ),
    today,
  ).pay?.schedule.kind,
  'twiceMonthly',
);
assert.equal(
  findRegularMoney(
    ['2026-12-04', '2026-12-11', '2026-12-18'].map((date) => pay(date)),
    today,
  ).pay?.schedule.kind,
  'weekly',
);
assert.equal(
  findRegularMoney([pay('2026-11-01'), pay('2026-12-01')], today).pay?.schedule
    .kind,
  'monthly',
);
assert.equal(findRegularMoney([pay('2026-12-18')], today).pay, null);
assert.equal(
  findRegularMoney([pay('2026-12-04', 100000), pay('2026-12-18')], today).pay,
  null,
);
assert.equal(
  findRegularMoney([pay('2026-09-04'), pay('2026-09-18')], today).pay,
  null,
);
assert.equal(
  findRegularMoney(
    [pay('2026-11-01'), pay('2026-11-10'), pay('2026-12-18')],
    today,
  ).pay,
  null,
);

// Budget + Link: the bank adds to the budget and replaces only the first pay.
const secondJob: SetupAnswers['carried']['incomes'][number] = {
  id: 'i2',
  value: {
    ...budget.incomes[0].value,
    sourceName: 'Tutoring',
    amount: { lowCents: 20000, highCents: 20000 },
  },
};
const twoJobs = withCarried(base({ way: 'budget', level: 'link' }), {
  ...budget,
  incomes: [...budget.incomes, secondJob],
});
const foundRent = {
  name: ' rent ',
  cents: 95000,
  dueOn: day('2026-12-31'),
  dueDay: 31,
};
const linked = applyFoundMoney(
  twoJobs,
  { pay: found.pay, bills: [...found.bills, foundRent] },
  'checking',
  today,
);
assert.deepEqual(
  linked.picks.map((pick) => [pick.name, pick.cents]),
  [
    ['Rent', 90000],
    ['Trip', 10000],
    ['Netflix', 1599],
  ],
);
assert.equal(linked.carried.goals.length, 1);
assert.deepEqual(
  toDrafts(linked, today).incomes.map(({ value }) => [
    value.sourceName,
    value.amount.highCents,
    value.accountId,
  ]),
  [
    ['Cafe', 214000, 'checking'],
    ['Tutoring', 20000, null],
  ],
);
assert.equal(linked.picks[0].dueOn, day('2027-01-15'));
const unticked = applyFoundMoney(
  linked,
  { pay: found.pay, bills: [] },
  'checking',
  today,
);
assert.deepEqual(
  unticked.picks.map((pick) => pick.name),
  ['Rent', 'Trip'],
);
// A missing amount and due day are filled; typed ones are left.
let typed = add(base({ level: 'link' }), 'Netflix', 'want', 'bill', {});
typed = applyFoundMoney(typed, found, 'checking', today);
assert.equal(typed.picks.length, 1);
assert.equal(typed.picks[0].priority, 'want');
assert.equal(typed.picks[0].cents, 1599);
assert.equal(typed.picks[0].dueDay, 9);

// The plan's own incomes: the same is kept, a change replaces it, and neither doubles.
const toSource = (patch: Partial<PlanSource['lines'][number]> = {}) => ({
  id: 'old',
  name: 'My pay',
  lines: [
    {
      id: 'old-line',
      amount: { lowCents: 100000, highCents: 100000 },
      schedule: toPaySchedule('everyOtherWeek', day('2026-12-18')),
      ...patch,
    },
  ],
});
const same = toSource();
const changedPay = toSource({
  amount: { lowCents: 70000, highCents: 70000 },
});
const shortDrafts = toDrafts(short, today);
assert.deepEqual(findReplacedSources([same], shortDrafts, today), []);
assert.deepEqual(findReplacedSources([changedPay], shortDrafts, today), [
  changedPay,
]);
assert.deepEqual(
  findReplacedSources(
    [changedPay],
    toDrafts(base({ payKind: 'steady' }), today),
    today,
  ),
  [],
);
assertMatchesDays(short, [same]);
assertMatchesDays(short, [changedPay]);
// A source cut short after its first line is replaced, so the second is still written.
const bothLines = toDrafts(
  {
    ...twoJobs,
    carried: {
      ...twoJobs.carried,
      incomes: [
        budget.incomes[0],
        { ...secondJob, value: { ...secondJob.value, sourceName: 'Cafe' } },
      ],
    },
  },
  today,
);
const halfSaved = {
  id: 'half',
  name: 'Cafe',
  lines: [{ id: 'half-line', ...bothLines.incomes[0].value }],
};
assert.deepEqual(findReplacedSources([halfSaved], bothLines, today), [
  halfSaved,
]);

// Another kind of pay asks about the first income again and keeps the second job.
const otherKind = setPayKind(twoJobs, 'varies');
assert.equal(otherKind.payName, 'Cafe');
assert.ok(getSetupSteps(otherKind, open).includes('pay'));
assert.deepEqual(
  toDrafts(otherKind, today).incomes.map(({ value }) => value.sourceName),
  ['Tutoring'],
);
assert.deepEqual(
  toDrafts(
    setSchedule(
      setPay(otherKind, { lowCents: 1000, highCents: 2000 }),
      toPaySchedule('weekly', day('2026-12-25')),
    ),
    today,
  ).incomes.map(({ value }) => value.sourceName),
  ['Cafe', 'Tutoring'],
);

// A goal with a target is saved when its amount is skipped or was never given.
const skippedGoal = updatePick(fromBudget, 'g1', { isSkipped: true });
const savedGoal = toDrafts(skippedGoal, today).goals[0].value;
assert.equal(savedGoal.targetCents, 100000);
assert.equal(savedGoal.startingCents, 5000);
assert.equal(savedGoal.funding.cadence.kind, 'none');
const prefilled = toGoalValue(
  {
    name: 'Car',
    targetCents: 500000,
    currentCents: 100000,
    targetDate: null,
    monthlyCents: 20000,
    sourceFile: 'a',
    versions: [],
    own: [],
  },
  today,
);
assert.deepEqual(prefilled.funding.amount, { kind: 'exact', cents: 20000 });
const goalBudget = (value: typeof prefilled) =>
  withCarried(base({ way: 'budget' }), {
    ...budget,
    bills: [],
    goals: [{ id: 'g2', value }],
  });
assert.equal(getAskedPicks(goalBudget(prefilled)).length, 1);
const noTarget = goalBudget({ ...prefilled, targetCents: 0 });
assert.equal(
  toDrafts(noTarget, today).envelopes[0].value.startingCents,
  100000,
);

// Which picks are asked doesn't move while an amount is typed.
const unsaid = goalBudget({
  ...prefilled,
  funding: { amount: { kind: 'exact', cents: 0 }, cadence: { kind: 'none' } },
});
const asked = add(unsaid, 'Fun', 'want', 'envelope', {});
const askedIds = getAskedPicks(asked).map((pick) => pick.id);
assert.equal(askedIds[0], 'g2');
assert.deepEqual(
  getAskedPicks(updatePick(asked, 'g2', { cents: 500 })).map((pick) => pick.id),
  askedIds,
);

// The 31st stays the 31st through a short month.
const february = day('2027-02-01');
const monthEnd = add(base({}), 'Rent', 'must', 'bill', {
  cents: 90000,
  dueOn: toBillDueOn(31, february),
  dueDay: 31,
});
const monthEndBill = toDrafts(monthEnd, february).bills[0].value;
assert.equal(monthEndBill.timing.schedule.anchor, day('2027-02-28'));
assert.deepEqual(monthEndBill.timing.schedule.monthDays, [31]);
const endCharges = ['2026-10-31', '2026-11-30'].map((date) =>
  charge('Storage', date, 5000, 'GENERAL_SERVICES_STORAGE'),
);
const endFound = findRegularMoney(endCharges, today);
assert.deepEqual(
  toDrafts(
    applyFoundMoney(base({ level: 'link' }), endFound, 'checking', today),
    today,
  ).bills[0].value.timing.schedule.monthDays,
  [31],
);

// The preview points a draft income's rule at the source it will make.
const fromSource = goalBudget({
  ...prefilled,
  funding: { ...prefilled.funding, sourceId: 'draft:cafe' },
});
assert.ok(
  assertMatchesDays(fromSource).rows.some(
    (row) => row.name === 'Car' && row.wantedCents > 0,
  ),
);

// A weekly envelope is neither each pay nor each month until one is picked.
const weeklyEnvelope = withCarried(base({ way: 'budget' }), {
  ...budget,
  envelopes: [
    {
      id: 'e1',
      value: {
        name: 'Gas',
        emoji: null,
        priority: 'must',
        orderIndex: 0,
        groupId: null,
        maxCents: null,
        refillBelow: null,
        spillTo: [],
        startingCents: null,
        funding: {
          amount: { kind: 'exact', cents: 3000 },
          cadence: { kind: 'calendar', period: 'weekly', startsOn: today },
        },
      },
    },
  ],
});
assert.equal(weeklyEnvelope.picks.at(-2)!.per, null);
const toGasCadence = (answers: SetupAnswers) =>
  toDrafts(answers, today).envelopes[0].value.funding.cadence;
assert.equal(
  toGasCadence(weeklyEnvelope),
  weeklyEnvelope.carried.envelopes[0].value.funding.cadence,
);
assert.deepEqual(
  toGasCadence(updatePick(weeklyEnvelope, 'e1', { per: 'month' })),
  { kind: 'calendar', period: 'monthly', startsOn: today },
);
assert.ok(parseSetupAnswers(JSON.stringify(weeklyEnvelope), null));

// Answers stored before the new fields still read.
const legacy = JSON.parse(JSON.stringify(fromBudget));
delete legacy.commitStartedAt;
legacy.picks.forEach((pick: Partial<SetupPick>) => {
  delete pick.dueDay;
  delete pick.isAsked;
});
const reread = parseSetupAnswers(legacy, null)!;
assert.equal(reread.commitStartedAt, null);
assert.deepEqual(
  reread.picks.map((pick) => [pick.dueDay, pick.isAsked]),
  [
    [null, false],
    [null, false],
  ],
);

// Twice a month, read on a payday, starts at the next one.
assert.equal(
  findRegularMoney(
    ['2026-10-30', '2026-11-15', '2026-11-30', '2026-12-15'].map((date) =>
      pay(date),
    ),
    day('2026-12-15'),
  ).pay?.schedule.anchor,
  day('2026-12-31'),
);

// Two of a name from one document are both saved.
const twoRents = withCarried(base({ way: 'budget' }), {
  ...budget,
  bills: [budget.bills[0], { ...budget.bills[0], id: 'b2' }],
});
assert.deepEqual(
  assertMatchesDays(twoRents)
    .rows.filter((row) => row.name.startsWith('Rent'))
    .map((row) => row.name),
  ['Rent', 'Rent 2'],
);

// A goal near its target asks the same with the money in the account skipped.
const nearTarget = withCarried(base({ way: 'budget', level: 'track' }), {
  ...budget,
  goals: [
    {
      id: 'g1',
      value: { ...budget.goals[0].value, startingCents: 95000 },
    },
  ],
});
assert.equal(
  assertMatchesDays(nearTarget).rows.find((row) => row.name === 'Trip')
    ?.wantedCents,
  5000,
);

// Everything skipped leaves the income alone.
const allSkipped = short.picks.reduce(
  (next, pick) => updatePick(next, pick.id, { isSkipped: true }),
  short,
);
assert.equal(assertMatchesDays(allSkipped).parts.free, 100000);
const keptSkipped = parseSetupAnswers(
  JSON.stringify({ ...allSkipped, savedAt: today, committedAt: today }),
  today,
);
assert.deepEqual(
  getLeftOut(keptSkipped!, today).map((pick) => pick.id),
  allSkipped.picks.map((pick) => pick.id),
);

// A range with no high end yet is not a pay.
const halfTyped = setPay(
  { ...ranged, step: 'paycheck' },
  { lowCents: 80000, highCents: 0 },
);
assert.ok(!isStepAnswered('pay', halfTyped));
assert.equal(getResumeStep(halfTyped, open), 'pay');
assert.deepEqual(toDrafts(halfTyped, today).incomes, []);

// Money typed covers a shortfall only after what is set aside and every bill due before payday.
const coveredBy = (answers: SetupAnswers, heldCents: number) =>
  previewFirstPaycheck(setHeld(answers, heldCents), today)!.isShortCovered;
const beforePay = 22500 + 5000;
assert.equal(coveredBy(short, beforePay), true);
assert.equal(coveredBy(short, beforePay - 1), false);
assert.equal(
  coveredBy({ ...short, level: 'link', payAccountId: 'a' }, 1_000_000),
  false,
);
const weeklyBill = withCarried(short, {
  incomes: [],
  bills: [
    {
      id: 'w1',
      value: {
        ...budget.bills[0].value,
        name: 'Lessons',
        amount: { lowCents: 4000, highCents: 4000 },
        timing: {
          kind: 'date',
          schedule: toPaySchedule('weekly', day('2026-12-23')),
        },
      },
    },
  ],
  envelopes: [],
  goals: [{ ...budget.goals[0], id: 'w2' }],
});
const weekly = previewFirstPaycheck(weeklyBill, today)!;
const weeklyShort = weekly.shortfalls.reduce(
  (sum, entry) => sum + entry.shortCents,
  0,
);
// Lessons fall due twice before the 1st, and the goal already holds 5000 of the money typed.
const needed = weeklyShort + 2 * 4000 + 5000 + 5000;
assert.equal(coveredBy(weeklyBill, needed), true);
assert.equal(coveredBy(weeklyBill, needed - 1), false);

// The bank's monthly figure fills a typed pick as each month, not each paycheck.
const typedEnvelope = applyFoundMoney(
  add(base({ level: 'link' }), 'Netflix', 'want', 'envelope', {}),
  found,
  'checking',
  today,
);
assert.deepEqual(
  [typedEnvelope.picks[0].cents, typedEnvelope.picks[0].per],
  [1599, 'month'],
);

// A newer edit from another device never unstarts a save.
const savedMarks = { ...short, commitStartedAt: 5, committedAt: 9 };
const merged = keepCommitMarks(short, savedMarks);
assert.deepEqual([merged.commitStartedAt, merged.committedAt], [5, 9]);
assert.equal(keepCommitMarks(short, null), short);
assert.equal(
  keepCommitMarks(short, { ...short, commitStartedAt: 5 }, new Set([5]))
    .commitStartedAt,
  null,
);

// A save cut anywhere and run again ends with every item once and its money once.
interface World {
  sources: PlanSource[];
  bills: string[];
  envelopes: HeldItem[];
  goals: HeldItem[];
  startedIds: string[];
}

const toWrites = (world: World, drafts: SetupDrafts, isRetry: boolean) => {
  const { archive, fresh, missingHoldings } = planSetupWrites(
    drafts,
    { ...world, startedIds: new Set(world.startedIds), isRetry },
    today,
  );
  const holdings = missingHoldings.map(({ refId }) => () => {
    world.startedIds.push(refId);
  });
  const items = (['envelopes', 'goals'] as const).flatMap((list) =>
    fresh[list].flatMap(({ value }) => {
      const id = `${list}-${value.name}`;
      const isByMove = toStartHoldingCents(value, today) > 0;
      const create = () => {
        world[list].push({ id, name: value.name, startingCents: null });
      };
      return isByMove
        ? [create, () => void world.startedIds.push(id)]
        : [create];
    }),
  );
  return [
    ...archive.map(({ itemId }) => () => {
      world.sources = world.sources
        .filter(({ id }) => id !== itemId)
        .map((source) => ({
          ...source,
          lines: source.lines.filter(({ id }) => id !== itemId),
        }));
    }),
    ...holdings,
    ...fresh.incomes.map(({ id, value }) => () => {
      world.sources.push({
        id: `s-${id}`,
        name: value.sourceName,
        lines: [{ id, ...value }],
      });
    }),
    ...fresh.bills.map(({ value }) => () => {
      world.bills.push(value.name);
    }),
    ...items,
  ];
};

const holding = withCarried(base({ way: 'budget', level: 'track' }), {
  ...budget,
  envelopes: [
    {
      id: 'e1',
      value: {
        ...weeklyEnvelope.carried.envelopes[0].value,
        startingCents: 2000,
      },
    },
  ],
});
const holdingDrafts = toDrafts(holding, today);
const emptyWorld = (): World => ({
  sources: [changedPay],
  bills: [],
  envelopes: [],
  goals: [],
  startedIds: [],
});
const writeCount = toWrites(emptyWorld(), holdingDrafts, false).length;
assert.ok(writeCount >= 7);
Array.from({ length: writeCount + 1 }, (_, cut) => cut).forEach((cut) => {
  const world = emptyWorld();
  toWrites(world, holdingDrafts, false)
    .slice(0, cut)
    .forEach((write) => write());
  toWrites(world, holdingDrafts, true).forEach((write) => write());
  assert.deepEqual(world.startedIds.sort(), ['envelopes-Gas', 'goals-Trip']);
  assert.deepEqual(world.bills, ['Rent']);
  assert.deepEqual(
    world.sources.map(({ name }) => name),
    ['Cafe'],
  );
});

// A retry keeps the income the first try made, and a rule drawing on it still names that source.
const { sourceIds: keptIds } = planSetupWrites(
  bothLines,
  {
    sources: bothLines.incomes.map(({ id, value }) => ({
      id: `s-${id}`,
      name: value.sourceName,
      lines: [{ id, ...value }],
    })),
    bills: [],
    envelopes: [{ id: 'e', name: 'Unrelated', startingCents: null }],
    goals: [],
    startedIds: new Set(),
    isRetry: true,
  },
  today,
);
assert.equal(
  mapDraftSource({ sourceId: 'draft:cafe' }, keptIds).sourceId,
  `s-${bothLines.incomes.findLast(({ value }) => value.sourceName === 'Cafe')!.id}`,
);

console.log('runwaySetup: ok');
