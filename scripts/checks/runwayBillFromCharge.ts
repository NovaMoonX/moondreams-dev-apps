import { selectUnheldIds } from '../../src/apps/runway/store/selectors/runwaySelectors.ts';
import assert from 'node:assert/strict';

import {
  findAutoChecks,
  findChargeMatches,
  getPaymentKey,
  rankBillPayments,
  toMatchBills,
} from '../../src/apps/runway/engine/autoPay.ts';
import {
  getBillsDueBeforePay,
  getOwedPayments,
  planAllBillPayments,
  type ResolvedBill,
} from '../../src/apps/runway/engine/figures.ts';
import {
  getChargeDueWindow,
  toChargePreset,
} from '../../src/apps/runway/utils/billPreset.ts';
import type { OpenPurchase } from '../../src/apps/runway/types.ts';

const utc = (month: number, day: number) => Date.UTC(2026, month - 1, day);
const chargedOn = utc(12, 10);

const window = getChargeDueWindow(chargedOn, null);
const isPickable = (dueOn: number) =>
  rankBillPayments({
    charge: { amountCents: 500, date: chargedOn },
    bills: [
      {
        id: 'bill',
        name: 'Bill',
        paysItself: false,
        since: 0,
        matchFrom: 0,
        cardId: null,
        accountId: null,
        merchantKeys: [],
        sourceKeys: [],
        undoneDueOn: [],
        payments: [
          { dueOn, payOn: dueOn, lowCents: 500, highCents: 500, paid: null },
        ],
      },
    ],
    matched: new Set(),
  }).length === 1;

for (const [dueOn, isInside] of [
  [window.from - 86_400_000, false],
  [window.from, true],
  [window.to, true],
  [window.to + 86_400_000, false],
] as const) {
  assert.equal(
    isPickable(dueOn),
    isInside,
    'a new bill takes the due days an existing bill could be picked by',
  );
}

assert.equal(
  getChargeDueWindow(chargedOn, utc(12, 5)).from,
  utc(12, 5),
  'a charge inside the plan takes no due day before the plan began',
);
assert.equal(
  getChargeDueWindow(chargedOn, utc(12, 20)).from,
  window.from,
  'a charge from before the plan keeps the whole window',
);

const charge = {
  amountCents: 1234,
  date: chargedOn,
  label: '  ',
  merchant: 'Mint Mobile',
} as OpenPurchase;
assert.equal(toChargePreset(charge).name, 'Mint Mobile');
assert.equal(toChargePreset({ ...charge, label: 'Phone' }).name, 'Phone');
assert.equal(toChargePreset(charge).dueOn, chargedOn);

