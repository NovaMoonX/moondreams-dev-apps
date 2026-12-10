// Run against the Firestore emulator: `npm run check:runway-passes-server`. The server's rework runs the automatic matching passes the phone runs on open, once each, with the Done for you entry the phone would write. One function per pass; a new pass adds its own to CASES.
import assert from 'node:assert/strict';

import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

import { getMergeEntryId } from '../../src/apps/runway/engine/mergeText.ts';
import {
  getCardPaymentMoveId,
  getDepositEntryId,
  getPairEntryId,
} from '../../src/apps/runway/engine/pairing.ts';
import { reworkPlan } from '../../functions/src/apps/runway/figures/reworkPlan.ts';
import { SEALED_SCHEMA_VERSION } from '../../functions/src/apps/runway/link/linkShared.ts';
import {
  DEV_KEYRING,
  deriveSeedDataKey,
  openWithKey,
  sealWithKey,
  wrapDataKey,
  wrappedKeyPath,
} from '../../functions/src/apps/runway/planKey.ts';
import type {
  AccountSealed,
  CardPaymentSealed,
  DoneForYouSealed,
  PayLineSealed,
  PurchaseDoc,
  PurchaseSealed,
  ReceiptImageDoc,
} from '../../functions/src/apps/runway/runwayTypes.ts';

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
if (getApps().length === 0) initializeApp({ projectId: 'demo-runway-passes' });
const firestore = getFirestore();

const DAY_MS = 86_400_000;
const uid = 'passes-check';
const plan = `apps/runway/plans/${uid}`;
const now = Date.now();
const today = Math.floor(now / DAY_MS) * DAY_MS;
const startDate = today - 10 * DAY_MS;
const envelope = 'env-groceries';
const everyday = 'env-everyday';

const data = { ...deriveSeedDataKey(DEV_KEYRING, uid), keyVersion: 1 };
const seal = (fields: object) =>
  sealWithKey(data, { ...fields }, SEALED_SCHEMA_VERSION);
const open = <T>(sealed: unknown) =>
  openWithKey(data.key, sealed as Parameters<typeof openWithKey>[1]) as T;

const purchaseDoc = (
  id: string,
  status: 'pending' | 'posted',
  isPlaced: boolean,
  merchant = 'Safeway',
  {
    date = today - DAY_MS,
    ...extra
  }: Partial<PurchaseSealed> & { date?: number } = {},
): PurchaseDoc => ({
  id,
  date,
  source: 'link',
  status,
  needsHome: !isPlaced,
  accountId: null,
  expenseId: null,
  dedupeKey: `${id}-dedupe`,
  emailEventId: null,
  emailWaiting: null,
  emailWaitUntil: null,
  wasPending: status === 'pending',
  createdAt: date + 3_600_000,
  updatedAt: date + 3_600_000,
  sealed: seal({
    amountCents: 4_200,
    merchant,
    category: 'FOOD_AND_DRINK_GROCERIES',
    ruleId: null,
    label: null,
    note: null,
    lines: [
      isPlaced
        ? { envelopeId: everyday, cents: 4_200, via: 'chosen' }
        : { envelopeId: null, cents: 4_200, via: 'free' },
    ],
    refundOfId: null,
    paidByCardId: null,
    link: null,
    receiptText: null,
    costRef: null,
    notSameAs: null,
    incomeDayId: null,
    assignedBy: isPlaced ? 'person' : null,
    pairedWithId: null,
    pairKind: null,
    cardPaymentMoveId: null,
    tickedDayKey: null,
    ...extra,
  } satisfies PurchaseSealed),
});

const envelopePayload = (name: string) => ({
  name,
  emoji: null,
  priority: 'must',
  orderIndex: 1,
  groupId: null,
  maxCents: null,
  spillTo: [],
  funding: {
    amount: { kind: 'exact', cents: 15_000 },
    cadence: { kind: 'everyIncomeDay' },
  },
});

