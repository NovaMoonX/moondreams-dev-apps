// Beside the flow, not in lib/: a change in lib/ runs every screens flow.
// For map-zooms only: Kai stands in Queens, beside New York and not on its name, so the city picture shows what the
// map does with names (the coordinator, Dec 28). A pin taking a name's space is fine in real use, but these pictures
// are about names. Numbers in scripts/checks/waybiMapZoomViews.ts. Written as Kai's phone would, both records fresh.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const at = Date.now();
const spot = { lat: 40.66, lon: -73.86, accuracyM: 8, atMs: at, updatedAt: at };
for (const path of ['waybi/live/seed-kai', 'waybi/stream/seed-kai']) {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(spot) });
  if (res.status >= 300) throw new Error(`map-zooms Kai ${path}: ${res.status} ${res.body}`);
}
