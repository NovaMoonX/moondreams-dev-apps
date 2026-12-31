// People on the move (map-moving.yaml, #2098, #2099): Kai drives along Elm Street on Live, and Alexandria Montgomery
// (Mom's record under a long name) is either about 1.5 miles away, standing still, or in the same car (TOGETHER).
// A flow runs this again just before a picture, since Live shows only while a record is under 15 seconds old; STEP
// moves the car on. Made-up people and spots only.
/* global STEP, TOGETHER */
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const put = (path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`seed ${path}: ${res.status} ${res.body}`);
};
const { fam, kai, mom } = output.ids;
const step = typeof STEP === 'undefined' ? 0 : Number(STEP);
const isTogether = typeof TOGETHER !== 'undefined' && TOGETHER === 'yes';
const at = Date.now();
const car = { lat: 40.6782 + step * 0.0004, lon: -73.9442 + step * 0.0003, accuracyM: 8, atMs: at, updatedAt: at };
const driving = { headingDeg: 35, batteryPct: 64, moving: true };
const grant = { via: fam, from: 0 };
put(`waybi/circles/${fam}/members/${mom}`, { joinedAt: at - 86400000, level: 'stream', name: 'Alexandria Montgomery' });
put(`waybi/access/${mom}/${output.me}`, { stream: grant, spot: grant, places: grant });
put(`waybi/stream/${kai}`, Object.assign({ speedMps: 15.6 }, car, driving));
if (isTogether) put(`waybi/stream/${mom}`, Object.assign({ speedMps: 15.9 }, car, driving, { lat: car.lat + 0.00002 }));
else put(`waybi/live/${mom}`, { lat: 40.6962, lon: -73.9292, accuracyM: 12, atMs: at - 60000, updatedAt: at - 60000 });