async function seed() {
  await firestore
    .doc(wrappedKeyPath(uid))
    .set(wrapDataKey(DEV_KEYRING, uid, data, now));
  await firestore.doc(plan).set({
    uid,
    createdAt: startDate,
    updatedAt: startDate,
    stance: 'conservative',
    startDate,
    trackingPeriods: [{ from: startDate, to: null, linkedFrom: startDate }],
    dirtyFrom: null,
    notify: { needsHome: false },
    sorting: null,
    keyId: data.keyId,
    sealed: seal({ currencyCode: 'USD' }),
  });
  await Promise.all(
    [
      [envelope, 'Groceries'],
      [everyday, 'Everyday spending'],
    ].map(async ([id, name]) => {
      await firestore.doc(`${plan}/items/${id}`).set({
        id,
        kind: 'envelope',
        parentId: null,
        createdAt: startDate,
        endedAt: null,
        archivedAt: null,
        heldReleasedOn: null,
      });
      await firestore.doc(`${plan}/versions/version-${id}`).set({
        id: `version-${id}`,
        itemId: id,
        kind: 'envelope',
        createdAt: startDate,
        effectiveFrom: startDate,
        effectiveUntil: null,
        changeId: `change-${id}`,
        sealed: seal(envelopePayload(name)),
      });
      await firestore.doc(`${plan}/moves/start_${id}`).set({
        id: `start_${id}`,
        kind: 'start',
        date: startDate,
        refId: id,
        reversesMoveId: null,
        createdAt: startDate,
        sealed: seal({ amountCents: 40_000, holding: 'envelope' }),
      });
    }),
  );
}

const typedDoc = (
  id: string,
  amountCents: number,
  merchant: string,
  date: number,
): PurchaseDoc => ({
  ...purchaseDoc(id, 'posted', true, merchant, { date }),
  source: 'manual',
  dedupeKey: null as unknown as string,
  createdAt: date,
  updatedAt: date,
  sealed: seal({
    amountCents,
    merchant,
    category: null,
    ruleId: null,
    label: null,
    note: 'Typed by hand',
    lines: [{ envelopeId: envelope, cents: amountCents, via: 'chosen' }],
    refundOfId: null,
    paidByCardId: null,
    link: null,
    receiptText: null,
    costRef: null,
    notSameAs: null,
    incomeDayId: null,
    assignedBy: 'person',
    pairedWithId: null,
    pairKind: null,
    cardPaymentMoveId: null,
    tickedDayKey: null,
  } satisfies PurchaseSealed),
});

const bankDoc = (id: string, amountCents: number, merchant: string) => ({
  ...purchaseDoc(id, 'posted', false, merchant),
  sealed: seal({
    ...open<PurchaseSealed>(purchaseDoc(id, 'posted', false, merchant).sealed),
    amountCents,
    lines: [{ envelopeId: null, cents: amountCents, via: 'free' }],
  }),
});

const raw = async (path: string) =>
  (await firestore.doc(path).get()).data() as Record<string, unknown>;

const count = async (name: string) =>
  (await firestore.collection(`${plan}/${name}`).get()).size;

const withChangeBeforeFirstTransaction = (purchasePath: string): Firestore => {
  const isChanged = new Set<string>();
  return new Proxy(firestore, {
    get(target, key) {
      const member: unknown = Reflect.get(target, key);
      if (typeof member !== 'function') return member;
      if (key !== 'runTransaction') return member.bind(target);
      return async (...args: Parameters<Firestore['runTransaction']>) => {
        if (!isChanged.has(purchasePath)) {
          isChanged.add(purchasePath);
          const stamp = (await raw(purchasePath)).updatedAt as number;
          await firestore.doc(purchasePath).update({ updatedAt: stamp + 5 });
        }
        return target.runTransaction(...args);
      };
    },
  });
};

let clock = now;
const run = async (target: Firestore = firestore) => {
  clock += 1_000;
  const outcome = await reworkPlan(target, DEV_KEYRING, uid, clock);
  assert.equal(outcome.kind, 'done');
};

