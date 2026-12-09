// The flight budget, the fail-closed lookup and the refresh clock against the Firestore emulator.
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
const { getFlightLegs, getTripFlightLegs } =
  await import('../../functions/src/apps/waypoint/flightLegs.ts');
const { ensureTripFlightDocs } =
  await import('../../functions/src/apps/waypoint/trackWaypointFlights.ts');
const { runFlightRefresh } =
  await import('../../functions/src/apps/waypoint/refreshWaypointFlights.ts');
const { FlightFailure } =
  await import('../../functions/src/flights/flightProvider.ts');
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

test('lookups stop at 3500 mills a month, the refresh run continues to 4500', async () => {
  await reset();
  await setMonth(3490);
  assert.deepEqual(await reserve(5, 'u1'), { allowed: true });
  assert.deepEqual(await reserve(5, 'u2'), { allowed: true });
  assert.equal(await readMonth(), 3500);
  assert.deepEqual(await reserve(5, 'u3'), { allowed: false, reason: 'MONTH' });
  assert.equal(await readMonth(), 3500);
  await setMonth(4490);
  assert.deepEqual(await reserve(5, REFRESH_UID), { allowed: true });
  assert.deepEqual(await reserve(5, REFRESH_UID), { allowed: true });
  assert.deepEqual(await reserve(5, REFRESH_UID), {
    allowed: false,
    reason: 'MONTH',
  });
  assert.equal(await readMonth(), 4500);
});

test('a 20-mill lookup is refused at 3485 and leaves the counters alone', async () => {
  await reset();
  await setMonth(3485);
  assert.deepEqual(await reserve(20, 'u1'), {
    allowed: false,
    reason: 'MONTH',
  });
  assert.equal(await readMonth(), 3485);
  assert.equal(await readPerson('u1'), undefined);
});

