// A corrected pay after a few weeks of life: what it gives back, and what its Undo puts back.
import assert from 'node:assert/strict';
import { mock } from 'node:test';

import {
  buildRecords,
  toRecordLines,
} from '../../src/apps/runway/engine/confirm.ts';
import {
  buildCorrection,
  getCorrectedTicks,
  getEffectiveSplit,
} from '../../src/apps/runway/engine/correct.ts';
import { DAY_MS } from '../../src/apps/runway/engine/dates.ts';
import type { DayTickLists } from '../../src/apps/runway/engine/moveDone.ts';
import { toFiguresInput } from '../../src/apps/runway/engine/figures.ts';
import { deriveBalances } from '../../src/apps/runway/engine/balances.ts';
import { selectBalanceInputs } from '../../src/apps/runway/store/selectors/balanceSelectors.ts';
import {
  selectBalances,
  selectBillCover,
} from '../../src/apps/runway/store/selectors/billCoverSelectors.ts';
import { selectBillFillFacts } from '../../src/apps/runway/store/selectors/billFillSelectors.ts';
import {
  selectBillPayments,
  selectComingDays,
  selectCostPayments,
  selectDraft,
  selectProposedRecord,
} from '../../src/apps/runway/store/selectors/runwaySelectors.ts';
import {
  getGiveBack,
  readLacks,
} from '../../src/apps/runway/utils/giveBack.ts';
import {
  getCoverShorts,
  getFillShortCents,
  getFreeDrawnCents,
  getPaidFirstIds,
  getPaymentFill,
  getPaymentShortCents,
  getPaymentStanding,
} from '../../src/apps/runway/utils/billFill.ts';
import { getBillShorts } from '../../src/apps/runway/utils/homeCards.ts';
import {
  getRowShortCents,
  type PaydayBillRow,
} from '../../src/apps/runway/utils/paydaySteps.ts';
import { selectLookahead } from '../../src/apps/runway/store/selectors/lookaheadSelectors.ts';
import { previewFreeMove } from '../../src/apps/runway/utils/savedPreview.ts';
import type { RootState } from '../../src/store/index.ts';
import type {
  OpenMove,
  OpenRecord,
  OpenVersion,
  PlanItemDoc,
} from '../../src/apps/runway/types.ts';

const today = Date.UTC(2026, 11, 1);
const start = today - 10 * DAY_MS;
const never = { onDate: null, afterCount: null };
const exact = (cents: number) => ({ lowCents: cents, highCents: cents });
const total = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0);

const item = (id: string, kind: PlanItemDoc['kind']): PlanItemDoc => ({
  id,
  kind,
  parentId: kind === 'payLine' ? 'job' : null,
  createdAt: start,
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
    createdAt: start,
    effectiveFrom: start,
    effectiveUntil: null,
    payload,
  }) as unknown as OpenVersion;

const move = (
  id: string,
  kind: string,
  date: number,
  refId: string | null,
  payload: object,
) =>
  ({
    id,
    kind,
    date,
    refId,
    reversesMoveId: null,
    createdAt: date + 1,
    payload,
  }) as unknown as OpenMove;

const random = (seed: number) => {
  const next = (state: number) => (state * 48_271) % 2_147_483_647;
  const states = Array.from({ length: 80 }).reduce<number[]>(
    (acc) => [...acc, next(acc[acc.length - 1])],
    [next(seed)],
  );
  return (at: number, below: number) => states[at] % below;
};

const toState = (input: ReturnType<typeof toFiguresInput>) =>
  ({
    runway: {
      ...input,
      isLoaded: true,
      isCardsLoaded: true,
      shown: { from: start, closing: null, startDate: start },
      recordsFor: '',
      links: [],
      matchKeys: {},
      matchSources: {},
      closingFor: 'none',
      loadDay: today,
      failedRebuild: null,
    },
  }) as unknown as RootState;

const patch = (state: RootState, next: object) =>
  ({ ...state, runway: { ...state.runway, ...next } }) as unknown as RootState;

