import assert from 'node:assert/strict';

import {
  findAutoChecks,
  findAutoMarks,
  findBillCandidateIds,
  findChargeMatches,
  findHeldPaymentKeys,
  getChargeSourceKey,
  getMerchantKeys,
  rankBillPayments,
  rankChargeCandidates,
  toAutoBills,
  toMatchBills,
  type AutoBill,
  type AutoPayment,
} from '../../src/apps/runway/engine/autoPay.ts';
import { DAY_MS } from '../../src/apps/runway/engine/dates.ts';
import type { PaidPayment } from '../../src/apps/runway/engine/progress.ts';
import type { OpenPurchase } from '../../src/apps/runway/types.ts';

const today = Date.UTC(2026, 10, 9);
const at = (offset: number) => today + offset * DAY_MS;

const mark = (
  dueOn: number,
  auto: PaidPayment['auto'] = null,
): PaidPayment => ({
  moveId: `paid_${dueOn}`,
  dueOn,
  amountCents: 1_599,
  paidOn: dueOn,
  fromFreeCents: 0,
  cardId: null,
  auto,
});
const pay = (
  dueOn: number,
  cents = 1_599,
  paid: PaidPayment | null = null,
): AutoPayment => ({ dueOn, lowCents: cents, highCents: cents, paid });
const bill = (over: Partial<AutoBill> = {}): AutoBill => ({
  id: 'netflix',
  name: 'Netflix',
  since: at(-60),
  matchFrom: at(-60),
  paysItself: false,
  cardId: null,
  accountId: null,
  merchantKeys: [],
  sourceKeys: [],
  payments: [pay(at(-1))],
  undoneDueOn: [],
  ...over,
});
const charge = (
  id: string,
  cents: number,
  on: number,
  over: Partial<OpenPurchase> = {},
): OpenPurchase =>
  ({
    id,
    date: on,
    source: 'link',
    status: 'posted',
    accountId: 'card-account',
    needsHome: true,
    createdAt: on,
    updatedAt: on,
    amountCents: cents,
    merchant: 'NETFLIX.COM',
    bankName: null,
    lines: [{ envelopeId: null, cents, via: 'free' }],
    paidByCardId: 'venture',
    costRef: null,
    billRef: null,
    incomeDayId: null,
    assignedBy: null,
    pairedWithId: null,
    ...over,
  }) as OpenPurchase;

const waiting = charge('c1', 1_599, at(-1));
const remembered = bill({
  merchantKeys: getMerchantKeys(waiting),
  sourceKeys: ['card:venture'],
});
const input = (bills: AutoBill[], charges: OpenPurchase[]) => ({
  level: 'link' as const,
  today,
  bills,
  waiting: charges,
  pullAccountId: null,
  matched: new Set<string>(),
});
const ids = (bills: AutoBill[], charges: OpenPurchase[]) =>
  findChargeMatches(input(bills, charges)).map((m) => m.purchase.id);

// The charge's own source.
assert.equal(getChargeSourceKey(waiting), 'card:venture');
assert.equal(
  getChargeSourceKey({ paidByCardId: null, accountId: 'chk' }),
  'account:chk',
);
assert.equal(getChargeSourceKey({ paidByCardId: null, accountId: null }), null);

// A bill that does not pay itself needs a person's pick first.
assert.deepEqual(ids([bill()], [waiting]), [], 'no learned names: no match');
assert.deepEqual(
  ids([bill({ sourceKeys: ['card:venture'] })], [waiting]),
  [],
  'a remembered card alone is not a name',
);
assert.equal(
  findBillCandidateIds(input([bill()], [waiting])).size,
  0,
  'a bill nothing was learned for holds no charge from a rule',
);

