// Every kind of item times every change the preview can be asked about: `npm run check:runway-engine`.
import assert from 'node:assert/strict';
import { mock } from 'node:test';

import { toFiguresInput } from '../../src/apps/runway/engine/figures.ts';
import { DAY_MS } from '../../src/apps/runway/engine/dates.ts';
import {
  getPreviewInputs,
  previewChange,
  previewLookahead,
  previewOverrideCarry,
  previewStanding,
  walkLayeredSteps,
  type PreviewChange,
} from '../../src/apps/runway/store/selectors/previewSelectors.ts';
import {
  getAskedCents,
  readChangeWords,
} from '../../src/apps/runway/utils/changeReading.ts';
import {
  getWalkedPace,
  readGoalPaceIn,
  readReachLine,
  toWalkedParts,
} from '../../src/apps/runway/utils/walkedPace.ts';
import { getShareGoesTo } from '../../src/apps/runway/utils/freedShare.ts';
import { describeHoldsBlocks } from '../../src/apps/runway/utils/lookaheadText.ts';
import { selectLookahead } from '../../src/apps/runway/store/selectors/lookaheadSelectors.ts';
import { runNow } from '../../src/apps/runway/engine/lookahead.ts';
import type { Pace } from '../../src/apps/runway/engine/pace.ts';
import type { RootState } from '../../src/store/index.ts';
import type {
  GoalSealed,
  OpenVersion,
  PlanItemDoc,
  Priority,
} from '../../src/apps/runway/types.ts';

const d = (month: number, day: number) =>
  Date.UTC(month > 6 ? 2026 : 2027, month - 1, day);
const today = d(11, 20);
const later = d(12, 11);
const never = { onDate: null, afterCount: null };
const exact = (cents: number) => ({ lowCents: cents, highCents: cents });
const once = (on: number) => ({ kind: 'once', anchor: on, monthDays: [] });
const weekly = { kind: 'weekly', anchor: d(11, 27), monthDays: [] };
const funding = (cents: number) => ({
  amount: { kind: 'exact', cents },
  cadence: { kind: 'everyIncomeDay' },
});

const bill = (schedule: object) => ({
  name: 'Bill',
  emoji: null,
  priority: 'should',
  orderIndex: 1,
  amount: exact(10_000),
  timing: { kind: 'date', schedule },
  ending: never,
  fundedBy: { kind: 'suggested' },
  stanceOverride: null,
  groupId: null,
  payOnDay: null,
});
const pay = (schedule: object) => ({
  name: 'Pay',
  accountId: null,
  schedule,
  amount: exact(200_000),
  ending: never,
  stanceOverride: null,
  pairings: [],
});
const cost = (id: string, cents: number, on: number) => ({
  id,
  name: id,
  amount: exact(cents),
  schedule: once(on),
  ending: never,
  isOutside: false,
  pricedOn: null,
  endsAfter: null,
  becameBillId: null,
  becameBillOn: null,
  priority: null,
  note: null,
  hasNoDate: false,
});

interface Scheduled {
  schedule?: object;
  timing?: { schedule: object };
}

interface Kind {
  id: string;
  kind: PlanItemDoc['kind'];
  payload: Record<string, unknown>;
  amount: (payload: Scheduled) => object;
  date: (payload: Scheduled) => object;
}

