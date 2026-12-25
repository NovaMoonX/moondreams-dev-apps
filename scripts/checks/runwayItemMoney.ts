import assert from 'node:assert/strict';

import {
  closing,
  emptyClosing,
} from '../../src/apps/runway/engine/closings.ts';
import { deriveBalances } from '../../src/apps/runway/engine/balances.ts';
import {
  collectItemMoney,
  withBroughtForward,
  withHeldAfter,
} from '../../src/apps/runway/engine/itemMoney.ts';
import type {
  OpenMove,
  OpenPurchase,
  OpenRecord,
} from '../../src/apps/runway/types.ts';

const DAY = 86_400_000;
const d = (n: number) => Date.UTC(2026, 9, 1) + n * DAY;

const move = (fields: Record<string, unknown>) =>
  ({
    reversesMoveId: null,
    createdAt: 1,
    ...fields,
  }) as unknown as OpenMove;
const startMove = (refId: string | null, amountCents: number) =>
  move({
    id: `start_${refId}`,
    kind: 'start',
    date: d(0),
    refId,
    payload: { amountCents, holding: refId === null ? 'money' : 'envelope' },
  });
const transfer = (
  id: string,
  on: number,
  fromId: string | null,
  toId: string | null,
  cents: number,
) =>
  move({
    id,
    kind: 'transfer',
    date: on,
    refId: null,
    payload: { fromId, toId, cents },
  });
const record = (
  id: string,
  dayId: string,
  lines: { itemId: string; cents: number }[],
  extra: Record<string, unknown> = {},
) =>
  ({
    id,
    dayId,
    kind: 'confirmed',
    createdAt: 1,
    ...extra,
    payload: {
      arrivedCents: 100_000,
      freeToSpendCents: 0,
      stance: 'planned',
      lines: lines.map((line, index) => ({
        lineId: `${id}_${index}`,
        repaysFree: false,
        ...line,
      })),
    },
  }) as unknown as OpenRecord;
const purchase = (
  id: string,
  on: number,
  lines: { envelopeId: string | null; cents: number }[],
) =>
  ({
    id,
    date: on,
    amountCents: lines.reduce((sum, line) => sum + line.cents, 0),
    lines,
    pairedWithId: null,
    paidByCardId: null,
  }) as unknown as OpenPurchase;

const input = {
  startDate: d(0),
  moves: [
    startMove(null, 200_000),
    startMove('groceries', 10_000),
    transfer('t1', d(6), null, 'groceries', 5_000),
    transfer('t2', d(9), 'groceries', 'dining', 2_000),
    transfer('undone', d(9), 'groceries', 'dining', 900),
    move({
      id: 'unundone',
      kind: 'transfer',
      date: d(9),
      refId: null,
      reversesMoveId: 'undone',
      payload: { fromId: 'groceries', toId: 'dining', cents: 900 },
    }),
  ],
  records: [
    record('r1', 'day1', [
      { itemId: 'groceries', cents: 30_000 },
      { itemId: 'dining', cents: 10_000 },
    ]),
    record('r2', 'day2', [{ itemId: 'groceries', cents: 30_000 }]),
    record('r2c', 'day2', [{ itemId: 'groceries', cents: 25_000 }], {
      kind: 'correction',
      supersedesId: 'r2',
      createdAt: 2,
    }),
  ],
  arrivedOn: new Map([
    ['day1', d(1)],
    ['day2', d(15)],
  ]),
  kinds: { groceries: 'envelope' as const, dining: 'envelope' as const },
  purchases: [
    purchase('p1', d(3), [{ envelopeId: 'groceries', cents: 4_218 }]),
    purchase('p2', d(10), [
      { envelopeId: 'groceries', cents: 3_000 },
      { envelopeId: 'dining', cents: 1_500 },
      { envelopeId: 'groceries', cents: 500 },
    ]),
    purchase('refund', d(12), [{ envelopeId: 'groceries', cents: -1_000 }]),
    purchase('old', d(-2), [{ envelopeId: 'groceries', cents: 999 }]),
    purchase('elsewhere', d(4), [{ envelopeId: 'dining', cents: 700 }]),
  ],
};