const planAt = (index: number, payScale = 1) => {
  const pick = random(1_000 + index * 7_919);
  const payCents = (80_000 + pick(0, 12) * 10_000) / payScale;
  const bills = Array.from({ length: 1 + pick(1, 3) }, (_, n) => ({
    id: `bill${n}`,
    cents: (1 + pick(2 + n, 12)) * 5_000,
    due: today + [3, 9, 20, 27, 35, 45][pick(5 + n, 6)] * DAY_MS,
    priority: ['must', 'should', 'want'][pick(8 + n, 3)],
  }));
  const envelopes = Array.from({ length: 1 + pick(11, 3) }, (_, n) => ({
    id: `env${n}`,
    cents: (1 + pick(12 + n, 8)) * 5_000,
    priority: ['must', 'should', 'want'][pick(15 + n, 3)],
    maxCents: pick(18 + n, 2) === 0 ? (1 + pick(21 + n, 10)) * 5_000 : null,
  }));
  const goal = {
    cents: (1 + pick(24, 8)) * 5_000,
    target: (2 + pick(25, 20)) * 5_000,
  };
  const cost = {
    cents: (1 + pick(26, 10)) * 5_000,
    due: today + [9, 27, 45, 70][pick(27, 4)] * DAY_MS,
  };
  const input = toFiguresInput({
    today,
    zone: null,
    plan: { startDate: start, stance: 'conservative', trackingPeriods: [] },
    items: [
      item('job', 'source'),
      item('line', 'payLine'),
      ...bills.map((bill) => item(bill.id, 'bill')),
      ...envelopes.map((envelope) => item(envelope.id, 'envelope')),
      item('goal', 'goal'),
      item('event', 'horizon'),
    ],
    versions: [
      version('job', 'source', { name: 'Job', pairings: [] }),
      version('line', 'payLine', {
        name: 'Pay',
        accountId: null,
        schedule: { kind: 'everyOtherWeek', anchor: today, monthDays: [] },
        amount: exact(payCents),
        ending: never,
        stanceOverride: null,
        pairings: [],
      }),
      ...bills.map((bill, n) =>
        version(bill.id, 'bill', {
          name: `Bill ${n}`,
          emoji: null,
          priority: bill.priority,
          orderIndex: n + 1,
          amount: exact(bill.cents),
          timing: {
            kind: 'date',
            schedule: {
              kind: 'monthly',
              anchor: bill.due,
              monthDays: [new Date(bill.due).getUTCDate()],
            },
          },
          ending: never,
          fundedBy: { kind: 'suggested' },
          stanceOverride: null,
          groupId: null,
          payOnDay: null,
        }),
      ),
      ...envelopes.map((envelope, n) =>
        version(envelope.id, 'envelope', {
          name: `Envelope ${n}`,
          emoji: null,
          priority: envelope.priority,
          orderIndex: 10 + n,
          funding: {
            amount: { kind: 'fixed', ...exact(envelope.cents) },
            cadence: { kind: 'everyIncomeDay' },
          },
          maxCents: envelope.maxCents,
          refillBelow: null,
          ending: never,
          groupId: null,
          spillTo: [],
        }),
      ),
      version('goal', 'goal', {
        name: 'Goal',
        emoji: null,
        priority: 'should',
        orderIndex: 20,
        targetCents: goal.target,
        targetDate: null,
        funding: {
          amount: { kind: 'fixed', ...exact(goal.cents) },
          cadence: { kind: 'everyIncomeDay' },
        },
        state: 'active',
        groupId: null,
      }),
      version('event', 'horizon', {
        name: 'Event',
        emoji: null,
        happensOn: cost.due,
        happensUntil: null,
        priority: 'must',
        orderIndex: 30,
        rest: { kind: 'pays' },
        note: null,
        state: 'open',
        stateOn: null,
        stateMoney: null,
        links: [],
        goalId: null,
        costs: [
          {
            id: 'cost',
            name: 'Cost',
            amount: exact(cost.cents),
            schedule: { kind: 'once', anchor: cost.due, monthDays: [] },
            ending: never,
            isOutside: false,
            pricedOn: null,
            endsAfter: null,
            becameBillId: null,
            becameBillOn: null,
            priority: null,
            note: null,
            hasNoDate: false,
          },
        ],
      }),
    ],
    days: [],
    records: [],
    moves: [
      move('start', 'start', start, null, {
        amountCents: pick(28, 30) * 2_500,
        holding: 'money',
      }),
    ],
    purchases: [],
    needsHome: [],
    cards: [],
    savedAccounts: [],
    accountBalances: [],
    startedPayments: [],
    closing: null,
  });
  return { state: toState(input), pick, payCents };
};

