// Settling the first pay as drafted leaves the rest of the forecast as it was: `npm run check:runway-engine`.
import assert from 'node:assert/strict';
import { mock } from 'node:test';

import { formatCentsShort } from '../../src/utils/moneyUtils.ts';
import { toFiguresInput } from '../../src/apps/runway/engine/figures.ts';
import { DAY_MS, toDayKey } from '../../src/apps/runway/engine/dates.ts';
import { getCostShareKey } from '../../src/apps/runway/engine/parts.ts';
import { computeLookahead } from '../../src/apps/runway/store/selectors/lookaheadSelectors.ts';
import {
  computeDraftView,
  selectAllHorizonItems,
  selectBillPayments,
  selectBillProgress,
  selectBills,
  selectComingDays,
  selectDraftHeldByItem,
  selectRefillWaitingIds,
  selectSettledKey,
  selectStance,
} from '../../src/apps/runway/store/selectors/runwaySelectors.ts';
import {
  getPreviewInputs,
  previewChange,
  previewLookahead,
  previewStanding,
  type PreviewChange,
} from '../../src/apps/runway/store/selectors/previewSelectors.ts';
import { planStretches } from '../../src/apps/runway/engine/resolve.ts';
import { compareDrafts } from '../../src/apps/runway/engine/whatIf.ts';
import { describeGives } from '../../src/apps/runway/utils/describeChange.ts';
import { describeHoldsBlocks } from '../../src/apps/runway/utils/lookaheadText.ts';
import {
  getPerPayTake,
  planSideStretches,
} from '../../src/apps/runway/utils/setAmounts.ts';
import type { RootState } from '../../src/store/index.ts';
import type {
  OpenDay,
  OpenMove,
  OpenRecord,
  OpenVersion,
  PlanItemDoc,
  Schedule,
} from '../../src/apps/runway/types.ts';

const d = (month: number, day: number) =>
  Date.UTC(month > 6 ? 2026 : 2027, month - 1, day);
const today = d(11, 20);
const never = { onDate: null, afterCount: null };
const exact = (cents: number) => ({ lowCents: cents, highCents: cents });
const fridays = [d(11, 27), d(12, 4), d(12, 11), d(12, 18)];

const item = (
  id: string,
  kind: PlanItemDoc['kind'],
  parentId: string | null = null,
): PlanItemDoc => ({
  id,
  kind,
  parentId,
  createdAt: today,
  endedAt: null,
  archivedAt: null,
  heldReleasedOn: null,
  becameItemId: null,
});

const version = (itemId: string, kind: string, payload: object) =>
  ({
    id: `v_${itemId}`,
    itemId,
    kind,
    createdAt: today,
    effectiveFrom: today,
    effectiveUntil: null,
    payload,
  }) as unknown as OpenVersion;

interface Bill {
  id: string;
  cents: number;
  schedule: Schedule;
  priority: string;
}

interface Event {
  id: string;
  costs: { id: string; cents: number; schedule: Schedule }[];
  /** What the goal it draws from puts in each pay; null when it has no goal. */
  goalCents: number | null;
  goalHeld?: number;
  rest?: { kind: 'onePay'; dayKey: string };
}

interface Plan {
  jobs: { cents: number; anchor: number }[];
  bills: Bill[];
  events: Event[];
  envelope: { cents: number; priority: string; max: number | null } | null;
  /** A figure the person set one pay, by the key the day keeps it under. */
  pins: { line: number; on: number; key: string; cents: number }[];
}

const once = (on: number): Schedule => ({
  kind: 'once',
  anchor: on,
  monthDays: [],
});

const eachPay = (cents: number) => ({
  amount: { kind: 'exact', cents },
  cadence: { kind: 'everyIncomeDay' },
});

const overrideOf = (billCents: Record<string, number>) => ({
  pairings: null,
  holdResolutions: {},
  payloads: {},
  billCents,
  horizonCents: null,
});

const dayOf = (
  line: number,
  on: number,
  status: 'draft' | 'confirmed',
  billCents: Record<string, number>,
) =>
  ({
    id: toDayKey(`line${line}`, on),
    payLineId: `line${line}`,
    sourceId: `job${line}`,
    expectedOn: on,
    arrivedOn: status === 'confirmed' ? on : null,
    confirmedAt: status === 'confirmed' ? on : null,
    status,
    doneLineIds: [],
    handDoneLineIds: [],
    handUndoneLineIds: [],
    moveNotes: {},
    override: overrideOf(billCents),
  }) as unknown as OpenDay;

