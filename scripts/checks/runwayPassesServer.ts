// Run against the Firestore emulator: `npm run check:runway-passes-server`. The server's rework runs the automatic matching passes the phone runs on open, once each, with the Done for you entry the phone would write. One function per pass; a new pass adds its own to CASES.
import {
  getDoneLines,
  getMovedByLine,
  getRecordedTicks,
  type MatchedPair,
} from '../../functions/src/apps/runway/engine/moveDone.ts';
import assert from 'node:assert/strict';

import { getApps, initializeApp } from 'firebase-admin/app';
import {
  getFirestore,
  Timestamp,
  type Firestore,
} from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

import {
  getAutoMarkEntryId,
  getChargeEntryId,
  getNoticeEntryId,
} from '../../src/apps/runway/engine/autoPayWrite.ts';
import {
  getCostPaidMoveId,
  getPaidMoveId,
  getUndoMoveId,
} from '../../src/apps/runway/engine/progress.ts';
import {
  getEmailJoinEntryId,
  getMergeEntryId,
  getSplitEntryId,
} from '../../src/apps/runway/engine/mergeText.ts';
import {
  getCardPaymentMoveId,
  getDepositEntryId,
  getPairEntryId,
} from '../../src/apps/runway/engine/pairing.ts';
import { ENGINE_VERSION } from '../../functions/src/apps/runway/engine/engineConstants.ts';
import { needsHomeCountPath } from '../../functions/src/apps/runway/figures/needsHomeCount.ts';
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
  BillPaidSealed,
  ChangeSealed,
  MatchSealed,
  CardPaymentSealed,
  CostPaidSealed,
  DoneForYouSealed,
  PayLineSealed,
  PurchaseDoc,
  OpenPurchase,
  PurchaseSealed,
  ReceiptImageDoc,
} from '../../functions/src/apps/runway/runwayTypes.ts';

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199';
if (getApps().length === 0) {
  initializeApp({
    projectId: 'demo-runway-passes',
    storageBucket: 'demo-runway-passes.appspot.com',
  });
}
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
  const bank = {
    ...bankDoc(bankId, 4_200, 'Safeway'),
    expenseId: 'group-trip',
  };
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
  assert.equal(
    merged.expenseId,
    'group-trip',
    'a group picked while the charge waited stays when the typed purchase has none',
  );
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

/** Pass 2: a history purchase the person placed by hand, from before the link, merged with the one typed for it. */
async function checkLinkHistoryMerge() {
  const linkAt = today - 2 * DAY_MS + 3_600_000;
  await firestore.doc(`${plan}/links/link-1`).set({
    id: 'link-1',
    status: 'active',
    lastSyncAt: linkAt,
    createdAt: linkAt,
    sealed: seal({}),
  });
  await firestore.doc(`${plan}/accounts/acct-1`).set({
    id: 'acct-1',
    createdAt: startDate,
    updatedAt: startDate,
    archivedAt: null,
    linkId: 'link-1',
    sealed: seal({
      name: 'Checking',
      institution: 'Test Bank',
      kind: 'checking',
      countedTowardTotal: true,
      isPullAccount: false,
      lastFour: null,
      balanceCents: null,
      balanceOn: null,
      holds: [],
      apyBps: null,
      interestDay: null,
    }),
  });
  const date = today - 5 * DAY_MS;
  const history = {
    ...purchaseDoc('bank-hist', 'posted', true, 'Target', {
      date,
      amountCents: 7_700,
      lines: [{ envelopeId: envelope, cents: 7_700, via: 'chosen' }],
    }),
    accountId: 'acct-1',
    createdAt: linkAt + 1_000,
    updatedAt: linkAt + 1_000,
  };
  const typed = typedDoc('typed-hist', 7_700, 'Target', date - DAY_MS);
  await firestore.doc(`${plan}/purchases/bank-hist`).set(history);
  await firestore.doc(`${plan}/purchases/typed-hist`).set(typed);

  await run();
  const merged = (await raw(
    `${plan}/purchases/bank-hist`,
  )) as unknown as PurchaseDoc;
  assert.ok(
    merged.updatedAt > history.updatedAt,
    'the history purchase merged',
  );
  assert.equal(open<PurchaseSealed>(merged.sealed).note, 'Typed by hand');
  assert.equal(
    (await firestore.doc(`${plan}/purchases/typed-hist`).get()).exists,
    false,
    'the typed purchase is gone',
  );
  const id = getMergeEntryId(
    { id: 'bank-hist', updatedAt: history.updatedAt },
    { id: 'typed-hist', updatedAt: typed.updatedAt },
  );
  const entry = await firestore.doc(`${plan}/doneForYou/${id}`).get();
  assert.equal(entry.get('kind'), 'merge');
  assert.equal(open<DoneForYouSealed>(entry.get('sealed')).undo?.kind, 'merge');

  const before = await count('doneForYou');
  await run();
  assert.equal(
    await count('doneForYou'),
    before,
    'a second run writes nothing',
  );
}

/** A bank merge whose typed purchase pays a cost: the mark is taken back and written again on the bank charge. */
async function checkMergeMovesCostMark() {
  const dueOn = today - 3 * DAY_MS;
  const ref = { itemId: envelope, costId: 'cost-1', dueOn };
  const markId = getCostPaidMoveId(ref.itemId, ref.costId, dueOn, 0);
  const typed = typedDoc('typed-cost', 9_900, 'Movers', today - 3 * DAY_MS);
  const typedSealed = open<PurchaseSealed>(typed.sealed);
  await firestore.doc(`${plan}/purchases/typed-cost`).set({
    ...typed,
    sealed: seal({ ...typedSealed, costRef: ref }),
  });
  await firestore
    .doc(`${plan}/purchases/bank-cost`)
    .set(bankDoc('bank-cost', 9_900, 'Movers'));
  await firestore.doc(`${plan}/moves/${markId}`).set({
    id: markId,
    kind: 'costPaid',
    date: dueOn,
    refId: ref.itemId,
    reversesMoveId: null,
    createdAt: now,
    sealed: seal({
      costId: ref.costId,
      dueOn,
      amountCents: 9_900,
      paidOn: typed.date,
      fromFreeCents: 0,
      mark: 'purchase',
      purchaseId: 'typed-cost',
      fromGoalCents: 0,
      goalId: null,
      isPart: false,
    } satisfies CostPaidSealed),
  });

  await run();
  assert.equal(
    (await firestore.doc(`${plan}/purchases/typed-cost`).get()).exists,
    false,
    'the typed purchase merged',
  );
  const bank = (await raw(
    `${plan}/purchases/bank-cost`,
  )) as unknown as PurchaseDoc;
  assert.deepEqual(open<PurchaseSealed>(bank.sealed).costRef, ref);
  const undo = await raw(`${plan}/moves/${getUndoMoveId(markId)}`);
  assert.equal(undo.reversesMoveId, markId, 'the old mark is taken back');
  const nextId = getCostPaidMoveId(ref.itemId, ref.costId, dueOn, 1);
  const next = await raw(`${plan}/moves/${nextId}`);
  assert.equal(next.kind, 'costPaid');
  const moved = open<CostPaidSealed>(next.sealed);
  assert.equal(moved.purchaseId, 'bank-cost', 'the mark is on the bank charge');
  assert.equal(moved.amountCents, 9_900);
}

