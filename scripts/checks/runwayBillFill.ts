import assert from 'node:assert/strict';

import { DAY_MS } from '../../src/apps/runway/engine/dates.ts';
import {
  planBillPayments,
  type DraftBillInput,
} from '../../src/apps/runway/engine/demands.ts';
import { collectItemMoney } from '../../src/apps/runway/engine/itemMoney.ts';
import {
  collectMovedIn,
  sumFunded,
  sumTransfers,
  type TransferEntry,
} from '../../src/apps/runway/engine/progress.ts';
import {
  getBillFill,
  getFillShortCents,
  getPaymentFill,
  getPaymentShortCents,
  type BillFillFacts,
} from '../../src/apps/runway/utils/billFill.ts';
import {
  describeBillFillDoor,
  describeBillReadiness,
} from '../../src/apps/runway/utils/billText.ts';
import type { OpenMove } from '../../src/apps/runway/types.ts';
import { formatCents } from '../../src/utils/moneyUtils.ts';

const utc = (year: number, month: number, day: number) =>
  Date.UTC(year, month - 1, day);
const today = utc(2026, 12, 16);
const dueOn = utc(2027, 1, 1);
const days = [
  { dayKey: 'a', on: utc(2026, 12, 1) },
  { dayKey: 'b', on: utc(2026, 12, 15) },
  { dayKey: 'c', on: utc(2026, 12, 29) },
  { dayKey: 'd', on: utc(2027, 1, 12) },
];
const bill: DraftBillInput = {
  itemId: 'phone',
  createdAt: 1,
  priority: 'must',
  orderIndex: 1,
  amount: { lowCents: 36_000, highCents: 36_000 },
  ending: { onDate: null, afterCount: null },
  fundedBy: { kind: 'suggested' },
  schedule: { kind: 'once', anchor: dueOn, monthDays: [] },
};
const horizon = utc(2027, 10, 1);

// The engine hands over the confirmed entries its set-aside figure adds up.
{
  const [payment] = planBillPayments(
    {
      ...bill,
      progress: {
        funded: [
          { dayKey: 'a', on: days[0].on, cents: 12_000 },
          { dayKey: 'moved_m1', on: days[1].on, cents: 5_000, isMoved: true },
        ],
        paid: [],
      },
    },
    days.slice(1),
    horizon,
  );
  assert.equal(payment.fundedCents, 17_000);
  assert.deepEqual(
    payment.funded?.map((entry) => entry.cents),
    [12_000, 5_000],
    'the payment lists the confirmed entries it counts',
  );
  assert.equal(payment.carriedInCents ?? 0, 0);

  const fill = getBillFill(payment, null, today);
  assert.ok(fill);
  assert.deepEqual(
    fill.steps.map((step) => [step.kind, step.isIn, step.runningCents]),
    [
      ['pay', true, 12_000],
      ['moved', true, 17_000],
      ['pay', false, 26_500],
      ['pay', false, 36_000],
    ],
    'confirmed money first, then each planned pay, with a running total',
  );
  assert.equal(fill.summary.setAsideCents, 17_000);
  assert.equal(fill.summary.fullOn, days[2].on);
  assert.equal(fill.summary.daysEarly, 3, 'full three days before it is due');
  assert.equal(fill.summary.shortCents, 0);
  assert.equal(fill.summary.isOnTrack, true);
}

// A past pay that is not confirmed waits, and counts only once it is.
{
  const [payment] = planBillPayments(bill, days, horizon);
  const fill = getBillFill(payment, null, today);
  assert.ok(fill);
  assert.equal(fill.summary.waitingPays, 2, 'Dec 1st and Dec 15th are past');
  assert.equal(fill.summary.setAsideCents, 0);
  assert.deepEqual(
    fill.steps.map((step) => step.isWaiting),
    [true, true, false],
  );
  assert.equal(fill.summary.remainingPays, 3);
  assert.equal(fill.summary.eachCents, 12_000, 'equal pays say each amount');
  const door = describeBillFillDoor(fill.summary, false);
  assert.equal(door.sub, '2 pays waiting for you to confirm');
  assert.equal(door.isShort, false);
}