const stateOf = (
  o: Plan,
  confirmed: { day: OpenDay; record: OpenRecord }[] = [],
) => {
  const settled = new Set(confirmed.map((entry) => entry.day.id));
  const pinned = o.pins.reduce<Record<string, OpenDay>>((acc, pin) => {
    const id = toDayKey(`line${pin.line}`, pin.on);
    if (settled.has(id)) return acc;
    const known = acc[id]?.override.billCents ?? {};
    return {
      ...acc,
      [id]: dayOf(pin.line, pin.on, 'draft', {
        ...known,
        [pin.key]: pin.cents,
      }),
    };
  }, {});
  const days = [
    ...confirmed.map((entry) => entry.day),
    ...Object.values(pinned),
  ];
  const input = toFiguresInput({
    today,
    zone: null,
    plan: { startDate: today, stance: 'conservative', trackingPeriods: [] },
    items: [
      ...o.jobs.flatMap((_, index) => [
        item(`job${index}`, 'source'),
        item(`line${index}`, 'payLine', `job${index}`),
      ]),
      ...o.bills.map((bill) => item(bill.id, 'bill')),
      ...o.events.flatMap((event) => [
        item(event.id, 'horizon'),
        ...(event.goalCents === null ? [] : [item(`g_${event.id}`, 'goal')]),
      ]),
      ...(o.envelope ? [item('savings', 'envelope')] : []),
    ],
    versions: [
      ...o.jobs.flatMap((job, index) => [
        version(`job${index}`, 'source', {
          name: `Job ${index}`,
          pairings: [],
        }),
        version(`line${index}`, 'payLine', {
          name: 'Pay',
          accountId: null,
          schedule: { kind: 'weekly', anchor: job.anchor, monthDays: [] },
          amount: exact(job.cents),
          ending: { onDate: fridays[3], afterCount: null },
          stanceOverride: null,
          pairings: [],
        }),
      ]),
      ...o.bills.map((bill, index) =>
        version(bill.id, 'bill', {
          name: bill.id,
          emoji: null,
          priority: bill.priority,
          orderIndex: index + 1,
          amount: exact(bill.cents),
          timing: { kind: 'date', schedule: bill.schedule },
          ending: never,
          fundedBy: { kind: 'suggested' },
          stanceOverride: null,
          groupId: null,
          payOnDay: null,
        }),
      ),
      ...o.events.flatMap((event, index) => [
        version(event.id, 'horizon', {
          name: event.id,
          emoji: null,
          happensOn: fridays[3],
          happensUntil: null,
          priority: 'must',
          orderIndex: index + 10,
          rest: event.rest ?? { kind: 'pays' },
          note: null,
          costs: event.costs.map((cost) => ({
            id: cost.id,
            name: cost.id,
            amount: exact(cost.cents),
            schedule: cost.schedule,
            ending: never,
            isOutside: false,
            pricedOn: null,
            endsAfter: null,
            becameBillId: null,
            becameBillOn: null,
            priority: null,
            note: null,
            hasNoDate: false,
          })),
          state: 'open',
          stateOn: null,
          stateMoney: null,
          links: [],
          goalId: event.goalCents === null ? null : `g_${event.id}`,
        }),
        ...(event.goalCents === null
          ? []
          : [
              version(`g_${event.id}`, 'goal', {
                name: 'Goal',
                emoji: null,
                priority: 'should',
                orderIndex: 20,
                groupId: null,
                funding: event.goalCents
                  ? eachPay(event.goalCents)
                  : {
                      amount: { kind: 'exact', cents: 0 },
                      cadence: { kind: 'none' },
                    },
                targetCents: 10_000_000,
                targetDate: null,
                state: 'active',
              }),
            ]),
      ]),
      ...(o.envelope
        ? [
            version('savings', 'envelope', {
              name: 'Savings',
              emoji: null,
              priority: o.envelope.priority,
              orderIndex: 0,
              groupId: null,
              funding: eachPay(o.envelope.cents),
              maxCents: o.envelope.max,
              refillBelow: null,
              spillTo: [],
            }),
          ]
        : []),
    ],
    days,
    records: confirmed.map((entry) => entry.record),
    moves: o.events.flatMap((event) =>
      event.goalHeld === undefined
        ? []
        : [
            {
              id: `start_${event.id}`,
              kind: 'start',
              date: today,
              refId: `g_${event.id}`,
              reversesMoveId: null,
              createdAt: today,
              payload: { amountCents: event.goalHeld, holding: 'money' },
            } as unknown as OpenMove,
          ],
    ),
    purchases: [],
    needsHome: [],
    cards: [],
    savedAccounts: [],
    accountBalances: [],
    startedPayments: [],
    closing: null,
  });
  return {
    runway: {
      ...input,
      isLoaded: true,
      isCardsLoaded: true,
      shown: { from: today, closing: null, startDate: today },
      recordsFor: input.days.map((day) => day.id).join(','),
      links: [],
      matchKeys: {},
      matchSources: {},
      closingFor: 'none',
      loadDay: today,
      failedRebuild: null,
    },
  } as unknown as RootState;
};

