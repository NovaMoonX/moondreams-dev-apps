import type { RecordLine } from '@apps/runway/types';
import assert from 'node:assert/strict';

import { deriveBalances } from '../../src/apps/runway/engine/balances.ts';
import {
  computeBillCover,
  type BillCover,
} from '../../src/apps/runway/engine/billCover.ts';
import { DAY_MS } from '../../src/apps/runway/engine/dates.ts';
import {
  planBillPayments,
  type BillPayment,
  type DraftBillInput,
} from '../../src/apps/runway/engine/demands.ts';
import { START_DAY_KEY } from '../../src/apps/runway/engine/engineConstants.ts';
import { collectItemMoney } from '../../src/apps/runway/engine/itemMoney.ts';
import {
  collectFunded,
  collectMovedIn,
  collectPaid,
  collectTransferEntries,
  settlePaid,
  sumFunded,
  sumTransfers,
  type TransferEntry,
} from '../../src/apps/runway/engine/progress.ts';
import { getPayGaps } from '@apps/runway/utils/paydaySteps';
import {
  getBillFill,
  getFreeDrawnCents,
  getPaidEffect,
  getPaymentStanding,
  getFillShortCents,
  getPaymentFill,
  getPaymentShortCents,
  getFreeDrawnShares,
  isFundable,
  getLateChoice,
  isLeftForOlder,
  type BillFillFacts,
  getPaidFirstIds,
  getBillShort,
} from '../../src/apps/runway/utils/billFill.ts';
import {
  getBillShorts,
  splitFixes,
} from '../../src/apps/runway/utils/homeCards.ts';
import { describeDueBills } from '../../src/apps/runway/utils/lookaheadText.ts';
import {
  describeBillFillDoor,
  describeBillReadiness,
} from '../../src/apps/runway/utils/billText.ts';
import type { OpenMove, OpenRecord } from '../../src/apps/runway/types.ts';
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
    isReady: true,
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
    sinceByBill: {},
  });
  const open = phone(0);
  assert.equal(open.payOn, utc(2026, 12, 14));
  assert.equal(getPaymentShortCents('phone', open, factsOf(open)), 26_000);
  const covered = phone(26_000);
  assert.equal(covered.fundedCents, 36_000);
  assert.equal(covered.heldNowCents, 36_000);
  assert.equal(getPaymentShortCents('phone', covered, factsOf(covered)), 0);
  assert.equal(
    getPaymentFill('phone', covered, factsOf(covered))?.summary.coveredCents,
    0,
  );
}

