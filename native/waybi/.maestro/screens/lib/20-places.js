// Places for the screens flows (places lane): the test person's own places, one in two circles and one kept to
// themselves, Kai's places in Family, and a place left in Friends by someone who has gone. Reads output.me, output.now
// and output.ids from 10-people-circles-spots.js. Written in the shape src/places/placeModel.ts writes and the rules
// take: the maker's copy under waybi/userPlaces and a whole copy in each circle under waybi/circlePlaces.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const put = (path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`seed ${path}: ${res.status} ${res.body}`);
};

const me = output.me;
const now = output.now;
const { fam, friends, kai } = output.ids;
const day = 24 * 60 * 60 * 1000;

// name, kind, lat, lng, radiusM, circles, made days ago, address ('' for a dropped pin Waybi couldn't name)
const mine = {
  'seed-place-home': ['Home', 'home', 40.6829, -73.9406, 150, [fam], 20, '412 Halsey St, Brooklyn, NY'],
  'seed-place-work': ['Work', 'work', 40.6928, -73.9903, 150, [fam, friends], 18, '80 Pine St, New York, NY'],
  'seed-place-gym': ['Gym', 'gym', 40.6775, -73.9496, 100, [], 10, 'Near Malcolm X Blvd'],
  'seed-place-park': ['The good taco place', 'pin', 40.6719, -73.9632, 100, [friends], 4, ''],
  // Out at sea, where nothing has a name: its address is the spot's map numbers (owner, Dec 24).
  'seed-place-sea': ['Buoy', 'pin', 36.5, -40.25, 100, [], 2, '36.5000, -40.2500'],
};
const own = {};
for (const [pid, [name, kind, lat, lng, radiusM, circles, ago, address]] of Object.entries(mine)) {
  const at = now - ago * day;
  own[pid] = Object.assign(
    { name, kind, lat, lng, radiusM, createdAt: at, updatedAt: at },
    address ? { address } : {},
    circles.length ? { circles: Object.fromEntries(circles.map((cid) => [cid, true])) } : {},
  );
}
put(`waybi/userPlaces/${me}`, own);

const copy = (place, by, byName) =>
  Object.assign({}, place, { createdBy: by, addedByName: byName, updatedBy: by });
const inCircle = (cid) => {
  const out = {};
  for (const [pid, place] of Object.entries(own)) {
    if (place.circles && place.circles[cid]) {
      const body = Object.assign({}, place);
      delete body.circles;
      out[pid] = copy(body, me, 'Test Person');
    }
  }
  return out;
};

const kaiPlace = (name, kind, lat, lng, radiusM, ago, address) => {
  const at = now - ago * day;
  return { name, kind, lat, lng, radiusM, address, createdAt: at, updatedAt: at, createdBy: kai, addedByName: 'Kai', updatedBy: kai };
};
put(`waybi/circlePlaces/${fam}`, Object.assign(inCircle(fam), {
  'seed-kai-school': kaiPlace('School', 'school', 40.6745, -73.9567, 300, 15, '1 Fulton Park Pl, Brooklyn, NY'),
  // Beside the test person's spot (about 25 m north-east of it), so the map's picture shows a place's picture next to
  // a person's pin and which one is drawn on top (#1696).
  'seed-kai-corner': kaiPlace('Corner store', 'pin', 40.68305, -73.94042, 100, 1, 'Near Halsey Street'),
  'seed-kai-pool': kaiPlace('Swim club', 'pin', 40.6865, -73.9776, 150, 6, 'Near Bedford Ave'),
}));
// Left with Friends by someone no longer in it, so anyone there can change it.
const leftAt = now - 9 * day;
put(`waybi/circlePlaces/${friends}`, Object.assign(inCircle(friends), {
  'seed-left-cafe': {
    name: 'Corner cafe', kind: 'pin', lat: 40.6884, lng: -73.9561, radiusM: 100, address: '230 Lewis Ave, Brooklyn, NY',
    createdAt: leftAt, updatedAt: leftAt, createdBy: 'seed-gone', addedByName: 'Ash', updatedBy: 'seed-gone',
  },
}));
// The test person doesn't let Family hear when they're at Kai's swim club.
put(`waybi/placeQuiet/${me}`, { [fam]: { 'seed-kai-pool': true } });