const asOf = <T>(read: () => T): T => {
  mock.timers.enable({ apis: ['Date'], now: today + DAY_MS / 2 });
  const result = read();
  mock.timers.reset();
  return result;
};

/** The walk without Free to Spend covering anything, which only real money would do. */
const walk = (state: RootState) =>
  asOf(() =>
    computeLookahead(
      {
        items: state.runway.items,
        versions: state.runway.versions,
        openDays: state.runway.days,
      },
      {
        stance: selectStance(state),
        today,
        heldByItem: selectDraftHeldByItem(state),
        waitingIds: selectRefillWaitingIds(state),
        settledKey: selectSettledKey(state),
        billProgress: selectBillProgress(state),
        startDate: today,
        recentFrom: null,
        comingDays: selectComingDays(state, today),
        bills: selectBills(state, today),
        payments: selectBillPayments(state, today),
        horizonItems: selectAllHorizonItems(state, today),
      },
    ),
  );

const settleFirst = (o: Plan) => {
  const state = stateOf(o);
  const view = asOf(() => {
    const [first] = selectComingDays(state, today);
    return {
      first,
      view: computeDraftView(
        state.runway.items,
        state.runway.versions,
        selectStance(state),
        state.runway.days,
        first.dayKey,
        today,
        selectDraftHeldByItem(state),
        selectRefillWaitingIds(state),
        selectSettledKey(state),
        selectBillProgress(state),
      ),
    };
  });
  assert.ok(view.view);
  const { first } = view;
  const line = Number(first.payLineId.slice(4));
  const day = dayOf(line, first.on, 'confirmed', {});
  const record = {
    id: `rec_${day.id}`,
    dayId: day.id,
    kind: 'confirmed',
    createdAt: first.on,
    payload: {
      arrivedCents: o.jobs[line].cents,
      lines: view.view.draft.lines
        .filter((entry) => entry.cents > 0)
        .map((entry) => ({
          lineId: entry.lineId,
          itemId: entry.itemId,
          cents: entry.cents,
          repaysFree: false,
          costId: entry.costId ?? null,
        })),
    },
  } as unknown as OpenRecord;
  return { day, record };
};

const after = (state: RootState, dayKey: string) => {
  const look = walk(state);
  return {
    steps: look.steps
      .filter((step) => step.dayKey !== dayKey)
      .map(({ dayKey: key, freeCents, lines }) => [
        key,
        freeCents,
        lines
          .filter((line) => line.cents > 0)
          .map((line) => `${line.itemId}:${line.cents}`)
          .sort(),
      ]),
    costShorts: look.horizonShort
      .filter((short) => short.kind === 'pays')
      .map((short) => [short.itemId, short.dueOn, short.shortCents]),
    billShorts: look.problems.flatMap((problem) =>
      problem.kind === 'noIncome'
        ? [{ id: problem.billId, on: problem.on, shortBy: problem.shortBy }]
        : [],
    ),
    lineShorts: look.problems.flatMap((problem) =>
      problem.kind === 'short' && problem.dayKey !== dayKey
        ? [[problem.dayKey, problem.itemId, problem.shortBy]]
        : [],
    ),
  };
};

const assertSettles = (plan: Plan, name: string) => {
  const first = settleFirst(plan);
  const settled = after(stateOf(plan, [first]), first.day.id);
  const walked = after(stateOf(plan), first.day.id);
  const [, second] = asOf(() => selectComingDays(stateOf(plan), today));
  // A bill the first pay was carrying is a short line on that pay in the walk, and a payment with no pay once it is received.
  const early = new Set(
    settled.billShorts
      .filter((short) => !second || short.on < second.on)
      .map((short) => short.id),
  );
  const rest = (forecast: typeof walked) => ({
    ...forecast,
    billShorts: forecast.billShorts.filter((short) => !early.has(short.id)),
  });
  assert.deepEqual(
    rest(settled),
    rest(walked),
    `${name}: ${JSON.stringify(plan)}`,
  );
};

