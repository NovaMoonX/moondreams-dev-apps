// The flight budget, the fail-closed lookup and the refresh clock against the Firestore emulator: `npm run check:waypoint-flight-budget`.
import assert from 'node:assert/strict';

const fn = '../../functions/node_modules';
const { getApps, initializeApp } = await import(
  `${fn}/firebase-admin/lib/app/index.js`
);
const { getFirestore } = await import(
  `${fn}/firebase-admin/lib/firestore/index.js`
);

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.GCLOUD_PROJECT ??= 'demo-flight-budget';
delete process.env.AEROAPI_MONTHLY_CAP_MILLS;
delete process.env.AEROAPI_DAILY_PERSON_CAP_MILLS;
if (getApps().length === 0)
  initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const firestore = getFirestore();

const { REFRESH_UID, releaseFlightSpend, reserveFlightSpend } =
  await import('../../functions/src/flights/flightBudget.ts');
const { getNextFlightCheckAt, MAX_FLIGHT_CHECKS } =
  await import('../../functions/src/flights/refreshSchedule.ts');
const { fixtureFlightProvider } =
  await import('../../functions/src/flights/fixtureFlights.ts');
const { lookupFlight } =
  await import('../../functions/src/apps/waypoint/lookupWaypointFlight.ts');
const { getQuotaDay } =
  await import('../../functions/src/imageSearch/usage.ts');

const now = Date.now();
const day = getQuotaDay(now, 'America/Los_Angeles');
const monthRef = firestore.doc(`serverUsage/aeroApi/months/${day.slice(0, 7)}`);
const personRef = (uid: string) =>
  firestore.doc(`serverUsage/aeroApi/days/${day}/people/${uid}`);
const UIDS = ['u1', 'u2', 'u3', 'p', REFRESH_UID];

const reset = async () => {
  await Promise.all(
    [monthRef, ...UIDS.map(personRef)].map((ref) => ref.delete()),
  );
};
const setMonth = (mills: number) => monthRef.set({ spendMills: mills });
const readMonth = async () => (await monthRef.get()).get('spendMills');
const readPerson = async (uid: string) =>
  (await personRef(uid).get()).get('spendMills');
const reserve = (costMills: number, uid: string) =>
  reserveFlightSpend(firestore, { costMills, uid, now });

const tests: [string, () => Promise<void>][] = [];
const test = (name: string, run: () => Promise<void>) =>
  tests.push([name, run]);

test('the month cap lets two more 5-mill calls through from 4490, then refuses', async () => {
  await reset();
  await setMonth(4490);
  assert.deepEqual(await reserve(5, 'u1'), { allowed: true });
  assert.equal(await readMonth(), 4495);
  assert.deepEqual(await reserve(5, 'u2'), { allowed: true });
  assert.equal(await readMonth(), 4500);
  assert.deepEqual(await reserve(5, 'u3'), { allowed: false, reason: 'MONTH' });
  assert.equal(await readMonth(), 4500);
});

test('a 20-mill call is refused at 4485 and leaves the counters alone', async () => {
  await reset();
  await setMonth(4485);
  assert.deepEqual(await reserve(20, 'u1'), {
    allowed: false,
    reason: 'MONTH',
  });
  assert.equal(await readMonth(), 4485);
  assert.equal(await readPerson('u1'), undefined);
});

test('a person is refused at 600 mills a day, the refresh run is not', async () => {
  await reset();
  await personRef('p').set({ spendMills: 595 });
  assert.deepEqual(await reserve(5, 'p'), { allowed: true });
  assert.deepEqual(await reserve(5, 'p'), {
    allowed: false,
    reason: 'PERSON_DAY',
  });
  assert.equal(await readPerson('p'), 600);
  await personRef(REFRESH_UID).set({ spendMills: 1000 });
  assert.deepEqual(await reserve(5, REFRESH_UID), { allowed: true });
  assert.equal(await readPerson(REFRESH_UID), 1005);
});

