// People at one spot for the pill pictures (pill-pictures.yaml, one-off): COUNT people at Kai's spot, the test person
// among them, and one with a very long name. Made-up people only.
/* global COUNT */
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const now = Date.now();
const put = (path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`crowd ${path}: ${res.status} ${res.body}`);
};
const fam = 'seed-circle-family';
const me = output.me;
const at = (ageMs) => ({ lat: 40.6782, lon: -73.9442, accuracyM: 10, atMs: now - ageMs, updatedAt: now - ageMs });
put(`waybi/live/${me}`, at(30 * 1000));
const extra = [
  ['seed-chris', 'Christopher Montgomery-Alexander'],
  ['seed-ana', 'Ana'],
  ['seed-leo', 'Leo'],
  ['seed-bea', 'Bea'],
].slice(0, Math.max(0, Number(COUNT) - 2));
for (const [uid, name] of extra) {
  put(`waybi/circles/${fam}/members/${uid}`, { joinedAt: now - 24 * 3600 * 1000, level: 'live', name });
  put(`waybi/userCircles/${uid}`, { [fam]: true });
  put(`waybi/access/${uid}/${me}`, { spot: { via: fam, from: 0 }, places: { via: fam, from: 0 } });
  put(`waybi/live/${uid}`, at(3 * 60 * 1000));
}