const costShorts = (plan: Plan) =>
  walk(stateOf(plan)).horizonShort.map((short) => [
    short.name,
    short.shortCents,
  ]);

const none: Plan = {
  jobs: [],
  bills: [],
  events: [],
  envelope: null,
  pins: [],
};
const cost = (id: string, cents: number, on: number) => ({
  id,
  cents,
  schedule: once(on),
});
const event = (
  id: string,
  costs: Event['costs'],
  goalCents: number | null = null,
): Event => ({ id, costs, goalCents });

// Two jobs pay the Friday a cost is due: what neither can carry is still reported.
const sameDay: Plan = {
  ...none,
  jobs: [
    { cents: 5_000, anchor: fridays[0] },
    { cents: 5_000, anchor: fridays[0] },
  ],
  events: [event('ev', [cost('one', 30_000, fridays[0])])],
};
assert.deepEqual(costShorts(sameDay), [['ev', 20_000]], 'two pays on one date');
assertSettles(sameDay, 'two pays on one date');

// A pinned later pay gives its figure and hides none of what the earlier one could not.
const pinned: Plan = {
  ...none,
  jobs: [{ cents: 5_000, anchor: fridays[0] }],
  events: [event('ev', [cost('one', 30_000, fridays[1])])],
  pins: [
    {
      line: 0,
      on: fridays[1],
      key: getCostShareKey('ev', 'one'),
      cents: 10_000,
    },
  ],
};
assert.deepEqual(costShorts(pinned), [['ev', 20_000]], 'a pinned later pay');
assertSettles(pinned, 'a pinned later pay');

// A goal pays for both costs of its event, so no pay is asked for either.
const goalTwice: Plan = {
  ...none,
  jobs: [{ cents: 10_000, anchor: fridays[0] }],
  events: [
    {
      ...event(
        'ev',
        [cost('one', 10_000, fridays[0]), cost('two', 10_000, fridays[1])],
        0,
      ),
      goalHeld: 10_000,
    },
  ],
};
assertSettles(goalTwice, 'a goal that covers two costs');

const random = (seed: number) => (most: number) => {
  seed = (seed * 48271) % 2147483647;
  return seed % most;
};
const next = random(4_211);
const dollars = (most: number) => (1 + next(most)) * 1_000;
const dueOns = [d(11, 27), d(12, 2), d(12, 4), d(12, 11), d(12, 16), d(12, 19)];
const dueOn = () => dueOns[next(dueOns.length)];
const tiers = ['must', 'should', 'want'];

const planAt = (): Plan => {
  const jobs = [
    { cents: dollars(40), anchor: fridays[0] },
    ...(next(3) === 0
      ? []
      : [{ cents: dollars(30), anchor: fridays[next(3) === 0 ? 1 : 0] }]),
  ];
  const bills = Array.from({ length: next(3) }, (_, index): Bill => ({
    id: `bill${index}`,
    cents: dollars(40),
    schedule:
      next(2) === 0
        ? { kind: 'weekly', anchor: d(11, 30), monthDays: [] }
        : once(next(4) === 0 ? d(11, 24) : dueOn()),
    priority: tiers[next(3)],
  }));
  const events = Array.from({ length: 1 + next(2) }, (_, index) =>
    event(
      `ev${index}`,
      [
        cost('one', dollars(50), dueOn()),
        next(3) === 0
          ? {
              id: 'two',
              cents: dollars(15),
              schedule: { kind: 'weekly', anchor: d(11, 30), monthDays: [] },
            }
          : cost('two', dollars(50), dueOn()),
      ],
      next(3) === 0 ? dollars(15) : null,
    ),
  ).map((entry) =>
    entry.goalCents === null || next(2) === 0
      ? entry
      : { ...entry, goalHeld: dollars(40) },
  );
  const envelope =
    next(2) === 0
      ? null
      : {
          cents: dollars(20),
          priority: tiers[next(3)],
          max: next(2) === 0 ? null : dollars(60),
        };
  const targets = [
    ...events.map((entry) => getCostShareKey(entry.id, 'one')),
    ...bills.map((bill) => bill.id),
  ];
  const pins = Array.from({ length: next(3) }, () => ({
    line: 0,
    on: fridays[next(4)],
    key: targets[next(targets.length)],
    cents: dollars(20),
  }));
  return { jobs, bills, events, envelope, pins };
};

const generated = Array.from({ length: 250 }, planAt);
generated.forEach((plan, index) => assertSettles(plan, `plan ${index}`));
assert.ok(
  generated.filter((plan) => costShorts(plan).length > 0).length > 50,
  'short plans are among them',
);