// A monthly bill made on Dec 30th from a charge of Oct 10th, with Nov 10th's and Dec 10th's charges still waiting.
{
  const today = utc(12, 30);
  const createdAt = today + 15 * 3_600_000;
  const first = utc(10, 10);
  const bills = [
    {
      item: { id: 'mint', createdAt, archivedAt: null, endedAt: null },
      version: {
        id: 'v1',
        itemId: 'mint',
        kind: 'bill',
        createdAt,
        effectiveFrom: today,
        effectiveUntil: null,
        payload: {
          name: 'Mint Mobile',
          priority: 'must',
          orderIndex: 0,
          amount: { lowCents: 1_500, highCents: 1_500 },
          stanceOverride: null,
          ending: { onDate: null, afterCount: null },
          schedule: { kind: 'monthly', anchor: first, monthDays: [10] },
          timing: {
            schedule: { kind: 'monthly', anchor: first, monthDays: [10] },
          },
          fundedBy: { kind: 'suggested' },
          paidByCardId: null,
          accountId: null,
          paysItself: false,
        },
      },
    },
  ] as unknown as ResolvedBill[];
  const plan = (funded: { dayKey: string; on: number; cents: number }[] = []) =>
    planAllBillPayments(
      bills,
      [],
      'conservative',
      {
        mint: {
          funded: funded.map((entry) => ({ ...entry, isMoved: true })),
          paid: [
            {
              moveId: 'm1',
              dueOn: first,
              amountCents: 1_500,
              paidOn: first,
              fromFreeCents: 0,
              cardId: null,
              auto: { purchaseId: 'oct' } as never,
            },
          ],
        },
      },
      today,
      utc(9, 1),
      [],
      bills.map(({ version }) => version),
    );
  const payments = plan();
  const listed = payments.mint.map(({ dueOn }) => dueOn);
  assert.deepEqual(listed.slice(0, 3), [first, utc(11, 10), utc(12, 10)]);

  const owed = getOwedPayments(payments, bills).mint;
  assert.deepEqual(
    owed.slice(0, 2).map(({ dueOn, paid }) => [dueOn, paid !== null]),
    [
      [first, true],
      [Date.UTC(2027, 0, 10), false],
    ],
    'the months between the charge and the day the bill was added are not owed',
  );
  const nextPay = [{ on: Date.UTC(2027, 0, 5) }] as unknown as Parameters<
    typeof getBillsDueBeforePay
  >[1];
  assert.equal(
    getBillsDueBeforePay(payments, nextPay, bills, 'want')?.cents,
    0,
    'nor due before the next pay',
  );
  const lateBills = [
    { ...bills[0], item: { ...bills[0].item, createdAt: utc(12, 1) } },
  ] as ResolvedBill[];
  assert.deepEqual(
    getOwedPayments(payments, lateBills)
      .mint.filter(({ paid }) => paid === null)
      .map(({ dueOn }) => dueOn)
      .slice(0, 1),
    [utc(12, 10)],
    'one missed after the bill was added still is',
  );

  const held = plan([{ dayKey: 'move', on: today, cents: 600 }]).mint;
  assert.deepEqual(
    held.filter(({ fundedCents }) => fundedCents > 0).map((p) => p.dueOn)[0],
    Date.UTC(2027, 0, 10),
    'money set aside today lands on the next payment, not a skipped month',
  );

  const matchBills = toMatchBills(
    bills,
    payments,
    'link',
    [],
    [],
    { mint: ['mint mobile'] },
    utc(9, 1),
    null,
    {},
    { mint: ['card:venture'] },
  );
  const waiting = [
    [utc(11, 10), 'nov'],
    [utc(12, 10), 'dec'],
  ].map(
    ([date, id]) =>
      ({
        id,
        date,
        amountCents: 1_500,
        merchant: 'Mint Mobile',
        label: null,
        paidByCardId: 'venture',
        accountId: null,
        source: 'link',
        status: 'posted',
        needsHome: true,
        pairedWithId: null,
        incomeDayId: null,
        billRef: null,
        costRef: null,
        lines: [],
      }) as unknown as OpenPurchase,
  );
  const matched = new Set([getPaymentKey('mint', first)]);
  for (const purchase of waiting)
    assert.equal(
      rankBillPayments({ charge: purchase, bills: matchBills, matched })[0]
        ?.payment.dueOn,
      purchase.date,
      'a later charge already waiting can be picked for the new bill',
    );
  assert.deepEqual(
    findChargeMatches({
      level: 'link',
      today,
      bills: matchBills,
      waiting,
      pullAccountId: null,
      matched,
    }).map(({ purchase }) => purchase.id),
    ['nov', 'dec'],
    'and settles its own month without being asked',
  );
  assert.deepEqual(
    findAutoChecks({
      level: 'link',
      today,
      bills: matchBills.map((bill) => ({ ...bill, paysItself: true })),
      matched,
      snoozed: new Set(),
    }),
    [],
    'a month with no charge is never asked about',
  );
  const unpaid = {
    mint: payments.mint.map((entry) => ({ ...entry, paid: null })),
  };
  const read = (list: typeof bills) =>
    toMatchBills(list, unpaid, 'link', [], [], {}, utc(9, 1), null, {}, {});
  assert.equal(
    rankBillPayments({
      charge: { ...waiting[0], date: first },
      bills: read(bills),
      matched: new Set(),
    })[0]?.payment.dueOn,
    first,
    'the first charge can be picked again after it is taken back',
  );
  const [plain] = read(
    bills.map((bill) => ({
      ...bill,
      item: { ...bill.item, createdAt: utc(10, 5) },
    })),
  );
  assert.equal(
    plain.matchFrom,
    plain.since,
    'a bill that begins after it was added matches from that day',
  );
}

// A one-time bill already paid holds nothing, so nobody is asked where it is kept.
{
  const bill = (id: string, kind: 'once' | 'monthly') => ({
    item: { id },
    version: {
      payload: { timing: { schedule: { kind, anchor: utc(12, 26) } } },
    },
  });
  type Args = Parameters<typeof selectUnheldIds.resultFunc>;
  const unheld = selectUnheldIds.resultFunc(
    {} as Args[0],
    [
      bill('paid', 'once'),
      bill('open', 'once'),
      bill('later', 'once'),
      bill('phone', 'monthly'),
    ] as unknown as Args[1],
    [],
    [],
    {
      paid: [{ paid: { on: utc(12, 26) } }],
      open: [{ paid: null }],
      later: [],
      phone: [{ paid: { on: utc(12, 26) } }],
    } as unknown as Args[4],
  );
  assert.deepEqual([...unheld], ['open', 'later', 'phone']);
}

console.log('runway bill-from-charge checks passed');
