// Puts the test person on a "Till morning" break from Family, or ends it, for .maestro/screens/level.yaml only (not in seed.yaml).
/* global BREAK */
// Run with BREAK=take or BREAK=end; ending it leaves the database as lib/seed.yaml left it, for the flows after this one.
// Maestro's JavaScript: `http`, `output` and the env variables are Maestro's own. Writes as the emulator's owner.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const AUTH = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

const found = http.post(AUTH, { headers: owner, body: JSON.stringify({ email: ['test.person@example.com'] }) });
const me = JSON.parse(found.body).users[0].localId;
const path = `waybi/circles/seed-circle-family/members/${me}/breakUntil`;

// The next 7 AM, as the app's "Till morning" picks it (src/data/breakTimes.ts nextLocalMorning).
const now = new Date();
const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 7).getTime();
const morning =
  today > now.getTime() ? today : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 7).getTime();

const action = typeof BREAK === 'undefined' ? 'take' : BREAK;
const res =
  action === 'end'
    ? http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'DELETE', headers: owner })
    : http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(morning) });
if (res.status >= 300) throw new Error(`level-break ${action}: ${res.status} ${res.body}`);
output.breakUntil = action === 'end' ? null : morning;