const storeDoc = (
  id: string,
  merchant: string,
  amountCents: number,
  date: number,
  kind: 'order' | 'cancel',
  orderNumber: string,
): PurchaseDoc => {
  const isOrder = kind === 'order';
  const base = purchaseDoc(id, 'posted', isOrder, merchant, { date });
  return {
    ...base,
    source: 'email',
    needsHome: !isOrder,
    emailWaiting: false,
    sealed: seal({
      ...open<PurchaseSealed>(base.sealed),
      amountCents,
      lines: isOrder
        ? [{ envelopeId: envelope, cents: amountCents, via: 'chosen' }]
        : [{ envelopeId: null, cents: amountCents, via: 'free' }],
      assignedBy: isOrder ? 'person' : null,
      storeEmail: { kind, orderNumber, isWholeOrder: false, merchant },
    } satisfies PurchaseSealed),
  };
};

/** Pass 6: a store's cancellation taken off the order it cancels. */
async function checkStoreOrder() {
  const order = storeDoc(
    'order-zappos',
    'Zappos',
    9_000,
    today - 3 * DAY_MS,
    'order',
    'ZP-48213',
  );
  const cancel = storeDoc(
    'cancel-zappos',
    'Zappos',
    -2_500,
    today - DAY_MS,
    'cancel',
    'ZP-48213',
  );
  await run();
  const doneBefore = await count('doneForYou');
  const changesBefore = await count('changes');
  await firestore.doc(`${plan}/purchases/${order.id}`).set(order);
  await firestore.doc(`${plan}/purchases/${cancel.id}`).set(cancel);

  await run();
  const written = (await raw(
    `${plan}/purchases/${order.id}`,
  )) as unknown as PurchaseDoc;
  const orderSealed = open<PurchaseSealed>(written.sealed);
  assert.equal(orderSealed.amountCents, 6_500);
  assert.deepEqual(orderSealed.lines, [
    { envelopeId: envelope, cents: 6_500, via: 'chosen' },
  ]);
  assert.equal(orderSealed.orderLog?.length, 1);
  assert.equal(orderSealed.orderLog?.[0].cents, 2_500);
  assert.equal(orderSealed.orderLog?.[0].purchaseId, cancel.id);
  assert.ok(written.updatedAt >= order.updatedAt + 1);
  const kept = (await raw(
    `${plan}/purchases/${cancel.id}`,
  )) as unknown as PurchaseDoc;
  assert.equal(kept.needsHome, false, 'the cancellation left Needs a home');
  assert.deepEqual(open<PurchaseSealed>(kept.sealed).lines, []);
  assert.equal(await count('changes'), changesBefore + 1);
  const entries = await firestore.collection(`${plan}/doneForYou`).get();
  assert.equal(entries.size, doneBefore + 1);
  const entry = entries.docs.find(
    (found) => found.get('kind') === 'storeCancel',
  );
  assert.ok(entry, 'a storeCancel entry');
  const sealed = open<DoneForYouSealed>(entry.get('sealed'));
  assert.equal(sealed.title, '$25.00 of a Zappos order was cancelled');
  assert.equal(
    sealed.why,
    'The store cancelled it before the card was charged.',
  );
  assert.equal(sealed.subject?.purchaseId, order.id);
  assert.equal(sealed.undo?.kind, 'storeCancel');
  const undo = sealed.undo as Extract<
    NonNullable<DoneForYouSealed['undo']>,
    { kind: 'storeCancel' }
  >;
  assert.equal(undo.before.amountCents, 9_000);
  assert.equal(undo.written.updatedAt, written.updatedAt);
  assert.equal(undo.cancel?.id, cancel.id);

  await run();
  assert.equal(
    await count('doneForYou'),
    doneBefore + 1,
    'a second run writes nothing',
  );
  assert.equal(await count('changes'), changesBefore + 1);

  const staleOrder = storeDoc(
    'order-gap',
    'Gap',
    4_000,
    today - 3 * DAY_MS,
    'order',
    'GP-99120',
  );
  await firestore.doc(`${plan}/purchases/${staleOrder.id}`).set(staleOrder);
  await firestore
    .doc(`${plan}/purchases/cancel-gap`)
    .set(
      storeDoc(
        'cancel-gap',
        'Gap',
        -1_000,
        today - DAY_MS,
        'cancel',
        'GP-99120',
      ),
    );
  await run(
    withChangeBeforeFirstTransaction(`${plan}/purchases/${staleOrder.id}`),
  );
  assert.equal(
    (await raw(`${plan}/purchases/cancel-gap`)).needsHome,
    true,
    'a pair changed after it was read is not tied',
  );
  assert.equal(await count('doneForYou'), doneBefore + 1);
}

const storeOrder = (kind: 'order' | 'refund' | 'cancel', merchant: string) => ({
  kind,
  orderNumber: '111',
  isWholeOrder: false,
  merchant,
});

const emailDoc = (
  id: string,
  amountCents: number,
  merchant: string,
  date: number,
  {
    isAnswered = false,
    accountId = null,
    storeEmail = null,
    emailEventId = null,
  }: {
    isAnswered?: boolean;
    accountId?: string | null;
    storeEmail?: ReturnType<typeof storeOrder> | null;
    emailEventId?: string | null;
  } = {},
): PurchaseDoc => ({
  ...purchaseDoc(id, 'posted', isAnswered, merchant, { date }),
  source: 'email',
  status: null,
  accountId,
  emailEventId,
  emailWaiting: true,
  dedupeKey: null as unknown as string,
  createdAt: date,
  updatedAt: date,
  sealed: seal({
    ...open<PurchaseSealed>(
      purchaseDoc(id, 'posted', isAnswered, merchant).sealed,
    ),
    amountCents,
    merchant,
    category: null,
    note: 'From email',
    storeEmail,
    lines: [
      isAnswered
        ? { envelopeId: envelope, cents: amountCents, via: 'chosen' }
        : { envelopeId: null, cents: amountCents, via: 'free' },
    ],
    assignedBy: isAnswered ? 'person' : null,
  } satisfies PurchaseSealed),
});

type MergeUndo = Extract<
  NonNullable<DoneForYouSealed['undo']>,
  { kind: 'merge' }
>;

const entryOf = async (id: string) => {
  const found = await firestore.doc(`${plan}/doneForYou/${id}`).get();
  assert.equal(found.exists, true, `Done for you entry ${id} exists`);
  assert.equal(found.get('kind'), 'merge');
  return open<DoneForYouSealed>(found.get('sealed'));
};

