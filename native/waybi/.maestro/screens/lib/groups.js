// People at one spot (map-groups.yaml, #2102): everyone at the seeded Home, each a Family member the test person can
// see. COUNT is how many besides them, up to 25. Made-up people and spots only.
/* global COUNT */
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const put = (path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`seed ${path}: ${res.status} ${res.body}`);
};
const { fam, kai, mom } = output.ids;
const at = Date.now();
const names = ['Kai', 'Mom', 'Ana', 'Leo', 'Mia', 'Theo', 'Zoe', 'Ben', 'Ivy', 'Max', 'Eva', 'Noah', 'Lia', 'Owen', 'Nia', 'Finn', 'Rae', 'Hugo', 'Una', 'Eli', 'Wren', 'Pax', 'Gia', 'Dov', 'Yara'];
const grant = { via: fam, from: 0 };
names.slice(0, Number(COUNT)).forEach((name, i) => {
  const uid = [kai, mom][i] || `seed-group-${i}`;
  put(`waybi/circles/${fam}/members/${uid}`, { joinedAt: at - 86400000, level: 'live', name });
  put(`waybi/access/${uid}/${output.me}`, { spot: grant, places: grant });
  put(`waybi/stream/${uid}`, null);
  put(`waybi/live/${uid}`, { lat: 40.6829 + (i % 3) * 0.00001, lon: -73.9406, accuracyM: 10, atMs: at - 60000, updatedAt: at - 60000 });
});
put(`waybi/live/${output.me}`, { lat: 40.6829, lon: -73.9406, accuracyM: 10, atMs: at - 60000, updatedAt: at - 60000 });
