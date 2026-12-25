import assert from 'node:assert/strict';

import { STANCES } from '@apps/runway/constants';
import { DAY_MS } from '@apps/runway/engine/dates';
import {
  getPlanRoom,
  getRoomAskCents,
  getRoomFreeMonths,
  selectRoomSavedAt,
  type PlanRoomInput,
} from '@apps/runway/store/selectors/planRoomSelectors';
import { selectUsualMonthPlan } from '@apps/runway/store/selectors/usualMonthSelectors';
import {
  buildHomeCards,
  type HomeCardsInput,
} from '@apps/runway/utils/homeCards';
import {
  getPlanPauses,
  getRoomWrites,
  getStartWrite,
} from '@apps/runway/utils/roomWrites';
import { resolveVersion } from '@apps/runway/engine/resolve';
import { planBillPayments } from '@apps/runway/engine/demands';
import type { BillFillFacts } from '@apps/runway/utils/billFill';
import {
  getOwedPayment,
  getRowPayments,
  isOfferedToMark,
  toShownPayments,
} from '@apps/runway/utils/shownPayments';
import type { RootState } from '@/store';
import type {
  PlanItemDoc,
  OpenVersion,
  Priority,
  Schedule,
  Stance,
} from '@apps/runway/types';

const TODAY = Date.UTC(2026, 11, 25);
const PLANS = 400;

// Seeded, so a failing plan can be run again.
let seed = 7;
const random = () => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};
const int = (max: number) => Math.floor(random() * max);
const oneOf = <T>(list: readonly T[]) => list[int(list.length)];
const many = <T>(count: number, make: (index: number) => T) =>
  Array.from({ length: count }, (_, index) => make(index));

const toItem = (
  id: string,
  kind: string,
  parentId: string | null = null,
): PlanItemDoc =>
  ({
    id,
    kind,
    parentId,
    createdAt: 0,
    endedAt: null,
    archivedAt: null,
    heldReleasedOn: null,
    becameItemId: null,
  }) as unknown as PlanItemDoc;

const toVersion = (
  itemId: string,
  kind: string,
  payload: object,
  effectiveFrom = TODAY - 60 * DAY_MS,
  createdAt = 0,
): OpenVersion =>
  ({
    id: `${itemId}-${effectiveFrom}-${createdAt}`,
    itemId,
    kind,
    createdAt,
    effectiveFrom,
    effectiveUntil: null,
    changeId: 'made',
    payload,
  }) as unknown as OpenVersion;

const schedule = (kind: Schedule['kind']): Schedule => ({
  kind,
  anchor: TODAY + int(40) * DAY_MS,
  monthDays:
    kind === 'twiceMonthly' ? [1, 15] : kind === 'monthly' ? [1 + int(28)] : [],
  intervalMonths: null,
});

const range = (base: number) => {
  const low = 100 + int(base);
  return {
    lowCents: low,
    highCents: random() < 0.3 ? low + int(base) : low,
  };
};

const anyPriority = () => oneOf<Priority>(['must', 'should', 'want']);
const never = { onDate: null, afterCount: null };

const makeFunding = () => {
  const roll = random();
  if (roll < 0.55) {
    return {
      amount: { kind: 'exact', cents: int(30_000) },
      cadence: { kind: 'everyIncomeDay' },
    };
  }
  if (roll < 0.75) {
    return {
      amount: { kind: 'exact', cents: int(40_000) },
      cadence: {
        kind: 'calendar',
        period: oneOf(['weekly', 'monthly', 'every2Weeks', 'yearly']),
        startsOn: null,
      },
    };
  }
  if (roll < 0.85) {
    return {
      amount: { kind: 'rest' },
      cadence: { kind: 'everyIncomeDay' },
    };
  }
  return {
    amount: { kind: 'exact', cents: 0 },
    cadence: { kind: 'none' },
  };
};