/** Pass 3: email joins, a single email twin and an order that posted as several charges. */
async function checkEmailPasses() {
  await run();
  const done = await count('doneForYou');
  const changes = await count('changes');
  const emailDay = today - 3 * DAY_MS;

  const order = emailDoc('mail-order', 5_100, 'Shopmart', emailDay, {
    storeEmail: storeOrder('order', 'Shopmart'),
    emailEventId: 'event-order',
  });
  const alert = emailDoc('mail-alert', 5_100, 'Shopmart', emailDay, {
    accountId: 'acct-mail',
  });
  await firestore.doc(`${plan}/purchases/${order.id}`).set(order);
  await firestore.doc(`${plan}/purchases/${alert.id}`).set(alert);
  await firestore.doc(`${plan}/emailEvents/event-order`).set({
    id: 'event-order',
    receivedAt: emailDay,
    outcome: 'purchase',
    purchaseId: order.id,
    sealed: seal({ from: 'x', subject: 's' }),
  });
  await run();
  const joinId = getEmailJoinEntryId(order, alert);
  const joinEntry = await entryOf(joinId);
  assert.equal(joinEntry.title, 'Joined two emails about one purchase');
  assert.equal((joinEntry.undo as MergeUndo).isEmailJoin, true);
  assert.equal(
    (await firestore.doc(`${plan}/purchases/${alert.id}`).get()).exists,
    false,
    'the alert was joined into the order',
  );
  const joined = (await raw(
    `${plan}/purchases/${order.id}`,
  )) as unknown as PurchaseDoc;
  assert.equal(joined.accountId, 'acct-mail');
  assert.equal(
    (await raw(`${plan}/emailEvents/event-order`)).purchaseId,
    order.id,
  );
  assert.equal(
    (joinEntry.undo as MergeUndo).merged.updatedAt,
    joined.updatedAt,
  );
  await run();
  assert.equal(await count('doneForYou'), done + 1, 'a join runs once');

  const bank = bankDoc('bank-mail', 2_300, 'Cornerstore');
  const email = emailDoc('mail-twin', 2_300, 'Cornerstore', emailDay, {
    isAnswered: true,
    accountId: 'acct-twin',
  });
  const bankOnAccount = {
    ...bank,
    accountId: 'acct-twin',
    sealed: seal({
      ...open<PurchaseSealed>(bank.sealed),
      paidByCardId: null,
    }),
  };
  await firestore.doc(`${plan}/purchases/${bank.id}`).set(bankOnAccount);
  await firestore.doc(`${plan}/purchases/${email.id}`).set(email);
  const staleBank = withChangeBeforeFirstTransaction(
    `${plan}/purchases/${bank.id}`,
  );
  await run(staleBank);
  assert.equal(
    (await firestore.doc(`${plan}/purchases/${email.id}`).get()).exists,
    true,
    'a pair changed after it was read is not merged',
  );
  assert.equal(await count('doneForYou'), done + 1);
  await run();
  const twin = (await raw(
    `${plan}/purchases/${bank.id}`,
  )) as unknown as PurchaseDoc;
  assert.equal(twin.needsHome, false, 'the answer carried to the charge');
  assert.equal(
    (await firestore.doc(`${plan}/purchases/${email.id}`).get()).exists,
    false,
  );
  const twinEntry = await entryOf(
    getMergeEntryId(
      { id: bank.id, updatedAt: bankOnAccount.updatedAt + 5 },
      email,
    ),
  );
  assert.equal(
    twinEntry.title,
    'Matched a purchase from your email with your bank',
  );
  assert.equal((twinEntry.undo as MergeUndo).isEmailJoin, false);
  assert.equal(twinEntry.subject?.purchaseId, bank.id);
  await run();
  assert.equal(await count('doneForYou'), done + 2, 'a twin runs once');

  const splitOrder = emailDoc('mail-split', 6_000, 'Bigbox', emailDay, {
    isAnswered: true,
    storeEmail: storeOrder('order', 'Bigbox'),
  });
  const first = bankDoc('bank-split-a', 2_500, 'Bigbox');
  const second = bankDoc('bank-split-b', 3_500, 'Bigbox');
  await Promise.all(
    [splitOrder, first, second].map((doc) =>
      firestore.doc(`${plan}/purchases/${doc.id}`).set(doc),
    ),
  );
  await run();
  const splitEntry = await entryOf(
    getSplitEntryId([first, second], splitOrder),
  );
  assert.equal(
    splitEntry.title,
    'Matched an order from your email with its 2 charges from your bank',
  );
  assert.equal(splitEntry.undo?.kind, 'mergeSplit');
  const firstSealed = open<PurchaseSealed>(
    ((await raw(`${plan}/purchases/${first.id}`)) as unknown as PurchaseDoc)
      .sealed,
  );
  assert.deepEqual(firstSealed.lines, [
    { envelopeId: envelope, cents: 2_500, via: 'chosen' },
  ]);
  assert.equal(
    (await firestore.doc(`${plan}/purchases/${splitOrder.id}`).get()).exists,
    false,
  );
  await run();
  assert.equal(await count('doneForYou'), done + 3, 'a split runs once');
  assert.equal(await count('changes'), changes + 3);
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
      hourly: null,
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

  const dayPath = `${plan}/days/day-covered`;
  const stored = {
    id: 'day-covered',
    doneLineIds: [],
    handDoneLineIds: ['move:other'],
    handUndoneLineIds: null,
  };
  await firestore.doc(dayPath).set(stored);
  const sides = [
    ['part-a-out', 40_000, 'acct-checking'],
    ['part-a-in', -40_000, 'acct-savings'],
    ['part-b-out', 21_000, 'acct-checking'],
    ['part-b-in', -21_000, 'acct-savings'],
  ] as const;
  await Promise.all(
    sides.map(([id, cents, accountId]) =>
      firestore
        .doc(`${plan}/purchases/${id}`)
        .set(linkPurchase(id, cents, today - DAY_MS, { accountId })),
    ),
  );
  await run();
  assert.deepEqual(await raw(dayPath), stored, 'pairing writes no tick');
  const opened = await Promise.all(
    sides.map(async ([id, , accountId]) => {
      const doc = await moved(id);
      return {
        ...open<PurchaseSealed>(doc.sealed),
        id,
        date: doc.date,
        accountId,
      } as unknown as OpenPurchase;
    }),
  );
  const [aOut, aIn, bOut, bIn] = opened;
  assert.equal(aIn.pairedWithId, 'part-a-out');
  assert.equal(bIn.tickedDayKey, null);
  const hops = [
    {
      lineId: 'move:acct-savings',
      fromAccountId: 'acct-checking',
      toAccountId: 'acct-savings',
      code: null,
      cents: 61_000,
    },
  ];
  const isCovered = (pairs: MatchedPair[]) =>
    getDoneLines({
      dayKey: 'day-covered',
      lists: {
        doneLineIds: [],
        handDoneLineIds: [],
        handUndoneLineIds: [],
      },
      hops,
      moved: getMovedByLine(
        pairs,
        [
          {
            dayKey: 'day-covered',
            start: today - 3 * DAY_MS,
            end: today + DAY_MS,
            hops,
          },
        ],
        new Set(),
      ),
      recorded: getRecordedTicks(opened),
    }).has('move:acct-savings');
  const first = { out: aOut, into: aIn, kind: 'transfer' as const };
  const second = { out: bOut, into: bIn, kind: 'transfer' as const };
  assert.equal(isCovered([first, second]), true, 'two parts cover the move');
  assert.equal(isCovered([first]), false, 'one part does not');
}

