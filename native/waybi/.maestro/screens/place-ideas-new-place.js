// Beside the flow, not in lib/ (a change there runs every screens flow). For place-ideas.yaml only: Kai makes a place
// in Family right where the test phone is now, with a long name, so the map shows "You're at a new place". Test builds
// only: it writes to the emulators as their owner, the way the seed files in lib/ do.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const AUTH = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

const found = http.post(AUTH, { headers: owner, body: JSON.stringify({ email: ['test.person@example.com'] }) });
const me = JSON.parse(found.body).users[0].localId;
const read = http.request(`${DB}/waybi/live/${me}.json?ns=${NS}`, { method: 'GET', headers: owner });
const spot = JSON.parse(read.body);
if (!spot || typeof spot.lat !== 'number' || typeof spot.lon !== 'number') throw new Error('No spot for the test phone yet');
const at = Date.now();
const place = {
  name: "Grandma Rosa's community garden on Maple Avenue",
  kind: 'pin',
  lat: spot.lat,
  lng: spot.lon,
  radiusM: 150,
  address: '',
  createdAt: at,
  updatedAt: at,
  createdBy: 'seed-kai',
  addedByName: 'Kai',
  updatedBy: 'seed-kai',
};
const res = http.request(`${DB}/waybi/circlePlaces/seed-circle-family/seed-new-here.json?ns=${NS}`, {
  method: 'PUT',
  headers: owner,
  body: JSON.stringify(place),
});
if (res.status >= 300) throw new Error(`new place: ${res.status} ${res.body}`);