// A remembered bill matches on the remembered card, within three days, at its amount.
assert.deepEqual(ids([remembered], [waiting]), ['c1']);
assert.equal(findBillCandidateIds(input([remembered], [waiting])).size, 1);
assert.deepEqual(
  ids([remembered], [charge('c2', 1_599, at(2))]),
  ['c2'],
  'three days after the due day',
);
assert.deepEqual(
  ids([remembered], [charge('c3', 1_599, at(-5))]),
  [],
  'too far from the due day',
);
assert.deepEqual(ids([remembered], [charge('c4', 1_700, at(-1))]), []);
assert.deepEqual(
  ids([remembered], [charge('c5', 1_599, at(-1), { paidByCardId: 'amex' })]),
  [],
  'a card it never learned',
);
assert.deepEqual(
  ids(
    [remembered],
    [charge('c6', 1_599, at(-1), { paidByCardId: null, accountId: 'chk' })],
  ),
  [],
  'an account it never learned',
);
assert.deepEqual(
  ids(
    [
      bill({
        merchantKeys: remembered.merchantKeys,
        sourceKeys: ['account:chk'],
      }),
    ],
    [charge('c7', 1_599, at(-1), { paidByCardId: null, accountId: 'chk' })],
  ),
  ['c7'],
  'a remembered account',
);

// A mark the person made by hand waits for its charge; the app's mark on a bill that pays itself keeps its rule.
const handMarked = bill({
  merchantKeys: remembered.merchantKeys,
  sourceKeys: ['card:venture'],
  payments: [pay(at(-1), 1_599, mark(at(-1)))],
});
assert.deepEqual(ids([handMarked], [waiting]), ['c1'], 'hand mark is open');
assert.deepEqual(
  ids([{ ...handMarked, paysItself: true }], [waiting]),
  [],
  'a hand mark on an autopay bill is settled',
);
assert.deepEqual(
  ids(
    [
      {
        ...handMarked,
        payments: [
          pay(
            at(-1),
            1_599,
            mark(at(-1), { isEstimate: false, purchaseId: 'x' }),
          ),
        ],
      },
    ],
    [waiting],
  ),
  [],
  'a mark already tied to a charge is settled',
);
assert.deepEqual(
  ids(
    [
      {
        ...handMarked,
        payments: [
          pay(
            at(-1),
            1_599,
            mark(at(-1), { isEstimate: true, purchaseId: null }),
          ),
        ],
      },
    ],
    [waiting],
  ),
  ['c1'],
  'the app mark awaiting a charge stays open',
);

// Autopay bills behave as before, and match bills never widen the marks.
{
  const auto = bill({ paysItself: true, cardId: 'venture' });
  const plain = bill({ id: 'rent', name: 'Rent', payments: [pay(at(-1))] });
  assert.deepEqual(
    findAutoMarks({ level: 'track', today, bills: [auto, plain] }).map(
      (m) => m.billId,
    ),
    ['netflix'],
    'only a bill that pays itself is marked',
  );
  assert.deepEqual(
    findAutoChecks({
      level: 'link',
      today: at(5),
      bills: [auto, plain],
      matched: new Set(),
      snoozed: new Set(),
    }).map((c) => c.billId),
    ['netflix'],
    'only a bill that pays itself is asked about',
  );
  assert.equal(
    findHeldPaymentKeys({ ...input([plain, handMarked], [waiting]) }).size,
    0,
    'a bill the app does not pay holds no payment',
  );
  assert.equal(
    findHeldPaymentKeys({ ...input([auto], [waiting]) }).size,
    1,
    'a bill that pays itself holds its payment',
  );
  assert.deepEqual(
    ids([auto], [waiting]),
    ['c1'],
    'autopay needs no remembered charge',
  );
}