/** Pass: what a link brought in from before it was made is turned to history, waiting or placed by a rule, once per link. */
async function checkLinkHistorySweep() {
  const linkAt = today - 2 * DAY_MS + 3_600_000;
  await firestore.doc(`${plan}/links/link-sweep`).set({
    id: 'link-sweep',
    status: 'active',
    lastSyncAt: linkAt,
    createdAt: linkAt,
    historySweptAt: null,
    sealed: seal({}),
  });
  await Promise.all(
    [
      ['acct-sweep-a', 'Sweep checking'],
      ['acct-sweep-b', 'Sweep savings'],
    ].map(([id, name]) =>
      firestore.doc(`${plan}/accounts/${id}`).set({
        id,
        createdAt: startDate,
        updatedAt: startDate,
        archivedAt: null,
        linkId: 'link-sweep',
        sealed: seal(accountSealed(name)),
      }),
    ),
  );
  const dated = (id: string, date: number, extra: Partial<PurchaseDoc>) => ({
    ...linkPurchase(id, 1_234, date, { accountId: 'acct-sweep-a' }),
    createdAt: linkAt + 1_000,
    updatedAt: linkAt + 1_000,
    ...extra,
  });
  const waiting = dated('sweep-waiting', today - 5 * DAY_MS, {});
  const placedBase = purchaseDoc(
    'sweep-placed',
    'posted',
    true,
    'Sweep Diner',
    {
      date: today - 6 * DAY_MS,
      amountCents: 2_345,
      assignedBy: 'auto',
      lines: [{ envelopeId: everyday, cents: 2_345, via: 'chosen' }],
    },
  );
  const placed = {
    ...placedBase,
    accountId: 'acct-sweep-a',
    createdAt: linkAt + 1_000,
    updatedAt: linkAt + 1_000,
  };
  const sideOut = dated('sweep-side-out', today - 4 * DAY_MS, {
    ...linkPurchase('sweep-side-out', 50_000, today - 4 * DAY_MS, {
      accountId: 'acct-sweep-a',
    }),
    createdAt: linkAt + 1_000,
    updatedAt: linkAt + 1_000,
  });
  const sideIn = {
    ...linkPurchase('sweep-side-in', -50_000, today - 4 * DAY_MS, {
      accountId: 'acct-sweep-b',
    }),
    createdAt: linkAt + 1_000,
    updatedAt: linkAt + 1_000,
  };
  await Promise.all(
    [waiting, placed, sideOut, sideIn].map((doc) =>
      firestore.doc(`${plan}/purchases/${doc.id}`).set(doc),
    ),
  );
  await run();
  const read = async (id: string) =>
    (await raw(`${plan}/purchases/${id}`)) as unknown as PurchaseDoc;
  const [turnedWaiting, turnedPlaced, out, into] = await Promise.all(
    ['sweep-waiting', 'sweep-placed', 'sweep-side-out', 'sweep-side-in'].map(
      read,
    ),
  );
  [turnedWaiting, turnedPlaced].forEach((doc) => {
    assert.equal(doc.needsHome, false, 'a history purchase is not waiting');
    const sealed = open<PurchaseSealed>(doc.sealed);
    assert.deepEqual(sealed.lines, [], 'a history purchase has no lines');
    assert.equal(sealed.assignedBy, 'auto');
  });
  assert.ok(turnedPlaced.updatedAt > placed.updatedAt);
  assert.equal(
    await changesLike(/^(Purchase|Money in) from before the bank was linked/),
    2,
    'each turned purchase has its change',
  );
  assert.equal(open<PurchaseSealed>(out.sealed).pairedWithId, 'sweep-side-in');
  assert.equal(
    open<PurchaseSealed>(into.sealed).pairedWithId,
    'sweep-side-out',
  );
  const entries = await doneOf('history');
  assert.equal(entries.length, 1, 'one Done for you entry per run');
  const sealed = open<DoneForYouSealed>(entries[0].get('sealed'));
  assert.equal(
    sealed.title,
    '2 purchases from before you linked are history now',
  );
  assert.equal(sealed.undo, null);
  assert.equal(sealed.subject, null);
  const link = await raw(`${plan}/links/link-sweep`);
  assert.equal(typeof link.historySweptAt, 'number', 'the link is swept');

  await run();
  assert.equal(await changesLike(/^(Purchase|Money in) from before/), 2);
  assert.equal(
    (await doneOf('history')).length,
    1,
    'a second run does nothing',
  );
}

/** A dropped pending charge: its photos, note and money say where they went, once. */
async function checkReleasedCharge() {
  const id = 'dropped-1';
  const objectPath = `apps/runway/receipts/${uid}/${id}/image-dropped`;
  const file = getStorage().bucket().file(objectPath);
  await file.save('sealed bytes');
  await firestore
    .doc(`${plan}/purchases/${id}/receiptImages/image-dropped`)
    .set({
      id: 'image-dropped',
      purchaseId: id,
      createdAt: now,
      bytes: 12,
      sealed: seal({ fileName: null, contentType: 'image/jpeg' }),
    } satisfies ReceiptImageDoc);
  await firestore.doc(`${plan}/releasedCharges/${id}`).set({
    id,
    date: today - DAY_MS,
    createdAt: now,
    sealed: seal({
      title: 'Corner Cafe',
      amountCents: 1_800,
      lines: [{ envelopeId: everyday, cents: 1_800, via: 'chosen' }],
    }),
  });
  const droppedLines = async () =>
    (await firestore.collection(`${plan}/changes`).get()).docs.filter((entry) =>
      open<{ summary: string }>(entry.get('sealed')).summary.startsWith(
        'The bank dropped a pending charge: Corner Cafe',
      ),
    );

  await run();
  assert.equal((await file.exists())[0], false, 'the photo bytes are gone');
  assert.equal(
    (await firestore.collection(`${plan}/purchases/${id}/receiptImages`).get())
      .size,
    0,
    'the photo document is gone',
  );
  assert.equal(
    (await firestore.doc(`${plan}/releasedCharges/${id}`).get()).exists,
    false,
    'the note is cleared',
  );
  assert.equal((await droppedLines()).length, 1);
  const done = (await doneOf('released')).filter(
    (entry) => entry.id === `released-${id}-${now}`,
  );
  assert.equal(done.length, 1);
  const entry = open<DoneForYouSealed>(done[0].get('sealed'));
  assert.equal(
    entry.title,
    'The bank dropped a pending charge from Corner Cafe',
  );
  assert.equal(entry.undo, null);
  assert.equal(entry.subject?.merchant, 'Corner Cafe');

  await run();
  assert.equal((await droppedLines()).length, 1, 'cleared once');
  assert.equal((await doneOf('released')).length, 1);
}