const makeExtras = () =>
  random() < 0.2
    ? [
        {
          tier: oneOf<Priority>(['should', 'want']),
          cents: 100 + int(5_000),
          orderIndex: 9,
        },
      ]
    : null;

const makePlan = () => {
  const items: PlanItemDoc[] = [];
  const versions: OpenVersion[] = [];
  const add = (
    id: string,
    kind: string,
    payload: object,
    parentId: string | null = null,
  ) => {
    items.push(toItem(id, kind, parentId));
    versions.push(toVersion(id, kind, payload));
  };
  const hasNoPay = random() < 0.03;
  if (!hasNoPay) {
    add('source', 'source', { name: 'Job', pairings: [] });
    many(1 + int(2), (index) =>
      add(
        `pay${index}`,
        'payLine',
        {
          name: 'Pay',
          schedule: schedule(
            index === 0
              ? oneOf(['everyOtherWeek', 'monthly', 'weekly', 'twiceMonthly'])
              : oneOf(['once', 'monthly']),
          ),
          amount: range(250_000),
          ending: never,
          stanceOverride: null,
          accountId: null,
          pairings: [],
          isKeptFree: null,
          hourly:
            random() < 0.2
              ? {
                  rateCents: 2_000,
                  minutesLow: 1_200,
                  minutesHigh: 2_400,
                  keepPercent: 80,
                }
              : null,
        },
        'source',
      ),
    );
  }
  many(int(6), (index) =>
    add(`bill${index}`, 'bill', {
      name: `Bill ${index}`,
      emoji: null,
      priority: anyPriority(),
      orderIndex: index,
      amount: range(60_000),
      timing: {
        kind: 'date',
        schedule: schedule(
          oneOf(['monthly', 'monthly', 'weekly', 'everyOtherWeek', 'once']),
        ),
      },
      ending: never,
      fundedBy: { kind: 'suggested' },
      stanceOverride: random() < 0.15 ? oneOf(STANCES) : null,
      groupId: null,
    }),
  );
  // A price change ahead, so a pause has more than one stretch to write.
  versions
    .filter((version) => version.kind === 'bill' && random() < 0.2)
    .forEach((version) =>
      versions.push(
        toVersion(
          version.itemId,
          'bill',
          { ...version.payload, amount: range(60_000) },
          TODAY + (1 + int(90)) * DAY_MS,
          1,
        ),
      ),
    );
  many(int(5), (index) =>
    add(`envelope${index}`, 'envelope', {
      name: `Envelope ${index}`,
      emoji: null,
      priority: anyPriority(),
      orderIndex: index,
      funding: makeFunding(),
      maxCents: random() < 0.15 ? 5_000 : null,
      refillBelow: null,
      groupId: null,
      spillTo: [],
      extras: makeExtras(),
    }),
  );
  many(int(4), (index) =>
    add(`goal${index}`, 'goal', {
      name: `Goal ${index}`,
      emoji: null,
      priority: anyPriority(),
      orderIndex: index,
      targetCents: 10_000 + int(500_000),
      targetDate: random() < 0.5 ? TODAY + (20 + int(300)) * DAY_MS : null,
      funding: makeFunding(),
      state: random() < 0.15 ? 'paused' : 'active',
      groupId: null,
      extras: makeExtras(),
    }),
  );
  // Nothing today and an amount from a few days on, which a usual month already reads.
  versions
    .filter((version) => version.kind !== 'payLine' && random() < 0.15)
    .forEach((version) => {
      const nothing =
        version.kind === 'bill'
          ? { amount: { lowCents: 0, highCents: 0 } }
          : version.kind === 'envelope' || version.kind === 'goal'
            ? {
                funding: {
                  amount: { kind: 'exact', cents: 0 },
                  cadence: { kind: 'none' },
                },
                extras: null,
              }
            : null;
      if (nothing === null) return;
      versions.push(
        toVersion(
          version.itemId,
          version.kind,
          version.payload,
          TODAY + 3 * DAY_MS,
          2,
        ),
      );
      Object.assign(version, { payload: { ...version.payload, ...nothing } });
    });
  return { items, versions };
};