// A take splits a bill's shortfall over the pays left before it is due.
assert.equal(
  getPerPayTake([{ cents: 30_000, payOn: fridays[1] }], fridays),
  15_000,
);
assert.equal(getPerPayTake([{ cents: 30_000, payOn: d(11, 21) }], fridays), 0);
assert.equal(
  getPerPayTake(
    [
      { cents: 30_000, payOn: fridays[1] },
      { cents: 1_000, payOn: fridays[3] },
    ],
    fridays,
  ),
  15_000,
);

// Applied, the take removes the shortfall it was offered for, within a cent a pay.
const offered = Array.from({ length: 80 }, (_, index) => {
  const count = 1 + next(4);
  const pay = 20_000 + next(20_000);
  const held = 5_000 + next(10_000);
  const spare = pay - held;
  const was = spare * count - next(spare);
  const now = spare * count + 1 + next(held * count);
  const planWith = (billCents: number, envelopeCents: number): Plan => ({
    ...none,
    jobs: [{ cents: pay, anchor: fridays[0] }],
    bills: [
      {
        id: 'rent',
        cents: billCents,
        schedule: once(fridays[count - 1]),
        priority: 'should',
      },
    ],
    envelope: { cents: envelopeCents, priority: 'must', max: null },
  });
  const rentAt = (state: RootState) =>
    ({
      kind: 'version',
      version: {
        ...state.runway.versions.find((entry) => entry.itemId === 'rent'),
        id: 'what-if',
      },
    }) as unknown as PreviewChange;
  const span = { effectiveFrom: today, effectiveUntil: null };
  const standingOf = (before: RootState, after: RootState) =>
    asOf(() => previewStanding(before, today, rentAt(after)));
  const reading = describeGives({
    pays: [
      {
        dayKey: toDayKey('line0', fridays[0]),
        title: 'Job',
        on: fridays[0],
        kind: 'changed',
        effect: {
          lines: [],
          shortened: [],
          freeBeforeCents: 0,
          freeAfterCents: 0,
          moneyBeforeCents: pay,
          moneyAfterCents: pay,
        } as never,
        names: {},
      },
    ],
    items: {},
    subject: { itemId: 'rent', name: 'rent' },
    scope: { kind: 'onward' },
    isHidden: false,
    takeSpan: span,
    standing: standingOf(
      stateOf(planWith(was, held)),
      stateOf(planWith(now, held)),
    ),
  });
  const shortWith = (take: number) => {
    const taken = stateOf(planWith(now, held - take));
    return standingOf(taken, taken).bills.rent?.afterCents ?? 0;
  };
  const short = shortWith(0);
  if (short === 0 || reading.takeCents > held) return false;
  const name = `take ${index}: ${count} pays of ${pay}, ${held} held, bill ${now}`;
  assert.equal(
    shortWith(reading.takeCents),
    0,
    name + ' ' + reading.takeCents + ' ' + short + ' ' + reading.shortCents,
  );
  assert.ok(
    reading.takeCents * count - short < count,
    name + ' ' + reading.takeCents + ' ' + short,
  );
  return true;
});
assert.ok(offered.filter(Boolean).length > 30, 'takes were offered');

// A raise the pays can't carry states one figure and never reassures beside it.
const raises = generated.slice(0, 120).flatMap((plan, index) => {
  const bill = plan.bills[0];
  const raisedBy = (1 + (index % 6)) * 25_000;
  const subjectId = bill?.id ?? (plan.envelope ? 'savings' : null);
  if (subjectId === null) return [];
  const raised: Plan = bill
    ? {
        ...plan,
        bills: [
          { ...bill, cents: bill.cents + raisedBy },
          ...plan.bills.slice(1),
        ],
      }
    : {
        ...plan,
        envelope: {
          ...plan.envelope!,
          cents: plan.envelope!.cents + raisedBy,
          max: null,
        },
      };
  const before = stateOf(plan);
  const change = {
    kind: 'version',
    version: {
      ...stateOf(raised).runway.versions.find(
        (entry) => entry.itemId === subjectId,
      ),
      id: 'what-if',
    },
  } as unknown as PreviewChange;
  const reading = asOf(() =>
    describeGives({
      pays: previewChange(getPreviewInputs(before, today), change),
      items: Object.fromEntries(
        before.runway.versions.flatMap((entry) =>
          entry.kind === 'bill' ||
          entry.kind === 'envelope' ||
          entry.kind === 'goal'
            ? [
                [
                  entry.itemId,
                  {
                    priority: entry.payload.priority,
                    isBill: entry.kind === 'bill',
                    isGoal: entry.kind === 'goal',
                    isLast: false,
                  },
                ],
              ]
            : [],
        ),
      ),
      subject: { itemId: subjectId, name: subjectId },
      scope: { kind: 'onward' },
      isHidden: false,
      standing: previewStanding(before, today, change),
    }),
  );
  if (reading.shortCents === 0) return [];
  const name = `raise ${index}`;
  assert.deepEqual(reading.safe, [], `${name} reassures beside a shortfall`);
  assert.equal(
    reading.coverCents,
    reading.shortCents - (reading.dueNow?.cents ?? 0),
    `${name}: the door and cover page figure`,
  );
  // A bill already short says where its shortfall goes, both ends of the difference.
  assert.ok(
    reading.sentence?.includes(formatCentsShort(reading.shortCents)) ||
      / goes from .+ to .+ short/.test(reading.sentence ?? ''),
    `${name}: ${reading.sentence} states ${reading.shortCents}`,
  );
  return [name];
});
assert.ok(raises.length > 20, `short raises are among them: ${raises.length}`);