const moveSchedule = (payload: Scheduled) => ({
  schedule: { ...payload.schedule, anchor: later },
});
const moveBill = (payload: Scheduled) => ({
  timing: {
    kind: 'date',
    schedule: { ...payload.timing!.schedule, anchor: later },
  },
});
const KINDS: Kind[] = [
  {
    id: 'bill',
    kind: 'bill',
    payload: bill(weekly),
    amount: () => ({ amount: exact(12_000) }),
    date: moveBill,
  },
  {
    id: 'onceCost',
    kind: 'bill',
    payload: bill(once(d(12, 4))),
    amount: () => ({ amount: exact(12_000) }),
    date: moveBill,
  },
  {
    id: 'envelope',
    kind: 'envelope',
    payload: {
      name: 'Envelope',
      emoji: null,
      priority: 'should',
      orderIndex: 2,
      groupId: null,
      funding: funding(5_000),
      maxCents: null,
      refillBelow: null,
      spillTo: [],
    },
    amount: () => ({ funding: funding(6_000) }),
    date: () => ({}),
  },
  {
    id: 'goal',
    kind: 'goal',
    payload: {
      name: 'Goal',
      emoji: null,
      priority: 'should',
      orderIndex: 3,
      groupId: null,
      funding: funding(5_000),
      targetCents: 100_000,
      targetDate: d(3, 1),
      state: 'active',
    },
    amount: () => ({ targetCents: 120_000 }),
    date: () => ({ targetDate: d(4, 1) }),
  },
  {
    id: 'event',
    kind: 'horizon',
    payload: {
      name: 'Wedding',
      emoji: null,
      happensOn: d(1, 15),
      happensUntil: null,
      priority: 'should',
      orderIndex: 4,
      rest: { kind: 'pays' },
      note: null,
      costs: [cost('venue', 50_000, d(1, 8))],
      state: 'open',
      stateOn: null,
      stateMoney: null,
      links: [],
      goalId: null,
    },
    amount: () => ({ costs: [cost('venue', 70_000, d(1, 8))] }),
    date: () => ({
      happensOn: d(1, 29),
      costs: [cost('venue', 50_000, d(1, 22))],
    }),
  },
  {
    id: 'line',
    kind: 'payLine',
    payload: pay(weekly),
    amount: () => ({ amount: exact(220_000) }),
    date: moveSchedule,
  },
  {
    id: 'oneOff',
    kind: 'payLine',
    payload: pay(once(d(12, 4))),
    amount: () => ({ amount: exact(220_000) }),
    date: moveSchedule,
  },
];

const items: PlanItemDoc[] = [
  { id: 'job', kind: 'source' as const, parentId: null },
  ...KINDS.map(({ id, kind }) => ({
    id,
    kind,
    parentId: kind === 'payLine' ? 'job' : null,
  })),
].map((entry) => ({
  ...entry,
  createdAt: today,
  endedAt: null,
  archivedAt: null,
  heldReleasedOn: null,
  becameItemId: null,
}));
const toVersion = (itemId: string, kind: string, payload: object) =>
  ({
    id: `v_${itemId}`,
    itemId,
    kind,
    createdAt: today,
    effectiveFrom: today,
    effectiveUntil: null,
    payload,
  }) as unknown as OpenVersion;

const stateOf = (without: string | null, over: OpenVersion[] = []) => {
  const input = toFiguresInput({
    today,
    zone: null,
    plan: { startDate: today, stance: 'conservative', trackingPeriods: [] },
    items: items.filter((entry) => entry.id !== without),
    versions: [
      toVersion('job', 'source', { name: 'Job', pairings: [] }),
      ...KINDS.map(({ id, kind, payload }) => toVersion(id, kind, payload)),
    ]
      .filter((entry) => entry.itemId !== without)
      .map((entry) => over.find((one) => one.itemId === entry.itemId) ?? entry),
    days: [],
    records: [],
    moves: [],
    purchases: [],
    needsHome: [],
    cards: [],
    savedAccounts: [],
    accountBalances: [],
    startedPayments: [],
    closing: null,
  } as unknown as Parameters<typeof toFiguresInput>[0]);
  return {
    runway: {
      ...input,
      isLoaded: true,
      isCardsLoaded: true,
      shown: { from: today, closing: null, startDate: today },
      recordsFor: '',
      links: [],
      matchKeys: {},
      matchSources: {},
      closingFor: 'none',
      loadDay: today,
      failedRebuild: null,
    },
  } as unknown as RootState;
};

const version = (kind: Kind, patch: object): PreviewChange =>
  ({
    kind: 'version',
    version: {
      itemId: kind.id,
      kind: kind.kind,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'what-if',
      payload: { ...kind.payload, ...patch },
    },
  }) as unknown as PreviewChange;

const IDLE = { amount: { kind: 'exact', cents: 0 }, cadence: { kind: 'none' } };
const pausePatch = (kind: Kind) => {
  if (kind.kind === 'goal') return { state: 'paused' };
  if (kind.kind === 'envelope') return { funding: IDLE };
  if (kind.kind === 'horizon') return { state: 'calledOff', stateOn: today };
  return {};
};