/** The next pay saved as its sheet would, `short` cents under what it planned. */
const confirmNext = (state: RootState, now: number, short: number) => {
  const next = selectComingDays(state, now).find(
    (day) => !state.runway.days.some((saved) => saved.id === day.dayKey),
  );
  if (!next) return null;
  mock.timers.setTime(next.on + DAY_MS / 2);
  const view = selectDraft(state, next.dayKey, next.on);
  if (!view) return null;
  const { day, draft } = view;
  const lines = toRecordLines(draft, view.items);
  const arrivedCents = Math.max(
    100,
    short === 0
      ? draft.moneyCents
      : Math.min(draft.moneyCents, total(lines.map((line) => line.cents))) -
          short,
  );
  // A short pay is taken from the last lines first, each down to nothing.
  const edits = [...lines].reverse().reduce<{
    edits: Record<string, number>;
    left: number;
  }>(
    (acc, line) => {
      const cut = Math.min(line.cents, acc.left);
      return cut > 0 && !line.repaysFree
        ? {
            edits: { ...acc.edits, [line.lineId]: line.cents - cut },
            left: acc.left - cut,
          }
        : acc;
    },
    {
      edits: {},
      left: Math.max(0, total(lines.map((line) => line.cents)) - arrivedCents),
    },
  ).edits;
  const built = buildRecords({
    draft,
    names: view.items,
    stance: 'conservative',
    fingerprint: view.fingerprint,
    arrivedCents,
    note: null,
    edits,
  });
  const record = (kind: 'proposed' | 'confirmed') => ({
    id: `${next.dayKey}_${kind}`,
    dayId: next.dayKey,
    kind,
    createdAt: next.on,
    payload: built[kind],
    supersedesId: null,
  });
  const saved = patch(state, {
    days: [
      ...state.runway.days,
      {
        id: next.dayKey,
        payLineId: day.payLineId,
        sourceId: day.sourceId,
        expectedOn: day.on,
        arrivedOn: day.on,
        confirmedAt: day.on,
        status: 'confirmed',
        doneLineIds: [],
        handDoneLineIds: [],
        handUndoneLineIds: [],
        moveNotes: {},
        override: {
          pairings: null,
          holdResolutions: {},
          payloads: {},
          billCents: {},
          horizonCents: null,
        },
      },
    ],
    records: [
      ...state.runway.records,
      record('proposed'),
      record('confirmed'),
    ] as unknown as OpenRecord[],
  });
  return { state: saved, dayKey: next.dayKey, on: next.on };
};

const billPaid = (state: RootState, now: number, at: number) => {
  const bill = state.runway.items.filter((entry) => entry.kind === 'bill')[0];
  const payment = bill
    ? (selectBillPayments(state, now)[bill.id] ?? []).find(
        (entry) => entry.paid === null,
      )
    : undefined;
  if (!payment) return state;
  return patch(state, {
    moves: [
      ...state.runway.moves,
      move(`paid${at}`, 'billPaid', payment.dueOn, bill.id, {
        amountCents: payment.totalCents,
        paidOn: now,
        fromFreeCents: Math.max(0, payment.totalCents - payment.fundedCents),
      }),
    ],
  });
};