/** Pass 1: a bank charge merged with the purchase typed for it. */
async function checkBankMerge() {
  const bankId = 'bank-safeway';
  const typedId = 'typed-safeway';
  const bank = bankDoc(bankId, 4_200, 'Safeway');
  const typed = typedDoc(typedId, 4_200, 'Safeway', today - 2 * DAY_MS);
  await firestore.doc(`${plan}/purchases/${bankId}`).set(bank);
  await firestore.doc(`${plan}/purchases/${typedId}`).set(typed);
  const image: ReceiptImageDoc = {
    id: 'image-1',
    purchaseId: typedId,
    createdAt: now,
    bytes: 10,
    sealed: seal({ fileName: null, contentType: 'image/jpeg' }),
  };
  await firestore
    .doc(`${plan}/purchases/${typedId}/receiptImages/${image.id}`)
    .set(image);

  await run();
  const merged = (await raw(
    `${plan}/purchases/${bankId}`,
  )) as unknown as PurchaseDoc;
  assert.equal(merged.needsHome, false, 'the bank charge left Needs a home');
  assert.ok(merged.updatedAt >= bank.updatedAt + 1);
  const sealed = open<PurchaseSealed>(merged.sealed);
  assert.equal(sealed.assignedBy, 'person');
  assert.deepEqual(sealed.lines, [
    { envelopeId: envelope, cents: 4_200, via: 'chosen' },
  ]);
  assert.equal(sealed.note, 'Typed by hand');
  assert.equal(
    (await firestore.doc(`${plan}/purchases/${typedId}`).get()).exists,
    false,
    'the typed purchase is gone',
  );
  assert.equal(
    (
      await firestore
        .doc(`${plan}/purchases/${bankId}/receiptImages/${image.id}`)
        .get()
    ).exists,
    true,
    'the receipt photo moved to the bank charge',
  );
  assert.equal(
    (
      await firestore
        .doc(`${plan}/purchases/${typedId}/receiptImages/${image.id}`)
        .get()
    ).exists,
    false,
  );
  const changes = await firestore.collection(`${plan}/changes`).get();
  assert.equal(changes.size, 1, 'one change-log entry');
  assert.match(
    open<{ summary: string }>(changes.docs[0].get('sealed')).summary,
    /^Matched to your bank: Safeway, \$42\.00 on .+ is Safeway, \$42\.00 on .+\.$/,
  );
  const entries = await firestore.collection(`${plan}/doneForYou`).get();
  assert.equal(entries.size, 1, 'one merge is one Done for you entry');
  const [entry] = entries.docs;
  assert.equal(
    entry.id,
    getMergeEntryId(
      { id: bankId, updatedAt: bank.updatedAt },
      { id: typedId, updatedAt: typed.updatedAt },
    ),
  );
  assert.equal(entry.get('kind'), 'merge');
  const entrySealed = open<DoneForYouSealed>(entry.get('sealed'));
  assert.equal(entrySealed.title, 'Safeway matched the one you added');
  assert.equal(entrySealed.subject?.purchaseId, bankId);
  assert.equal(entrySealed.subject?.toName, 'Groceries');
  assert.equal(entrySealed.undo?.kind, 'merge');
  const undo = entrySealed.undo as Extract<
    NonNullable<DoneForYouSealed['undo']>,
    { kind: 'merge' }
  >;
  assert.equal(undo.isEmailJoin, false);
  assert.equal(undo.merged.updatedAt, merged.updatedAt);
  assert.equal(undo.merged.images.length, 1);

  await run();
  assert.equal(await count('doneForYou'), 1, 'a second run writes nothing');
  assert.equal(await count('changes'), 1);
  assert.equal(
    ((await raw(`${plan}/purchases/${bankId}`)) as { updatedAt: number })
      .updatedAt,
    merged.updatedAt,
  );

  const staleBank = `${plan}/purchases/bank-cafe`;
  await firestore.doc(staleBank).set(bankDoc('bank-cafe', 1_500, 'Cafe'));
  await firestore
    .doc(`${plan}/purchases/typed-cafe`)
    .set(typedDoc('typed-cafe', 1_500, 'Cafe', today - 2 * DAY_MS));
  await run(withChangeBeforeFirstTransaction(staleBank));
  assert.equal(
    (await firestore.doc(`${plan}/purchases/typed-cafe`).get()).exists,
    true,
    'a pair changed after it was read is not merged',
  );
  assert.equal(await count('doneForYou'), 1);
  assert.equal(await count('changes'), 1);
}

const changesLike = async (pattern: RegExp) =>
  (await firestore.collection(`${plan}/changes`).get()).docs.filter((entry) =>
    pattern.test(open<{ summary: string }>(entry.get('sealed')).summary),
  ).length;

const doneOf = async (kind: string) =>
  (await firestore.collection(`${plan}/doneForYou`).get()).docs.filter(
    (entry) => entry.get('kind') === kind,
  );

const linkPurchase = (
  id: string,
  amountCents: number,
  date: number,
  extra: {
    accountId?: string | null;
    paidByCardId?: string | null;
  },
): PurchaseDoc => {
  const base = purchaseDoc(id, 'posted', false, 'Bank', { date });
  return {
    ...base,
    accountId: extra.accountId ?? null,
    sealed: seal({
      ...open<PurchaseSealed>(base.sealed),
      amountCents,
      paidByCardId: extra.paidByCardId ?? null,
      lines:
        amountCents > 0
          ? [{ envelopeId: null, cents: amountCents, via: 'free' }]
          : [],
    }),
  };
};