// Every row the balances count is listed, and what they add up to is the envelope's figure.
{
  const held = deriveBalances(input).assignedByItem.groceries;
  const entries = collectItemMoney('groceries', input);
  assert.deepEqual(
    entries.map((entry) => [entry.kind, entry.id, entry.cents]),
    [
      ['pay', 'pay_day2', 25_000],
      ['purchase', 'refund', 1_000],
      ['purchase', 'p2', -3_500],
      ['move', 't2', -2_000],
      ['move', 't1', 5_000],
      ['purchase', 'p1', -4_218],
      ['pay', 'pay_day1', 30_000],
      ['start', 'start_groceries', 10_000],
    ],
    'newest first; a correction replaces its day; an undone move and a purchase before the start are left out; one purchase on two lines is one row',
  );
  assert.equal(
    entries.reduce((sum, entry) => sum + entry.cents, 0),
    held,
    'the rows add up to the envelope',
  );
  const rows = withHeldAfter(entries, held);
  assert.equal(rows[0].heldAfterCents, held, 'the newest row ends on today');
  assert.equal(rows.at(-1)?.heldAfterCents, 10_000, 'the start reads its own');
  assert.equal(
    rows.find((row) => row.id === 'p1')?.heldAfterCents,
    10_000 + 30_000 - 4_218,
  );
}

// Worked back from today's figure, a list cut short (a closing holds the rest) still ends right.
{
  const rows = withHeldAfter(collectItemMoney('groceries', input), 50_000);
  assert.equal(rows[0].heldAfterCents, 50_000);
  assert.equal(rows[1].heldAfterCents, 50_000 - 25_000);
}

// A Horizon item's paid mark takes what the item held; a goal that helped pay gives its share.
{
  const paid = move({
    id: 'paid1',
    kind: 'costPaid',
    date: d(20),
    refId: 'trip',
    payload: {
      costId: 'flights',
      dueOn: d(20),
      amountCents: 50_000,
      paidOn: d(20),
      fromFreeCents: 5_000,
      mark: 'item',
      purchaseId: null,
      fromGoalCents: 15_000,
      goalId: 'savings',
    },
  });
  const horizonInput = {
    ...input,
    moves: [
      ...input.moves,
      startMove('trip', 40_000),
      startMove('savings', 20_000),
      paid,
    ],
    kinds: {
      ...input.kinds,
      trip: 'horizon' as const,
      savings: 'goal' as const,
    },
  };
  const balances = deriveBalances(horizonInput).assignedByItem;
  const trip = collectItemMoney('trip', horizonInput);
  const savings = collectItemMoney('savings', horizonInput);
  assert.deepEqual(
    trip.map((entry) => [entry.kind, entry.cents]),
    [
      ['paid', -30_000],
      ['start', 40_000],
    ],
  );
  assert.deepEqual(
    savings.map((entry) => [
      entry.kind,
      entry.cents,
      'ownerId' in entry ? entry.ownerId : null,
    ]),
    [
      ['paid', -15_000, 'trip'],
      ['start', 20_000, null],
    ],
  );
  assert.equal(
    trip.reduce((sum, e) => sum + e.cents, 0),
    balances.trip,
  );
  assert.equal(
    savings.reduce((sum, e) => sum + e.cents, 0),
    balances.savings,
  );
}

// Older days summed away by a closing end the list on what the item held before the window.
{
  const entries = collectItemMoney('groceries', input);
  const whole = entries.reduce((sum, entry) => sum + entry.cents, 0);
  const rows = withHeldAfter(entries, 50_000);
  const ended = withBroughtForward(
    withHeldAfter(entries, whole),
    whole,
    'groceries',
    d(5),
  );
  assert.equal(ended.length, rows.length, 'a start row already explains it');
  const noStart = rows.slice(0, 2);
  const carried = withBroughtForward(noStart, 50_000, 'groceries', d(5));
  const last = carried.at(-1);
  assert.equal(last?.kind, 'earlier');
  assert.equal(last?.heldAfterCents, 50_000 - 25_000 - 1_000);
  assert.equal(last?.cents, last?.heldAfterCents);
  assert.equal(
    withBroughtForward(noStart, 50_000, 'groceries', null).length,
    2,
    'nothing summed away, nothing brought forward',
  );
  assert.deepEqual(
    withBroughtForward([], 7_000, 'groceries', d(5)).map((row) => [
      row.kind,
      row.heldAfterCents,
    ]),
    [['earlier', 7_000]],
    'an item with no loaded rows still shows what it holds',
  );
  assert.equal(withBroughtForward([], 0, 'groceries', d(5)).length, 0);
  const summed = rows.filter((row) => row.on >= d(5) || row.kind === 'start');
  const gapped = withBroughtForward(
    withHeldAfter(summed, whole),
    whole,
    'groceries',
    d(5),
  );
  const start = gapped.at(-1);
  const earlier = gapped.at(-2);
  assert.equal(start?.kind, 'start', 'the start stays the oldest row');
  assert.equal(start?.heldAfterCents, start?.cents, 'the start holds itself');
  assert.equal(earlier?.kind, 'earlier', 'the summed days sit above it');
}