const toInput = (
  items: PlanItemDoc[],
  versions: OpenVersion[],
  rest: Pick<
    PlanRoomInput,
    'stance' | 'horizonMonthCents' | 'eventGoalIds' | 'assignedByItem'
  >,
): PlanRoomInput => ({
  ...rest,
  usual: selectUsualMonthPlan.resultFunc(items, versions, TODAY),
  notBegun: new Set(),
  waitingIds: new Set(),
  versions,
  today: TODAY,
});

/** The versions after a save, as the listener would hand them back. */
const save = (
  versions: OpenVersion[],
  picks: { id: string; kind: 'bill' | 'envelope' | 'goal' }[],
) => [
  ...versions,
  ...getRoomWrites(versions, picks, TODAY).flatMap(
    ({ itemId, kind, stretches }) =>
      stretches.map((stretch) => ({
        ...toVersion(
          itemId,
          kind,
          stretch.payload,
          stretch.effectiveFrom,
          1_000,
        ),
        changeId: 'room_check',
        effectiveUntil: stretch.effectiveUntil,
      })),
  ),
];

const totals = {
  over: 0,
  options: 0,
  saves: 0,
  varied: 0,
  hourly: 0,
  later: 0,
};

many(PLANS, (planIndex) => {
  const { items, versions } = makePlan();
  const rest = {
    stance: oneOf<Stance>(STANCES),
    horizonMonthCents: random() < 0.3 ? int(20_000) : 0,
    eventGoalIds: new Set(random() < 0.2 ? ['goal0'] : []),
    assignedByItem: Object.fromEntries(
      items.map(({ id }) => [id, random() < 0.3 ? int(8_000) : 0]),
    ),
  };
  const input = toInput(items, versions, rest);
  const room = getPlanRoom(input);
  const label = `plan ${planIndex}`;
  totals.over += room.isOver ? 1 : 0;
  totals.varied += input.usual.bills.some(
    ({ version }) =>
      version.payload.amount.lowCents !== version.payload.amount.highCents,
  )
    ? 1
    : 0;
  totals.hourly += versions.some(
    (version) => version.kind === 'payLine' && version.payload.hourly !== null,
  )
    ? 1
    : 0;
  assert.equal(
    room.isOver,
    room.payCents !== null && room.askCents - room.payCents >= 100,
    label,
  );

  const mustIds = new Set(
    versions.flatMap((version) =>
      'priority' in version.payload && version.payload.priority === 'must'
        ? [version.itemId]
        : [],
    ),
  );
  room.options.forEach((option) => {
    assert.ok(!mustIds.has(option.id), `${label}: a Must is offered`);
    assert.ok(
      !(option.kind === 'goal' && rest.eventGoalIds.has(option.id)),
      `${label}: an event goal is offered`,
    );
    assert.ok(option.step === 'want' || option.kind === 'goal', label);
  });

  const check = (picks: typeof room.options) => {
    if (picks.length === 0) return;
    const ids = new Set(picks.map(({ id }) => id));
    const after = getPlanRoom(toInput(items, save(versions, picks), rest));
    assert.equal(
      after.askCents,
      getRoomAskCents(input, ids),
      `${label}: the page and the saved plan differ for ${[...ids]}`,
    );
    assert.equal(after.payCents, room.payCents, `${label}: pay changed`);
    getRoomWrites(versions, picks, TODAY).forEach(({ itemId }) =>
      assert.ok(!mustIds.has(itemId), `${label}: a Must is written`),
    );
    totals.saves += 1;

    const saved = save(versions, picks);
    const pauses = getPlanPauses(items, saved, TODAY);
    assert.deepEqual(
      new Set(pauses.map(({ itemId }) => itemId)),
      new Set([
        ...ids,
        // A goal already paused on its own page is listed with them.
        ...getPlanPauses(items, versions, TODAY).map(({ itemId }) => itemId),
      ]),
      `${label}: a pause is not listed as paused`,
    );
    const started = [
      ...saved,
      ...pauses.flatMap(({ itemId, kind, stretches }) =>
        stretches.map((stretch) => ({
          ...toVersion(
            itemId,
            kind,
            stretch.payload,
            stretch.effectiveFrom,
            2_000,
          ),
          changeId: 'roomBack_check',
          effectiveUntil: stretch.effectiveUntil,
        })),
      ),
    ];
    assert.deepEqual(
      getPlanPauses(items, started, TODAY),
      [],
      `${label}: still paused`,
    );
    picks.forEach(({ id }) =>
      // Today and every later day an amount was set to change.
      [TODAY, ...versions.map((version) => version.effectiveFrom)]
        .filter((day) => day >= TODAY)
        .forEach((day) => {
          const read = (list: OpenVersion[]) =>
            resolveVersion(
              list.filter((version) => version.itemId === id),
              id,
              day,
            )?.payload;
          assert.deepEqual(
            read(started),
            read(versions),
            `${label}: ${id} does not come back on ${day}`,
          );
        }),
    );
  };
  room.options.forEach((option) => {
    totals.options += 1;
    totals.later += versions.some(
      (version) => version.itemId === option.id && version.createdAt === 2,
    )
      ? 1
      : 0;
    const after = getPlanRoom(toInput(items, save(versions, [option]), rest));
    assert.equal(
      room.askCents - after.askCents,
      option.freesCents,
      `${label}: ${option.id} does not free what it says`,
    );
  });
  check(room.options.filter(() => random() < 0.5));
  check(room.options);
});

