// Takes Kai's spot off the map (MODE=off) or puts it back (MODE=on), as the emulator's owner, for the map's pin check:
// on Android MapLibre draws a person's pin into the map itself, so no element says whether it is there, and the check
// compares the map with and without it (ciFlows.sh, "pin check").
const DB = 'http://127.0.0.1:9000';
const NS = 'moondreams-dev-apps-default-rtdb';
const kai = 'seed-kai';
const now = Date.now();
const spot = (ageMs, accuracyM) => ({ lat: 40.6782, lon: -73.9442, accuracyM, atMs: now - ageMs, updatedAt: now - ageMs });
const headers = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
for (const [path, value] of [
  [`waybi/live/${kai}`, spot(5000, 12)],
  [`waybi/stream/${kai}`, spot(2000, 8)],
]) {
  const body = MODE === 'off' ? 'null' : JSON.stringify(value);
  const res = http.put(`${DB}/${path}.json?ns=${NS}`, { headers, body });
  if (res.status !== 200) throw new Error(`Couldn't ${MODE === 'off' ? 'remove' : 'restore'} ${path}: ${res.status}`);
}
