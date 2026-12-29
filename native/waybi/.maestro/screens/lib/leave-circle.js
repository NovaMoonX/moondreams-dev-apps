// Takes people out of Family while the test person's map is open, for leave-circle-places.yaml only (not in seed.yaml).
// STEP: kai-leaves (Kai is taken out), me-leaves (the test person is taken out: Family's reads are refused first, then
// Family leaves their list, the order that once showed a false "Couldn't load this circle's places"), rejoin (puts
// them back in Family), removed (someone else takes them out: only their member record goes, and the server's sync
// drops Family from their list, as in the app).
/* global STEP */
// Maestro's JavaScript: `http`, `output` and the env variables are Maestro's own. Writes as the emulator's owner, and
// needs output.me and output.now from 10-people-circles-spots.js.
const PROJECT = 'moondreams-dev-apps';
const DB = 'http://127.0.0.1:9000';
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const fam = 'seed-circle-family';
const send = (method, path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, {
    method,
    headers: owner,
    ...(value === undefined ? {} : { body: JSON.stringify(value) }),
  });
  if (res.status >= 300) throw new Error(`leave-circle ${STEP} ${path}: ${res.status} ${res.body}`);
};
const me = output.me;
if (STEP === 'kai-leaves') {
  send('DELETE', `waybi/circles/${fam}/members/seed-kai`);
  send('DELETE', `waybi/userCircles/seed-kai/${fam}`);
} else if (STEP === 'removed') {
  send('DELETE', `waybi/circles/${fam}/members/${me}`);
} else if (STEP === 'rejoin') {
  send('PUT', `waybi/circles/${fam}/members/${me}`, {
    joinedAt: output.now - 30 * 24 * 3600 * 1000,
    level: 'live',
    name: 'Test Person',
  });
  send('PUT', `waybi/userCircles/${me}/${fam}`, true);
} else if (STEP === 'me-leaves') {
  send('DELETE', `waybi/circles/${fam}/members/${me}`);
  send('DELETE', `waybi/userCircles/${me}/${fam}`);
} else {
  throw new Error(`leave-circle: unknown STEP ${STEP}`);
}
