// Pins on top of each other (pin-piles.yaml): the test person's own spot moved onto Kai's, as two people at home
// would be, so the map shows one pile pin that zooming can't pull apart. Run by that flow only, not by seed.yaml, so
// the other flows keep their spots apart.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const now = Date.now();
const put = (path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`seed ${path}: ${res.status} ${res.body}`);
};
// Kai's spot from 10-people-circles-spots.js, to the last digit.
put(`waybi/live/${output.me}`, { lat: 40.6782, lon: -73.9442, accuracyM: 10, atMs: now - 30 * 1000, updatedAt: now - 30 * 1000 });
