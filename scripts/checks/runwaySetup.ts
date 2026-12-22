import assert from 'node:assert/strict';

import { PRIORITIES } from '@apps/runway/engine/engineConstants';
import { buildComingDays } from '@apps/runway/engine/comingDays';
import { computeDraftView } from '@apps/runway/store/selectors/runwaySelectors';
import {
  applyFoundMoney,
  findRegularMoney,
} from '@apps/runway/utils/findRegularMoney';
import {
  EMPTY_SETUP_ANSWERS,
  addPick,
  getFirstOpenStep,
  getNextStep,
  getPreviousStep,
  getResumeStep,
  getSection,
  getSetupSteps,
  parseSetupAnswers,
  readDeviceSetup,
  removePick,
  setHeld,
  setHours,
  setPay,
  setPayKind,
  setSchedule,
  setStep,
  setWay,
  toRange,
  togglePick,
  updatePick,
  withCarried,
  type SetupAnswers,
  type SetupPick,
} from '@apps/runway/utils/setupAnswers';
import {
  previewFirstPaycheck,
  toBillDueOn,
  toDrafts,
  toPaySchedule,
} from '@apps/runway/utils/setupPlan';
import {
  EMPTY_START_DRAFT,
  type StartDraft,
} from '@apps/runway/utils/startDraft';
import type {
  DateOnly,
  OpenPurchase,
  OpenVersion,
  PlanItemDoc,
  Priority,
} from '@apps/runway/types';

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
  rateCents: 1550,
  lowHours: 60,
  highHours: 80,
  keepPercent: 85,
});
assert.deepEqual(changed.pay, { lowCents: 79100, highCents: 105400 });
assert.equal(setPayKind(changed, 'steady').hours, null);
assert.deepEqual(
  toRange({ rateCents: 2000, lowHours: 10, highHours: 20, keepPercent: 100 }),
  { lowCents: 20000, highCents: 40000 },
);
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
  ...EMPTY_START_DRAFT,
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

/** The draft of a payday from documents numbered the way `commitStartDraft` writes them. */
const afterCommit = (answers: SetupAnswers) => {
  const drafts = toDrafts(answers, today);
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
  drafts.incomes.forEach(({ id, value }) => {
    write(`s-${id}`, 'source', null, value.startDate, {
      name: value.sourceName,
      pairings: [],
    });
    write(id, 'payLine', `s-${id}`, value.startDate, {
      name: value.payLineName,
      schedule: value.schedule,
      amount: value.amount,
      ending: value.ending,
      stanceOverride: value.stanceOverride,
      accountId: value.accountId,
      pairings: [],
      isKeptFree: null,
    });
  });
  const ranks: Record<Priority, number> = { must: 0, should: 0, want: 0 };
  const writeAll = (
    kind: 'bill' | 'envelope' | 'goal',
    list: { id: string; value: { priority: Priority } }[],
  ) =>
    list.forEach(({ id, value }) => {
      ranks[value.priority] += 1;
      write(id, kind, null, today, {
        ...value,
        orderIndex: ranks[value.priority],
      });
    });
  writeAll('bill', drafts.bills);
  writeAll('envelope', drafts.envelopes);
  writeAll('goal', drafts.goals);
  const first = buildComingDays(items, versions, today)[0];
  const held = Object.fromEntries(
    drafts.goals.flatMap(({ id, value }) =>
      answers.heldCents !== null && value.startingCents
        ? [[id, value.startingCents]]
        : [],
    ),
  );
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

const assertMatchesDays = (answers: SetupAnswers) => {
  const preview = previewFirstPaycheck(answers, today)!;
  const draftDay = afterCommit(answers);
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
  [22500, 6667],
);
assert.deepEqual(
  shortPreview.dueBeforePayday.map((entry) => entry.name),
  ['Phone'],
);
assert.equal(shortPreview.weeks, null);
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
assert.equal(
  monthlyPreview.weeks?.reduce((sum, cents) => sum + cents, 0),
  180000,
);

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
  { name: 'Netflix', cents: 1599, dueOn: day('2027-01-09') },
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

console.log('runwaySetup: ok');