const costPaid = (state: RootState, now: number) => {
  const payment = (selectCostPayments(state, now).event ?? []).find(
    (entry) => entry.paid === null,
  );
  if (!payment) return state;
  const held = selectBalances(state).assignedByItem.event ?? 0;
  return patch(state, {
    moves: [
      ...state.runway.moves,
      move('costPaid', 'costPaid', payment.dueOn, 'event', {
        costId: payment.costId,
        dueOn: payment.dueOn,
        amountCents: payment.totalCents,
        paidOn: now,
        fromFreeCents: Math.max(0, payment.totalCents - held),
        mark: 'item',
        purchaseId: null,
      }),
    ],
  });
};

const topUp = (state: RootState, now: number, itemId: string, cents: number) =>
  patch(state, {
    moves: [
      ...state.runway.moves,
      move(`top${now}${itemId}`, 'transfer', now, itemId, {
        fromId: null,
        toId: itemId,
        cents,
        note: null,
        isOutside: false,
        route: null,
      }),
    ],
  });

const changeItem = (
  state: RootState,
  itemId: string,
  fields: Partial<PlanItemDoc>,
) =>
  patch(state, {
    items: state.runway.items.map((entry) =>
      entry.id === itemId ? { ...entry, ...fields } : entry,
    ),
  });

const editAmount = (state: RootState, itemId: string, cents: number) =>
  patch(state, {
    versions: state.runway.versions.map((entry) =>
      entry.itemId !== itemId
        ? entry
        : {
            ...entry,
            payload: {
              ...entry.payload,
              ...(entry.kind === 'bill' ? { amount: exact(cents) } : {}),
              ...(entry.kind === 'envelope' ? { maxCents: cents } : {}),
              ...(entry.kind === 'goal' ? { targetCents: cents } : {}),
            },
          },
    ),
  });

const readFigures = (state: RootState, now: number) => {
  const balances = selectBalances(state);
  return {
    free: balances.freeToSpendCents,
    setAside: balances.assignedByItem,
    // What Free to Spend holds for due bills is still the person's money.
    all:
      balances.freeToSpendCents +
      balances.billCover.coveredCents +
      total(Object.values(balances.assignedByItem)),
    bills: Object.fromEntries(
      Object.entries(selectBillPayments(state, now)).map(([id, list]) => [
        id,
        list.map(({ dueOn, fundedCents, paid }) => [
          dueOn,
          fundedCents,
          paid === null,
        ]),
      ]),
    ),
  };
};

/** What each item could still use, worked out here rather than by the code under test. */
const getNeed = (state: RootState, now: number, on: number, itemId: string) => {
  const held = selectBalances(state).assignedByItem[itemId] ?? 0;
  const entry = state.runway.items.find(({ id }) => id === itemId)!;
  if (entry.archivedAt !== null || (entry.endedAt ?? Infinity) < now) return 0;
  const payload = state.runway.versions.find((v) => v.itemId === itemId)!
    .payload as unknown as Record<string, number | null>;
  if (entry.kind === 'bill') {
    const next = (selectBillPayments(state, now)[itemId] ?? []).find(
      (payment) => payment.dueOn >= on,
    );
    return !next || next.paid
      ? 0
      : Math.max(0, next.totalCents - next.fundedCents);
  }
  if (entry.kind === 'horizon') {
    const next = (selectCostPayments(state, now)[itemId] ?? [])[0];
    return !next || next.paid ? 0 : Math.max(0, next.totalCents - held);
  }
  const most =
    entry.kind === 'goal' ? payload.targetCents : (payload.maxCents ?? null);
  return most === null ? Infinity : Math.max(0, most - held);
};

mock.timers.enable({ apis: ['Date'], now: today + DAY_MS / 2 });