// Free to Spend closes the gap and a shortfall is said.
{
  const payment = {
    dueOn,
    payOn: dueOn,
    totalCents: 36_000,
    parts: [{ day: days[2], cents: 10_000 }],
    ranged: null,
    isSavingUp: false,
    fundedCents: 20_000,
    fundedDays: 1,
    funded: [{ dayKey: 'start', on: today - DAY_MS, cents: 20_000 }],
    heldNowCents: 20_000,
    heldMostCents: 20_000,
    paid: null,
  };
  const covered = getBillFill(
    payment,
    { coveredCents: 6_000, shortCents: 0 },
    today,
  );
  assert.ok(covered);
  assert.deepEqual(
    covered.steps.map((step) => [step.kind, step.runningCents]),
    [
      ['start', 20_000],
      ['pay', 30_000],
      ['cover', 36_000],
    ],
  );
  assert.equal(covered.summary.fullOn, null, 'pays alone never reach it');
  assert.equal(
    describeBillFillDoor(covered.summary, false).title,
    'Covered by Free to Spend',
  );

  const short = getBillFill(
    payment,
    { coveredCents: 2_000, shortCents: 4_000 },
    today,
  );
  assert.ok(short);
  assert.equal(short.summary.isOnTrack, false);
  assert.ok(
    describeBillFillDoor(short.summary, false)
      .title.replaceAll('\u00a0', ' ')
      .startsWith('$40.00 short by Jan 1st'),
  );
  assert.equal(
    (describeBillFillDoor(short.summary, true).sub ?? '').includes('$'),
    false,
    'a hidden line carries no amount',
  );
  assert.equal(
    getBillFill({ ...payment, paid: { moveId: 'x' } as never }, null, today),
    null,
    'a paid payment has nothing to fill',
  );
  assert.equal(
    getBillFill(
      { ...payment, parts: [], fundedCents: 0, funded: [] },
      null,
      today,
    ),
    null,
    'nothing in or planned draws no door',
  );
  const bare = getBillFill(
    { ...payment, parts: [], fundedCents: 0, funded: [] },
    { coveredCents: 0, shortCents: 36_000 },
    today,
  );
  assert.equal(
    getFillShortCents(bare),
    36_000,
    'a payment nothing has reached is short for all of it, as its row says',
  );
  assert.deepEqual(bare?.steps, []);
}

// The sheet's line counts only money that is confirmed.
{
  const [payment] = planBillPayments(
    {
      ...bill,
      progress: {
        funded: [{ dayKey: 'a', on: days[0].on, cents: 12_000 }],
        paid: [],
      },
    },
    days,
    horizon,
  );
  assert.equal(
    getBillFill(payment, null, today)?.summary.setAsideCents,
    12_000,
    'the door caption counts confirmed money only',
  );
}

// Pays that never reach the total are a shortfall, not "on track".
{
  const [payment] = planBillPayments(
    {
      ...bill,
      progress: {
        funded: [{ dayKey: 'a', on: days[0].on, cents: 12_000 }],
        paid: [],
      },
    },
    [],
    horizon,
  );
  const fill = getBillFill(payment, null, today);
  assert.ok(fill);
  assert.equal(fill.summary.fullOn, null);
  assert.equal(fill.summary.isOnTrack, false);
  assert.equal(fill.summary.shortCents, 24_000, 'the rest is what is missing');
  assert.equal(
    describeBillReadiness(payment, null).lead?.text,
    '$120.00 set aside',
  );

  const scaled = getBillFill(
    {
      ...payment,
      parts: [{ day: days[2], cents: 5_000 }],
    },
    null,
    today,
  );
  assert.ok(scaled);
  assert.equal(
    scaled.summary.shortCents,
    19_000,
    'parts that fall short leave the rest',
  );
  assert.equal(scaled.summary.isOnTrack, false);
  const hidden = describeBillFillDoor(scaled.summary, true);
  assert.equal(hidden.title, 'How it fills up');
  assert.equal(JSON.stringify(hidden).includes('$'), false);
}

