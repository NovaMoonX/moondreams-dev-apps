// Kai's Live record (waybi/stream), as Kai's phone writes it while walking: a fresh spot, moving, battery fine. From
// the Live lane (#1677). Kai is already on Live in Family with a Live grant (10-people-circles-spots.js). A flow runs
// this again just before a picture, since "Live" shows only while the record is under 15 seconds old; STEP moves Kai
// along Elm Street and PAUSED ('battery', 'saver', 'closed', 'locationOff') writes a slowed or paused record instead.
// TRAVEL ('walking', 'running', 'cycling', 'vehicle') adds the travel sign, with SPEED in metres a second (#1786).
/* global STEP, PAUSED, TRAVEL, SPEED */
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

const step = typeof STEP === 'undefined' ? 0 : Number(STEP);
const paused = typeof PAUSED === 'undefined' ? null : PAUSED;
const travel = typeof TRAVEL === 'undefined' ? null : TRAVEL;
const speed = typeof SPEED === 'undefined' ? 1.4 : Number(SPEED);
const at = Date.now();
const record = {
  lat: 40.6782 + step * 0.0004,
  lon: -73.9442 + step * 0.0003,
  accuracyM: 8,
  atMs: at,
  updatedAt: at,
  speedMps: speed,
  headingDeg: 35,
  batteryPct: paused === 'battery' ? 18 : 64,
  moving: true,
};
if (paused) record.paused = paused;
if (travel) record.travel = travel;
const res = http.request(`${DB}/waybi/stream/seed-kai.json?ns=${NS}`, {
  method: 'PUT',
  headers: owner,
  body: JSON.stringify(record),
});
if (res.status >= 300) throw new Error(`seed waybi/stream/seed-kai: ${res.status} ${res.body}`);