const lives = Array.from({ length: 5_000 }, (_, index) => {
  mock.timers.setTime(today + DAY_MS / 2);
  const { state: fresh, pick } = planAt(index);
  const first = confirmNext(fresh, today, (1 + pick(30, 20)) * 2_500);
  if (!first) return null;
  const events = [31, 32, 33, 34, 35].reduce<{
    state: RootState;
    now: number;
  }>(
    (acc, at) => {
      const { state, now } = acc;
      const kind = pick(at, 9);
      const items = state.runway.items.filter(
        (entry) => entry.kind !== 'source' && entry.kind !== 'payLine',
      );
      const target = items[pick(at + 10, items.length)];
      const cents = (1 + pick(at + 20, 8)) * 2_500;
      if (kind <= 2) {
        const later = confirmNext(
          state,
          now,
          kind === 2 ? pick(at + 30, 10) * 2_500 : 0,
        );
        return later ? { state: later.state, now: later.on } : acc;
      }
      mock.timers.setTime(now + DAY_MS / 2);
      if (kind === 3)
        return { now, state: topUp(state, now, target.id, cents) };
      if (kind === 4) return { now, state: billPaid(state, now, at) };
      if (kind === 5) return { now, state: costPaid(state, now) };
      if (kind === 6)
        return {
          now,
          state: changeItem(state, target.id, { archivedAt: now }),
        };
      if (kind === 7)
        return {
          now,
          state: changeItem(state, target.id, { endedAt: now - DAY_MS }),
        };
      return { now, state: editAmount(state, target.id, cents * 2) };
    },
    { state: first.state, now: first.on },
  );
  const { state, now } = events;
  mock.timers.setTime(now + DAY_MS / 2);
  const records = state.runway.records.filter(
    (entry) => entry.dayId === first.dayKey && entry.kind !== 'proposed',
  );
  const base = getEffectiveSplit(records)!;
  const extra = (1 + pick(40, 30)) * 2_500;
  const arrivedCents = base.arrivedCents + extra;
  const proposed = selectProposedRecord(state, first.dayKey)!;
  const back = getGiveBack({
    base,
    proposed,
    arrivedCents,
    edits: {},
    items: state.runway.items,
    moves: state.runway.moves,
    today: now,
    lacks: readLacks(
      state,
      now,
      { dayId: first.dayKey, on: first.on },
      base.lines,
    ),
  });
  const payload = buildCorrection({
    base,
    arrivedCents,
    edits: back,
    note: null,
  });
  if (payload.lines.some((line) => line.cents < 0)) return null;
  const write = (
    of: RootState,
    id: string,
    body: object,
    supersedesId: string,
  ) =>
    patch(of, {
      records: [
        ...of.runway.records,
        {
          id,
          dayId: first.dayKey,
          kind: 'correction',
          createdAt: now,
          payload: body,
          supersedesId,
        },
      ],
    });
  const before = readFigures(state, now);
  const corrected = write(state, 'correction', payload, base.recordId);
  const after = readFigures(corrected, now);
  const given = base.lines.reduce<Record<string, number>>(
    (sums, line) =>
      Object.hasOwn(back, line.lineId)
        ? {
            ...sums,
            [line.itemId]:
              (sums[line.itemId] ?? 0) + back[line.lineId] - line.cents,
          }
        : sums,
    {},
  );
  const over = Object.entries(given).filter(
    ([itemId, cents]) => cents > getNeed(state, now, first.on, itemId),
  );
  const next = getEffectiveSplit(
    corrected.runway.records.filter(
      (entry) => entry.dayId === first.dayKey && entry.kind !== 'proposed',
    ),
  )!;
  const undone = write(
    corrected,
    'undo',
    buildCorrection({
      base: next,
      arrivedCents: base.arrivedCents,
      edits: Object.fromEntries(
        base.lines.map((line) => [line.lineId, line.cents]),
      ),
      note: null,
    }),
    next.recordId,
  );
  const ids = base.lines.map((line) => line.lineId);
  const ticks = {
    doneLineIds: ids.filter((_, n) => pick(45 + n, 2) === 0),
    handDoneLineIds: ids.filter((_, n) => pick(45 + n, 4) === 0),
    handUndoneLineIds: ids.filter((_, n) => pick(45 + n, 4) === 1),
  };
  const ticked = getCorrectedTicks(ticks, payload.changes, null);
  const back2 = getCorrectedTicks(ticked.next, payload.changes, ticked.removed);
  const sorted = (lists: DayTickLists) =>
    Object.fromEntries(
      Object.entries(lists).map(([key, value]) => [key, [...value].sort()]),
    );
  const problems = [
    ...over.map(
      ([itemId, cents]) =>
        `plan ${index}: ${itemId} given ${cents}, could use ${getNeed(state, now, first.on, itemId)}`,
    ),
    ...(after.all - before.all === extra
      ? []
      : [
          `plan ${index}: all money moved ${after.all - before.all}, not ${extra}`,
        ]),
    ...(JSON.stringify(readFigures(undone, now)) === JSON.stringify(before)
      ? []
      : [`plan ${index}: Undo left figures different`]),
    ...(JSON.stringify(sorted(back2.next)) === JSON.stringify(sorted(ticks))
      ? []
      : [`plan ${index}: Undo left ticks different`]),
  ];
  return { isGivingBack: Object.keys(back).length > 0, problems };
}).filter((entry) => entry !== null);