assert.ok(totals.over > 50 && totals.over < PLANS, `over ${totals.over}`);
assert.ok(totals.options > 300, `options ${totals.options}`);
assert.ok(totals.later > 20, `offered with a later amount ${totals.later}`);
assert.ok(totals.varied > 50 && totals.hourly > 30, 'kinds of pay and bill');

// Pay with no monthly figure says nothing.
const noFigure = getPlanRoom(
  toInput(
    [toItem('source', 'source'), toItem('pay', 'payLine', 'source')],
    [
      toVersion('source', 'source', { name: 'Job', pairings: [] }),
      toVersion('pay', 'payLine', {
        name: 'Tips',
        schedule: schedule('irregular' as Schedule['kind']),
        amount: { lowCents: 1, highCents: 1 },
        ending: never,
        pairings: [],
      }),
    ],
    {
      stance: 'conservative',
      horizonMonthCents: 500_000,
      eventGoalIds: new Set(),
      assignedByItem: {},
    },
  ),
);
assert.equal(noFigure.isOver, false);
assert.equal(noFigure.payCents, null);

assert.equal(getRoomFreeMonths(10_000, 1_000, 200_000), 10);
assert.equal(getRoomFreeMonths(2_000, 1_000, 200_000), null);
assert.equal(getRoomFreeMonths(900_000, 30_000, 200_000), null);
assert.equal(getRoomFreeMonths(null, 1_000, 200_000), null);

const savedAt = (ids: [string, number][]) =>
  selectRoomSavedAt({
    runway: {
      versions: ids.map(([changeId, createdAt]) => ({ changeId, createdAt })),
    },
  } as unknown as RootState);
assert.equal(savedAt([['made', 1]]), null);
assert.equal(savedAt([['room_a', 2]]), 2);
assert.equal(
  savedAt([
    ['room_a', 2],
    ['roomUndo_b', 3],
  ]),
  null,
);