/** A pay line whose last day has passed is marked ended once, with its History line and Done for you entry. */
async function checkEndedItem() {
  const itemId = 'pay-old-gig';
  const last = today - 3 * DAY_MS;
  await addPayLine(itemId, 'Old gig', last, 30_000);
  await run();
  const header = await raw(`${plan}/items/${itemId}`);
  assert.equal(header.endedAt, last);
  assert.equal(header.heldReleasedOn, null);
  const change = await raw(`${plan}/changes/ended_${itemId}`);
  assert.equal(change.kind, 'ended');
  assert.equal(change.effectiveFrom, last);
  assert.deepEqual(change.itemIds, [itemId]);
  assert.equal(
    open<{ summary: string }>(change.sealed).summary.startsWith(
      'Old gig: ended after its last payday',
    ),
    true,
  );
  const done = (await doneOf('ended')).filter(
    (entry) => entry.id === `ended-${itemId}-${last}`,
  );
  assert.equal(done.length, 1);
  const entry = open<DoneForYouSealed>(done[0].get('sealed'));
  assert.equal(entry.title, 'Ended Old gig after its last day');
  assert.equal(entry.subject?.itemId, itemId);
  assert.equal(entry.undo, null);

  const changes = await count('changes');
  await run();
  assert.equal(await count('changes'), changes, 'ended once');
}

/** A history merge dated in a closed month, before the recent window, is written and marks that month so the same run rebuilds its closing, even when that run had already rebuilt once. */
async function checkClosedMonthWrite() {
  const otherUid = 'passes-check-closed';
  const otherPlan = `apps/runway/plans/${otherUid}`;
  const at = Date.UTC(2026, 5, 14, 12);
  const planStart = Date.UTC(2026, 2, 1);
  const linkAt = Date.UTC(2026, 4, 5, 12);
  const month = '2026-04';
  const date = Date.UTC(2026, 3, 28);
  await firestore
    .doc(wrappedKeyPath(otherUid))
    .set(wrapDataKey(DEV_KEYRING, otherUid, data, at));
  await firestore.doc(otherPlan).set({
    uid: otherUid,
    createdAt: planStart,
    updatedAt: planStart,
    stance: 'conservative',
    startDate: planStart,
    trackingPeriods: [{ from: planStart, to: null, linkedFrom: planStart }],
    dirtyFrom: null,
    notify: { needsHome: false },
    sorting: null,
    keyId: data.keyId,
    sealed: seal({ currencyCode: 'USD' }),
  });
  await firestore.doc(`${otherPlan}/items/${envelope}`).set({
    id: envelope,
    kind: 'envelope',
    parentId: null,
    createdAt: planStart,
    endedAt: null,
    archivedAt: null,
    heldReleasedOn: null,
  });
  await firestore.doc(`${otherPlan}/versions/version-${envelope}`).set({
    id: `version-${envelope}`,
    itemId: envelope,
    kind: 'envelope',
    createdAt: planStart,
    effectiveFrom: planStart,
    effectiveUntil: null,
    changeId: `change-${envelope}`,
    sealed: seal(envelopePayload('Groceries')),
  });
  await firestore.doc(`${otherPlan}/moves/start_${envelope}`).set({
    id: `start_${envelope}`,
    kind: 'start',
    date: planStart,
    refId: envelope,
    reversesMoveId: null,
    createdAt: planStart,
    sealed: seal({ amountCents: 40_000, holding: 'envelope' }),
  });
  await firestore.doc(`${otherPlan}/links/link-1`).set({
    id: 'link-1',
    status: 'active',
    lastSyncAt: linkAt,
    createdAt: linkAt,
    sealed: seal({}),
  });
  await firestore.doc(`${otherPlan}/accounts/acct-1`).set({
    id: 'acct-1',
    createdAt: planStart,
    updatedAt: planStart,
    archivedAt: null,
    linkId: 'link-1',
    sealed: seal(accountSealed('Checking')),
  });
  const rework = async (offset: number) => {
    const outcome = await reworkPlan(
      firestore,
      DEV_KEYRING,
      otherUid,
      at + offset,
    );
    assert.equal(outcome.kind, 'done');
  };
  await rework(0);
  const closing = firestore.doc(`${otherPlan}/closings/${month}`);
  assert.ok((await closing.get()).exists, 'the month is closed first');
  const closedAt = (await raw(`${otherPlan}/closings/${month}`)).createdAt;
  const stamp = (await raw(otherPlan)).updatedAt as number;

  const history = {
    ...purchaseDoc('bank-old', 'posted', true, 'Target', {
      date,
      amountCents: 7_700,
      lines: [{ envelopeId: envelope, cents: 7_700, via: 'chosen' }],
    }),
    accountId: 'acct-1',
    createdAt: linkAt + 1_000,
    updatedAt: linkAt + 1_000,
  };
  await firestore.doc(`${otherPlan}/purchases/bank-old`).set(history);
  await firestore
    .doc(`${otherPlan}/purchases/typed-old`)
    .set(typedDoc('typed-old', 7_700, 'Target', date - DAY_MS));
  await firestore
    .doc(otherPlan)
    .update({ dirtyFrom: month, updatedAt: stamp + 1 });
  await new Promise((resolve) => setTimeout(resolve, 10));
  await rework(60_000);

  const merged = (await raw(
    `${otherPlan}/purchases/bank-old`,
  )) as unknown as PurchaseDoc;
  assert.ok(
    merged.updatedAt > history.updatedAt,
    'the closed month was written',
  );
  assert.equal(open<PurchaseSealed>(merged.sealed).note, 'Typed by hand');
  assert.equal(
    (await firestore.doc(`${otherPlan}/purchases/typed-old`).get()).exists,
    false,
  );
  const after = await raw(otherPlan);
  assert.ok((after.updatedAt as number) > stamp + 1, 'the plan was stamped');
  assert.equal(
    after.dirtyFrom,
    null,
    'the marked month was rebuilt in the run',
  );
  assert.ok(
    ((await raw(`${otherPlan}/closings/${month}`)).createdAt as number) >
      (closedAt as number),
    'the closing was rebuilt after the write',
  );
  const figures = await raw(`${otherPlan}/figures/current`);
  assert.ok(figures, 'figures exist after the run');
  assert.equal(figures.planStamp, after.updatedAt);
}