// rankBillPayments: the window, the open test, one per bill, closest first.
{
  const a = bill({
    id: 'a',
    name: 'Alpha',
    payments: [pay(at(-4), 2_000), pay(at(0), 1_500)],
  });
  const b = bill({ id: 'b', name: 'Beta', payments: [pay(at(-2), 1_500)] });
  const c = bill({ id: 'c', name: 'Carbon', payments: [pay(at(-2), 1_500)] });
  const far = bill({ id: 'far', name: 'Far', payments: [pay(at(-30), 1_500)] });
  const done = bill({
    id: 'done',
    name: 'Done',
    payments: [
      pay(at(0), 1_500, mark(at(0), { isEstimate: false, purchaseId: 'p' })),
    ],
  });
  const hand = bill({
    id: 'hand',
    name: 'Hand',
    payments: [pay(at(1), 1_500, mark(at(1)))],
  });
  const old = bill({
    id: 'old',
    name: 'Old',
    since: at(5),
    matchFrom: at(5),
    payments: [pay(at(0), 1_500)],
  });
  const ranked = rankBillPayments({
    charge: { amountCents: 1_500, date: at(0) },
    bills: [c, far, b, a, done, hand, old],
    matched: new Set(),
  });
  assert.deepEqual(
    ranked.map((r) => [r.billId, r.payment.dueOn]),
    [
      ['a', at(0)],
      ['hand', at(1)],
      ['b', at(-2)],
      ['c', at(-2)],
    ],
    'exact amount first, then nearest day, then name; one per bill',
  );
  assert.deepEqual(
    rankBillPayments({
      charge: { amountCents: 1_500, date: at(0) },
      bills: [a],
      matched: new Set([`a:${at(0) / 1000}`]),
    }).length,
    1,
    'a key that is not the payment leaves it',
  );
  assert.deepEqual(
    rankBillPayments({
      charge: { amountCents: 1_500, date: at(0) },
      bills: [
        bill({
          id: 'e',
          name: 'Early',
          payments: [pay(at(-10), 1_500), pay(at(-11), 1_500)],
        }),
        bill({
          id: 'l',
          name: 'Late',
          payments: [pay(at(5), 1_500), pay(at(6), 1_500)],
        }),
      ],
      matched: new Set(),
    }).map((r) => [r.billId, r.payment.dueOn]),
    [
      ['l', at(5)],
      ['e', at(-10)],
    ],
    'ten days before to five after the charge, one each, nearer first',
  );
}

// toMatchBills / toAutoBills: every bill from Track up, the auto ones the old filter.
{
  const version = (name: string, paysItself: boolean) => ({
    payload: {
      name,
      paysItself,
      paidByCardId: null,
      accountId: null,
      timing: { schedule: { anchor: null } },
    },
  });
  const bills = [
    { item: { id: 'a', createdAt: at(-90) }, version: version('Auto', true) },
    { item: { id: 'p', createdAt: at(-90) }, version: version('Plain', false) },
  ] as unknown as Parameters<typeof toMatchBills>[0];
  const args = (level: 'plan' | 'track' | 'link') =>
    [
      bills,
      { a: [], p: [] },
      level,
      [],
      [],
      { p: ['plain'] },
      null,
      null,
      { a: at(-3), p: at(-3) },
      { p: ['card:venture'] },
    ] as unknown as Parameters<typeof toMatchBills>;
  const all = toMatchBills(...args('link'));
  assert.deepEqual(
    all.map((b) => [b.id, b.paysItself, b.sourceKeys, b.merchantKeys]),
    [
      ['a', true, [], []],
      ['p', false, ['card:venture'], ['plain']],
    ],
  );
  assert.equal(all[0].since, at(-3), 'the day the setting began counts');
  assert.equal(all[1].since, at(-90), 'only for a bill that pays itself');
  assert.deepEqual(toAutoBills(...args('link')), [all[0]]);
  assert.deepEqual(toMatchBills(...args('plan')), []);
}

// A bill not on autopay that learned a name but no card or account: the pass never reads the pull account or any card as its own.
{
  const named = bill({ merchantKeys: remembered.merchantKeys });
  const onPull = charge('p1', 1_599, at(-1), {
    paidByCardId: null,
    accountId: 'pull',
  });
  assert.deepEqual(
    findChargeMatches({
      ...input([named], [onPull]),
      pullAccountId: 'pull',
    }).map((m) => m.purchase.id),
    [],
    'the pull account is not a learned source',
  );
  assert.deepEqual(ids([named], [waiting]), [], 'nor is an unlearned card');
  assert.deepEqual(
    ids([{ ...named, cardId: 'venture' }], [waiting]),
    ['c1'],
    'the card the person set on the bill counts',
  );
  assert.deepEqual(
    findChargeMatches({
      ...input([{ ...named, paysItself: true }], [onPull]),
      pullAccountId: 'pull',
    }).map((m) => m.purchase.id),
    ['p1'],
    'autopay keeps the pull account',
  );
  // A hand pick offers every card and account for a bill not on autopay.
  const picks = rankChargeCandidates({
    bill: bill(),
    payment: pay(at(-1)),
    purchases: [waiting, onPull],
    pullAccountId: null,
    isLinkHistory: () => false,
  }).map((purchase) => purchase.id);
  assert.deepEqual([...picks].sort(), ['c1', 'p1']);
}

console.log('runwayRememberedBills: ok');