const NOTHING: HomeCardsInput = {
  today: TODAY,
  isHidden: false,
  isAskNew: false,
  level: 'plan',
  freeCents: 0,
  hasConfirmedPay: true,
  openPays: [],
  skippedPays: [],
  reconnects: [],
  notShared: [],
  problems: [],
  billShorts: [],
  hasSpare: false,
  horizonShort: [],
  undated: [],
  incomeEndsOn: null,
  notices: [],
  dueBills: [],
  dueCosts: [],
  autoChecks: [],
  subscriptionTasks: [],
  dueCards: [],
  halfPay: null,
  comingUp: [],
  payMoves: null,
  cardMoves: [],
  emailConfirm: null,
  overdueEmails: 0,
  toPlace: 0,
  placeable: 0,
  purchasesSince: [],
  doneForYou: null,
  isMainAccountAsked: false,
  isPaySplit: false,
  unheldIds: [],
  ruleIds: [],
  draftKind: null,
  isPrioritiesAsked: false,
  horizonNudge: null,
  isTrackInvited: false,
  isBankBackedNew: false,
  isSettingsMovedNew: false,
  skippedPicks: [],
  roomGapCents: 0,
  roomSavedAt: null,
  closedIds: [],
};
const cardsOf = (extra: Partial<HomeCardsInput>) =>
  buildHomeCards({ ...NOTHING, ...extra }).cards;

assert.deepEqual(cardsOf({}), []);
const [over] = cardsOf({ roomGapCents: 46_000, roomSavedAt: 5 });
assert.equal(over.kind, 'planRoom');
assert.equal(over.need, 'act');
assert.match(over.title, /\$460/);
assert.deepEqual(over.closeIds, []);
assert.deepEqual(
  cardsOf({
    roomGapCents: 46_000,
    skippedPays: [{ dayKey: 'd', on: TODAY - DAY_MS, shortCents: 100 }],
  }).map(({ kind }) => kind),
  ['paySkipped', 'planRoom'],
);
const hidden = cardsOf({ isHidden: true, roomGapCents: 46_000 });
assert.equal(hidden.length, 1);
assert.doesNotMatch(JSON.stringify(hidden[0]), /460|46000|over your pay/);
assert.deepEqual(hidden[0].action, { door: 'findRoom', reveals: true });
const [fits] = cardsOf({ roomSavedAt: 5 });
assert.equal(fits.kind, 'roomFits');
assert.deepEqual(fits.closeIds, ['roomFits:5']);
assert.deepEqual(cardsOf({ roomSavedAt: 5, closedIds: ['roomFits:5'] }), []);
assert.equal(cardsOf({ roomSavedAt: 9, closedIds: ['roomFits:5'] }).length, 1);

// A card for every act plus the fits card: it waits in the last one rather than dropping.
const busy = cardsOf({
  roomSavedAt: 5,
  skippedPays: many(8, (index) => ({
    dayKey: `d${index}`,
    on: TODAY - DAY_MS,
    shortCents: 100,
  })),
});
assert.ok(
  busy.some((card) => card.more.some(({ kind }) => kind === 'roomFits')),
  'the fits card drops off a full Home',
);

// Paused on an item's own page reads the same: a bill at zero for a while, an envelope nothing goes into, a goal.
const ownPause = (
  kind: 'bill' | 'envelope' | 'goal',
  before: object,
  after: object,
) =>
  getPlanPauses(
    [toItem('own', kind)],
    [
      toVersion('own', kind, { name: 'Own', ...before }),
      toVersion('own', kind, { name: 'Own', ...after }, TODAY, 1),
    ],
    TODAY,
  )[0];
const amountOf = (cents: number) => ({
  amount: { lowCents: cents, highCents: cents },
});
const funding = (cents: number) => ({
  funding: {
    amount: { kind: 'exact', cents },
    cadence: { kind: cents === 0 ? 'none' : 'everyIncomeDay' },
  },
});
[
  ownPause('bill', amountOf(900), amountOf(0)),
  ownPause('envelope', funding(900), funding(0)),
].forEach((pause) => {
  assert.equal(pause.isFromRoom, false);
  assert.match(JSON.stringify(pause.stretches[0].payload), /900/);
});
assert.equal(
  ownPause('goal', { state: 'active' }, { state: 'paused' }).kind,
  'goal',
);
assert.equal(ownPause('envelope', funding(0), funding(0)), undefined);