// A payment due past the days the plan has worked out is not short, only unfinished.
{
  const yearly = {
    ...bill,
    schedule: {
      kind: 'everyMonths' as const,
      anchor: utc(2028, 4, 29),
      monthDays: [],
      intervalMonths: 24,
    },
  };
  const [far] = planBillPayments(yearly, days.slice(2), utc(2027, 2, 27));
  assert.equal(far.isBeyondHorizon, true);
  assert.equal(far.dueOn, utc(2028, 4, 29));
  assert.ok(
    far.parts.reduce((sum, part) => sum + part.cents, 0) < far.totalCents,
    'the pays carry only their share of it',
  );
  const fill = getBillFill(far, null, today);
  assert.ok(fill);
  assert.equal(fill.summary.isPartial, true);
  assert.equal(fill.summary.shortCents, 0);
  assert.equal(fill.summary.isOnTrack, false);
  const door = describeBillFillDoor(fill.summary, false);
  assert.equal(door.title, 'On track so far');
  assert.equal(door.sub, `${fill.summary.remainingPays} pays planned so far`);
  assert.equal(
    getBillFill(far, { coveredCents: 0, shortCents: 5_000 }, today)?.summary
      .shortCents,
    5_000,
    'what the cover says is short still is',
  );
  const firstPart = far.parts[0];
  const behind = getBillFill(far, null, today, {
    [firstPart.day.dayKey]: 0,
  });
  assert.ok(behind);
  assert.equal(
    behind.summary.shortCents,
    0,
    'a far-off payment is never short',
  );
  assert.equal(behind.summary.behindCents, firstPart.cents);
  assert.equal(
    describeBillFillDoor(behind.summary, false).title,
    `${formatCents(firstPart.cents)} behind so far`,
  );
  const [near] = planBillPayments(bill, days.slice(2, 3), horizon);
  assert.equal(near.isBeyondHorizon, false);
  assert.equal(
    getBillFill(
      { ...near, parts: [{ day: days[2], cents: 10_000 }] },
      null,
      today,
    )?.summary.shortCents,
    26_000,
    'when its last pay is the last before it is due, the rest is short',
  );
}

// A pay the day's own figures cannot fund is not promised.
{
  const [payment] = planBillPayments(bill, days.slice(2), horizon);
  const fill = getBillFill(payment, null, today, { c: 0 });
  assert.ok(fill);
  const gapped = fill.steps.find((step) => step.dayKey === 'c');
  assert.equal(gapped?.cents, 0);
  assert.equal(gapped?.gapCents, 36_000);
  assert.equal(fill.summary.shortCents, 36_000);
  assert.equal(fill.summary.isOnTrack, false);
}

// A later pay that catches up an early shortfall is not short.
{
  const payment = {
    dueOn,
    payOn: dueOn,
    totalCents: 36_000,
    parts: [
      { day: days[1], cents: 18_000 },
      { day: days[2], cents: 18_000 },
    ],
    ranged: null,
    isSavingUp: false,
    fundedCents: 0,
    fundedDays: 0,
    funded: [],
    heldNowCents: 0,
    heldMostCents: 0,
    paid: null,
  };
  const fill = getBillFill(payment, null, today, { b: 0, c: 36_000 });
  assert.ok(fill);
  assert.deepEqual(
    fill.steps.map((step) => [step.cents, step.gapCents, step.runningCents]),
    [
      [0, 18_000, 0],
      [36_000, 0, 36_000],
    ],
    'the later day gives double its share and is not capped',
  );
  assert.equal(fill.summary.shortCents, 0);
  assert.equal(fill.summary.gapPays, 0);
  assert.equal(fill.summary.fullOn, days[2].on);
  assert.equal(fill.summary.isOnTrack, true);
}