// What a change's preview says is what the plan reads once those versions are written.
const draftsOf = (state: RootState) =>
  Object.fromEntries(
    selectComingDays(state, today).map((day) => [
      day.dayKey,
      computeDraftView(
        state.runway.items,
        state.runway.versions,
        selectStance(state),
        state.runway.days,
        day.dayKey,
        today,
        selectDraftHeldByItem(state),
        selectRefillWaitingIds(state),
        selectSettledKey(state),
        selectBillProgress(state),
      )!.draft,
    ]),
  );

interface Stretch {
  itemId: string;
  kind: string;
  payload: object;
  effectiveFrom: number;
  effectiveUntil: number | null;
}

const written = (
  state: RootState,
  itemId: string,
  edit: (payload: never) => object,
  from = today,
  until: number | null = null,
): Stretch[] => {
  const current = state.runway.versions.find(
    (entry) => entry.itemId === itemId && entry.effectiveFrom <= from,
  )!;
  return planStretches(
    state.runway.versions as never,
    itemId,
    { effectiveFrom: from, effectiveUntil: until },
    current.payload as object,
    edit(current.payload as never),
  ).written.map((stretch) => ({ ...stretch, itemId, kind: current.kind }));
};

const assertSavesAsPreviewed = (
  state: RootState,
  stretches: Stretch[],
  name: string,
) =>
  asOf(() => {
    const change = {
      kind: 'versions',
      versions: stretches.map((stretch) => ({
        ...stretch,
        changeId: 'what-if',
      })),
    } as unknown as PreviewChange;
    const saved = {
      runway: {
        ...state.runway,
        versions: [
          ...state.runway.versions,
          ...stretches.map((stretch, index) => ({
            ...JSON.parse(JSON.stringify(stretch)),
            id: `saved_${index}`,
            createdAt: today + 1,
            changeId: 'saved',
          })),
        ],
      },
    } as unknown as RootState;
    const before = draftsOf(state);
    const after = draftsOf(saved);
    const previewed = previewChange(getPreviewInputs(state, today), change);
    assert.deepEqual(
      Object.fromEntries(
        previewed.map(({ dayKey, effect }) => [dayKey, effect]),
      ),
      Object.fromEntries(
        Object.keys(before).flatMap((dayKey) => {
          const effect = compareDrafts(before[dayKey], after[dayKey]);
          return effect ? [[dayKey, effect]] : [];
        }),
      ),
      `${name}: every pay’s amounts, shortfalls and Free to Spend`,
    );
    const shortsOf = (
      bills: ReturnType<typeof previewStanding>['bills'],
      side: 'beforeCents' | 'afterCents',
    ) =>
      Object.fromEntries(
        Object.entries(bills).flatMap(([id, bill]) =>
          bill[side] > 0 ? [[id, bill[side]]] : [],
        ),
      );
    assert.deepEqual(
      shortsOf(previewStanding(state, today, change).bills, 'afterCents'),
      shortsOf(
        previewStanding(saved, today, {
          kind: 'versions',
          versions: [],
        }).bills,
        'beforeCents',
      ),
      `${name}: what each bill comes up short`,
    );
    return previewed.length;
  });