mock.timers.reset();
const problems = lives.flatMap((entry) => entry.problems);
console.log(
  `give back: ${lives.length} lives, ${lives.filter((entry) => entry.isGivingBack).length} giving back, ${problems.length} problems`,
);
assert.deepEqual(problems.slice(0, 5), []);
assert.ok(lives.length > 2_000);
assert.ok(lives.filter((entry) => entry.isGivingBack).length > 500);

mock.timers.reset();
mock.timers.enable({ apis: ['Date'], now: today + DAY_MS / 2 });

const moves = Array.from({ length: 2_000 }, (_, index) => {
  mock.timers.setTime(today + DAY_MS / 2);
  const { state: fresh, pick } = planAt(index);
  const first = pick(40, 3) === 0 ? null : confirmNext(fresh, today, 0);
  const paid = first?.state ?? fresh;
  const now = today + pick(41, 6) * 8 * DAY_MS;
  mock.timers.setTime(now + DAY_MS / 2);
  const state = pick(42, 2) === 0 ? billPaid(paid, now, 0) : paid;
  const places = state.runway.items.filter((entry) =>
    ['bill', 'envelope', 'goal'].includes(entry.kind),
  );
  const toId = places[pick(43, places.length)].id;
  const home = selectBalances(state).freeToSpendCents;
  const most = deriveBalances(selectBalanceInputs(state)).freeToSpendCents;
  const cents = Math.min(most, (1 + pick(44, 40)) * 2_500);
  if (cents <= 0) return null;
  const transfer = move('moved', 'transfer', now, toId, {
    fromId: null,
    toId,
    cents,
    note: null,
    isOutside: false,
    route: null,
  });
  const preview = previewFreeMove(state, [transfer], now);
  const saved = patch(state, {
    moves: [...state.runway.moves, { ...transfer, createdAt: Date.now() }],
  });
  assert.equal(preview.freeBeforeCents, home, `move ${index}: before`);
  assert.equal(
    preview.freeAfterCents,
    selectBalances(saved).freeToSpendCents,
    `move ${index}: after`,
  );
  const named = new Set(preview.short.map((entry) => entry.billId));
  // What the bill's own rows read, payment by payment.
  const rowShorts = (at: RootState, billId: string) => {
    const facts = selectBillFillFacts(at, now, null);
    return (facts.payments[billId] ?? [])
      .filter((payment) => payment.paid === null)
      .map((payment) => getPaymentShortCents(billId, payment, facts));
  };
  places.forEach(({ id }) => {
    const was = rowShorts(state, id);
    if (rowShorts(saved, id).some((cents, at) => cents > (was[at] ?? 0))) {
      assert.ok(named.has(id), `move ${index}: ${id} went short unnamed`);
    }
  });
  const offered =
    home - getFreeDrawnCents(selectBillFillFacts(state, now, null));
  if (cents <= offered) {
    assert.equal(preview.short.length, 0, `move ${index}: offered yet short`);
  }
  return { isShort: named.size > 0, isOverHome: cents > home, home, most };
}).filter((entry) => entry !== null);