// Shares a cent apart still read as equal.
{
  const payment = {
    dueOn,
    payOn: dueOn,
    totalCents: 13_715,
    parts: [
      { day: days[2], cents: 6_858 },
      { day: days[3], cents: 6_857 },
    ],
    ranged: null,
    isSavingUp: false,
    fundedCents: 0,
    fundedDays: 0,
    funded: [],
    heldNowCents: 0,
    heldMostCents: 0,
    paid: null,
  };
  assert.equal(getBillFill(payment, null, today)?.summary.eachCents, 6_858);
}

// Past the pay-on day, money moved in today counts, though the pays and the cover stop at that day.
{
  const phone = (movedCents: number) =>
    planBillPayments(
      {
        ...bill,
        schedule: {
          kind: 'monthly',
          anchor: utc(2026, 12, 18),
          monthDays: [18],
        },
        payOnDay: 14,
        progress: {
          funded: [
            { dayKey: 'a', on: days[0].on, cents: 10_000 },
            ...(movedCents > 0
              ? [
                  {
                    dayKey: 'moved_m2',
                    on: today,
                    cents: movedCents,
                    isMoved: true,
                  },
                ]
              : []),
          ],
          paid: [],
        },
      },
      days.slice(1),
      horizon,
      'conservative',
      { today },
    )[0];
  const factsOf = (payment: ReturnType<typeof phone>): BillFillFacts => ({
    today,
    billCover: {
      payments: [
        {
          billId: 'phone',
          name: 'Phone',
          dueOn: payment.dueOn,
          payOn: payment.payOn,
          gapCents: 26_000,
          coveredCents: 0,
          shortCents: 26_000,
        },
      ],
    },
    lookahead: null,
    payments: { phone: [payment] },
    freeToSpendCents: 0,
  });
  const open = phone(0);
  assert.equal(open.payOn, utc(2026, 12, 14));
  assert.equal(getPaymentShortCents('phone', open, factsOf(open)), 26_000);
  const covered = phone(26_000);
  assert.equal(covered.fundedCents, 10_000);
  assert.equal(covered.heldNowCents, 36_000);
  assert.equal(getPaymentShortCents('phone', covered, factsOf(covered)), 0);
  assert.equal(
    getPaymentFill('phone', covered, factsOf(covered))?.summary.coveredCents,
    0,
  );
}

