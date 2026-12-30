// Beside the flow, not in lib/: a change in lib/ runs every screens flow.
// For power-saving only: Kai's phone last sent a spot AGE_MIN minutes ago and said power saving was on. Run after
// lib/last-seen.js, which moves Kai to On the map. Made-up spot near Elm Street.
/* global AGE_MIN */
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const at = Date.now() - Number(AGE_MIN) * 60 * 1000;
const spot = { lat: 40.6782, lon: -73.9442, accuracyM: 20, atMs: at, updatedAt: at, saverAtMs: at };
const res = http.request(`${DB}/waybi/live/seed-kai.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(spot) });
if (res.status >= 300) throw new Error(`power-saving Kai: ${res.status} ${res.body}`);
