// Kai's phone is in Honolulu: the time zone Kai's phone writes to waybi/history/seed-kai/zone (src/history/timeZone.ts).
// From the Live lane (#1793). The test person stays in the emulator's own zone, so Kai's sheet says what time it is
// for Kai (#1791).
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

const res = http.request(`${DB}/waybi/history/seed-kai/zone.json?ns=${NS}`, {
  method: 'PUT',
  headers: owner,
  body: JSON.stringify('Pacific/Honolulu'),
});
if (res.status >= 300) throw new Error(`seed waybi/history/seed-kai/zone: ${res.status} ${res.body}`);
