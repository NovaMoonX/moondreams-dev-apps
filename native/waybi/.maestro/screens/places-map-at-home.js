// Option D in the places map flow (places-map.yaml, beside it so the other screens flows aren't run for it): the test person stands inside Home, so Home's small icon goes
// under their pin; with WHO=kai Kai stands there too, so the two pile and the icon must stay under the pile (#1802
// drops place icons that touch a pin). Home is the seeded place at 40.6829, -73.9406 (20-places.js). Made-up spots.
/* global WHO */
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const put = (path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`at-home ${path}: ${res.status} ${res.body}`);
};
const now = Date.now();
const spot = (lat, lon) => ({ lat, lon, accuracyM: 10, atMs: now - 20 * 1000, updatedAt: now - 20 * 1000 });
put('waybi/live/' + output.me, spot(40.6829, -73.9406));
if (String(WHO) === 'kai') {
  put('waybi/live/seed-kai', spot(40.68295, -73.94055));
  put('waybi/stream/seed-kai', spot(40.68295, -73.94055));
}