// A late bill takes what it holds and then Free to Spend; several take it oldest first, never the same money twice.
{
  const late = (over: Record<string, unknown>) => ({
    dueOn: utc(2026, 12, 10),
    payOn: utc(2026, 12, 10),
    totalCents: 36_000,
    parts: [],
    ranged: null,
    isSavingUp: false,
    fundedCents: 0,
    fundedDays: 0,
    funded: [],
    heldNowCents: 0,
    heldMostCents: 0,
    paid: null,
    ...over,
  });
  const shortsOf = (
    payments: Record<string, ReturnType<typeof late>[]>,
    freeToSpendCents: number | null,
  ) => {
    const facts: BillFillFacts = {
      today,
      billCover: null,
      lookahead: null,
      payments,
      freeToSpendCents,
    };
    return Object.entries(payments).flatMap(([id, list]) =>
      list.map((payment) => getPaymentShortCents(id, payment, facts)),
    );
  };
  const some = late({
    fundedCents: 10_000,
    carriedInCents: 10_000,
    heldNowCents: 10_000,
  });
  assert.deepEqual(shortsOf({ e: [some] }, 500_000), [0]);
  assert.deepEqual(shortsOf({ e: [some] }, 0), [26_000]);
  assert.deepEqual(
    shortsOf({ e: [late({ heldNowCents: 36_000 })] }, 0),
    [0],
    'moved in today',
  );
  assert.deepEqual(shortsOf({ e: [late({})] }, 0), [36_000]);
  assert.deepEqual(
    shortsOf(
      {
        water: [late({ dueOn: utc(2026, 12, 12) })],
        power: [late({ dueOn: utc(2026, 12, 8) })],
      },
      40_000,
    ),
    [32_000, 0],
  );
  assert.deepEqual(
    shortsOf(
      {
        e: [
          late({ heldNowCents: 36_000 }),
          late({ dueOn, payOn: today - DAY_MS, heldNowCents: 36_000 }),
        ],
      },
      0,
    ).slice(0, 1),
    [0],
  );
  assert.deepEqual(shortsOf({ e: [some] }, null), [0], 'no money read');
  const coveredFacts: BillFillFacts = {
    today,
    billCover: null,
    lookahead: null,
    payments: { e: [some] },
    freeToSpendCents: 500_000,
  };
  const fill = getPaymentFill('e', some, coveredFacts);
  assert.equal(fill?.summary.coveredCents, 26_000);
  assert.equal(fill?.summary.setAsideCents, 10_000);
}

// A bill's History carries what a paid mark took from what was set aside.
{
  const move = (over: Record<string, unknown>) =>
    ({
      createdAt: 1,
      reversesMoveId: null,
      refId: null,
      ...over,
    }) as unknown as OpenMove;
  const rows = collectItemMoney('phone', {
    startDate: utc(2026, 11, 1),
    moves: [
      move({
        id: 'start_phone',
        kind: 'start',
        refId: 'phone',
        date: utc(2026, 11, 1),
        payload: { amountCents: 36_000 },
      }),
      move({
        id: 'paid_phone_20261201',
        kind: 'billPaid',
        refId: 'phone',
        date: utc(2026, 12, 1),
        payload: {
          amountCents: 36_000,
          paidOn: utc(2026, 12, 1),
          fromFreeCents: 0,
          cardId: null,
        },
      }),
    ],
    records: [],
    arrivedOn: new Map(),
    purchases: [],
  });
  assert.deepEqual(
    rows.map((row) => [row.kind, row.cents]),
    [
      ['paid', -36_000],
      ['start', 36_000],
    ],
    'a paid mark takes what was set aside out of the bill',
  );
}

{
  const held = {
    phone: [
      { dayKey: 'pay_a', on: utc(2026, 12, 5), cents: 12_000 },
      { dayKey: 'pay_b', on: utc(2026, 12, 12), cents: 12_000 },
    ],
  };
  const lower: TransferEntry = {
    moveId: 'lower',
    on: utc(2026, 12, 14),
    fromId: 'phone',
    toId: null,
    cents: 10_000,
    isOutside: false,
  };
  const funded = collectMovedIn([lower], held).phone;
  assert.equal(
    sumFunded(funded),
    24_000 + (sumTransfers([lower]).phone ?? 0),
    'lowering a bill its pays filled takes the money out of what it holds, as the balances do',
  );
  assert.deepEqual(
    funded.map((day) => [day.dayKey, day.cents]),
    [
      ['pay_a', 12_000],
      ['pay_b', 2_000],
    ],
    'the latest money in goes first',
  );
  const early = collectMovedIn(
    [{ ...lower, on: utc(2026, 12, 1), cents: 5_000 }],
    held,
  ).phone;
  assert.equal(
    sumFunded(early),
    24_000,
    'a transfer out never takes money that came in after it',
  );
  const [payment] = planBillPayments(
    { ...bill, progress: { funded, paid: [] } },
    days,
    horizon,
  );
  assert.equal(
    payment.fundedCents,
    14_000,
    'the payment counts what is left after the lowering',
  );
}

console.log('runway bill fill: ok');