// A bill is short only when a payment won't be whole by its due day, counting every pay before it.
{
  const pays = {
    a: { dayKey: 'a', on: utc(2026, 12, 27) },
    b: { dayKey: 'b', on: utc(2026, 12, 30) },
    c: { dayKey: 'c', on: utc(2027, 1, 10) },
    d: { dayKey: 'd', on: utc(2027, 1, 14) },
    e: { dayKey: 'e', on: utc(2027, 2, 27) },
  };
  const water = (on: number, keys: (keyof typeof pays)[]) => ({
    dueOn: on,
    payOn: on,
    totalCents: 6_500,
    parts: keys.map((key, at) => ({
      day: pays[key],
      cents: at === 2 ? 2_166 : 2_167,
    })),
    ranged: null,
    isSavingUp: false,
    fundedCents: 0,
    fundedDays: 0,
    funded: [],
    heldNowCents: 0,
    heldMostCents: 0,
    paid: null,
  });
  const factsOf = (
    drafted: Partial<Record<keyof typeof pays, number>>,
    list: ReturnType<typeof water>[],
  ): BillFillFacts => ({
    isReady: true,
    sinceByBill: {},
    today: utc(2026, 12, 24),
    billCover: null,
    lookahead: {
      steps: Object.entries(drafted).map(([dayKey, cents]) => ({
        dayKey,
        lines: [{ itemId: 'water', cents }],
      })),
    } as unknown as BillFillFacts['lookahead'],
    payments: { water: list },
    freeToSpendCents: 0,
  });
  const january = water(utc(2027, 1, 12), ['a', 'b', 'c']);
  assert.equal(
    getBillShort('water', factsOf({ a: 2_167, b: 0, c: 4_333 }, [january])),
    null,
    'made whole by a later pay before the due day',
  );
  assert.deepEqual(
    getBillShort(
      'water',
      factsOf({ a: 2_167, b: 0, c: 2_166, d: 2_167 }, [january]),
    ),
    { dueOn: january.dueOn, cents: 2_167 },
    'made whole only after it',
  );
  const march = water(utc(2027, 3, 15), ['e']);
  const later = factsOf({ a: 2_167, b: 2_167, c: 2_166, e: 1_000 }, [
    january,
    march,
  ]);
  assert.deepEqual(
    getBillShort('water', later),
    { dueOn: march.dueOn, cents: 5_500 },
    'a later payment short while the next one is fine',
  );
  const names = { water: 'Water' };
  assert.deepEqual(
    getBillShorts(later, [], [], names).map((entry) => [
      entry.openDueOn,
      entry.shortCents,
    ]),
    [[march.dueOn, 5_500]],
    'Home says the same figure and day',
  );
  const late = water(utc(2026, 12, 10), []);
  const [listed] = getBillShorts(
    { ...factsOf({}, [late]), lookahead: null },
    [],
    [{ billId: 'water', dueOn: late.dueOn }],
    names,
  );
  assert.deepEqual(
    [
      listed.late,
      listed.shortCents,
      getBillShort('water', factsOf({}, [late])),
    ],
    [{ count: 1, dueOn: late.dueOn, shortCents: 6_500 }, 6_500, null],
    'a late bill',
  );
  // Worked by hand: $50 of Free to Spend goes to the late bill, $15 short; water's pays give $21.66 and
  // nothing by Jan 12 beyond what made $43.33, so $21.67 is short; gas is made whole in time.
  const both = factsOf({ a: 2_167, b: 0, c: 2_166, d: 2_167 }, [january]);
  const three = getBillShorts(
    {
      ...both,
      lookahead: {
        steps: [
          ...both.lookahead!.steps,
          { dayKey: 'b', lines: [{ itemId: 'gas', cents: 6_500 }] },
        ],
      } as unknown as BillFillFacts['lookahead'],
      payments: {
        water: [january],
        gas: [water(utc(2027, 1, 12), ['b'])].map((payment) => ({
          ...payment,
          parts: [{ day: pays.b, cents: 6_500 }],
        })),
        power: [late],
      },
      freeToSpendCents: 5_000,
    },
    [],
    [{ billId: 'power', dueOn: late.dueOn }],
    { water: 'Water', gas: 'Gas', power: 'Power' },
  );
  assert.deepEqual(
    Object.fromEntries(
      three.map((entry) => [entry.itemId, [entry.openDueOn, entry.shortCents]]),
    ),
    {
      power: [late.dueOn, 1_500],
      water: [january.dueOn, 2_167],
    },
    'each short payment once, with its own figure',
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
      isReady: true,
      sinceByBill: {},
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
    shortsOf(
      {
        e: [
          late({
            fundedCents: 36_000,
            carriedInCents: 36_000,
            heldNowCents: 36_000,
          }),
        ],
      },
      0,
    ),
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
          late({
            fundedCents: 36_000,
            carriedInCents: 36_000,
            heldNowCents: 36_000,
          }),
          late({ dueOn, payOn: today - DAY_MS }),
        ],
      },
      0,
    ).slice(0, 1),
    [0],
  );
  assert.deepEqual(
    shortsOf({ e: [some] }, null),
    [26_000],
    'no money read counts as none',
  );
  const coveredFacts: BillFillFacts = {
    isReady: true,
    today,
    billCover: null,
    lookahead: null,
    payments: { e: [some] },
    freeToSpendCents: 500_000,
    sinceByBill: {},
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

// $1,000 monthly, today Dec 16, Free to Spend $0: each payment is read with the money the engine put on it.
{
  const on = (month: number, extra: Record<string, unknown> = {}) =>
    ({
      dueOn: utc(2026, month, 1),
      payOn: utc(2026, month, 1),
      totalCents: 100_000,
      parts: [],
      fundedCents: 0,
      funded: [],
      heldNowCents: 0,
      paid: null,
      ...extra,
    }) as unknown as BillPayment;
  const jan = (extra: Record<string, unknown> = {}) =>
    on(13, { payOn: utc(2027, 1, 1), ...extra });
  const full = (month: number) =>
    on(month, { fundedCents: 100_000, carriedInCents: 100_000 });
  const facts = (
    payments: Record<string, BillPayment[]>,
    over: Partial<BillFillFacts> = {},
  ): BillFillFacts => ({
    isReady: true,
    today,
    billCover: null,
    lookahead: null,
    payments,
    freeToSpendCents: 0,
    sinceByBill: {},
    ...over,
  });
  // A waived December never blocks January: December leads, January is still offered and named.
  assert.deepEqual(getLateChoice(on(13), on(12)), {
    dueOn: on(12).dueOn,
    insteadDueOn: on(13).dueOn,
    passedDueOn: null,
  });
  assert.deepEqual(getLateChoice(on(12), on(12)), {
    dueOn: on(12).dueOn,
    insteadDueOn: null,
    passedDueOn: null,
  });
  // Opened on a paid January, December is still offered.
  assert.deepEqual(getLateChoice(on(13, { paid: {} }), on(12)), {
    dueOn: on(13).dueOn,
    insteadDueOn: null,
    passedDueOn: on(12).dueOn,
  });
  // Shown on December, the header and button are December's: the date differs from the opened one.
  assert.notEqual(getLateChoice(on(13), on(12)).dueOn, on(13).dueOn);
  // Two unpaid weekly payments ticked at once: the earlier one in the batch counts as marked.
  const weekly = facts({ w: [on(12), on(12, { dueOn: utc(2026, 12, 8) })] });
  const both = new Set([utc(2026, 12, 1), utc(2026, 12, 8)]);
  assert.equal(isLeftForOlder('w', utc(2026, 12, 8), both, weekly), false);
  assert.equal(
    isLeftForOlder('w', utc(2026, 12, 8), new Set([utc(2026, 12, 8)]), weekly),
    true,
  );

  // A varying $120 bill Free to Spend already covers says nothing more comes out of it.
  const varying = on(13, { totalCents: 12_000 });
  const side = {
    payments: { v: [varying] },
    freeCents: 50_000,
    cover: {
      payments: [
        {
          billId: 'v',
          dueOn: varying.dueOn,
          coveredCents: 12_000,
        } as BillCover['payments'][number],
      ],
    },
  };
  assert.equal(
    getPaidEffect({
      marks: [{ billId: 'v', payment: varying, amountCents: 12_000 }],
      before: side,
      after: side,
    }).fromFreeCents,
    0,
  );

  const shorts = (input: BillFillFacts) =>
    Object.entries(input.payments).flatMap(([id, list]) =>
      list.map((payment) => getPaymentShortCents(id, payment, input)),
    );
  const bothLate = [full(11), full(12)];
  assert.deepEqual(
    shorts(facts({ e: bothLate })),
    [0, 0],
    'two late payments both set aside',
  );
  const oneHeld = facts({ e: [full(12), jan()] });
  assert.equal(
    getPaymentStanding('e', jan(), oneHeld).payment.fundedCents,
    0,
    'the late one’s money is not also the next one’s',
  );
  const enough = facts({
    e: [
      full(12),
      jan({ fundedCents: 100_000, carriedInCents: 100_000 }),
      on(14, { payOn: utc(2027, 2, 1) }),
    ],
  });
  assert.deepEqual(
    shorts(enough).slice(0, 2),
    [0, 0],
    'the late one and the next are both met',
  );
  const forgotten = [on(9), full(12)];
  assert.deepEqual(
    shorts(
      facts({ e: forgotten }, { sinceByBill: { e: utc(2026, 10, 1) } }),
    ).slice(1),
    [0],
    'an old one from before the bill counts takes nothing',
  );
  assert.deepEqual(
    shorts(facts({ e: [on(12)] }, { freeToSpendCents: null })),
    [100_000],
    'no starting money still names the gap',
  );
  const due = [
    {
      billId: 'e',
      dueOn: utc(2026, 11, 1),
      laterDueOn: [utc(2026, 12, 1)],
    },
  ];
  assert.deepEqual(
    getBillShorts(
      facts({ e: [full(11), on(12)] }),
      [{ on: utc(2026, 12, 29) }],
      due,
      { e: 'Electric' },
    ).map((entry) => [entry.dueOn, entry.openDueOn, entry.shortCents]),
    [[utc(2026, 11, 1), utc(2026, 12, 1), 100_000]],
    'a second late payment is listed, one row for the bill',
  );
  const shared = facts(
    {
      a: [on(12, { totalCents: 30_000 })],
      b: [on(12, { totalCents: 40_000 })],
    },
    { freeToSpendCents: 50_000 },
  );
  assert.deepEqual(shorts(shared), [0, 20_000]);
  assert.equal(
    getFreeDrawnCents(shared),
    50_000,
    'what late bills draw is not offered again',
  );
}

// Property check over small plans built by the engine itself.
{
  const startDate = utc(2026, 10, 1);
  const horizonOn = utc(2027, 3, 1);
  const rngFrom = (seed: number) => {
    const state = { at: seed };
    return () => {
      state.at = (state.at + 0x6d2b79f5) | 0;
      const a = Math.imul(state.at ^ (state.at >>> 15), 1 | state.at);
      const b = a ^ (a + Math.imul(a ^ (a >>> 7), 61 | a));
      return ((b ^ (b >>> 14)) >>> 0) / 4294967296;
    };
  };
  const times = <T>(count: number, make: (index: number) => T) =>
    Array.from({ length: count }, (_, index) => make(index));
  const sum = (values: readonly number[]) =>
    values.reduce((total, value) => total + value, 0);
  const move = (id: string, kind: string, over: Record<string, unknown>) =>
    ({
      id,
      kind,
      createdAt: 1,
      reversesMoveId: null,
      refId: null,
      date: startDate,
      ...over,
    }) as unknown as OpenMove;

  const makePlan = (seed: number) => {
    const rng = rngFrom(seed);
    const below = (count: number) => Math.floor(rng() * count);
    const pick = <T>(list: readonly T[]) => list[below(list.length)];
    const gap = pick([7, 14]);
    const first = startDate + below(gap) * DAY_MS;
    const allPays = times(22, (index) => ({
      dayKey: `p${index}`,
      on: first + index * gap * DAY_MS,
    })).filter((day) => day.on < horizonOn);
    const pastPays = allPays.filter((day) => day.on <= today && rng() < 0.75);
    // A past pay is either confirmed or skipped; neither stays among the coming days.
    const days = allPays.filter((day) => day.on > today);
    const bills = times(1 + below(3), (index) => {
      const id = `bill${index}`;
      const total = pick([5_000, 12_300, 36_000, 100_000]);
      const kind = pick([
        'monthly',
        'monthly',
        'weekly',
        'everyOtherWeek',
        'yearly',
      ] as const);
      const anchor = utc(2026, pick([10, 11, 12]), 1 + below(27));
      const isMonthly = kind === 'monthly';
      const input: DraftBillInput = {
        itemId: id,
        createdAt: rng() < 0.7 ? startDate : startDate + below(70) * DAY_MS,
        priority: 'must',
        orderIndex: index,
        amount: {
          lowCents: rng() < 0.2 ? Math.floor(total * 0.7) : total,
          highCents: total,
        },
        // A last date soon leaves no next payment after the late ones.
        ending: {
          onDate: rng() < 0.2 ? today + (below(30) - 10) * DAY_MS : null,
          afterCount: null,
        },
        payOnDay: isMonthly && rng() < 0.35 ? 1 + below(28) : null,
        fundedBy: { kind: 'suggested' },
        schedule:
          kind === 'yearly'
            ? {
                kind: 'everyMonths' as const,
                anchor,
                monthDays: [],
                intervalMonths: 12,
              }
            : {
                kind,
                anchor,
                monthDays: isMonthly ? [new Date(anchor).getUTCDate()] : [],
              },
      };
      const past = planBillPayments(input, days, horizonOn).filter(
        (payment) => payment.dueOn <= today,
      );
      const lateCount = below(4);
      const paid = past.flatMap((payment, at) => {
        const isLate = at >= past.length - lateCount;
        if (isLate || rng() < 0.15) return [];
        return [
          move(`paid_${id}_${at}`, 'billPaid', {
            refId: id,
            date: payment.dueOn,
            payload: {
              amountCents: total,
              paidOn: payment.dueOn,
              fromFreeCents: 0,
              cardId: null,
            },
          }),
        ];
      });
      const start = pick([0, 0, total, 2 * total, below(total)]);
      const movedCents = rng() < 0.25 ? 1 + below(2 * total) : 0;
      return { id, total, input, paid, start, movedCents };
    });
    const records = pastPays.map(
      (day) =>
        ({
          id: `r_${day.dayKey}`,
          dayId: day.dayKey,
          kind: 'confirmed',
          createdAt: 1,
          payload: {
            stance: 'conservative',
            arrivedCents: 100_000,
            freeToSpendCents: 0,
            lines: bills.flatMap((entry) =>
              rng() < 0.2
                ? [
                    {
                      lineId: entry.id,
                      itemId: entry.id,
                      cents: 1 + below(entry.total),
                    },
                  ]
                : [],
            ),
          },
        }) as unknown as OpenRecord,
    );
    // A mark takes from Free to Spend what the bill didn't hold on the day, as Mark paid writes it.
    const funded = collectFunded(
      records,
      new Map(pastPays.map((day) => [day.dayKey, day.on])),
    );
    bills.forEach(({ id, start, total, paid }) => {
      const held = [
        { dayKey: START_DAY_KEY, on: startDate, cents: start },
        ...(funded[id] ?? []),
      ];
      const settled = settlePaid(
        held,
        paid.flatMap((entry) => collectPaid([entry])[id]),
      );
      paid.forEach((entry, at) => {
        Object.assign(entry.payload, {
          fromFreeCents: Math.min(total, settled[at].fromFreeCents),
        });
      });
    });
    const top = Math.max(...bills.map((entry) => entry.total));
    const ledgerFree = pick([null, 0, 0, below(top * 3), below(top)]);
    const lookShare = rng() < 0.3 ? pick([0, 0.5, 1]) : null;
    return { days, pastPays, bills, records, ledgerFree, lookShare };
  };

  /** The facts the app would hand the screens, with `extra` moved into one bill today from outside. */
  const readPlan = (
    plan: ReturnType<typeof makePlan>,
    extra: { billId: string; cents: number } | null = null,
  ) => {
    const { days, pastPays, bills, records, ledgerFree } = plan;
    const transfers = [
      ...bills.map(({ id, movedCents }) => ({ id, cents: movedCents })),
      ...(extra ? [{ id: extra.billId, cents: extra.cents }] : []),
    ].flatMap(({ id, cents }, index) =>
      cents > 0
        ? [
            move(`t${index}`, 'transfer', {
              date: today,
              payload: {
                fromId: null,
                toId: id,
                cents,
                isOutside: true,
              },
            }),
          ]
        : [],
    );
    const moves = [
      move('start', 'start', { payload: { amountCents: 1_000_000 } }),
      ...bills.map(({ id, start }) =>
        move(`start_${id}`, 'start', {
          refId: id,
          payload: { amountCents: start },
        }),
      ),
      ...bills.flatMap((entry) => entry.paid),
      ...transfers,
    ];
    const arrivedOn = new Map(pastPays.map((day) => [day.dayKey, day.on]));
    const balances = deriveBalances({
      startDate,
      moves,
      records,
      arrivedOn,
      kinds: Object.fromEntries(bills.map(({ id }) => [id, 'bill' as const])),
    });
    const funded = collectFunded(records, arrivedOn);
    const payments = Object.fromEntries(
      bills.map(({ id, input, start }) => {
        const held = collectMovedIn(collectTransferEntries(moves, startDate), {
          [id]: [
            { dayKey: START_DAY_KEY, on: startDate, cents: start },
            ...(funded[id] ?? []),
          ],
        })[id];
        return [
          id,
          planBillPayments(
            {
              ...input,
              progress: {
                funded: held ?? [],
                paid: settlePaid(held ?? [], collectPaid(moves)[id] ?? []),
              },
            },
            days,
            horizonOn,
            'conservative',
            { today, startDate },
          ),
        ];
      }),
    );
    const nextPayOn = days[0]?.on ?? null;
    const billCover = computeBillCover({
      today,
      bills: bills.map(({ id }) => ({ id, name: id, isDated: true })),
      payments,
      nextPayOn,
      freeToSpendCents: ledgerFree ?? 0,
    });
    // A look-ahead that gives each coming day only a share of what was planned on it.
    const lookahead =
      plan.lookShare === null
        ? null
        : ({
            steps: days.map((day) => ({
              dayKey: day.dayKey,
              lines: bills.map(({ id }) => ({
                itemId: id,
                cents: Math.floor(
                  plan.lookShare! *
                    sum(
                      payments[id].flatMap((payment) =>
                        payment.parts
                          .filter((part) => part.day.dayKey === day.dayKey)
                          .map((part) => part.cents),
                      ),
                    ),
                ),
              })),
            })),
          } as unknown as BillFillFacts['lookahead']);
    const facts: BillFillFacts = {
      isReady: true,
      today,
      billCover,
      lookahead,
      payments,
      freeToSpendCents:
        ledgerFree === null ? null : ledgerFree - billCover.coveredCents,
      sinceByBill: Object.fromEntries(
        bills.map(({ id, input }) => [
          id,
          Math.max(input.createdAt, startDate),
        ]),
      ),
    };
    return { facts, nextPayOn, pools: balances.assignedByItem };
  };

  const open = (facts: BillFillFacts, id: string) =>
    facts.payments[id].filter(
      (payment) =>
        payment.paid === null && payment.dueOn >= facts.sinceByBill[id],
    );
  const failures: Record<string, number[]> = {};
  const fail = (rule: string, seed: number) =>
    (failures[rule] ??= []).push(seed);
  const seen = {
    late: 0,
    short: 0,
    moved: 0,
    looked: 0,
    outOfReach: 0,
    named: 0,
    onlyLate: 0,
  };

  times(3000, (index) => index + 1).forEach((seed) => {
    const plan = makePlan(seed);
    const { facts, pools } = readPlan(plan);
    const rows = plan.bills.flatMap(({ id }) =>
      open(facts, id).map((payment) => ({
        id,
        payment,
        standing: getPaymentStanding(id, payment, facts),
        short: getPaymentShortCents(id, payment, facts),
      })),
    );
    const due = rows.filter((row) => row.payment.dueOn <= today);
    seen.late += due.length > 0 ? 1 : 0;
    seen.short += due.some((row) => row.short > 0) ? 1 : 0;
    seen.looked += facts.lookahead === null ? 0 : 1;

    plan.bills.forEach(({ id }) => {
      const pool = Math.max(0, pools[id] ?? 0);
      // The engine's own capped figure agrees with the balance it is read from.
      const [oldest] = open(facts, id);
      const lastPaidDueOn = Math.max(
        0,
        ...facts.payments[id]
          .filter((payment) => payment.paid !== null)
          .map((payment) => payment.dueOn),
      );
      const isUnsettledBefore = facts.payments[id].some(
        (payment) =>
          payment.paid === null && payment.dueOn < facts.sinceByBill[id],
      );
      if (
        oldest &&
        !isUnsettledBefore &&
        oldest.dueOn > lastPaidDueOn &&
        oldest.heldNowCents !== Math.min(oldest.totalCents, pool)
      ) {
        fail('pool is assignedByItem', seed);
      }
      const drawn = sum(
        rows
          .filter((row) => row.id === id)
          .map((row) =>
            Math.min(
              row.payment.totalCents,
              row.standing?.payment.fundedCents ?? 0,
            ),
          ),
      );
      if (drawn > pool) fail('a: set aside over the pool', seed);
    });

    const total = Math.max(
      0,
      (facts.freeToSpendCents ?? 0) +
        sum(
          (facts.billCover?.payments ?? []).map((entry) => entry.coveredCents),
        ),
    );
    if (
      sum(rows.map((row) => row.standing?.cover?.coveredCents ?? 0)) > total
    ) {
      fail('b: Free to Spend drawn twice', seed);
    }

    // A floor from the balances alone: what is due can't be met by more than the bills hold, the pays still ahead and Free to Spend.
    const floorOf = plan.bills.map(({ id }) => {
      const wanted = sum(
        open(facts, id)
          .filter((payment) => payment.dueOn <= today)
          .map((payment) =>
            payment.dueOn < today
              ? payment.totalCents
              : Math.max(
                  0,
                  payment.totalCents -
                    sum(payment.parts.map((part) => part.cents)),
                ),
          ),
      );
      return Math.max(0, wanted - Math.max(0, pools[id] ?? 0));
    });
    if (sum(due.map((row) => row.short)) < sum(floorOf) - total) {
      fail('c: false all clear', seed);
    }

    const tried = new Set<string>();
    due
      .filter((row) => row.short > 0)
      .forEach((row) => {
        if (!isFundable(row.payment, facts.payments[row.id], today)) {
          seen.outOfReach += 1;
          return;
        }
        if (tried.has(row.id)) return;
        tried.add(row.id);
        seen.moved += 1;
        // What a door offers: the sum of what moved money can still reach.
        const offeredCents = sum(
          due
            .filter(
              (other) =>
                other.id === row.id &&
                isFundable(other.payment, facts.payments[other.id], today),
            )
            .map((other) => other.short),
        );
        const after = readPlan(plan, {
          billId: row.id,
          cents: offeredCents,
        }).facts;
        // The money may land first on an older payment the bill held too little for, so the bill's due shortfall is what has to drop.
        const dueShortAfter = sum(
          due
            .filter((other) => other.id === row.id)
            .map((other) =>
              getPaymentShortCents(
                other.id,
                after.payments[other.id].find(
                  (entry) => entry.dueOn === other.payment.dueOn,
                )!,
                after,
              ),
            ),
        );
        const dueShort = sum(
          due
            .filter((other) => other.id === row.id)
            .map((other) => other.short),
        );
        if (dueShortAfter > dueShort - offeredCents) {
          fail('d: still short after', seed);
        }
        rows.forEach((other) => {
          const payment = after.payments[other.id].find(
            (entry) => entry.dueOn === other.payment.dueOn,
          )!;
          const now = getPaymentShortCents(other.id, payment, after);
          if (other !== row && now > other.short) {
            fail('d: another got shorter', seed);
          }
        });
      });

    const dueBills = plan.bills.flatMap(({ id }) => {
      const [head, ...later] = open(facts, id).filter(
        (payment) => payment.payOn <= today,
      );
      return head
        ? [
            {
              billId: id,
              name: id,
              dueOn: head.dueOn,
              payOn: head.payOn,
              isOverdue: head.dueOn < today,
              laterDueOn: later.map((payment) => payment.dueOn),
            },
          ]
        : [];
    });
    const listed = getBillShorts(
      facts,
      plan.days,
      dueBills,
      Object.fromEntries(plan.bills.map(({ id }) => [id, id])),
    );
    // Which due bills Free to Spend pays ahead of a later one, read from the standings alone.
    const drawnFirst = [
      ...new Set(
        due
          .filter((row) => (row.standing.cover?.coveredCents ?? 0) > 0)
          .map((row) => row.id),
      ),
    ].sort();
    const paidFirst = (row: (typeof rows)[number]) => {
      const held = facts.billCover?.payments.find(
        (entry) => entry.billId === row.id && entry.dueOn === row.payment.dueOn,
      );
      const isShorter =
        row.payment.dueOn > today &&
        (row.standing.cover?.shortCents ?? 0) > (held?.shortCents ?? 0);
      return isShorter ? drawnFirst : [];
    };
    rows.forEach((row) => {
      const named = getPaidFirstIds(row.id, row.payment.dueOn, facts).sort();
      if (named.join() !== paidFirst(row).join()) fail('e: paid first', seed);
    });
    // The due ones, and each bill's soonest payment to come that won't be whole.
    const soonest = plan.bills.flatMap(({ id }) =>
      rows
        .filter(
          (row) =>
            row.id === id &&
            row.payment.dueOn >= today &&
            row.payment.payOn > today &&
            row.short > 0,
        )
        .sort((a, b) => a.payment.dueOn - b.payment.dueOn)
        .slice(0, 1),
    );
    const expectListed =
      sum(
        rows
          .filter((row) => row.payment.payOn <= today)
          .map((row) => row.short),
      ) + sum(soonest.map((row) => row.short));
    // Payday's second step says a late bill's shortfall as its rows, its sheet and Home do.
    plan.bills.forEach(({ id }) => {
      const ofBill = rows.filter((row) => row.id === id);
      const late = ofBill.filter((row) => row.payment.dueOn < today);
      const lateShort = sum(late.map((row) => row.short));
      const isOnlyLate = ofBill.every(
        (row) => row.payment.dueOn < today || row.short === 0,
      );
      if (lateShort === 0 || !isOnlyLate) return;
      seen.onlyLate += 1;
      const [gap] = getPayGaps(
        [
          {
            payOn: today,
            lines: [
              { itemId: id, tier: 'must', shortBy: 1 } as unknown as RecordLine,
            ],
          },
        ],
        new Set([id]),
        plan.days,
        facts,
      );
      const home = sum(
        listed
          .filter((entry) => entry.itemId === id)
          .map((entry) => entry.shortCents),
      );
      if (gap.shortCents !== lateShort || home !== lateShort) {
        fail('f: two shortfalls for one bill', seed);
      }
      const drawn = getFreeDrawnShares(facts)
        .filter((share) => share.billId === id)
        .map((share) => share.cents);
      if (
        sum(drawn) >
        sum(ofBill.map((row) => row.standing.cover?.coveredCents ?? 0))
      ) {
        fail('f: Free to Spend drawn past what it covers', seed);
      }
    });
    if (sum(listed.map((entry) => entry.shortCents)) !== expectListed) {
      fail('e: covered said while short, or the reverse', seed);
    }

    // Home's list, against what a bill's row, By priority and its sheet read.
    const home = splitFixes({
      problems: plan.bills.map(({ id }) => ({
        kind: 'short' as const,
        on: today,
        dayKey: 'pay',
        itemId: id,
        costId: null,
        name: id,
        shortBy: 1,
        isBill: true,
        tier: 'must' as const,
      })),
      billShorts: listed,
    });
    if (home.shorts.length > 0) fail('f: a pay’s share listed as a bill', seed);
    plan.bills.forEach(({ id }) => {
      const onHome = home.billShorts.find((entry) => entry.itemId === id);
      const onRow = getBillShort(id, facts);
      const isDue = dueBills.some((entry) => entry.billId === id);
      if (onRow && !onHome) fail('f: a row short that Home leaves out', seed);
      if (
        !isDue &&
        (onHome?.openDueOn !== onRow?.dueOn ||
          onHome?.shortCents !== onRow?.cents)
      ) {
        fail('f: Home and the row differ', seed);
      }
      if (onHome && !onRow && !onHome.late && !isDue) {
        fail('f: Home short on a quiet row', seed);
      }
      seen.named += onRow ? 1 : 0;
    });
    if (
      due.some((row) => row.short > 0) &&
      describeDueBills(dueBills, listed, false) === null
    ) {
      fail('e: Days says nothing', seed);
    }
  });

  const found = Object.entries(failures).map(
    ([rule, seeds]) =>
      `${rule}: ${seeds.length} (first seeds ${seeds.slice(0, 4).join(', ')})`,
  );
  assert.deepEqual(found, [], JSON.stringify(seen));
  assert.ok(
    seen.late > 1000 &&
      seen.short > 500 &&
      seen.looked > 500 &&
      seen.onlyLate > 500,
    JSON.stringify(seen),
  );
}

console.log('runway bill fill: ok');
