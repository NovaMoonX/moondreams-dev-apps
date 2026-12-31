// A phone used for weeks, for the tabs check (.maestro/ci/tab-loads.yaml): on top of the made-up data (seed.yaml), four
// more circles, twelve more people with fresh spots, and thirty more places across the circles. Nova, Dec 31: going
// back to the Map tab was slow on his phone, which holds far more than a fresh test phone; a check on an empty phone
// passes. The spots kept on the phone itself (up to 20,000, PointStore.kt) come from the Places lane's seeding, run
// before this. Runs after 10-people-circles-spots.js and 20-places.js, so it reads output.me, output.now, output.ids.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const write = (method, path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method, headers: owner, body: JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`used-phone ${path}: ${res.status} ${res.body}`);
};
const me = output.me;
const now = output.now;
const day = 24 * 60 * 60 * 1000;
const NAMES = ['Ari', 'Bea', 'Cal', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo', 'Kit', 'Lou'];
const CIRCLES = ['Neighbors', 'Book club', 'Soccer', 'Cousins'];
const KINDS = ['pin', 'home', 'work', 'school', 'gym', 'shop'];

const myCircles = {};
CIRCLES.forEach((name, c) => {
  const cid = `used-circle-${c}`;
  const members = { [me]: { joinedAt: now - (40 - c) * day, level: c % 2 ? 'places' : 'live', name: 'Test Person' } };
  const people = NAMES.filter((_, i) => i % CIRCLES.length === c || (i + 1) % CIRCLES.length === c);
  people.forEach((person) => {
    const uid = `used-${person.toLowerCase()}`;
    members[uid] = { joinedAt: now - (30 - c) * day, level: 'live', name: person };
    write('PATCH', `waybi/userCircles/${uid}`, { [cid]: true });
    write('PATCH', `waybi/access/${uid}/${me}`, { spot: { via: cid, from: 0 }, places: { via: cid, from: 0 } });
  });
  write('PUT', `waybi/circles/${cid}`, { meta: { name, createdBy: me, createdAt: now - (40 - c) * day }, members });
  myCircles[cid] = true;
  // Seven or eight places in each, around Brooklyn, made over the past weeks.
  const places = {};
  for (let p = 0; p < 30; p += 1) {
    if (p % CIRCLES.length !== c) continue;
    const at = now - (p + 1) * day;
    places[`used-place-${p}`] = {
      name: `Place ${p + 1}`, kind: KINDS[p % KINDS.length], lat: 40.66 + (p % 6) * 0.007, lng: -73.99 + Math.floor(p / 6) * 0.009,
      radiusM: 100 + (p % 3) * 50, createdAt: at, updatedAt: at, createdBy: me, addedByName: 'Test Person', updatedBy: me,
    };
  }
  write('PATCH', `waybi/circlePlaces/${cid}`, places);
});
write('PATCH', `waybi/userCircles/${me}`, myCircles);
NAMES.forEach((person, i) => {
  const uid = `used-${person.toLowerCase()}`;
  const age = (i + 1) * 60 * 1000;
  write('PUT', `waybi/live/${uid}`, { lat: 40.665 + i * 0.003, lon: -73.98 + (i % 4) * 0.006, accuracyM: 15, atMs: now - age, updatedAt: now - age });
});