// A rename set for later while paused stays, and only the amount comes back.
const renamed = [
  toVersion('own', 'envelope', { name: 'Own', ...funding(900) }),
  {
    ...toVersion('own', 'envelope', { name: 'Own', ...funding(0) }, TODAY, 1),
    changeId: 'room_x',
  },
  toVersion(
    'own',
    'envelope',
    { name: 'Later name', ...funding(0) },
    TODAY + 30 * DAY_MS,
    2,
  ),
];
const ownItems = [toItem('own', 'envelope')];
const write = getStartWrite(ownItems, renamed, 'own', TODAY);
assert.ok(write);
const shown = write.stretches.map(({ effectiveFrom, payload }) => [
  effectiveFrom,
  (payload as { name: string }).name,
  (payload as unknown as ReturnType<typeof funding>).funding.amount.cents,
]);
assert.deepEqual(shown, [
  [TODAY, 'Own', 900],
  [TODAY + 30 * DAY_MS, 'Later name', 900],
]);
// Its Undo puts back what the tap found, read at tap time.
assert.deepEqual(
  write.back.map(({ payload }) => (payload as { name: string }).name),
  ['Own', 'Later name'],
);
assert.deepEqual(
  write.back.map(
    ({ payload }) =>
      (payload as unknown as ReturnType<typeof funding>).funding.amount.cents,
  ),
  [0, 0],
);

// Ended and deleted items are not paused.
for (const gone of [{ endedAt: TODAY + DAY_MS }, { archivedAt: TODAY }]) {
  assert.deepEqual(
    getPlanPauses([{ ...ownItems[0], ...gone }], renamed, TODAY),
    [],
    `still listed: ${JSON.stringify(gone)}`,
  );
}

// A bill paused for two months: its empty payments leave the lists, never the engine.
const pausedFrom = (cents: number, from: number) => ({
  ...toVersion('rent', 'bill', amountOf(cents), from),
});
const DUE = (month: number) => Date.UTC(2027, month, 1);
const rentVersions = [
  pausedFrom(10_000, TODAY - 60 * DAY_MS),
  pausedFrom(0, TODAY),
  pausedFrom(10_000, DUE(1) + DAY_MS),
];
const monthly: Schedule = {
  kind: 'monthly',
  anchor: DUE(0),
  monthDays: [1],
  intervalMonths: null,
};
const stretchOf = (cents: number, from: number) => ({
  from,
  ...amountOf(cents),
  stanceOverride: null,
  schedule: monthly,
  ending: never,
  fundedBy: { kind: 'suggested' as const },
  payOnDay: null,
});
const rent = (stretches: ReturnType<typeof stretchOf>[], funded: number) => ({
  itemId: 'rent',
  createdAt: 0,
  priority: 'must' as const,
  orderIndex: 0,
  ...amountOf(10_000),
  schedule: monthly,
  ending: never,
  fundedBy: { kind: 'suggested' as const },
  stretches,
  progress: {
    funded:
      funded === 0
        ? []
        : [
            {
              dayKey: 'pay_saved',
              dueOn: DUE(0),
              cents: funded,
              on: TODAY - DAY_MS,
            },
          ],
    paid: [],
  },
});
const weekly = Array.from({ length: 16 }, (_, index) => ({
  dayKey: `pay_${TODAY + index * 7 * DAY_MS}`,
  on: TODAY + index * 7 * DAY_MS,
}));
const planRent = (stretches: ReturnType<typeof stretchOf>[], funded = 0) =>
  planBillPayments(rent(stretches, funded), weekly, DUE(4), 'conservative', {
    today: TODAY,
  });
const pausedStretches = [
  stretchOf(10_000, TODAY - 60 * DAY_MS),
  stretchOf(0, TODAY),
  stretchOf(10_000, DUE(1) + DAY_MS),
];
const shownOf = (payments: ReturnType<typeof planRent>) =>
  toShownPayments({ rent: payments }, rentVersions, TODAY).rent;