const withItems = (
  state: RootState,
  extra: { id: string; kind: PlanItemDoc['kind']; payload: object }[],
) =>
  ({
    runway: {
      ...state.runway,
      items: [
        ...state.runway.items,
        ...extra.map(({ id, kind }) => item(id, kind)),
      ],
      versions: [
        ...state.runway.versions,
        ...extra.map(({ id, kind, payload }) => version(id, kind, payload)),
      ],
    },
  }) as unknown as RootState;

const envelopeOf = (name: string, cents: number, orderIndex: number) => ({
  id: name,
  kind: 'envelope' as const,
  payload: {
    name,
    emoji: null,
    priority: 'want',
    orderIndex,
    groupId: null,
    funding: eachPay(cents),
    maxCents: null,
    refillBelow: null,
    spillTo: [],
  },
});

const saveBase = withItems(
  stateOf({
    ...none,
    jobs: [
      { cents: 110_001, anchor: fridays[0] },
      { cents: 40_003, anchor: fridays[1] },
    ],
    bills: [
      {
        id: 'rent',
        cents: 125_000,
        schedule: once(fridays[3]),
        priority: 'must',
      },
    ],
    envelope: { cents: 16_000, priority: 'must', max: null },
  }),
  [envelopeOf('fun', 30_001, 2), envelopeOf('trips', 20_002, 3)],
);
const billCentsOf = (cents: number) => (payload: object) => ({
  ...payload,
  amount: exact(cents),
});
const fundingOf = (cents: number) => (payload: object) => ({
  ...payload,
  ...eachPay(cents),
  funding: eachPay(cents),
});
const payCentsOf = (cents: number) => (payload: object) => ({
  ...payload,
  amount: exact(cents),
});
const taken = (state: RootState, itemId: string, takeCents: number) =>
  planSideStretches(
    state.runway.versions,
    itemId,
    { effectiveFrom: today, effectiveUntil: null },
    { takeCents, isPaused: false },
  )!.written.map((stretch) => ({ ...stretch, itemId, kind: 'envelope' }));
const planned = {
  runway: {
    ...saveBase.runway,
    versions: [
      ...saveBase.runway.versions,
      ...written(saveBase, 'savings', fundingOf(1_000), fridays[2]).map(
        (stretch) => ({ ...stretch, id: 'planned', createdAt: today }),
      ),
    ],
  },
} as unknown as RootState;
const changes: [string, RootState, Stretch[]][] = [
  ['raise', saveBase, written(saveBase, 'savings', fundingOf(90_007))],
  ['lower', saveBase, written(saveBase, 'savings', fundingOf(3_333))],
  [
    'pause a bill for the next one',
    saveBase,
    written(saveBase, 'rent', billCentsOf(0), today, fridays[3] + DAY_MS),
  ],
  [
    'pause a bill for a few',
    saveBase,
    written(saveBase, 'rent', billCentsOf(0), today, fridays[3] + 62 * DAY_MS),
  ],
  [
    'pause a bill until a day',
    saveBase,
    written(saveBase, 'rent', billCentsOf(0), fridays[1], fridays[3] + DAY_MS),
  ],
  [
    'pause a pay',
    saveBase,
    written(saveBase, 'line0', payCentsOf(0), today, fridays[2]),
  ],
  ['a smaller pay', saveBase, written(saveBase, 'line0', payCentsOf(61_117))],
  [
    'cover from others, cents that don’t divide',
    saveBase,
    [
      ...written(saveBase, 'savings', fundingOf(46_000)),
      ...taken(saveBase, 'fun', 10_001),
      ...taken(saveBase, 'trips', 6_667),
    ],
  ],
  [
    'replacing a later planned change',
    planned,
    written(planned, 'savings', fundingOf(22_222)),
  ],
];
changes.forEach(([name, state, stretches]) =>
  assert.ok(
    assertSavesAsPreviewed(state, stretches, name) > 0,
    `${name} moves a pay`,
  ),
);
generated.slice(0, 40).forEach((plan, index) => {
  const state = stateOf(plan);
  plan.bills.slice(0, 1).forEach(({ id, cents }) => {
    assertSavesAsPreviewed(
      state,
      written(state, id, billCentsOf(cents + 25_001)),
      `raise ${index}`,
    );
    assertSavesAsPreviewed(
      state,
      written(state, id, billCentsOf(0), today, fridays[3]),
      `pause ${index}`,
    );
  });
  assertSavesAsPreviewed(
    state,
    written(state, 'line0', payCentsOf(30_007)),
    `smaller pay ${index}`,
  );
});

