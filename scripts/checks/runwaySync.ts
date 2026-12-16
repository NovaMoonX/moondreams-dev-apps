import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';

import { getDirtyFrom as appDirtyFrom } from '../../src/apps/runway/engine/closings.ts';
import {
  bankEventId,
  toBankEvents,
  toSharingStates,
} from '../../functions/src/apps/runway/link/bankDebug.ts';
import {
  capRaw,
  normalizeTransaction,
  RAW_LIMIT,
  toBankName,
  toTransactionCents,
} from '../../functions/src/apps/runway/link/normalize.ts';
import type {
  NormalizedTransaction,
  TransactionSync,
} from '../../functions/src/apps/runway/link/provider.ts';
import { standInProvider } from '../../functions/src/apps/runway/link/providerStandIn.ts';
import { pickMissedCharges } from '../../functions/src/apps/runway/link/missedCharges.ts';
import type { TwinPurchase } from '../../functions/src/apps/runway/engine/emailTwins.ts';
import {
  applyTransactions,
  dedupeSubkey,
  getDirtyFrom,
  makeDedupeKey,
  purchaseIdFor,
  repriceLines,
  targetsByProviderAccount,
  waitingLines,
  type PurchaseState,
} from '../../functions/src/apps/runway/link/syncPlan.ts';
import { ENGINE_VERSION } from '../../src/apps/runway/engine/engineConstants.ts';
import {
  isSnapshotUsable,
  type OpenFiguresSnapshot,
} from '../../src/apps/runway/utils/figuresSnapshot.ts';
import { verifyPlaidWebhook } from '../../functions/src/apps/runway/link/webhookVerify.ts';

const DAY = 86_400_000;

// Plaid already reports money out as positive, so the cents keep the sign.
assert.equal(toTransactionCents(12.34), 1234, 'a charge is positive cents');
assert.equal(toTransactionCents(-2150), -215_000, 'a deposit is negative');
assert.equal(
  toTransactionCents(0.1 + 0.2),
  30,
  'floating dollars round to cents',
);
assert.equal(toBankName('Amazon', 'AMZN Mktp US*2K4'), 'AMZN Mktp US*2K4');
assert.equal(
  toBankName('Starbucks', 'STARBUCKS'),
  null,
  'the same name in other case is not repeated',
);
assert.equal(
  toBankName(null, 'CHECK 1042'),
  null,
  'with no merchant the name is the merchant',
);
const withLogo = (logoUrl: string) =>
  normalizeTransaction({
    id: 'l',
    pendingId: null,
    accountId: 'x',
    date: '2026-02-03',
    amount: 4,
    merchantName: 'Cafe',
    logoUrl,
    name: null,
    isPending: false,
  })?.merchantLogo;
assert.equal(
  withLogo('https://plaid-merchant-logos.plaid.com/cafe.png'),
  'https://plaid-merchant-logos.plaid.com/cafe.png',
);
const withSite = (extra: Record<string, unknown>) =>
  normalizeTransaction({
    id: 'w',
    pendingId: null,
    accountId: 'x',
    date: '2026-02-03',
    amount: 4,
    merchantName: 'Google Cloud',
    name: null,
    isPending: false,
    ...extra,
  });
assert.equal(
  withSite({ website: 'cloud.google.com' })?.merchantDomain,
  'cloud.google.com',
  'a website with no logo still gives a domain',
);
assert.equal(
  withSite({
    counterparties: [
      { type: 'payment_processor', website: 'stripe.com' },
      { type: 'merchant', website: 'https://www.cloud.google.com/' },
    ],
  })?.merchantDomain,
  'cloud.google.com',
  'the merchant counterparty, never the processor',
);
assert.equal(
  withSite({ counterparties: [{ type: 'payment_app', website: 'venmo.com' }] })
    ?.merchantDomain,
  null,
);
assert.equal(
  withLogo('http://example.com/cafe.png'),
  null,
  'a logo that is not https is dropped',
);
assert.equal(
  withLogo('javascript:alert(1)'),
  null,
  'a logo that is not a web link is dropped',
);
assert.equal(
  normalizeTransaction({
    id: 'a',
    pendingId: '',
    accountId: 'x',
    date: '2026-02-30x',
    amount: 1,
    merchantName: null,
    name: null,
    isPending: false,
  }),
  null,
  'a date that is not a day is refused',
);
assert.equal(
  normalizeTransaction({
    id: 'a',
    pendingId: null,
    accountId: 'x',
    date: '2026-10-05',
    amount: 5,
    merchantName: null,
    name: ' Shell ',
    isPending: false,
  })?.merchant,
  'Shell',
  'the merchant falls back to the name',
);
assert.equal(
  normalizeTransaction({
    id: 'z',
    pendingId: null,
    accountId: 'x',
    date: '2026-10-05',
    amount: 0.001,
    merchantName: 'Shell',
    name: null,
    isPending: false,
  }),
  null,
  'a zero-amount charge is never a purchase',
);