test('release gives the cost back and never goes below zero', async () => {
  await reset();
  await reserve(20, 'u1');
  await releaseFlightSpend(firestore, { costMills: 20, uid: 'u1', now });
  assert.equal(await readMonth(), 0);
  assert.equal(await readPerson('u1'), 0);
  await releaseFlightSpend(firestore, { costMills: 20, uid: 'u1', now });
  assert.equal(await readMonth(), 0);
});

const today = new Date(now).toISOString().slice(0, 10);
const input = { airlineIata: 'AS', flightNumber: '612', date: today };

test('a lookup with no key fails closed: no call, nothing reserved', async () => {
  await reset();
  let calls = 0;
  const provider = {
    ...fixtureFlightProvider,
    findFlights: async () => {
      calls += 1;
      return [];
    },
  };
  const result = await lookupFlight({
    firestore,
    readKey: async () => null,
    provider,
    now,
    uid: 'u1',
    input,
  });
  assert.deepEqual(result, { flights: [], skipped: 'NO_KEY' });
  assert.equal(calls, 0);
  assert.equal((await monthRef.get()).exists, false);
  assert.equal((await personRef('u1').get()).exists, false);
});

test('a lookup with a key reserves 5 mills and answers', async () => {
  await reset();
  const result = await lookupFlight({
    firestore,
    readKey: async () => 'key',
    provider: fixtureFlightProvider,
    now,
    uid: 'u1',
    input,
  });
  assert.equal(result.skipped, null);
  assert.equal(await readMonth(), 5);
});

test('a window too far out is TOO_FAR before anything is read or reserved', async () => {
  await reset();
  const result = await lookupFlight({
    firestore,
    readKey: async () => 'key',
    provider: fixtureFlightProvider,
    now,
    uid: 'u1',
    input: { ...input, date: '2099-01-01' },
  });
  assert.equal(result.skipped, 'TOO_FAR');
  assert.equal((await monthRef.get()).exists, false);
});

const HOUR = 3_600_000;
const MIN = 60_000;
const departAt = 1_000 * HOUR;
const arriveAt = departAt + 3 * HOUR;
const next = (
  at: number,
  extra: Partial<Parameters<typeof getNextFlightCheckAt>[0]> = {},
) =>
  getNextFlightCheckAt({
    departAt,
    arriveAt,
    checks: 0,
    status: null,
    now: at,
    ...extra,
  });

test('the refresh clock: a day before, three hours before, then every 30 minutes', async () => {
  assert.equal(next(departAt - 48 * HOUR), departAt - 24 * HOUR);
  assert.equal(next(departAt - 10 * HOUR), departAt - 10 * HOUR);
  assert.equal(next(departAt - 10 * HOUR, { checks: 1 }), departAt - 3 * HOUR);
  assert.equal(next(departAt - 3 * HOUR), departAt - 3 * HOUR + 30 * MIN);
  assert.equal(
    next(departAt + HOUR, { checks: 5 }),
    departAt + HOUR + 30 * MIN,
  );
  assert.equal(next(arriveAt + 3 * HOUR - 10 * MIN, { checks: 5 }), null);
});

test('the refresh clock stops at 16 checks, a finished flight or no times', async () => {
  assert.equal(next(departAt, { checks: MAX_FLIGHT_CHECKS }), null);
  assert.equal(next(departAt, { checks: 15 }), departAt + 30 * MIN);
  ['LANDED', 'CANCELLED', 'DIVERTED'].forEach((status) => {
    assert.equal(next(departAt, { status: status as 'LANDED' }), null);
  });
  assert.equal(next(departAt, { departAt: null, arriveAt: null }), null);
  assert.equal(
    next(departAt - HOUR, { departAt: null }),
    departAt - HOUR + 30 * MIN,
  );
});

let failed = 0;
for (const [name, run] of tests) {
  try {
    await run();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL ${name}\n${(error as Error).message}`);
  }
}
await reset();
if (failed > 0) process.exit(1);
console.log(`${tests.length} checks passed`);
