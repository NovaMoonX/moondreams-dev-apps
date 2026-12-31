// map-follow.yaml's Kai, driving: Kai's Live record (waybi/stream) as Kai's phone writes it in a car, so the map has
// to follow far and fast. LAT and LON are where Kai is now, SPEED how fast (meters a second). Kai is on Live in Family
// with a Live grant (lib/10-people-circles-spots.js). Beside the flow, not in lib/, so it runs only this flow.
/* global LAT, LON, SPEED */
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const at = Date.now();
const speed = Number(SPEED);
const record = {
  lat: Number(LAT),
  lon: Number(LON),
  accuracyM: 8,
  atMs: at,
  updatedAt: at,
  speedMps: speed,
  headingDeg: 35,
  batteryPct: 64,
  moving: speed > 0.5,
};
const res = http.request(`${DB}/waybi/stream/seed-kai.json?ns=${NS}`, {
  method: 'PUT',
  headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify(record),
});
if (res.status >= 300) throw new Error(`seed waybi/stream/seed-kai: ${res.status} ${res.body}`);