const unversioned = (value: object) =>
  Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'v'));

const paymentChanges = async () =>
  (await firestore.collection(`${plan}/changes`).get()).docs.filter(
    (entry) => entry.get('kind') === 'paymentChange',
  ).length;

const autoPayBill = async (
  id: string,
  name: string,
  dueOn: number,
  cardId: string | null,
  paysItself = true,
) => {
  await firestore.doc(`${plan}/items/${id}`).set({
    id,
    kind: 'bill',
    parentId: null,
    createdAt: startDate,
    endedAt: null,
    archivedAt: null,
    heldReleasedOn: null,
  });
  await firestore.doc(`${plan}/versions/version-${id}`).set({
    id: `version-${id}`,
    itemId: id,
    kind: 'bill',
    createdAt: startDate,
    effectiveFrom: startDate,
    effectiveUntil: null,
    changeId: `change-${id}`,
    sealed: seal({
      name,
      emoji: '📺',
      priority: 'must',
      orderIndex: 1,
      amount: { lowCents: 1_599, highCents: 1_599 },
      timing: {
        kind: 'date',
        schedule: {
          kind: 'monthly',
          anchor: dueOn,
          monthDays: [new Date(dueOn).getUTCDate()],
        },
      },
      ending: { onDate: null, afterCount: null },
      fundedBy: { kind: 'suggested' },
      stanceOverride: null,
      groupId: null,
      paidByCardId: cardId,
      accountId: null,
      paysItself,
    }),
  });
};

/** Pass 8: at Track, a bill that pays itself is marked paid on its due day. */
async function checkAutoMark() {
  const dueOn = today - DAY_MS;
  const billId = 'bill-zorbo-track';
  await firestore.doc(plan).update({
    trackingPeriods: [{ from: startDate, to: null, linkedFrom: null }],
  });
  await autoPayBill(billId, 'Zorbo Streaming', dueOn, null);
  const doneBefore = (await doneOf('autoMark')).length;
  const changesBefore = await paymentChanges();
  await run();
  const markId = getPaidMoveId(billId, dueOn, 0);
  const move = await raw(`${plan}/moves/${markId}`);
  assert.equal(move.kind, 'billPaid');
  assert.equal(move.date, dueOn);
  assert.equal(move.refId, billId);
  assert.equal(move.reversesMoveId, null);
  assert.deepEqual(unversioned(open<BillPaidSealed>(move.sealed)), {
    amountCents: 1_599,
    paidOn: dueOn,
    fromFreeCents: 1_599,
    cardId: null,
    auto: { isEstimate: false, purchaseId: null },
  });
  const changes = (await firestore.collection(`${plan}/changes`).get()).docs
    .filter((entry) => entry.get('kind') === 'paymentChange')
    .map((entry) => ({
      doc: entry,
      sealed: open<ChangeSealed>(entry.get('sealed')),
    }))
    .filter(({ sealed }) => sealed.move?.moveId === markId);
  assert.equal(changes.length, 1, 'one change line with the move');
  assert.deepEqual(changes[0].doc.get('itemIds'), [billId]);
  assert.match(
    changes[0].sealed.summary,
    /^Zorbo Streaming was paid by autopay: \$15\.99 due/,
  );
  assert.equal(changes[0].sealed.move?.isUndo, false);
  assert.equal(changes[0].sealed.move?.bill?.fromFreeCents, 1_599);
  const entries = await doneOf('autoMark');
  assert.equal(entries.length, doneBefore + 1);
  const entry = entries.find((item) => item.id === getAutoMarkEntryId(markId));
  assert.ok(entry, 'the entry id is made from the mark');
  const sealed = open<DoneForYouSealed>(entry.get('sealed'));
  assert.equal(sealed.title, 'Marked Zorbo Streaming paid');
  assert.equal(sealed.undo, null);
  assert.equal(sealed.subject?.billId, billId);

  await run();
  assert.equal((await doneOf('autoMark')).length, doneBefore + 1);
  assert.equal(await paymentChanges(), changesBefore + 1);
  await firestore.doc(plan).update({
    trackingPeriods: [{ from: startDate, to: null, linkedFrom: startDate }],
  });
}

/** Pass 8, after the autopay marks: at Track, a bank email saying a bill's payment was sent marks it paid; Plan and Link never do. */
async function checkNoticePaid() {
  const dueOn = today - DAY_MS;
  const billId = 'bill-quillo-notice';
  await autoPayBill(billId, 'Quillo Power', dueOn, null, false);
  await firestore.doc(`${plan}/emailEvents/event-quillo-sent`).set({
    id: 'event-quillo-sent',
    receivedAt: now - 3_600_000,
    outcome: 'notice',
    expiresAt: Timestamp.fromMillis(now + 30 * DAY_MS),
    noticeAnswer: null,
    sealed: seal({
      from: 'alerts@bank.example',
      subject: 'Your payment was sent',
      bankNotice: {
        kind: 'paymentSent',
        payee: 'Quillo Power',
        amountCents: 1_599,
        date: dueOn,
        lastFour: null,
        isCardPayment: false,
      },
    }),
  });
  const markId = getPaidMoveId(billId, dueOn, 0);
  const doneBefore = (await doneOf('emailPaid')).length;
  const changesBefore = await paymentChanges();

  await firestore.doc(plan).update({ trackingPeriods: [] });
  await run();
  await firestore.doc(plan).update({
    trackingPeriods: [{ from: startDate, to: null, linkedFrom: startDate }],
  });
  await run();
  assert.equal(
    (await firestore.doc(`${plan}/moves/${markId}`).get()).exists,
    false,
    'nothing is marked at Plan or Link',
  );
  assert.equal((await doneOf('emailPaid')).length, doneBefore);

  await firestore.doc(plan).update({
    trackingPeriods: [{ from: startDate, to: null, linkedFrom: null }],
  });
  await run();
  const move = await raw(`${plan}/moves/${markId}`);
  assert.equal(move.kind, 'billPaid');
  assert.equal(move.date, dueOn);
  assert.equal(move.refId, billId);
  assert.deepEqual(unversioned(open<BillPaidSealed>(move.sealed)), {
    amountCents: 1_599,
    paidOn: dueOn,
    fromFreeCents: 1_599,
    cardId: null,
    auto: { isEstimate: false, purchaseId: null },
  });
  assert.equal(await paymentChanges(), changesBefore + 1);
  const entries = await doneOf('emailPaid');
  assert.equal(entries.length, doneBefore + 1);
  const entry = entries.find((item) => item.id === getNoticeEntryId(markId));
  assert.ok(entry, 'the entry id is made from the mark');
  const sealed = open<DoneForYouSealed>(entry.get('sealed'));
  assert.equal(sealed.title, 'Marked Quillo Power paid');
  assert.deepEqual(sealed.undo, {
    kind: 'emailPaid',
    billId,
    dueOn,
    emailEventId: 'event-quillo-sent',
  });
  assert.equal(sealed.subject?.billId, billId);

  await run();
  assert.equal((await doneOf('emailPaid')).length, doneBefore + 1);
  assert.equal(await paymentChanges(), changesBefore + 1);
  await firestore.doc(plan).update({
    trackingPeriods: [{ from: startDate, to: null, linkedFrom: startDate }],
  });
}

