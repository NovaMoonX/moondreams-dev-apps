// The bell on Kai's page (person.yaml, Dec 29): Kai is On the map in Family and at School now (50-alerts.js's place), and
// the test person hears when Kai leaves there, so the bell is solid and opens on School. Made-up spot.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const req = (method, path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method, headers: owner, body: value === undefined ? undefined : JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`at-school ${path}: ${res.status} ${res.body}`);
};
const at = Date.now() - 60 * 1000;
req('PUT', 'waybi/circles/seed-circle-family/members/seed-kai/level', 'live');
req('DELETE', 'waybi/stream/seed-kai');
req('PUT', 'waybi/access/seed-kai/' + output.me, { spot: { via: 'seed-circle-family', from: 0 }, places: { via: 'seed-circle-family', from: 0 } });
req('PUT', 'waybi/live/seed-kai', { lat: 40.6851, lon: -73.9389, accuracyM: 10, atMs: at, updatedAt: at });
req('PUT', 'waybi/alertsFor/' + output.me + '/seed-kai/seedplace-school', { arrive: false, leave: true, updatedAt: at });