const planKey = Buffer.alloc(32, 7);
const subkey = dedupeSubkey(planKey);
const keyOf = (id: string) => makeDedupeKey(subkey, 'link-1', id);
assert.equal(keyOf('t1'), keyOf('t1'), 'the same transaction has the same key');
assert.notEqual(keyOf('t1'), keyOf('t2'));
assert.notEqual(
  keyOf('t1'),
  makeDedupeKey(subkey, 'link-2', 't1'),
  'another link makes another key',
);
assert.notEqual(
  keyOf('t1'),
  makeDedupeKey(dedupeSubkey(Buffer.alloc(32, 8)), 'link-1', 't1'),
  'another plan makes another key',
);
assert.match(keyOf('t1'), /^[0-9a-f]{64}$/);
assert.equal(purchaseIdFor(keyOf('t1')).length, 32);

const targets = targetsByProviderAccount([
  {
    providerAccountId: 'card',
    accountId: null,
    cardId: 'c1',
    isSkipped: false,
  },
  { providerAccountId: 'chk', accountId: 'a1', cardId: null, isSkipped: false },
  { providerAccountId: 'sav', accountId: null, cardId: null, isSkipped: true },
  { providerAccountId: 'new', accountId: null, cardId: null, isSkipped: false },
]);
assert.deepEqual(
  [...targets.keys()],
  ['card', 'chk'],
  'skipped and unmatched are dropped',
);

const tx = (
  id: string,
  account: string,
  cents: number,
  extra: Partial<NormalizedTransaction> = {},
): NormalizedTransaction => ({
  providerTransactionId: id,
  pendingTransactionId: null,
  providerAccountId: account,
  date: Date.UTC(2026, 10, 1),
  amountCents: cents,
  merchant: 'Cafe',
  merchantLogo: null,
  merchantDomain: null,
  merchantEntityId: null,
  bankName: null,
  category: null,
  isKnownBusiness: false,
  isPending: false,
  raw: null,
  ...extra,
});

assert.deepEqual(waitingLines(500), [
  { envelopeId: null, cents: 500, via: 'free' },
]);
assert.deepEqual(waitingLines(-500), [], 'money in counts for nothing');
assert.deepEqual(
  repriceLines(
    [
      { envelopeId: 'a', cents: 600, via: 'chosen' },
      { envelopeId: 'b', cents: 400, via: 'chosen' },
    ],
    1000,
    1250,
  ).map((line) => line.cents),
  [600, 650],
  'a tip goes to the last line',
);

const store = (outcome: ReturnType<typeof applyTransactions>) =>
  new Map(
    [...outcome.writes].flatMap(([id, state]) =>
      state
        ? [[id, { ...state, isNew: false, isChanged: false }] as const]
        : [],
    ),
  );

