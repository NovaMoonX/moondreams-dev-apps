// Run with `npm run check:waypoint-balances`: the server's what-you-owe reading must match the app's Dues summary.
import assert from 'node:assert/strict';

import { computeBalance, computeOwedCents } from '../../functions/src/apps/waypoint/share/balances.ts';
import type { TripExpense } from '../../src/apps/waypoint/types.ts';
import { computePairSettlements } from '../../src/apps/waypoint/utils/splitCalculators.ts';

const sharedBalance = (list: TripExpense[], members: string[], uid: string) => {
  const nets = computePairSettlements(list, members)
    .filter((pair) => pair.personA === uid || pair.personB === uid)
    .map((pair) => (pair.personA === uid ? pair.netAmount : -pair.netAmount))
    .filter((net) => Math.abs(net) > 0.005);
  const cents = (amounts: number[]) =>
    Math.round(amounts.reduce((sum, amount) => sum + amount, 0) * 100);
  return {
    oweCents: cents(nets.filter((net) => net > 0)),
    owedCents: cents(nets.filter((net) => net < 0).map((net) => -net)),
  };
};
const ledgerMembers = ['a', 'b', 'c'];
const ledgerBase = {
  amountMin: null,
  amountMax: null,
  paidAmount: null,
  isPerPerson: false,
  splitAmounts: null,
  paidMemberStatus: {},
  earlyPayments: {},
  targetMemberIds: [] as string[],
  targetType: 'EVERYONE_CURRENT',
  amount: null,
  payerUid: null,
  status: 'PAID',
};
const ledger = [
  { ...ledgerBase, payerUid: 'a', amount: 100 },
  {
    ...ledgerBase,
    payerUid: 'b',
    amount: 33.35,
    targetType: 'SPECIFIC_MEMBERS',
    targetMemberIds: ['a', 'b', 'c'],
  },
  {
    ...ledgerBase,
    payerUid: 'c',
    amount: 10,
    isPerPerson: true,
    targetType: 'SPECIFIC_MEMBERS',
    targetMemberIds: ['a', 'c'],
  },
  {
    ...ledgerBase,
    payerUid: 'a',
    amount: 60,
    splitAmounts: { a: 10, b: 20, c: 30 },
    paidMemberStatus: { c: { isPaid: true } },
  },
  {
    ...ledgerBase,
    payerUid: 'b',
    amount: 45,
    earlyPayments: { c: { toUid: 'b', amount: 5, isReturned: false } },
  },
  {
    ...ledgerBase,
    status: 'EXPECTED',
    amountMin: 20,
    amountMax: 40,
    earlyPayments: {
      a: { toUid: 'c', amount: 12, isReturned: false },
      b: { toUid: 'c', amount: 3, isReturned: true },
    },
    payerUid: 'c',
  },
  { ...ledgerBase, payerUid: 'b', paidAmount: 30, status: 'PAID' },
  { ...ledgerBase, targetType: 'JUST_ME', payerUid: 'a', amount: 8 },
  { ...ledgerBase, payerUid: 'gone', amount: 24 },
  { ...ledgerBase, payerUid: null, amount: 18 },
  {
    ...ledgerBase,
    payerUid: 'c',
    amount: 40,
    splitAmounts: { a: 25, gone: 15 },
  },
  {
    ...ledgerBase,
    payerUid: 'a',
    amount: 27,
    targetType: 'SPECIFIC_MEMBERS',
    targetMemberIds: ['b', 'gone'],
  },
  {
    ...ledgerBase,
    payerUid: 'b',
    amount: 16,
    targetType: 'EVERYONE_INCLUDING_FUTURE',
  },
  { ...ledgerBase, payerUid: 'c', amount: 9, targetType: 'UNKNOWN' },
] as unknown as TripExpense[];
ledgerMembers.forEach((uid) => {
  const real = sharedBalance(ledger, ledgerMembers, uid);
  const ported = computeBalance(
    ledger.map((one) => ({
      ...one,
      repaidUids: Object.entries(one.paidMemberStatus)
        .filter(([, mark]) => mark.isPaid)
        .map(([key]) => key),
    })),
    ledgerMembers,
    uid,
  );
  assert.deepEqual(ported, real, `balance of ${uid}`);
});

// A closed expected expense is an expected one: it owes nothing, its early payment stays held, and putting it back changes no balance.
const expectedWithEarly = {
  ...ledgerBase,
  status: 'EXPECTED',
  amount: 90,
  earlyPayments: { b: { toUid: 'a', amount: 20, isReturned: false } },
};
const withExpected = [...ledger, expectedWithEarly] as unknown as TripExpense[];
const asShape = (list: TripExpense[]) =>
  list.map((one) => ({
    ...one,
    repaidUids: Object.entries(one.paidMemberStatus)
      .filter(([, mark]) => mark.isPaid)
      .map(([key]) => key),
  }));
ledgerMembers.forEach((uid) => {
  assert.deepEqual(
    computeBalance(asShape(withExpected), ledgerMembers, uid),
    sharedBalance(withExpected, ledgerMembers, uid),
    `balance of ${uid} with an expected expense holding an early payment`,
  );
});
const withoutExpected = computeBalance(asShape(ledger as unknown as TripExpense[]), ledgerMembers, 'b');
const withHeld = computeBalance(asShape(withExpected), ledgerMembers, 'b');
assert.equal(withHeld.oweCents - withoutExpected.oweCents + (withoutExpected.owedCents - withHeld.owedCents) !== 0, true, 'the held early payment moves the pair');
const expectedNoEarly = [...ledger, { ...expectedWithEarly, earlyPayments: {} }] as unknown as TripExpense[];
assert.deepEqual(
  computeBalance(asShape(expectedNoEarly), ledgerMembers, 'b'),
  withoutExpected,
  'an expected expense with no early payment leaves every balance as it was',
);

ledgerMembers.forEach((debtor) =>
  ledgerMembers
    .filter((creditor) => creditor !== debtor)
    .forEach((creditor) => {
      const pair = computePairSettlements(withExpected, ledgerMembers).find(
        (one) => [one.personA, one.personB].includes(debtor) && [one.personA, one.personB].includes(creditor),
      );
      const net = pair ? (pair.personA === debtor ? pair.netAmount : -pair.netAmount) : 0;
      assert.equal(
        computeOwedCents(asShape(withExpected), ledgerMembers, debtor, creditor),
        net > 0.005 ? Math.round(net * 100) : 0,
        `${debtor} owes ${creditor} as the Dues pair says`,
      );
    }),
);

console.log('Waypoint balances match the app.');
