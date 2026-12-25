// Takes the test person out of every circle, for a flow that needs someone new (first-circle.yaml), run before it signs
// in: every screens run after the first starts with the made-up circles already in the database (screens_db_reset in
// scripts/ciFlows.sh), and puts them back before the next flow. On the very first run there is no such person yet.
// Maestro's JavaScript: `http` is Maestro's own. Writes as the emulator's owner.
const PROJECT = 'moondreams-dev-apps';
const DB = 'http://127.0.0.1:9000';
const NS = `${PROJECT}-default-rtdb`;
const AUTH = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

const found = http.post(AUTH, { headers: owner, body: JSON.stringify({ email: ['test.person@example.com'] }) });
const users = JSON.parse(found.body).users || [];
if (users.length > 0) {
  const me = users[0].localId;
  const paths = [
    `waybi/userCircles/${me}`,
    `waybi/circles/seed-circle-family/members/${me}`,
    `waybi/circles/seed-circle-friends/members/${me}`,
  ];
  for (const path of paths) {
    const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'DELETE', headers: owner });
    if (res.status >= 300) throw new Error(`no-circles ${path}: ${res.status} ${res.body}`);
  }
}