console.log(
  `runway free move: ${moves.length} moves, ${moves.filter((entry) => entry.isShort).length} naming a bill, ${moves.filter((entry) => entry.home !== entry.most).length} where Home's figure is not the ledger's, 0 problems`,
);

mock.timers.reset();
mock.timers.enable({ apis: ['Date'], now: today + DAY_MS / 2 });

/** $500 held, a $400 bill three days late and a $300 bill still to come, the next pay in fourteen days. */
const lateThenSoon = (soonInDays: number, isPinnedPastReach: boolean) => {
  const bill = (
    id: string,
    cents: number,
    due: number,
    orderIndex: number,
    fundedBy: object = { kind: 'suggested' },
  ) =>
    version(id, 'bill', {
      name: id,
      emoji: null,
      priority: 'must',
      orderIndex,
      amount: exact(cents),
      timing: {
        kind: 'date',
        schedule: {
          kind: 'monthly',
          anchor: due,
          monthDays: [new Date(due).getUTCDate()],
        },
      },
      ending: never,
      fundedBy,
      stanceOverride: null,
      groupId: null,
      payOnDay: null,
    });
  return toState(
    toFiguresInput({
      today,
      zone: null,
      plan: { startDate: start, stance: 'conservative', trackingPeriods: [] },
      items: [
        item('job', 'source'),
        item('line', 'payLine'),
        item('late', 'bill'),
        item('soon', 'bill'),
      ],
      versions: [
        version('job', 'source', { name: 'Job', pairings: [] }),
        version('line', 'payLine', {
          name: 'Pay',
          accountId: null,
          schedule: {
            kind: 'everyOtherWeek',
            anchor: today + 14 * DAY_MS,
            monthDays: [],
          },
          amount: exact(100_000),
          ending: never,
          stanceOverride: null,
          pairings: [],
        }),
        bill('late', 40_000, today - 3 * DAY_MS, 1),
        bill(
          'soon',
          30_000,
          today + soonInDays * DAY_MS,
          2,
          // Pinned to a pay day that never comes, so no pay carries it.
          isPinnedPastReach
            ? { kind: 'pay', payLineId: 'none', monthDay: null }
            : { kind: 'suggested' },
        ),
      ],
      days: [],
      records: [],
      moves: [
        move('start', 'start', start, null, {
          amountCents: 50_000,
          holding: 'money',
        }),
      ],
      purchases: [],
      needsHome: [],
      cards: [],
      savedAccounts: [],
      accountBalances: [],
      startedPayments: [],
      closing: null,
    }),
  );
};

mock.timers.setTime(today + DAY_MS / 2);
[
  { soonInDays: 5, isPinned: false },
  { soonInDays: 20, isPinned: true },
].forEach(({ soonInDays, isPinned }) => {
  const state = lateThenSoon(soonInDays, isPinned);
  const look = selectLookahead(state, today);
  const facts = selectBillFillFacts(state, today, look);
  const listed = getBillShorts(
    facts,
    selectComingDays(state, today),
    look.due,
    { late: 'late', soon: 'soon' },
  );
  const dueOn = today + soonInDays * DAY_MS;
  const soon = facts.payments.soon.find((payment) => payment.dueOn === dueOn)!;
  const short = getPaymentShortCents('soon', soon, facts);
  assert.ok(short > 0, `due in ${soonInDays} days: short`);
  assert.equal(
    listed.find((entry) => entry.itemId === 'soon')?.shortCents,
    short,
    `due in ${soonInDays} days: Home's list names it`,
  );
  assert.deepEqual(getPaidFirstIds('soon', dueOn, facts), ['late']);
});