/** Pass 9: at Link, a bank charge that is clearly a bill's payment is matched to it. */
async function checkChargeMatch() {
  const dueOn = today - DAY_MS;
  const billId = 'bill-zorbo-link';
  const cardId = 'card-zorbo';
  await autoPayBill(billId, 'Zorbo Cloud', dueOn, cardId);
  const charge = bankDoc('bank-zorbo-cloud', 1_599, 'Zorbo Cloud');
  const chargeDoc = {
    ...charge,
    sealed: seal({
      ...open<PurchaseSealed>(charge.sealed),
      paidByCardId: cardId,
    }),
  };
  await firestore.doc(`${plan}/purchases/${charge.id}`).set(chargeDoc);
  const doneBefore = (await doneOf('charge')).length;
  await run();
  const written = (await raw(
    `${plan}/purchases/${charge.id}`,
  )) as unknown as PurchaseDoc;
  const markId = getPaidMoveId(billId, dueOn, 0);
  const sealedCharge = open<PurchaseSealed>(written.sealed);
  assert.equal(written.needsHome, false);
  assert.deepEqual(sealedCharge.lines, []);
  assert.equal(sealedCharge.assignedBy, 'auto');
  assert.deepEqual(sealedCharge.billRef, { billId, dueOn, moveId: markId });
  assert.ok(written.updatedAt >= charge.updatedAt + 1);
  const move = await raw(`${plan}/moves/${markId}`);
  assert.deepEqual(unversioned(open<BillPaidSealed>(move.sealed)), {
    amountCents: 1_599,
    paidOn: dueOn,
    fromFreeCents: 1_599,
    cardId,
    auto: { isEstimate: false, purchaseId: charge.id },
  });
  const header = await raw(`${plan}/items/${billId}`);
  assert.deepEqual(open<MatchSealed>(header.matchSealed).merchantKeys, [
    'zorbo cloud',
  ]);
  const entries = await doneOf('charge');
  assert.equal(entries.length, doneBefore + 1);
  const entry = entries.find(
    (item) =>
      item.id ===
      getChargeEntryId({ id: charge.id, updatedAt: charge.updatedAt }),
  );
  assert.ok(entry, 'the entry id is made from the charge as it was');
  const sealed = open<DoneForYouSealed>(entry.get('sealed'));
  assert.equal(sealed.title, 'Matched the Zorbo Cloud charge to its bill');
  assert.equal(sealed.undo?.kind, 'charge');
  const undo = sealed.undo as Extract<
    NonNullable<DoneForYouSealed['undo']>,
    { kind: 'charge' }
  >;
  assert.equal(undo.result.updatedAt, written.updatedAt);
  assert.equal(undo.result.written?.moveId, markId);
  assert.equal(undo.result.replaced, null);
  assert.deepEqual(undo.result.keysAfter, ['zorbo cloud']);
  assert.equal(undo.result.keysBefore, null);
  assert.equal(undo.result.purchase.updatedAt, charge.updatedAt);

  await run();
  assert.equal((await doneOf('charge')).length, doneBefore + 1);
}

/** Pass 9: a bill the app does not pay is matched once it remembers a charge and the card it was on, and the match keeps what it remembered of the card. */
async function checkRememberedMatch() {
  const dueOn = today - DAY_MS;
  const billId = 'bill-vexo-link';
  const cardId = 'card-vexo';
  await autoPayBill(billId, 'Vexo Plus', dueOn, null, false);
  await firestore.doc(`${plan}/items/${billId}`).update({
    matchSealed: seal({
      merchantKeys: ['vexo plus'],
      sourceKeys: [`card:${cardId}`],
    }),
  });
  const other = bankDoc('bank-vexo-other', 1_599, 'Vexo Plus');
  await firestore.doc(`${plan}/purchases/${other.id}`).set({
    ...other,
    sealed: seal({
      ...open<PurchaseSealed>(other.sealed),
      paidByCardId: 'card-elsewhere',
    }),
  });
  await run();
  assert.equal(
    (await raw(`${plan}/purchases/${other.id}`)).needsHome,
    true,
    'a charge on a card it never learned is left alone',
  );
  const charge = bankDoc('bank-vexo-plus', 1_599, 'Vexo Plus');
  await firestore.doc(`${plan}/purchases/${charge.id}`).set({
    ...charge,
    sealed: seal({
      ...open<PurchaseSealed>(charge.sealed),
      paidByCardId: cardId,
      bankName: 'Vexo Plus Inc',
    }),
  });
  await run();
  const written = (await raw(
    `${plan}/purchases/${charge.id}`,
  )) as unknown as PurchaseDoc;
  assert.equal(written.needsHome, false);
  assert.equal(open<PurchaseSealed>(written.sealed).billRef?.billId, billId);
  const memory = open<MatchSealed>(
    (await raw(`${plan}/items/${billId}`)).matchSealed,
  );
  assert.deepEqual(memory.merchantKeys, ['vexo plus', 'vexo plus inc']);
  assert.deepEqual(memory.sourceKeys, [`card:${cardId}`]);
}

const withWriteBeforeFirstTransaction = (
  write: () => Promise<unknown>,
): Firestore => {
  const state = { isWritten: false };
  return new Proxy(firestore, {
    get(target, key) {
      const member: unknown = Reflect.get(target, key);
      if (typeof member !== 'function') return member;
      if (key !== 'runTransaction') return member.bind(target);
      return async (...args: Parameters<Firestore['runTransaction']>) => {
        if (!state.isWritten) {
          state.isWritten = true;
          await write();
        }
        return target.runTransaction(...args);
      };
    },
  });
};

const setBillMark = (
  billId: string,
  dueOn: number,
  moveId: string,
  reverses: string | null,
) =>
  firestore.doc(`${plan}/moves/${moveId}`).set({
    id: moveId,
    kind: 'billPaid',
    date: dueOn,
    refId: billId,
    reversesMoveId: reverses,
    createdAt: now,
    sealed: seal({
      amountCents: 1_599,
      paidOn: dueOn,
      fromFreeCents: 1_599,
      cardId: null,
      auto: null,
    }),
  });

