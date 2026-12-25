// Your own pin stays on top (own-pin.yaml, Dec 25): Kai shares On the map in Family, standing at the test person's own
// spot, and Kai's phone last sent a spot AGE_MIN minutes ago. Made-up spot near Elm Street.
/* global AGE_MIN */
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const req = (method, path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method, headers: owner, body: value === undefined ? undefined : JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`own-pin ${path}: ${res.status} ${res.body}`);
};
const now = Date.now();
const at = now - Number(AGE_MIN) * 60 * 1000;
req('PUT', 'waybi/circles/seed-circle-family/members/seed-kai/level', 'live');
req('DELETE', 'waybi/stream/seed-kai');
req('PUT', 'waybi/access/seed-kai/' + output.me, { spot: { via: 'seed-circle-family', from: 0 }, places: { via: 'seed-circle-family', from: 0 } });
req('PUT', 'waybi/live/seed-kai', { lat: 40.6782, lon: -73.9442, accuracyM: 20, atMs: at, updatedAt: at });
req('PUT', 'waybi/live/' + output.me, { lat: 40.6782, lon: -73.9442, accuracyM: 10, atMs: now - 30 * 1000, updatedAt: now - 30 * 1000 });