const first = applyTransactions(
  keyOf,
  targets,
  [
    tx('t1', 'card', 500),
    tx('t2', 'chk', -9000),
    tx('t3', 'sav', 100),
    tx('t4-pending', 'card', 675, { isPending: true }),
  ],
  [],
  [],
  new Map(),
);
assert.equal(first.created, 3, 'three created, the skipped account dropped');
assert.equal(first.dropped, 1);
const stored = store(first);
const replay = applyTransactions(
  keyOf,
  targets,
  [
    tx('t1', 'card', 500),
    tx('t2', 'chk', -9000),
    tx('t4-pending', 'card', 675, { isPending: true }),
  ],
  [],
  [],
  stored,
);
assert.equal(
  replay.writes.size,
  0,
  'a replay writes nothing, so no second document',
);
assert.deepEqual(replay.touchedDates, [], 'a replay marks no month');
const repriced = applyTransactions(
  keyOf,
  targets,
  [tx('t1', 'card', 650)],
  [],
  [],
  stored,
);
assert.deepEqual(
  repriced.touchedDates,
  [Date.UTC(2026, 10, 1)],
  'a new amount on the same day marks that day',
);

const pendingId = purchaseIdFor(keyOf('t4-pending'));
const person = new Map<string, PurchaseState>(stored);
const waiting = person.get(pendingId) as PurchaseState;
person.set(pendingId, {
  ...waiting,
  needsHome: false,
  payload: {
    ...waiting.payload,
    merchant: 'My coffee',
    lines: [{ envelopeId: 'env-1', cents: 675, via: 'chosen' }],
  },
});
const posted = applyTransactions(
  keyOf,
  targets,
  [
    tx('t4', 'card', 750, {
      pendingTransactionId: 't4-pending',
      date: Date.UTC(2026, 10, 2),
    }),
  ],
  [],
  ['t4-pending'],
  person,
);
const kept = posted.writes.get(pendingId);
assert.ok(kept, 'the posted charge updates the pending document');
assert.equal(
  posted.writes.size,
  1,
  'no second document, and the pending removal did not delete it',
);
assert.equal(kept.status, 'posted');
assert.equal(kept.needsHome, false, 'an assignment is kept');
assert.equal(kept.payload.merchant, 'My coffee', 'a renamed merchant is kept');
assert.equal(kept.payload.amountCents, 750);
assert.deepEqual(kept.payload.lines, [
  { envelopeId: 'env-1', cents: 750, via: 'chosen' },
]);
assert.equal(kept.date, Date.UTC(2026, 10, 2));
assert.equal(
  kept.dedupeKey,
  keyOf('t4-pending'),
  'it keeps the pending dedupe key',
);

assert.equal(kept.wasPending, true, 'a charge that was pending stays marked');
assert.equal(
  stored.get(purchaseIdFor(keyOf('t1')))?.wasPending,
  false,
  'a charge that only ever arrived posted is marked not pending',
);
assert.equal(waiting.wasPending, true, 'a pending charge is marked');
assert.equal(
  applyTransactions(
    keyOf,
    targets,
    [tx('t9', 'card', 100, { pendingTransactionId: 'unseen' })],
    [],
    [],
    new Map(),
  ).writes.get(purchaseIdFor(keyOf('t9')))?.wasPending,
  true,
  'a posted charge that names a pending one is marked',
);
const legacy = new Map<string, PurchaseState>(stored);
const t1Id = purchaseIdFor(keyOf('t1'));
legacy.set(t1Id, {
  ...(stored.get(t1Id) as PurchaseState),
  wasPending: null,
});
assert.equal(
  applyTransactions(
    keyOf,
    targets,
    [tx('t1', 'card', 650)],
    [],
    [],
    legacy,
  ).writes.get(t1Id)?.wasPending,
  null,
  'an older purchase stays unknown until it shows a pending sign',
);

const unassigned = applyTransactions(
  keyOf,
  targets,
  [tx('t4', 'card', 750, { pendingTransactionId: 't4-pending' })],
  [],
  [],
  stored,
);
assert.deepEqual(
  unassigned.writes.get(pendingId)?.payload.lines,
  [{ envelopeId: null, cents: 750, via: 'free' }],
  'a waiting purchase is repriced to the posted amount',
);

const gone = applyTransactions(
  keyOf,
  targets,
  [],
  [],
  ['t4-pending', 't1'],
  person,
);
assert.equal(
  gone.writes.get(pendingId),
  null,
  'a placed pending charge the bank drops stops counting',
);
assert.equal(
  gone.writes.has(purchaseIdFor(keyOf('t1'))),
  false,
  'a posted one is never removed',
);
assert.equal(gone.removed, 1);
assert.deepEqual(
  gone.released.map((charge) => [charge.docId, charge.title, charge.lines]),
  [
    [
      pendingId,
      'My coffee',
      [{ envelopeId: 'env-1', cents: 675, via: 'chosen' }],
    ],
  ],
  'and is reported with where its money went back',
);