// A picked pay that came in light leaves the rest of its one-pay cost short at once.
const onePay: Plan = {
  ...none,
  jobs: [{ cents: 80_000, anchor: fridays[0] }],
  events: [
    {
      ...event('ev', [cost('movers', 60_000, fridays[0])]),
      rest: { kind: 'onePay', dayKey: toDayKey('line0', fridays[0]) },
    },
  ],
};
assert.deepEqual(costShorts(onePay), [], 'the picked pay carries it');
const picked = settleFirst(onePay);
const light = {
  ...picked.record,
  payload: {
    ...picked.record.payload,
    arrivedCents: 20_000,
    lines: (picked.record.payload as { lines: { cents: number }[] }).lines.map(
      (line) => ({ ...line, cents: 20_000 }),
    ),
  },
} as unknown as OpenRecord;
assert.deepEqual(
  walk(stateOf(onePay, [{ day: picked.day, record: light }])).horizonShort.map(
    (short) => short.shortCents,
  ),
  [40_000],
  'the picked pay came in light',
);

const readRent = (
  open: { cents: number; payOn: number }[],
  rise: number[] = [],
) =>
  describeGives({
    pays: fridays.map((on, index) => ({
      dayKey: toDayKey('line0', on),
      title: 'Job',
      on,
      kind: 'changed' as const,
      effect: {
        lines: [
          {
            key: 'rent',
            itemId: 'rent',
            beforeCents: 0,
            afterCents: rise[index] ?? 0,
          },
        ],
        shortened: [],
        freeBeforeCents: 0,
        freeAfterCents: 0,
        moneyBeforeCents: 50_000,
        moneyAfterCents: 50_000,
      } as never,
      names: {},
    })),
    items: {},
    subject: { itemId: 'rent', name: 'Rent' },
    scope: { kind: 'onward' },
    isHidden: false,
    takeSpan: { effectiveFrom: today, effectiveUntil: null },
    standing: {
      bills: { rent: { beforeCents: 0, afterCents: 30_000, open } },
      payOns: fridays,
      isMustShort: false,
    },
  });
const unreachable = readRent([]);
assert.equal(unreachable.takeCents, 0, 'no pay, no take');
assert.equal(unreachable.dueNow?.cents, 30_000, 'it is needed now');
const sized = readRent(
  [{ cents: 30_000, payOn: fridays[0] }],
  [0, 15_000, 15_000, 15_000],
);
assert.equal(sized.takeCents, 30_000);
assert.equal(sized.laterTakeCents, 15_000, 'later pays need only the rise');
assert.equal(sized.dueNow, null);

// A shortfall the plan already had is never said as the change's: it says how it moves, or nothing.
const shortPlan = (envelopeCents: number): Plan => ({
  ...none,
  jobs: [{ cents: 100_000, anchor: fridays[0] }],
  bills: [
    {
      id: 'rent',
      cents: 250_000,
      schedule: once(fridays[1]),
      priority: 'must',
    },
  ],
  envelope: { cents: envelopeCents, priority: 'must', max: null },
});
const heldShort = stateOf(shortPlan(20_000));
const warningFor = (envelopeCents: number) =>
  asOf(() => {
    const change = {
      kind: 'version',
      version: {
        ...stateOf(shortPlan(envelopeCents)).runway.versions.find(
          (entry) => entry.itemId === 'savings',
        ),
        id: 'what-if',
      },
    } as unknown as PreviewChange;
    const { before, after } = previewLookahead(heldShort, today, change);
    const saved = previewLookahead(stateOf(shortPlan(envelopeCents)), today, {
      kind: 'versions',
      versions: [],
    }).before;
    const totalOf = ({ problems }: typeof before) =>
      problems.reduce(
        (sum, problem) =>
          problem.kind === 'short' && problem.itemId === 'rent'
            ? sum + problem.shortBy
            : sum,
        0,
      );
    assert.equal(
      totalOf(after),
      totalOf(saved),
      'previewed shortfall as saved',
    );
    return {
      was: totalOf(before),
      now: totalOf(after),
      text: describeHoldsBlocks(before, after)
        .map((block) => block.text)
        .join(' '),
    };
  });
[10_000, 30_000, 20_000].forEach((envelopeCents) => {
  const { was, now, text } = warningFor(envelopeCents);
  assert.ok(was > 0, 'the bill is short before the change');
  assert.ok(!/leaves rent/.test(text), `claims an old shortfall: ${text}`);
  assert.equal(
    /goes from/.test(text),
    was !== now,
    `${was} to ${now} said as: ${text}`,
  );
});

console.log('runway plan settle: ok');