/** Each pass that mirrors a phone hook refuses where the hook does: Link-only passes at Track, the automatic mark at Link and past a mark taken back since the read. */
async function checkLevelGuards() {
  const dueOn = today - DAY_MS;
  const link = await raw(`${plan}/links/link-sweep`);
  const linkAt = link.createdAt as number;
  await firestore
    .doc(`${plan}/links/link-sweep`)
    .update({ historySweptAt: null });
  const history = {
    ...linkPurchase('guard-history', 777, today - 5 * DAY_MS, {
      accountId: 'acct-sweep-a',
    }),
    createdAt: linkAt + 2_000,
    updatedAt: linkAt + 2_000,
  };
  await firestore.doc(`${plan}/purchases/${history.id}`).set(history);
  await firestore.doc(`${plan}/releasedCharges/dropped-track`).set({
    id: 'dropped-track',
    date: today - DAY_MS,
    createdAt: now,
    sealed: seal({ title: 'Guard Cafe', amountCents: 900, lines: [] }),
  });
  await autoPayBill('bill-guard-track', 'Guard Tunes', dueOn, null);
  const charge = bankDoc('bank-guard', 1_599, 'Guard Tunes');
  await firestore.doc(`${plan}/purchases/${charge.id}`).set(charge);
  const raceId = 'bill-guard-race';
  await autoPayBill(raceId, 'Guard Radio', dueOn, null);
  const raceMark = getPaidMoveId(raceId, dueOn, 0);
  const counts = async () => ({
    history: (await doneOf('history')).length,
    released: (await doneOf('released')).length,
    charge: (await doneOf('charge')).length,
  });
  const before = await counts();
  await firestore.doc(plan).update({
    trackingPeriods: [{ from: startDate, to: null, linkedFrom: null }],
  });
  await run(
    withWriteBeforeFirstTransaction(async () => {
      await setBillMark(raceId, dueOn, raceMark, null);
      await setBillMark(raceId, dueOn, getUndoMoveId(raceMark), raceMark);
    }),
  );
  assert.deepEqual(await counts(), before, 'no Link-only pass ran at Track');
  assert.equal((await raw(`${plan}/purchases/${history.id}`)).needsHome, true);
  assert.equal((await raw(`${plan}/links/link-sweep`)).historySweptAt, null);
  assert.ok(
    (await firestore.doc(`${plan}/releasedCharges/dropped-track`).get()).exists,
    'a dropped charge waits for Link',
  );
  const waitingCharge = (await raw(
    `${plan}/purchases/${charge.id}`,
  )) as unknown as PurchaseDoc;
  assert.equal(waitingCharge.needsHome, true);
  assert.equal(
    open<PurchaseSealed>(waitingCharge.sealed).billRef ?? null,
    null,
  );
  assert.equal(
    (
      await firestore
        .doc(`${plan}/moves/${getPaidMoveId(raceId, dueOn, 1)}`)
        .get()
    ).exists,
    false,
    'a mark taken back since the read is never stepped past',
  );
  assert.equal(
    (await doneOf('autoMark')).some((entry) => entry.id.includes(raceId)),
    false,
  );

  await firestore.doc(`${plan}/purchases/${charge.id}`).delete();
  await firestore.doc(plan).update({
    trackingPeriods: [{ from: startDate, to: null, linkedFrom: startDate }],
  });
  const linkBill = 'bill-guard-link';
  await autoPayBill(linkBill, 'Guard Phone', dueOn, null);
  await run();
  assert.equal((await raw(`${plan}/purchases/${history.id}`)).needsHome, false);
  assert.equal(
    (await firestore.doc(`${plan}/releasedCharges/dropped-track`).get()).exists,
    false,
    'at Link the dropped charge is cleared',
  );
  assert.equal(
    (
      await firestore
        .doc(`${plan}/moves/${getPaidMoveId(linkBill, dueOn, 0)}`)
        .get()
    ).exists,
    false,
    'at Link a bill with no charge is never marked on its own',
  );
}

/** The evening push reads the count the run stores: the rows Needs a home draws, after the run settled what it could. */
async function checkDigestCount() {
  const stored = async () => {
    const doc = await firestore.doc(needsHomeCountPath(uid)).get();
    assert.ok(doc.exists, 'the run stores a count');
    assert.equal(doc.get('engineVersion'), ENGINE_VERSION);
    return doc.get('count') as number;
  };
  await run();
  const start = await stored();

  await addPayLine('pay-digest', 'Paycheck', today - 2 * DAY_MS, 91_000);
  const settled = [
    linkPurchase('digest-out', 23_300, today - DAY_MS, {
      accountId: 'acct-checking',
    }),
    linkPurchase('digest-in', -23_300, today - DAY_MS, {
      accountId: 'acct-savings',
    }),
    linkPurchase('digest-deposit', -91_000, today - DAY_MS, {
      accountId: 'acct-checking',
    }),
  ];
  await Promise.all(
    settled.map((doc) => firestore.doc(`${plan}/purchases/${doc.id}`).set(doc)),
  );
  await run();
  assert.equal(
    await stored(),
    start,
    'a move and a deposit the run settled are not counted',
  );

  const cardPayment = purchaseDoc(
    'digest-card-payment',
    'posted',
    false,
    'Capital One',
    { date: today - DAY_MS, category: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT' },
  );
  await firestore.doc(`${plan}/purchases/${cardPayment.id}`).set(cardPayment);
  await run();
  assert.equal(
    await stored(),
    start,
    'a card payment the bank flagged waits under Account moves, not Needs a home',
  );

  const charge = purchaseDoc('digest-charge', 'posted', false, 'Corner Deli', {
    date: today - DAY_MS,
    amountCents: 1_234,
    lines: [{ envelopeId: null, cents: 1_234, via: 'free' }],
  });
  await firestore.doc(`${plan}/purchases/${charge.id}`).set(charge);
  await run();
  assert.equal(await stored(), start + 1, 'a charge nobody placed is counted');
}

const CASES: { name: string; run: () => Promise<void> }[] = [
  { name: 'bank and typed merge', run: checkBankMerge },
  { name: 'link history merge', run: checkLinkHistoryMerge },
  { name: 'merge moves a cost mark', run: checkMergeMovesCostMark },
  { name: 'store order cancellation', run: checkStoreOrder },
  { name: 'email joins, twins and splits', run: checkEmailPasses },
  { name: 'deposit to income day', run: checkDeposit },
  { name: 'account pairs', run: checkAccountPairs },
  { name: 'link history sweep', run: checkLinkHistorySweep },
  { name: 'released charge', run: checkReleasedCharge },
  { name: 'ended item', run: checkEndedItem },
  { name: 'write in a closed month', run: checkClosedMonthWrite },
  { name: 'bills that pay themselves: marks', run: checkAutoMark },
  { name: 'bank email marks a payment paid', run: checkNoticePaid },
  { name: 'bills that pay themselves: charge matches', run: checkChargeMatch },
  {
    name: 'a remembered bill that does not pay itself: charge matches',
    run: checkRememberedMatch,
  },
  {
    name: 'each pass refuses where its phone hook does',
    run: checkLevelGuards,
  },
  {
    name: 'the push reads the count the run stores',
    run: checkDigestCount,
  },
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