const tied = applyTransactions(
  keyOf,
  targets,
  [],
  [],
  ['t4-pending'],
  new Map(
    [...person].map(([id, state]) => [
      id,
      { ...state, payload: { ...state.payload, billRef: 'bill-1:2026-11-01' } },
    ]),
  ),
);
assert.equal(
  tied.writes.has(pendingId),
  false,
  'a dropped charge tied to a bill, pairing or cost is left for the person',
);
assert.deepEqual(tied.released, []);
const paired = applyTransactions(
  keyOf,
  targets,
  [],
  [],
  ['t4-pending'],
  new Map(
    [...person].map(([id, state]) => [
      id,
      { ...state, payload: { ...state.payload, pairedWithId: 'other' } },
    ]),
  ),
);
assert.equal(paired.writes.has(pendingId), false, 'a paired one is left too');
assert.equal(tied.removed, 0);

const takenOver = applyTransactions(
  keyOf,
  targets,
  [
    tx('t4-new', 'card', 800, {
      merchant: 'cafe',
      date: Date.UTC(2026, 10, 3),
    }),
  ],
  [],
  ['t4-pending'],
  new Map(
    [...person].map(([id, state]) => [
      id,
      { ...state, payload: { ...state.payload, merchant: 'Cafe' } },
    ]),
  ),
);
const newId = purchaseIdFor(keyOf('t4-new'));
const heir = takenOver.writes.get(newId);
assert.equal(takenOver.writes.get(pendingId), null, 'the dropped one goes');
assert.ok(heir, 'the posted one with no pending id takes its place');
assert.equal(heir.needsHome, false, 'what the person decided is kept');
assert.equal(heir.status, 'posted');
assert.equal(
  heir.dedupeKey,
  keyOf('t4-new'),
  'under its own key, so a later change finds it',
);
assert.deepEqual(heir.payload.lines, [
  { envelopeId: 'env-1', cents: 800, via: 'chosen' },
]);
assert.deepEqual(takenOver.released, [], 'nothing to report');
assert.deepEqual(takenOver.takeovers, [{ from: pendingId, to: newId }]);
assert.equal(
  takenOver.docIds.get('t4-new'),
  newId,
  'a takeover is written under the posted charge\u2019s own document',
);
const inPlace = applyTransactions(
  keyOf,
  targets,
  [],
  [tx('t4-posted', 'card', 800, { pendingTransactionId: 't4-pending' })],
  [],
  person,
);
assert.equal(
  inPlace.docIds.get('t4-posted'),
  pendingId,
  'a posted charge that updates its pending twin reports the twin\u2019s document',
);
assert.equal(inPlace.writes.has(purchaseIdFor(keyOf('t4-posted'))), false);
const afterPosted = inPlace.writes.get(pendingId);
assert.ok(afterPosted, 'the twin\u2019s document was written as posted');
const storedPosted = new Map([
  [pendingId, { ...afterPosted, isNew: false, isChanged: false }],
]);
const modifiedLater = applyTransactions(
  keyOf,
  targets,
  [],
  [tx('t4-posted', 'card', 900, { pendingTransactionId: 't4-pending' })],
  [],
  storedPosted,
);
assert.equal(
  modifiedLater.docIds.get('t4-posted'),
  pendingId,
  'a later change to the posted id still reports the twin\u2019s document',
);
const removedLater = applyTransactions(
  keyOf,
  targets,
  [],
  [],
  ['t4-posted'],
  storedPosted,
);
assert.equal(
  removedLater.docIds.has('t4-posted'),
  false,
  'a removal of the posted id can\u2019t be traced to the twin and keeps the fallback',
);
const eventSubkey = dedupeSubkey(Buffer.alloc(32, 7));
assert.equal(
  bankEventId(eventSubkey, 'link-1', null, 't4-posted', 'added'),
  bankEventId(eventSubkey, 'link-1', null, 't4-posted', 'added'),
  'a retried round names an event the same',
);
assert.notEqual(
  bankEventId(eventSubkey, 'link-1', null, 't4-posted', 'added'),
  bankEventId(eventSubkey, 'link-1', 'c2', 't4-posted', 'added'),
);

