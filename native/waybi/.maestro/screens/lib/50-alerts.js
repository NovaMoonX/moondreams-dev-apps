/* global http */
// Seeds the alerts screens (screens/alerts.yaml) on top of seed.js: three circle places, the test person's own
// "People can hear when I'm here" switch turned off for one, and the test person's alert about Kai at Home. Shaped as
// the database rules and src/places/placeModel.ts expect: each place has its maker's copy at waybi/userPlaces and the
// circle's copy at waybi/circlePlaces with the same id. Each node is its own PUT, so other screens' seeds aren't touched.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const AUTH = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

const found = http.post(AUTH, { headers: owner, body: JSON.stringify({ email: ['test.person@example.com'] }) });
const me = JSON.parse(found.body).users[0].localId;

const now = Date.now();
const day = 24 * 60 * 60 * 1000;
const put = (path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, {
    method: 'PUT',
    headers: owner,
    body: JSON.stringify(value),
  });
  if (res.status >= 300) throw new Error(`seed ${path}: ${res.status} ${res.body}`);
};

const fam = 'seed-circle-family';
const friends = 'seed-circle-friends';
const kai = 'seed-kai';
const sam = 'seed-sam';

// One place in both copies, made `ago` days back by `maker` (named `makerName`) in circle `cid`.
const place = (pid, cid, maker, makerName, fields, ago) => {
  const made = now - ago * day;
  put(`waybi/userPlaces/${maker}/${pid}`, { ...fields, createdAt: made, updatedAt: made, circles: { [cid]: true } });
  put(`waybi/circlePlaces/${cid}/${pid}`, {
    ...fields,
    createdBy: maker,
    addedByName: makerName,
    createdAt: made,
    updatedAt: made,
    updatedBy: maker,
  });
};
// Kai's Home sits clear of live-dot's walk (Elm Street, 40.6782 to 40.6790), which it covered: at 70 m from its
// middle, Kai's Live spot read "At Home" instead of "On the move" (#2019's screens-4 run, Dec 28).
place('seedplace-home', fam, kai, 'Kai', { name: 'Home', kind: 'home', lat: 40.672, lng: -73.95, radiusM: 150 }, 20);
place(
  'seedplace-school',
  fam,
  me,
  'Test Person',
  { name: 'School', kind: 'school', lat: 40.6851, lng: -73.9389, radiusM: 300 },
  12,
);
place(
  'seedplace-park',
  friends,
  sam,
  'Sam',
  { name: 'Park', kind: 'pin', lat: 40.6602, lng: -73.969, radiusM: 500 },
  5,
);

// The test person keeps Park to themselves in Friends, and hears when Kai gets Home.
put(`waybi/placeQuiet/${me}`, { [friends]: { 'seedplace-park': true } });
put(`waybi/alertsFor/${me}/${kai}`, { 'seedplace-home': { arrive: true, leave: false, updatedAt: now } });

// Everyone here has said yes to their circles being notified (owner, Dec 28), so no other flow meets the question on
// the map. `arrivalsOn` as the server writes it: Friends is on Arrive & leave for the test person and Kai.
put(`waybi/settings/${me}/arrivals`, true);
put(`waybi/arrivalsOn/${fam}`, { [me]: true, [kai]: true, 'seed-mom': true });
put(`waybi/arrivalsOn/${friends}`, { [me]: true, [kai]: true, [sam]: true });
