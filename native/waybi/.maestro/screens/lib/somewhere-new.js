// Kai is On the map in Family, still, and somewhere that isn't a place (place-from-spot.yaml, Dec 29): clear of every seeded
// place's edge. Made-up spot.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const req = (method, path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method, headers: owner, body: value === undefined ? undefined : JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`somewhere-new ${path}: ${res.status} ${res.body}`);
};
const at = Date.now() - 60 * 1000;
req('PUT', 'waybi/circles/seed-circle-family/members/seed-kai/level', 'live');
req('DELETE', 'waybi/stream/seed-kai');
req('PUT', 'waybi/access/seed-kai/' + output.me, { spot: { via: 'seed-circle-family', from: 0 }, places: { via: 'seed-circle-family', from: 0 } });
req('PUT', 'waybi/live/seed-kai', { lat: 40.683, lon: -73.948, accuracyM: 10, atMs: at, updatedAt: at });