// A bill's History settles its paid marks against the closing's set-aside money and paid marks too, so a cut window never loses a row.
{
  const closing = {
    ...emptyClosing('2026-10', d(0)),
    billFunded: {
      phone: [{ dayKey: 'old', on: d(2), cents: 20_000 }],
    },
    billPaid: {
      phone: [
        {
          moveId: 'closed_paid',
          dueOn: d(5),
          amountCents: 5_000,
          paidOn: d(5),
          fromFreeCents: 0,
          cardId: null,
        },
      ],
    },
  };
  const live = {
    startDate: d(0),
    moves: [
      move({
        id: 'paid_phone',
        kind: 'billPaid',
        refId: 'phone',
        date: d(20),
        payload: {
          amountCents: 15_000,
          paidOn: d(20),
          fromFreeCents: 0,
          cardId: null,
        },
      }),
    ],
    records: [],
    arrivedOn: new Map<string, number>(),
    purchases: [],
  };
  assert.deepEqual(
    collectItemMoney('phone', { ...live, closing }).map((row) => [
      row.id,
      row.cents,
    ]),
    [
      ['paid_phone_phone', -15_000],
      ['closed_paid_phone', -5_000],
    ],
    'what the closing set aside covers a paid mark, and its own paid marks are listed',
  );
  assert.deepEqual(
    collectItemMoney('phone', live).map((row) => row.cents),
    [],
    'without the closing nothing was set aside to take out',
  );
}

// No starting point, no history.
assert.deepEqual(
  collectItemMoney('groceries', { ...input, startDate: null }),
  [],
);

// Within a day only a bill is ever reordered, and only so money out that later money in covers waits for it.
{
  const shown = (cents: number[], opening: number, isBill: boolean) => {
    const entries = cents.map((value, index) => ({
      kind: 'earlier' as const,
      id: `${index}`,
      on: d(3),
      cents: value,
      before: d(4),
    }));
    const now = cents.reduce((sum, value) => sum + value, opening);
    return withHeldAfter([...entries].reverse(), now, isBill)
      .reverse()
      .map((row) => [row.cents, row.heldAfterCents]);
  };
  assert.deepEqual(shown([-80, 100], 50, false), [
    [-80, -30],
    [100, 70],
  ]);
  assert.deepEqual(shown([-80, -30, -10], 50, false), [
    [-80, -30],
    [-30, -60],
    [-10, -70],
  ]);
  assert.deepEqual(shown([-80, -30, -10], 50, true), [
    [-80, -30],
    [-30, -60],
    [-10, -70],
  ]);
  assert.deepEqual(shown([-80, -10, 100], 50, true), [
    [100, 150],
    [-80, 70],
    [-10, 60],
  ]);
  assert.deepEqual(shown([-80, 20], 50, true), [
    [-80, -30],
    [20, -10],
  ]);
}