const getChanges = (kind: Kind): [string, RootState, PreviewChange][] => {
  const state = stateOf(null);
  const added = {
    kind: 'addItem',
    item: items.find((entry) => entry.id === kind.id),
    version: (version(kind, {}) as { version: object }).version,
    heldCents: 0,
  } as unknown as PreviewChange;
  const paused = stateOf(null, [
    toVersion(kind.id, kind.kind, { ...kind.payload, ...pausePatch(kind) }),
  ]);
  const costs: [string, RootState, PreviewChange][] =
    kind.kind === 'horizon'
      ? [
          [
            'add a cost',
            state,
            version(kind, {
              costs: [
                ...(kind.payload.costs as object[]),
                cost('catering', 143_000, d(1, 8)),
              ],
            }),
          ],
        ]
      : [];
  return [
    ...costs,
    ['add', stateOf(kind.id), added],
    ['amount', state, version(kind, kind.amount(kind.payload))],
    ['date', state, version(kind, kind.date(kind.payload))],
    ['priority', state, version(kind, { priority: 'must' })],
    ['pause', state, version(kind, pausePatch(kind))],
    ['resume', paused, version(kind, {})],
    ['end', state, { kind: 'end', itemId: kind.id, endedAt: later }],
    ['delete', state, { kind: 'archive', itemId: kind.id, archivedAt: today }],
  ];
};

mock.timers.enable({ apis: ['Date'], now: today + DAY_MS / 2 });
KINDS.forEach((kind) =>
  getChanges(kind).forEach(([name, state, change]) => {
    assert.doesNotThrow(() => {
      const inputs = getPreviewInputs(state, today);
      const pays = previewChange(inputs, change);
      previewOverrideCarry(
        { ...state.runway, openDays: state.runway.days, today, settledKey: '' },
        change,
      );
      const { before, after } = previewLookahead(state, today, change);
      describeHoldsBlocks(before, after);
      const words = readChangeWords({
        change,
        pays,
        versions: state.runway.versions,
        changedItems: {},
        today,
        isHidden: false,
        standing: previewStanding(state, today, change),
        freeNowCents: 0,
        isNewlyShort: false,
        leadIds: new Set(),
      });
      assert.ok(words.sentence !== undefined);
      getAskedCents(change, kind.id, state.runway.versions);
    }, `${kind.id}: ${name}`);
  }),
);
mock.timers.reset();

// A goal's date comes from what the pays give it, not from what it asks.
const asked = [d(11, 27), d(12, 4)].map((on) => ({
  day: { dayKey: String(on), on },
  cents: 5_000,
}));
const given = (cents: number) =>
  asked.map(({ day }) => ({
    ...day,
    moneyCents: 0,
    freeCents: 0,
    lines: [{ itemId: 'goal', cents, shortBy: 5_000 - cents }],
  }));
const pace = {
  isComplete: false,
  remainingCents: 10_000,
  dayCount: 2,
  neededPerDayCents: 5_000,
  plannedByDateCents: 10_000,
  reachedOn: asked[1].day,
  state: 'onPace' as const,
  targetDate: d(12, 4),
};
const starved = getWalkedPace(pace, toWalkedParts(asked, given(0), 'goal'));
assert.equal(starved.reachedOn, null);
assert.equal(starved.state, 'behind');
assert.equal(starved.plannedByDateCents, 0);
assert.deepEqual(
  getWalkedPace(pace, toWalkedParts(asked, given(5_000), 'goal')),
  pace,
);

// A deleted item's share is said to go where the preview puts it, Free to Spend only when it does.
const freed = (lines: [string, number, number][], freeAfterCents: number) =>
  ({
    names: { gone: { name: 'Camera' }, other: { name: 'Home projects' } },
    effect: {
      freeBeforeCents: 0,
      freeAfterCents,
      shortened: [],
      lines: lines.map(([key, beforeCents, afterCents]) => ({
        key,
        beforeCents,
        afterCents,
      })),
    },
  }) as unknown as Parameters<typeof getShareGoesTo>[0][number];