const mismatches: string[] = [];
const agreed = Array.from({ length: 4_000 }, (_, index) => {
  mock.timers.setTime(today + DAY_MS / 2);
  // Half the lives are paid too little to carry their bills, so Free to Spend holds money past the next pay too.
  const { state: fresh, pick } = planAt(index, index % 2 === 0 ? 1 : 10);
  const now = today + pick(50, 14) * 4 * DAY_MS;
  mock.timers.setTime(now + DAY_MS / 2);
  const state = pick(51, 2) === 0 ? billPaid(fresh, now, 0) : fresh;
  const look = selectLookahead(state, now);
  const facts = selectBillFillFacts(state, now, null);
  const full = selectBillFillFacts(state, now, look);
  const comingDays = selectComingDays(state, now);
  const nextPayOn = comingDays.find((day) => day.on >= now)?.on ?? Infinity;
  const names = Object.fromEntries(
    state.runway.items
      .filter((entry) => entry.kind === 'bill')
      .map((entry) => [entry.id, entry.id]),
  );
  const home = getBillShorts(full, comingDays, look.due, names);
  const breakdown = getCoverShorts(full);
  const cover = selectBillCover(state).payments;
  const counts = Object.keys(names).flatMap((billId) =>
    (facts.payments[billId] ?? [])
      .filter((payment) => payment.paid === null)
      .map((payment) => {
        const entry = cover.find(
          (held) => held.billId === billId && held.dueOn === payment.dueOn,
        );
        const isDue = payment.dueOn <= now;
        if (!entry && !isDue) return null;
        const short = getPaymentShortCents(billId, payment, facts);
        const at = `life ${index} ${billId} ${(payment.dueOn - now) / DAY_MS}d`;
        const expect = (surface: string, said: number) => {
          if (said !== short) {
            mismatches.push(`${at}: ${surface} ${said}, shortfall ${short}`);
          }
        };
        expect(
          'sheet',
          getFillShortCents(getPaymentFill(billId, payment, full)),
        );
        expect(
          'row',
          getPaymentStanding(billId, payment, facts).cover?.shortCents ?? 0,
        );
        expect(
          'payday',
          getRowShortCents(
            {
              line: { itemId: billId },
              isWaiting: true,
              payment,
            } as unknown as PaydayBillRow,
            null,
            { ...full, billPayments: full.payments },
          ),
        );
        if (entry && !isDue) {
          expect(
            'breakdown',
            breakdown.find(
              (row) => row.billId === billId && row.dueOn === payment.dueOn,
            )?.shortCents ?? 0,
          );
        }
        const isDrawn = short > (entry?.shortCents ?? short);
        if (short > 0 && !isDue && (entry!.payOn < nextPayOn || isDrawn)) {
          const listed = home.find(
            (row) => row.itemId === billId && row.openDueOn === payment.dueOn,
          );
          const isDueListed = look.due.some((bill) => bill.billId === billId);
          if (!isDueListed) expect('home list', listed?.shortCents ?? 0);
          if (!home.some((row) => row.itemId === billId)) {
            mismatches.push(`${at}: home list never names it, short ${short}`);
          }
        }
        if (short > 0 && !isDue && (entry?.shortCents ?? 0) === 0) {
          if (getPaidFirstIds(billId, payment.dueOn, facts).length === 0) {
            mismatches.push(`${at}: held in full yet short, nothing named`);
          }
        }
        return {
          isShort: short > 0,
          isDrawn: !isDue && isDrawn,
          isPastPay: !isDue && isDrawn && entry!.payOn >= nextPayOn,
        };
      })
      .filter((found) => found !== null),
  );
  return counts;
}).flat();

assert.deepEqual(
  mismatches.slice(0, 8),
  [],
  `${mismatches.length} disagreements about what a bill is short`,
);
console.log(
  `runway bill shorts: ${agreed.length} payments, ${agreed.filter((entry) => entry.isShort).length} short, ${agreed.filter((entry) => entry.isDrawn).length} by a bill paid first (${agreed.filter((entry) => entry.isPastPay).length} due after the next pay), 0 disagreements`,
);
