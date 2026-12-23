// The shared made-up data for the screens flows (.maestro/screens, README there): two circles, Kai, Mom and Sam,
// their spots, grants and a one-to-one share. From the Live lane (waybi-screens-qa). It writes as the emulator's
// owner, so it can set what the functions would (grants, days, check-ins) without the Functions emulator. The test
// person is whoever start.yaml signed in. Maestro's JavaScript: `http` and `output` are Maestro's own; later seed files
// read output.me, output.now and the ids below. Writes are whole-node PUTs, so running it twice is fine.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const AUTH = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

const found = http.post(AUTH, { headers: owner, body: JSON.stringify({ email: ['test.person@example.com'] }) });
const me = JSON.parse(found.body).users[0].localId;
output.me = me;

const now = Date.now();
const min = 60 * 1000;
const hour = 60 * min;
const put = (path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`seed ${path}: ${res.status} ${res.body}`);
};

// Two circles and three people, Kai in both (Live in Family, Arrive & leave in Friends), Mom on a break from Family
// and Sam only in Friends. The test person is On the map in Family and Arrive & leave in Friends.
const fam = 'seed-circle-family';
const friends = 'seed-circle-friends';
const kai = 'seed-kai';
const mom = 'seed-mom';
const sam = 'seed-sam';
const member = (name, level, extra) => Object.assign({ joinedAt: now - 30 * 24 * hour, level, name }, extra || {});
put(`waybi/circles/${fam}`, {
  meta: { name: 'Family', createdBy: me, createdAt: now - 30 * 24 * hour },
  members: {
    [me]: member('Test Person', 'live'),
    [kai]: member('Kai', 'stream'),
    [mom]: member('Mom', 'live', { breakUntil: now + 2 * hour }),
  },
});
put(`waybi/circles/${friends}`, {
  meta: { name: 'Friends', createdBy: sam, createdAt: now - 20 * 24 * hour },
  members: { [me]: member('Test Person', 'places'), [kai]: member('Kai', 'places'), [sam]: member('Sam', 'live') },
});
for (const uid of [me, kai, mom, sam]) {
  const mine = { [fam]: [me, kai, mom].includes(uid), [friends]: [me, kai, sam].includes(uid) };
  put(`waybi/userCircles/${uid}`, Object.fromEntries(Object.entries(mine).filter(([, v]) => v).map(([k]) => [k, true])));
}

// What each person may see of the others, as the sharing function writes it.
const grant = (via, from) => ({ via, from: from || 0 });
put(`waybi/access/${kai}/${me}`, { stream: grant(fam), spot: grant(fam), places: grant(fam) });
put(`waybi/access/${mom}/${me}`, { spot: grant(fam, now + 2 * hour), places: grant(fam, now + 2 * hour) });
put(`waybi/access/${sam}/${me}`, { spot: grant(friends), places: grant(friends) });
put(`waybi/access/${me}/${kai}`, { spot: grant(fam), places: grant(fam) });
put(`waybi/access/${me}/${mom}`, { spot: grant(fam), places: grant(fam) });
put(`waybi/access/${me}/${sam}`, { places: grant(friends) });

// Spots near Elm Street in Brooklyn, Kai's fresh, Sam's from 2 minutes ago.
const spot = (lat, lon, ageMs, accuracyM) => ({ lat, lon, accuracyM, atMs: now - ageMs, updatedAt: now - ageMs });
put(`waybi/live/${kai}`, spot(40.6782, -73.9442, 5 * 1000, 12));
put(`waybi/stream/${kai}`, spot(40.6782, -73.9442, 2 * 1000, 8));
put(`waybi/live/${sam}`, spot(40.6892, -73.9302, 2 * min, 30));
put(`waybi/live/${me}`, spot(40.6829, -73.9406, 1 * min, 15));

// The test person shares with Sam one-to-one for the rest of the afternoon, with a note.
put(`waybi/direct/${me}/${sam}`, { until: now + 3 * hour, createdAt: now - 20 * min, note: 'Walking over to yours' });
put(`waybi/directTo/${sam}/${me}`, { until: now + 3 * hour });

// For the seed files after this one (20-places.js and so on).
output.now = now;
output.ids = { fam, friends, kai, mom, sam };