const farOff = applyTransactions(
  keyOf,
  targets,
  [tx('t4-new', 'card', 5000, { merchant: 'Cafe' })],
  [],
  ['t4-pending'],
  new Map(
    [...person].map(([id, state]) => [
      id,
      { ...state, payload: { ...state.payload, merchant: 'Cafe' } },
    ]),
  ),
);
assert.equal(
  farOff.writes.get(newId)?.needsHome,
  true,
  'a charge not close in amount waits in Needs a home',
);
assert.equal(farOff.released.length, 1, 'and the dropped one is reported');

const twoDropped = new Map(person);
const twin = person.get(pendingId) as PurchaseState;
const otherId = purchaseIdFor(keyOf('t6-pending'));
twoDropped.set(pendingId, {
  ...twin,
  payload: { ...twin.payload, merchant: 'Cafe' },
});
twoDropped.set(otherId, {
  ...twin,
  docId: otherId,
  dedupeKey: keyOf('t6-pending'),
  payload: { ...twin.payload, merchant: 'Cafe' },
});
const shared = applyTransactions(
  keyOf,
  targets,
  [tx('t4-new', 'card', 700, { merchant: 'Cafe' })],
  [],
  ['t4-pending', 't6-pending'],
  twoDropped,
);
assert.deepEqual(
  shared.takeovers,
  [],
  'one posted charge two dropped ones could be is never guessed',
);
assert.equal(shared.released.length, 2);

const cancelled = applyTransactions(
  keyOf,
  targets,
  [],
  [],
  ['t4-pending'],
  stored,
);
assert.equal(
  cancelled.writes.get(pendingId),
  null,
  'a waiting pending charge that never posted is removed',
);

const withoutTwin = applyTransactions(
  keyOf,
  targets,
  [tx('t5', 'card', 100, { pendingTransactionId: 'unseen-pending' })],
  [],
  [],
  new Map(),
);
assert.equal(
  withoutTwin.created,
  1,
  'a posted charge whose pending twin was never seen is just new',
);

// The stand-in bank, synced twice, ends with one coffee, posted.
const standInTargets = targetsByProviderAccount([
  {
    providerAccountId: 'stand-in-sapphire',
    accountId: null,
    cardId: 'c1',
    isSkipped: false,
  },
  {
    providerAccountId: 'stand-in-checking',
    accountId: 'a1',
    cardId: null,
    isSkipped: false,
  },
]);
const grant = { credential: 'stand-in', providerItemId: 'stand-in-x' };
const run = async (cursor: string | null, held: Map<string, PurchaseState>) => {
  const page: TransactionSync = await standInProvider.syncTransactions(
    grant,
    cursor,
  );
  const outcome = applyTransactions(
    keyOf,
    standInTargets,
    page.added,
    page.modified,
    page.removed,
    held,
  );
  return { page, outcome };
};
const one = await run(null, new Map());
assert.equal(one.outcome.created, 6, 'the stand-in bank sends six');
const two = await run(one.page.nextCursor, store(one.outcome));
const afterTwo = new Map([...store(one.outcome), ...store(two.outcome)]);
const coffee = [...afterTwo.values()].filter(
  (state) => state.payload.merchant === 'Blue Bottle Coffee',
);
assert.equal(coffee.length, 1, 'the pending coffee became the posted one');
assert.equal(coffee[0].status, 'posted');
assert.equal(
  [...afterTwo.values()].filter((state) => state.payload.amountCents < 0)
    .length,
  1,
  'one deposit',
);
const three = await run(two.page.nextCursor, afterTwo);
assert.equal(three.outcome.writes.size, 0, 'a third sync changes nothing');