test('a person is refused at 200 mills a day, the refresh run is not', async () => {
  await reset();
  await personRef('p').set({ spendMills: 195 });
  assert.deepEqual(await reserve(5, 'p'), { allowed: true });
  assert.deepEqual(await reserve(5, 'p'), {
    allowed: false,
    reason: 'PERSON_DAY',
  });
  assert.equal(await readPerson('p'), 200);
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
    tripZone: null,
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
    tripZone: null,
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
    tripZone: null,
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

test('the refresh clock: a day before, 30 minutes from three hours before, hourly in the air', async () => {
  assert.equal(next(departAt - 48 * HOUR), departAt - 24 * HOUR);
  assert.equal(next(departAt - 10 * HOUR), departAt - 10 * HOUR);
  assert.equal(next(departAt - 10 * HOUR, { checks: 1 }), departAt - 3 * HOUR);
  assert.equal(next(departAt - 3 * HOUR), departAt - 3 * HOUR + 30 * MIN);
  assert.equal(
    next(departAt - HOUR, { checks: 5 }),
    departAt - HOUR + 30 * MIN,
  );
  assert.equal(next(departAt + HOUR, { checks: 5 }), departAt + 2 * HOUR);
  assert.equal(next(arriveAt + 2 * HOUR, { checks: 5 }), arriveAt + 3 * HOUR);
  assert.equal(next(arriveAt + 3 * HOUR - 10 * MIN, { checks: 5 }), null);
  assert.equal(
    next(departAt + 20 * HOUR, { arriveAt: null, checks: 5 }),
    departAt + 21 * HOUR,
  );
  assert.equal(next(departAt + 21 * HOUR, { arriveAt: null, checks: 5 }), null);
});

test('the refresh clock stops at 40 checks, a finished flight or no times', async () => {
  assert.equal(MAX_FLIGHT_CHECKS, 40);
  assert.equal(next(departAt, { checks: MAX_FLIGHT_CHECKS }), null);
  assert.equal(next(departAt, { checks: 39 }), departAt + HOUR);
  ['LANDED', 'CANCELLED', 'DIVERTED'].forEach((status) => {
    assert.equal(next(departAt, { status: status as 'LANDED' }), null);
  });
  assert.equal(next(departAt, { departAt: null, arriveAt: null }), null);
  assert.equal(
    next(departAt - HOUR, { departAt: null }),
    departAt - HOUR + 30 * MIN,
  );
});

test('a failed call does not use a check: the same count keeps the clock running', async () => {
  assert.equal(next(departAt + HOUR, { checks: 39 }), departAt + 2 * HOUR);
  assert.equal(next(departAt + HOUR, { checks: 40 }), null);
});

const trip = { startDate: Date.UTC(2030, 0, 1), timezone: 'America/New_York' };
const travelWith = (extra: Record<string, unknown>, airline = 'AS') => ({
  legs: [
    {
      kind: 'FLIGHT',
      departDayIndex: 0,
      departTime: '09:00',
      flight: { flightKey: 'AS612', airlineIata: airline, flightNumber: '612' },
      ...extra,
    },
  ],
});

test('a day index outside -1..400 or not whole drops the leg', async () => {
  assert.equal(getFlightLegs(trip, travelWith({})).length, 1);
  assert.equal(
    getFlightLegs(trip, travelWith({ departDayIndex: -1 })).length,
    1,
  );
  assert.equal(
    getFlightLegs(trip, travelWith({ departDayIndex: 400 })).length,
    1,
  );
  [-2, 401, 1.5, 1e15, Infinity].forEach((departDayIndex) => {
    assert.equal(getFlightLegs(trip, travelWith({ departDayIndex })).length, 0);
  });
});

test('a stored airline or number that a lookup would refuse is not tracked', async () => {
  assert.equal(getFlightLegs(trip, travelWith({}, 'ASX')).length, 0);
  assert.equal(
    getFlightLegs(
      trip,
      travelWith({
        flight: { flightKey: 'AS1', airlineIata: 'AS', flightNumber: '12345' },
      }),
    ).length,
    0,
  );
});

test('a refused key or a rate limit stops the sweep and leaves every flight waiting', async () => {
  const soon = new Date(now + 60 * MIN);
  const tripId = 'budget-check-trip';
  const tripPath = `apps/waypoint/trips/${tripId}`;
  const tripData = {
    startDate: Date.UTC(
      soon.getUTCFullYear(),
      soon.getUTCMonth(),
      soon.getUTCDate(),
    ),
    timezone: 'UTC',
  };
  const travels = ['612', '1294'].map((flightNumber) => ({
    legs: [
      {
        kind: 'FLIGHT',
        departDayIndex: 0,
        departTime: soon.toISOString().slice(11, 16),
        flight: {
          flightKey: `AS${flightNumber}`,
          airlineIata: 'AS',
          flightNumber,
        },
      },
    ],
  }));
  await firestore.doc(tripPath).set(tripData);
  await Promise.all(
    travels.map((travel, index) =>
      firestore.doc(`${tripPath}/travelInfo/t${index}`).set(travel),
    ),
  );
  const legs = getTripFlightLegs(tripData, travels);
  assert.equal(legs.length, 2);
  const flightRef = (id: string) => firestore.doc(`${tripPath}/flights/${id}`);
  try {
    for (const status of [401, 403, 429]) {
      await reset();
      await ensureTripFlightDocs(firestore, tripId, legs, now);
      await Promise.all(
        legs.map((leg) =>
          flightRef(leg.id).update({ nextRefreshAt: now - 1, failures: 0 }),
        ),
      );
      let calls = 0;
      let forgot = 0;
      const provider = {
        ...fixtureFlightProvider,
        findFlights: async () => {
          calls += 1;
          throw new FlightFailure(status, 'REFUSED');
        },
      };
      const result = await runFlightRefresh({
        firestore,
        readKey: async () => 'key',
        forgetKey: () => {
          forgot += 1;
        },
        provider,
        now,
      });
      assert.equal(calls, 1, `${status}: one call, then the sweep stops`);
      assert.equal(forgot, status === 429 ? 0 : 1);
      assert.equal(result.checked, 0);
      assert.equal(await readMonth(), 0);
      const docs = await Promise.all(
        legs.map((leg) => flightRef(leg.id).get()),
      );
      docs.forEach((doc) => {
        assert.equal(
          doc.get('failures'),
          0,
          `${status}: not the flight's failure`,
        );
        assert.equal(doc.get('nextRefreshAt'), now - 1);
      });
    }
  } finally {
    await firestore.recursiveDelete(firestore.doc(tripPath));
  }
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
