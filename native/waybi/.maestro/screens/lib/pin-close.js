// Pin looks (pin-looks.yaml): the test person about 25 m from Kai, close enough that their pins would touch at the
// map's usual zoom, so they show as one pile that a tap zooms apart. Made-up data only.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const now = Date.now();
const res = http.request(`${DB}/waybi/live/${output.me}.json?ns=${NS}`, {
  method: 'PUT',
  headers: owner,
  body: JSON.stringify({ lat: 40.67842, lon: -73.9441, accuracyM: 10, atMs: now - 20 * 1000, updatedAt: now - 20 * 1000 }),
});
if (res.status >= 300) throw new Error(`pin close: ${res.status} ${res.body}`);