const addPayLine = async (
  id: string,
  name: string,
  on: number,
  cents: number,
) => {
  await firestore.doc(`${plan}/items/${id}`).set({
    id,
    kind: 'payLine',
    parentId: null,
    createdAt: startDate,
    endedAt: null,
    archivedAt: null,
    heldReleasedOn: null,
    becameItemId: null,
  });
  await firestore.doc(`${plan}/versions/version-${id}`).set({
    id: `version-${id}`,
    itemId: id,
    kind: 'payLine',
    createdAt: startDate,
    effectiveFrom: startDate,
    effectiveUntil: null,
    changeId: `change-${id}`,
    sealed: seal({
      name,
      schedule: { kind: 'once', anchor: on, monthDays: [] },
      amount: { lowCents: cents, highCents: cents },
      ending: { onDate: null, afterCount: null },
      stanceOverride: null,
      isKeptFree: null,
      accountId: null,
      pairings: [],
    } satisfies PayLineSealed),
  });
};

/** Pass 4: a posted deposit linked to the income day it clearly is. */
async function checkDeposit() {
  await addPayLine('pay-bonus', 'Bonus', today - 2 * DAY_MS, 90_000);
  const deposit = linkPurchase('deposit-bonus', -90_000, today - DAY_MS, {
    accountId: 'acct-checking',
  });
  await firestore.doc(`${plan}/purchases/deposit-bonus`).set(deposit);
  await run();
  const linked = (await raw(
    `${plan}/purchases/deposit-bonus`,
  )) as unknown as PurchaseDoc;
  assert.equal(linked.needsHome, false);
  assert.ok(linked.updatedAt >= deposit.updatedAt + 1);
  const sealed = open<PurchaseSealed>(linked.sealed);
  const dayKey = sealed.incomeDayId;
  assert.ok(dayKey, 'the deposit names its income day');
  assert.equal(sealed.assignedBy, 'auto');
  assert.deepEqual(sealed.lines, []);
  assert.equal(await changesLike(/^Money in linked to pay/), 1);
  const entries = await doneOf('deposit');
  assert.equal(entries.length, 1, 'one link is one Done for you entry');
  assert.equal(
    entries[0].id,
    getDepositEntryId(
      { id: 'deposit-bonus', updatedAt: deposit.updatedAt },
      dayKey,
    ),
  );
  const entry = open<DoneForYouSealed>(entries[0].get('sealed'));
  assert.match(entry.title, /^Linked your \$900\.00 deposit to .+’s pay$/);
  assert.equal(entry.undo?.kind, 'deposit');
  const undo = entry.undo as Extract<
    NonNullable<DoneForYouSealed['undo']>,
    { kind: 'deposit' }
  >;
  assert.equal(undo.linked.updatedAt, linked.updatedAt);
  assert.equal(undo.linked.incomeDayId, dayKey);
  assert.equal(entry.subject?.purchaseId, 'deposit-bonus');

  await run();
  assert.equal(
    (await doneOf('deposit')).length,
    1,
    'a second run writes nothing',
  );
  assert.equal(await changesLike(/^Money in linked to pay/), 1);

  await addPayLine('pay-extra', 'Extra', today - 12 * DAY_MS, 50_000);
  const stale = `${plan}/purchases/deposit-extra`;
  await firestore.doc(stale).set(
    linkPurchase('deposit-extra', -50_000, today - 12 * DAY_MS, {
      accountId: 'acct-checking',
    }),
  );
  await run(withChangeBeforeFirstTransaction(stale));
  assert.equal(
    ((await raw(stale)) as unknown as PurchaseDoc).needsHome,
    true,
    'a deposit changed after it was read is not linked',
  );
  assert.equal((await doneOf('deposit')).length, 1);
  await run();
  assert.equal(((await raw(stale)) as unknown as PurchaseDoc).needsHome, false);
  assert.equal((await doneOf('deposit')).length, 2);
}

const accountSealed = (name: string): AccountSealed => ({
  name,
  institution: 'Northwind',
  kind: 'checking',
  countedTowardTotal: true,
  isPullAccount: false,
  lastFour: null,
  balanceCents: null,
  balanceOn: null,
  holds: [],
  apyBps: null,
  interestDay: null,
});

