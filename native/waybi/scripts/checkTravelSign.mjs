// The travel sign on a pin, on a fixed clock (src/live/liveDot.ts, #1784): walking, running, cycling or "In a
// vehicle", only when the phone was sure (it sends `travel`), the speed fits, the update is under 2 minutes old and
// the viewer sees them at Live or On the map. The app has no test runner, so this runs the pure functions with Node's
// type stripping. Run: npm run -s travel-sign:check
import assert from 'node:assert/strict';

import { memberShows } from '../src/data/breakTimes.ts';
import { readLiveRecord, showsTravel, TRAVEL_LABEL, TRAVEL_MAX_AGE_MS, travelSign } from '../src/live/liveDot.ts';

const NOW = Date.UTC(2026, 11, 23, 18, 0, 0);
const SEC = 1000;
const MIN = 60 * SEC;
/** mph to metres a second, as the phone sends speed. */
const mps = (mph) => mph / 2.236936;
const record = (travel, mph, extra = {}) =>
  readLiveRecord({
    lat: 40.6782,
    lon: -73.9442,
    accuracyM: 8,
    atMs: NOW,
    updatedAt: NOW,
    moving: true,
    ...(travel === null ? {} : { travel }),
    ...(mph === null ? {} : { speedMps: mps(mph) }),
    ...extra,
  });
const sign = (live, { now = NOW, prev = null, latest = null } = {}) => travelSign({ live, latest }, now, prev);
const member = (level, extra = {}) => ({ level, breakUntil: null, goLive: null, ...extra });
const shows = (m) => showsTravel(memberShows(m, NOW));
let passed = 0;

const cases = [
  // Rules 1-2: the phone sends `travel` only when its sensor was sure for 30 seconds; with none, no sign.
  ['no travel from the phone shows no sign', () => assert.equal(sign(record(null, 3)), null)],
  [
    'a travel the app does not know is dropped, not drawn',
    () => {
      assert.equal(record('driving', 30).travel, null);
      assert.equal(sign(record('driving', 30)), null);
    },
  ],
  ['each known travel is read', () => assert.equal(record('running', 6).travel, 'running')],
  // Rule 3: the speed fits.
  [
    'walking: up to 5 mph',
    () => {
      assert.equal(sign(record('walking', 0)), 'walking');
      assert.equal(sign(record('walking', 3)), 'walking');
      assert.equal(sign(record('walking', 5)), 'walking');
      assert.equal(sign(record('walking', 5.5)), null);
    },
  ],
  [
    'running: 4 to 13 mph',
    () => {
      assert.equal(sign(record('running', 3.9)), null);
      assert.equal(sign(record('running', 4)), 'running');
      assert.equal(sign(record('running', 13)), 'running');
      assert.equal(sign(record('running', 13.5)), null);
    },
  ],
  [
    'cycling: 5 to 25 mph',
    () => {
      assert.equal(sign(record('cycling', 4.5)), null);
      assert.equal(sign(record('cycling', 12)), 'cycling');
      assert.equal(sign(record('cycling', 25)), 'cycling');
      assert.equal(sign(record('cycling', 26)), null);
    },
  ],
  [
    'a vehicle: over 15 mph on a fresh trip',
    () => {
      assert.equal(sign(record('vehicle', 15)), null);
      assert.equal(sign(record('vehicle', 16)), 'vehicle');
      assert.equal(sign(record('vehicle', 70)), 'vehicle');
    },
  ],
  [
    'stop-and-go traffic keeps the vehicle sign once this trip showed it',
    () => {
      assert.equal(sign(record('vehicle', 4), { prev: 'vehicle' }), 'vehicle');
      assert.equal(sign(record('vehicle', 0), { prev: 'vehicle' }), 'vehicle');
      assert.equal(sign(record('vehicle', 4), { prev: 'walking' }), null);
    },
  ],
  ['a slow walk never takes the vehicle sign', () => assert.equal(sign(record('walking', 2), { prev: 'vehicle' }), 'walking')],
  ['no speed shows no sign', () => assert.equal(sign(record('vehicle', null)), null)],
  ['a stop ends the trip: no sign while not moving', () => assert.equal(sign(record('vehicle', 30, { moving: false })), null)],
  // Rule 4: under 2 minutes old, in the server's time.
  [
    'an update under 2 minutes old shows the sign, 2 minutes old does not',
    () => {
      assert.equal(sign(record('vehicle', 30), { now: NOW + TRAVEL_MAX_AGE_MS - SEC }), 'vehicle');
      assert.equal(sign(record('vehicle', 30), { now: NOW + TRAVEL_MAX_AGE_MS }), null);
      assert.equal(TRAVEL_MAX_AGE_MS, 2 * MIN);
    },
  ],
  [
    'a phone clock running fast never keeps an old sign: the server time counts',
    () => assert.equal(sign(record('walking', 3, { atMs: NOW + 10 * MIN, updatedAt: NOW - 3 * MIN })), null),
  ],
  [
    'a Live record older than the latest spot is out of date: no sign',
    () => {
      const latest = { lat: 40.7, lon: -73.9, accuracyM: 8, atMs: NOW + 30 * SEC, updatedAt: NOW + 30 * SEC };
      assert.equal(sign(record('cycling', 10), { now: NOW + 40 * SEC, latest }), null);
    },
  ],
  [
    'closed or location off: no more updates are coming, so no sign; slowed for the battery still shows one',
    () => {
      assert.equal(sign(record('walking', 3, { paused: 'closed' })), null);
      assert.equal(sign(record('walking', 3, { paused: 'locationOff' })), null);
      assert.equal(sign(record('walking', 3, { paused: 'battery' })), 'walking');
    },
  ],
  // Rule 5: Live or On the map only.
  [
    'the sign shows at Live and On the map, and during a Go Live from any level (owner, Dec 25)',
    () => {
      assert.equal(shows(member('stream')), true);
      assert.equal(shows(member('live')), true);
      assert.equal(shows(member('live', { goLive: { until: NOW + MIN } })), true);
      assert.equal(shows(member('places', { goLive: { until: NOW + MIN } })), true);
    },
  ],
  [
    'never at Arrive & leave without a Go Live, Hidden or on a break',
    () => {
      assert.equal(shows(member('places')), false);
      assert.equal(shows(member('nothing')), false);
      assert.equal(shows(member('stream', { breakUntil: NOW + MIN })), false);
    },
  ],
  [
    'screen reader labels: "In a vehicle", never "Driving"',
    () =>
      assert.deepEqual(TRAVEL_LABEL, {
        walking: 'Walking',
        running: 'Running',
        cycling: 'Cycling',
        vehicle: 'In a vehicle',
      }),
  ],
];

for (const [name, run] of cases) {
  run();
  passed += 1;
  console.log(`ok - ${name}`);
}
console.log(`\n${passed} travel sign checks passed.`);