assert.deepEqual(
  getShareGoesTo(
    [
      freed(
        [
          ['gone', 8_572, 0],
          ['other', 0, 8_572],
        ],
        0,
      ),
    ],
    'gone',
  ),
  ['Home projects'],
);
assert.deepEqual(getShareGoesTo([freed([['gone', 500, 0]], 500)], 'gone'), [
  'Free to Spend',
]);

// The goal's row, its page and its form read one date, whatever the form holds.
const goalKind = KINDS.find(({ id }) => id === 'goal')!;
const goalState = (patch: object) =>
  stateOf(null, [toVersion('goal', 'goal', { ...goalKind.payload, ...patch })]);
const stepsOf = (state: RootState) => selectLookahead(state, today).steps;
const goalOf = (patch: object) =>
  ({ ...goalKind.payload, ...patch }) as unknown as GoalSealed;
const rowPace = (state: RootState, dial: Priority) =>
  readGoalPaceIn(state, today, 'goal', { dial, steps: stepsOf(state) })!;
const formPace = (change: PreviewChange, dial: Priority) => {
  const { layered, after } = runNow(
    walkLayeredSteps(
      stateOf(change.kind === 'addItem' ? 'goal' : null),
      today,
      change,
    ),
  );
  return readGoalPaceIn(layered, today, 'goal', { dial, steps: after.steps })!;
};
const lineOn = (pace: Pace) =>
  pace.reachedOn ? { kind: 'on', on: pace.reachedOn.on } : { kind: 'never' };
const noAsk = () => assert.fail('a walked form reads no asks');
const extra = [{ tier: 'want', cents: 20_000, orderIndex: 1 }] as const;

mock.timers.enable({ apis: ['Date'], now: today + DAY_MS / 2 });
(
  [
    ['as saved', {}, 'want'],
    ['amount changed', { funding: funding(9_000) }, 'want'],
    ['no date', { targetDate: null }, 'want'],
    ['dial on', { priority: 'must', extras: extra }, 'must'],
    ['starved', { funding: funding(5_000), targetCents: 900_000_000 }, 'want'],
  ] as const
).forEach(([name, patch, dial]) => {
  const goal = goalOf(patch);
  const row = rowPace(goalState(patch), dial);
  const added = {
    kind: 'addItem',
    item: items.find((entry) => entry.id === 'goal'),
    version: (version(goalKind, patch) as { version: object }).version,
    heldCents: 0,
  } as unknown as PreviewChange;
  [version(goalKind, patch), added].forEach((change) => {
    const walked = formPace(change, dial);
    assert.deepEqual(walked.reachedOn?.on, row.reachedOn?.on, name);
    assert.deepEqual(
      readReachLine({ goal, walked, asked: noAsk }),
      lineOn(row),
      name,
    );
  });
});
assert.equal(
  rowPace(goalState({ targetCents: 900_000_000 }), 'want').reachedOn,
  null,
);
const saved = rowPace(goalState({}), 'want');
const askedOnly = () => saved;
// A draft or a form with a blank field reads the asks; a change still being walked shows no date.
assert.deepEqual(
  readReachLine({ goal: goalOf({}), walked: null, asked: askedOnly }),
  lineOn(saved),
);
assert.equal(
  readReachLine({
    goal: goalOf({}),
    walked: null,
    asked: () => ({ ...saved, reachedOn: null }),
  }),
  null,
);
assert.deepEqual(
  readReachLine({ goal: goalOf({}), walked: undefined, asked: noAsk }),
  { kind: 'reading' },
);
const rest = {
  funding: { amount: { kind: 'rest' }, cadence: funding(0).cadence },
};
assert.deepEqual(
  readReachLine({ goal: goalOf(rest), walked: undefined, asked: noAsk }),
  { kind: 'rest' },
);
assert.equal(rowPace(goalState(rest), 'want').reachedOn, null);
[{ funding: IDLE }, { state: 'paused' }].forEach((patch) =>
  assert.equal(
    readReachLine({ goal: goalOf(patch), walked: saved, asked: noAsk }),
    null,
  ),
);
assert.equal(
  readReachLine({
    goal: goalOf({}),
    walked: rowPace(goalState({ targetCents: 0 }), 'want'),
    asked: noAsk,
  }),
  null,
);
mock.timers.reset();

console.log('runwayChangeKinds: ok');