// Closed months are marked the way the app marks them.
const today = Date.UTC(2026, 10, 5);
[
  [null, [today - 3 * DAY]],
  [null, [today - 30 * DAY]],
  [null, [today - 50 * DAY, today - 3 * DAY]],
  ['2026-09', [today - 3 * DAY]],
  ['2026-09', [today - 70 * DAY]],
].forEach(([current, dates]) => {
  const mine = getDirtyFrom(current as string | null, dates as number[], today);
  const theirs = appDirtyFrom(
    current as string | null,
    dates as number[],
    today,
  );
  assert.equal(
    mine,
    theirs.isTouched ? theirs.dirtyFrom : null,
    `dirtyFrom agrees for ${String(current)} ${JSON.stringify(dates)}`,
  );
});

// A webhook is accepted only with a valid signature over its own body, and only while fresh.
const { privateKey, publicKey } = generateKeyPairSync('ec', {
  namedCurve: 'P-256',
});
const jwk = publicKey.export({ format: 'jwk' });
const key = {
  kty: 'EC',
  crv: 'P-256',
  x: jwk.x as string,
  y: jwk.y as string,
  kid: 'k1',
  expired_at: null,
};
const body = Buffer.from(
  JSON.stringify({
    webhook_type: 'TRANSACTIONS',
    webhook_code: 'SYNC_UPDATES_AVAILABLE',
    item_id: 'i1',
  }),
);
const b64 = (value: object | Buffer) =>
  (Buffer.isBuffer(value)
    ? value
    : Buffer.from(JSON.stringify(value))
  ).toString('base64url');