// Random days of moves, spends, pays and paid marks: every row holds what a walk in real order held, with and without a closed month behind it.
{
  const random = (seed: number) => {
    let state = seed;
    return (below: number) => {
      state = (state * 48_271) % 2_147_483_647;
      return state % below;
    };
  };
  const ids = ['rent', 'food', 'trip', 'car'] as const;
  const kinds = {
    rent: 'bill' as const,
    food: 'envelope' as const,
    trip: 'horizon' as const,
    car: 'goal' as const,
  };
  type Item = (typeof ids)[number];
  interface Step {
    rowId: string;
    item: Item;
    cents: number;
    on: number;
    made: number;
    isPay: boolean;
    move?: OpenMove;
    record?: OpenRecord;
    purchase?: OpenPurchase;
  }
  Array.from({ length: 300 }, (_, run) => {
    const pick = random(run * 7_919 + 13);
    const opening = 1_000;
    const held: Record<Item, number> = {
      rent: opening,
      food: opening,
      trip: opening,
      car: opening,
    };
    const toStep = (on: number, at: number): Step => {
      const id = `s${at}`;
      const item = ids[pick(4)];
      const cents = 100 * (1 + pick(20));
      const made = d(on) + pick(1_000) * 100 + at;
      const base = { item, on, made, isPay: false };
      const what = pick(4);
      if (what === 0) {
        return {
          ...base,
          rowId: `pay_${id}`,
          cents,
          isPay: true,
          record: record(id, id, [{ itemId: item, cents }], {
            createdAt: made,
          }),
        };
      }
      const isOut = what > 1;
      if (what === 3 && item === 'food') {
        return {
          ...base,
          rowId: id,
          cents: -cents,
          purchase: {
            ...purchase(id, d(on), [{ envelopeId: item, cents }]),
            createdAt: made,
          },
        };
      }
      if (what === 3 && item === 'rent') {
        return {
          ...base,
          rowId: `${id}_rent`,
          cents: -cents,
          move: move({
            id,
            kind: 'billPaid',
            refId: item,
            date: d(200 + at),
            createdAt: made,
            payload: {
              amountCents: cents,
              paidOn: d(on),
              fromFreeCents: 0,
              cardId: null,
            },
          }),
        };
      }
      if (what === 3 && item === 'car') {
        return {
          ...base,
          rowId: `${id}_car`,
          cents: -cents,
          move: move({
            id,
            kind: 'costPaid',
            refId: 'other',
            date: d(200 + at),
            createdAt: made,
            payload: {
              costId: id,
              dueOn: d(200 + at),
              amountCents: cents,
              paidOn: d(on),
              fromFreeCents: 0,
              fromGoalCents: cents,
              goalId: item,
              mark: 'item',
              purchaseId: null,
            },
          }),
        };
      }
      return {
        ...base,
        rowId: id,
        cents: isOut ? -cents : cents,
        move: {
          ...transfer(
            id,
            d(on),
            isOut ? item : null,
            isOut ? null : item,
            cents,
          ),
          createdAt: made,
        },
      };
    };
    const inRealOrder = [10, 11, 35, 36]
      .flatMap((on, day) =>
        Array.from({ length: 1 + pick(6) }, (_, at) =>
          toStep(on, day * 10 + at),
        ),
      )
      .sort(
        (a, b) =>
          a.on - b.on || Number(b.isPay) - Number(a.isPay) || a.made - b.made,
      );
    // A bill is never paid or moved out of past what it holds, as the app's screens allow.
    const walked = inRealOrder.reduce<(Step & { after: number })[]>(
      (acc, step) => {
        if (step.item === 'rent' && held.rent + step.cents < 0) return acc;
        held[step.item] += step.cents;
        return [...acc, { ...step, after: held[step.item] }];
      },
      [],
    );
    const isClosed = run % 2 === 1;
    const closed = walked.filter(
      (step) =>
        isClosed &&
        step.on < 31 &&
        !(step.move?.kind === 'billPaid' && step.item === 'rent'),
    );
    // Closed paid marks of a bill stay listed beside the closing, so those days hold none.
    if (
      isClosed &&
      walked.some((step) => step.on < 31 && step.move?.kind === 'billPaid')
    )
      return run;
    const live = walked.filter((step) => !closed.includes(step));
    const starts = ids.map((id) => startMove(id, opening));
    const ledger = (steps: readonly Step[]) => ({
      moves: steps.flatMap((step) => (step.move ? [step.move] : [])),
      records: steps.flatMap((step) => (step.record ? [step.record] : [])),
      purchases: steps.flatMap((step) =>
        step.purchase ? [step.purchase] : [],
      ),
      days: steps.flatMap((step) =>
        step.record
          ? [
              {
                id: step.record.dayId,
                expectedOn: d(step.on),
                arrivedOn: d(step.on),
              },
            ]
          : [],
      ),
    });
    const before = ledger(closed);
    const after = ledger(live);
    const arrivedOn = new Map(after.days.map((day) => [day.id, day.arrivedOn]));
    const randomInput = {
      startDate: d(0),
      moves: [...starts, ...after.moves].reverse(),
      records: after.records,
      arrivedOn,
      expectedOn: arrivedOn,
      purchases: after.purchases,
      kinds,
      closing:
        closed.length === 0
          ? null
          : closing('2026-10', null, {
              startDate: d(0),
              ...before,
              billIds: new Set(['rent']),
            }),
    };
    const balances = deriveBalances(randomInput).assignedByItem;
    ids.forEach((id) => {
      const whole = collectItemMoney(id, randomInput);
      const rows = withBroughtForward(
        withHeldAfter(whole, balances[id] ?? 0, id === 'rent'),
        balances[id] ?? 0,
        id,
        closed.length === 0 ? null : d(31),
      );
      assert.equal(balances[id], held[id], `balance ${run} ${id}`);
      assert.equal(rows[0].heldAfterCents, held[id], `newest ${run} ${id}`);
      assert.deepEqual(
        rows
          .filter((row) => row.kind !== 'start' && row.kind !== 'earlier')
          .map((row) => [row.id, row.heldAfterCents]),
        live
          .filter((step) => step.item === id)
          .map((step) => [step.rowId, step.after])
          .reverse(),
        `walk ${run} ${id}`,
      );
    });
    return run;
  });
}

console.log('runway item money: ok');