const planned = planRent(pausedStretches);
const resumed = planned.find(({ dueOn }) => dueOn === DUE(2));
assert.ok(resumed);
assert.deepEqual(
  resumed.parts.filter(({ day, cents }) => day.on <= DUE(1) && cents > 0),
  [],
  'a pay during the pause set money aside for the payment after it',
);
assert.deepEqual(
  shownOf(planned).map(({ dueOn }) => dueOn),
  planned
    .map(({ dueOn }) => dueOn)
    .filter((dueOn) => dueOn !== DUE(0) && dueOn !== DUE(1)),
);
const perPay = (payments: ReturnType<typeof planRent>) =>
  payments.flatMap(({ parts }) => parts.filter(({ cents }) => cents > 0));
assert.deepEqual(perPay(shownOf(planned)), perPay(planned));

// A part-saved payment stays listed, and a late one stays late.
const saved = planRent(pausedStretches, 4_000);
assert.equal(shownOf(saved)[0].dueOn, DUE(0));
assert.equal(shownOf(saved)[0].fundedCents, 4_000);
const factsOf = (payments: ReturnType<typeof planRent>, today: number) =>
  ({
    today,
    payments: { rent: payments },
    sinceByBill: {},
  }) as unknown as BillFillFacts;
const owedOf = (
  payments: ReturnType<typeof planRent>,
  today: number,
  versions = rentVersions,
) => getOwedPayment('rent', factsOf(payments, today), versions);
assert.equal(owedOf(shownOf(saved), TODAY)?.dueOn, DUE(0));
const lateVersions = [rentVersions[0], pausedFrom(0, DUE(0) + DAY_MS)];
const late = toShownPayments(
  {
    rent: planBillPayments(
      rent(
        [stretchOf(10_000, TODAY - 60 * DAY_MS), stretchOf(0, DUE(0) + DAY_MS)],
        0,
      ),
      weekly,
      DUE(4),
      'conservative',
      { today: DUE(0) + 2 * DAY_MS },
    ),
  },
  lateVersions,
  DUE(0) + 2 * DAY_MS,
).rent;
assert.equal(owedOf(late, DUE(0) + 2 * DAY_MS, lateVersions)?.dueOn, DUE(0));
assert.deepEqual(
  late.map(({ dueOn }) => dueOn),
  [DUE(0)],
);

// Money held for the first payment after the pause owes nothing during it, and isn't offered.
const resumedSaved = shownOf(planned).map((payment) =>
  payment.dueOn === DUE(2) ? { ...payment, fundedCents: 4_000 } : payment,
);
assert.equal(owedOf(resumedSaved, TODAY), null);
assert.equal(isOfferedToMark('rent', DUE(2), true, rentVersions), false);
assert.equal(isOfferedToMark('rent', DUE(0), true, rentVersions), true);
assert.equal(isOfferedToMark('rent', DUE(2), false, rentVersions), true);

// A late payment's row keeps its own figure, not the passed future one.
const lateToday = DUE(0) + 2 * DAY_MS;
const lateRow = getRowPayments(
  'rent',
  { ...resumed, totalCents: 20_000 },
  true,
  factsOf(late, lateToday),
  lateVersions,
);
assert.equal(lateRow.shown?.dueOn, DUE(0));
assert.equal(lateRow.shown?.totalCents, 10_000);

// A bill that never asked for anything is not paused.
const never0 = planRent([stretchOf(0, TODAY - 60 * DAY_MS)]);
assert.ok(never0.length > 0);
assert.deepEqual(
  toShownPayments({ rent: never0 }, [pausedFrom(0, TODAY - 60 * DAY_MS)], TODAY)
    .rent,
  never0,
);

console.log(
  `runway plan room: ${PLANS} plans, ${totals.over} over, ${totals.options} options and ${totals.saves} saves agree to the cent`,
);