const makeHeader = (claims: object, alg = 'ES256') => {
  const head = b64({ alg, kid: 'k1', typ: 'JWT' });
  const payload = b64(claims);
  const signature = sign('sha256', Buffer.from(`${head}.${payload}`), {
    key: privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${head}.${payload}.${b64(signature)}`;
};
const now = Date.now();
const hash = (bytes: Buffer) =>
  createHash('sha256').update(bytes).digest('hex');
const getKey = async (id: string) => (id === 'k1' ? key : null);
const good = makeHeader({
  iat: Math.floor(now / 1000),
  request_body_sha256: hash(body),
});
assert.equal(
  await verifyPlaidWebhook(good, body, now, getKey),
  true,
  'a signed webhook passes',
);
assert.equal(
  await verifyPlaidWebhook(
    good,
    Buffer.from('{"item_id":"other"}'),
    now,
    getKey,
  ),
  false,
  'a changed body fails',
);
assert.equal(
  await verifyPlaidWebhook(undefined, body, now, getKey),
  false,
  'no header fails',
);
assert.equal(
  await verifyPlaidWebhook('a.b.c', body, now, getKey),
  false,
  'garbage fails without throwing',
);
assert.equal(
  await verifyPlaidWebhook(
    makeHeader({
      iat: Math.floor(now / 1000) - 600,
      request_body_sha256: hash(body),
    }),
    body,
    now,
    getKey,
  ),
  false,
  'a header older than five minutes fails',
);
assert.equal(
  await verifyPlaidWebhook(
    makeHeader(
      { iat: Math.floor(now / 1000), request_body_sha256: hash(body) },
      'HS256',
    ),
    body,
    now,
    getKey,
  ),
  false,
  'another algorithm fails',
);
const other = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const forgedHead = b64({ alg: 'ES256', kid: 'k1' });
const forgedPayload = b64({
  iat: Math.floor(now / 1000),
  request_body_sha256: hash(body),
});
const forgedSig = sign(
  'sha256',
  Buffer.from(`${forgedHead}.${forgedPayload}`),
  { key: other.privateKey, dsaEncoding: 'ieee-p1363' },
);
assert.equal(
  await verifyPlaidWebhook(
    `${forgedHead}.${forgedPayload}.${b64(forgedSig)}`,
    body,
    now,
    getKey,
  ),
  false,
  'a signature from another key fails',
);
assert.equal(
  await verifyPlaidWebhook(good, body, now, async () => null),
  false,
  'an unknown key id fails',
);

const heldFigures = {
  engineVersion: ENGINE_VERSION,
  asOf: 20_000 * DAY,
  computedAt: 5_000,
  planStamp: 1_000,
  figures: {},
} as unknown as OpenFiguresSnapshot;
const usableFacts: Parameters<typeof isSnapshotUsable>[1] = {
  today: 20_000 * DAY,
  planUpdatedAt: 1_000,
  lastWriteAt: 4_000,
};
const isUsable = (
  snapshot: OpenFiguresSnapshot | null,
  change: Partial<typeof usableFacts> = {},
) => isSnapshotUsable(snapshot, { ...usableFacts, ...change });
assert.equal(isUsable(heldFigures), true, 'a fresh snapshot is used');
assert.equal(isUsable(null), false, 'no snapshot is unusable');
assert.equal(
  isUsable({ ...heldFigures, engineVersion: ENGINE_VERSION + 1 }),
  false,
  'another engine version is not used',
);
assert.equal(
  isUsable(heldFigures, { today: 21_000 * DAY }),
  false,
  'another day is not used',
);
assert.equal(
  isUsable(heldFigures, { planUpdatedAt: 1_001 }),
  false,
  'a plan changed since is not used',
);
assert.equal(
  isUsable(heldFigures, { planUpdatedAt: null }),
  false,
  'no plan is not used',
);
assert.equal(
  isUsable(heldFigures, { lastWriteAt: 6_000 }),
  false,
  'a write on this phone after it was computed is not used',
);
assert.equal(
  isUsable(heldFigures, { lastWriteAt: 5_000 }),
  false,
  'a write at the same moment is not used',
);
assert.equal(
  isUsable(heldFigures, { lastWriteAt: null }),
  true,
  'no known write passes',
);

// Bank evidence: a raw object over 16,000 characters is kept as its first 16,000.
assert.equal(capRaw(null), null);
assert.deepEqual(capRaw({ a: 1 }), { a: 1 }, 'a small object is kept whole');
const bigRaw = capRaw({ blob: 'x'.repeat(20_000) });
assert.equal(bigRaw?.truncated, true);
assert.equal(String(bigRaw?.json).length, RAW_LIMIT);
assert.equal(
  normalizeTransaction({
    id: 'r',
    pendingId: null,
    accountId: 'x',
    date: '2026-02-03',
    amount: 4,
    merchantName: 'Cafe',
    name: null,
    isPending: false,
    original: { transaction_id: 'r' },
  })?.raw?.transaction_id,
  'r',
  'the provider object rides through normalising',
);

const events = toBankEvents(
  'link-1',
  1_000,
  keyOf,
  targets,
  new Map([['t-new', 'doc-written']]),
  [tx('t-new', 'card', 500, { raw: { a: 1 } })],
  [tx('t-unbound', 'elsewhere', 700, { isPending: true })],
  ['t-gone'],
);
assert.deepEqual(
  events.map((event) => [event.readable.kind, event.readable.targetId]),
  [
    ['added', 'c1'],
    ['modified', null],
    ['removed', null],
  ],
  'an unbound account\u2019s transaction is still recorded, with no target',
);
assert.equal(events[0].readable.purchaseId, 'doc-written');
assert.equal(events[1].readable.purchaseId, purchaseIdFor(keyOf('t-unbound')));
assert.equal(events[1].readable.isPending, true);
assert.equal(events[2].readable.isPending, null);
assert.equal(events[2].sealed.amountCents, null);
assert.equal(events[2].sealed.providerTransactionId, 't-gone');
assert.equal(events[0].readable.expiresAtMs, 1_000 + 120 * DAY);
assert.equal(
  JSON.stringify(events.map((event) => event.readable)).includes('t-new'),
  false,
  'no bank id in the readable part',
);

const listed = new Set(['card']);
const sharing = (
  ids: ReadonlySet<string>,
  previous: ReadonlyMap<
    string,
    { seenAt: number | null; stoppedAt: number | null }
  >,
  now: number,
) => toSharingStates(targets, ids, previous, now).get('c1');
assert.deepEqual(sharing(listed, new Map(), 10), {
  seenAt: 10,
  stoppedAt: null,
});
assert.deepEqual(
  sharing(new Set(), new Map([['c1', { seenAt: 10, stoppedAt: null }]]), 20),
  { seenAt: 10, stoppedAt: 20 },
  'missing from the list starts the stop and keeps the last sighting',
);
assert.deepEqual(
  sharing(new Set(), new Map([['c1', { seenAt: 10, stoppedAt: 20 }]]), 30),
  { seenAt: 10, stoppedAt: 20 },
  'a later miss keeps the first stop',
);
assert.deepEqual(
  sharing(listed, new Map([['c1', { seenAt: 10, stoppedAt: 20 }]]), 40),
  { seenAt: 40, stoppedAt: null },
  'sharing again clears the stop',
);

// A missed-charge check brings in only what a waiting emailed purchase is waiting for.
{
  const linkAt = Date.UTC(2026, 10, 20, 15);
  const day = (month: number, date: number) => Date.UTC(2026, month, date);
  const bankTx = (
    id: string,
    over: Partial<NormalizedTransaction> = {},
  ): NormalizedTransaction => ({
    providerTransactionId: id,
    pendingTransactionId: null,
    providerAccountId: 'card',
    date: day(10, 25),
    amountCents: 4_321,
    merchant: 'Food Lion',
    merchantLogo: null,
    merchantDomain: null,
    merchantEntityId: null,
    bankName: null,
    category: null,
    isKnownBusiness: false,
    isPending: false,
    raw: null,
    ...over,
  });
  const email: TwinPurchase = {
    id: 'email-1',
    date: day(10, 25),
    source: 'email',
    amountCents: 4_321,
    accountId: null,
    paidByCardId: 'card-1',
    emailWaiting: true,
    notSameAs: null,
    pairedWithId: null,
    merchant: 'Food Lion',
    label: null,
    storeEmail: null,
    emailWaitUntil: null,
    status: null,
    costRef: null,
    billRef: null,
    needsHome: false,
    assignedBy: null,
  };
  const missedTargets = new Map([
    ['card', { accountId: null, cardId: 'card-1' }],
  ]);
  const pick = (
    transactions: NormalizedTransaction[],
    storedIds: string[] = [],
    waitingEmails: TwinPurchase[] = [email],
  ) =>
    pickMissedCharges({
      transactions,
      targets: missedTargets,
      keyOf,
      storedIds: new Set(storedIds),
      linkDay: Math.floor(linkAt / 86_400_000) * 86_400_000,
      waitingEmails,
    }).map((tx) => tx.providerTransactionId);
  assert.deepEqual(pick([bankTx('m1')]), ['m1'], 'a charge an email waits for');
  assert.deepEqual(
    pick([bankTx('m1', { amountCents: 999 })]),
    [],
    'a charge no email waits for stays out',
  );
  assert.deepEqual(
    pick([bankTx('m1')], [], []),
    [],
    'no waiting email, none in',
  );
  assert.deepEqual(
    pick([bankTx('m1', { date: day(10, 19) })]),
    [],
    'a charge dated before the link stays out',
  );
  assert.deepEqual(
    pick([bankTx('m1')], [purchaseIdFor(keyOf('m1'))]),
    [],
    'a charge already stored stays out',
  );
  assert.deepEqual(
    pick(
      [bankTx('m2', { pendingTransactionId: 'm1' })],
      [purchaseIdFor(keyOf('m1'))],
    ),
    [],
    'a charge whose pending twin is stored stays out',
  );
  assert.deepEqual(
    pick([bankTx('m1', { providerAccountId: 'other' })]),
    [],
    'an account the link does not share stays out',
  );
  assert.deepEqual(
    pick([bankTx('m1'), bankTx('m3'), bankTx('m4', { amountCents: 5 })]),
    [],
    'two charges an email may be are left out, so the email asks as it does today',
  );
  assert.deepEqual(
    pick([bankTx('m1'), bankTx('s1')], [purchaseIdFor(keyOf('s1'))]),
    [],
    "a stored charge already the email's match keeps it clear",
  );
  assert.deepEqual(
    pick(
      [bankTx('m1'), bankTx('s1', { amountCents: 999 })],
      [purchaseIdFor(keyOf('s1'))],
    ),
    ['m1'],
    'a stored charge of another amount does not block the match',
  );
}

console.log('runwaySync: all checks passed');