/** Pass 5: money out paired with the money in it is the other side of, a transfer and a card payment. */
async function checkAccountPairs() {
  await Promise.all(
    [
      ['acct-checking', 'Checking'],
      ['acct-savings', 'Savings'],
    ].map(([id, name]) =>
      firestore.doc(`${plan}/accounts/${id}`).set({
        id,
        createdAt: startDate,
        updatedAt: startDate,
        archivedAt: null,
        linkId: null,
        sealed: seal(accountSealed(name)),
      }),
    ),
  );
  const outDoc = linkPurchase('move-out', 20_000, today - DAY_MS, {
    accountId: 'acct-checking',
  });
  const inDoc = linkPurchase('move-in', -20_000, today - DAY_MS, {
    accountId: 'acct-savings',
  });
  const cardOut = linkPurchase('pay-out', 31_000, today - DAY_MS, {
    accountId: 'acct-checking',
  });
  const cardIn = linkPurchase('pay-in', -31_000, today - DAY_MS, {
    paidByCardId: 'card-1',
  });
  await Promise.all(
    [outDoc, inDoc, cardOut, cardIn].map((doc) =>
      firestore.doc(`${plan}/purchases/${doc.id}`).set(doc),
    ),
  );
  await run();
  const moved = async (id: string) =>
    (await raw(`${plan}/purchases/${id}`)) as unknown as PurchaseDoc;
  const [out, into, payOut, payIn] = await Promise.all(
    ['move-out', 'move-in', 'pay-out', 'pay-in'].map(moved),
  );
  [out, into, payOut, payIn].forEach((doc) =>
    assert.equal(doc.needsHome, false, 'both sides left Needs a home'),
  );
  const outSealed = open<PurchaseSealed>(out.sealed);
  const inSealed = open<PurchaseSealed>(into.sealed);
  assert.equal(outSealed.pairedWithId, 'move-in');
  assert.equal(inSealed.pairedWithId, 'move-out');
  assert.equal(inSealed.pairKind, 'transfer');
  assert.equal(inSealed.cardPaymentMoveId, null);
  assert.equal(inSealed.assignedBy, 'auto');
  assert.deepEqual(outSealed.lines, []);
  const paySealed = open<PurchaseSealed>(payIn.sealed);
  const moveId = getCardPaymentMoveId('card-1', today - DAY_MS, 1);
  assert.equal(paySealed.pairKind, 'cardPayment');
  assert.equal(paySealed.cardPaymentMoveId, moveId);
  const move = await raw(`${plan}/moves/${moveId}`);
  assert.equal(move.kind, 'cardPayment');
  assert.equal(move.refId, 'card-1');
  const payment = open<CardPaymentSealed>(move.sealed);
  assert.equal(payment.amountCents, 31_000);
  assert.equal(payment.covers, 'full');
  assert.equal(await changesLike(/^Money out and in paired/), 2);
  const entries = await doneOf('pair');
  assert.equal(entries.length, 2, 'one pair is one Done for you entry');
  const transfer = entries.find(
    (entry) =>
      entry.id ===
      getPairEntryId(
        { id: 'move-out', updatedAt: outDoc.updatedAt },
        { id: 'move-in', updatedAt: inDoc.updatedAt },
      ),
  );
  assert.ok(transfer, 'the entry id is made from both purchases');
  const sealed = open<DoneForYouSealed>(transfer.get('sealed'));
  assert.equal(sealed.title, 'Moved $200.00 from Checking to Savings');
  assert.equal(sealed.undo?.kind, 'pair');
  const undo = sealed.undo as Extract<
    NonNullable<DoneForYouSealed['undo']>,
    { kind: 'pair' }
  >;
  assert.equal(undo.paired.into.updatedAt, into.updatedAt);
  assert.equal(undo.paired.out.pairedWithId, 'move-in');

  await run();
  assert.equal((await doneOf('pair')).length, 2, 'a second run writes nothing');
  assert.equal(await changesLike(/^Money out and in paired/), 2);

  const stale = `${plan}/purchases/stale-out`;
  await firestore.doc(stale).set(
    linkPurchase('stale-out', 12_000, today - DAY_MS, {
      accountId: 'acct-checking',
    }),
  );
  await firestore.doc(`${plan}/purchases/stale-in`).set(
    linkPurchase('stale-in', -12_000, today - DAY_MS, {
      accountId: 'acct-savings',
    }),
  );
  await run(withChangeBeforeFirstTransaction(stale));
  assert.equal(
    ((await raw(stale)) as unknown as PurchaseDoc).needsHome,
    true,
    'a pair changed after it was read is not paired',
  );
  assert.equal((await doneOf('pair')).length, 2);
}

const CASES: { name: string; run: () => Promise<void> }[] = [
  { name: 'bank and typed merge', run: checkBankMerge },
  { name: 'deposit to income day', run: checkDeposit },
  { name: 'account pairs', run: checkAccountPairs },
];

async function main() {
  await seed();
  await CASES.reduce(async (previous, { name, run: runCase }) => {
    await previous;
    await runCase();
    console.log(`Runway server passes: ${name} ok.`);
  }, Promise.resolve());
  console.log('Runway server passes: all checks passed.');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
