// Takes the test person out of Friends and leaves an invite code to it from Sam, for join-pick.yaml: the join screen
// with the code found and what Friends will see, then "You're in". Needs output.me from 10-people-circles-spots.js.
// Maestro's JavaScript: `http` is Maestro's own. Writes as the emulator's owner.
const PROJECT = 'moondreams-dev-apps';
const DB = 'http://127.0.0.1:9000';
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const friends = 'seed-circle-friends';
const now = Date.now();

const writes = {
  [`waybi/circles/${friends}/members/${output.me}`]: null,
  [`waybi/userCircles/${output.me}/${friends}`]: null,
  'waybi/invites/JNFR22': {
    cid: friends,
    createdBy: 'seed-sam',
    inviterName: 'Sam',
    createdAt: now,
    expiresAt: now + 24 * 60 * 60 * 1000,
    usesLeft: 5,
  },
};
const res = http.request(`${DB}/.json?ns=${NS}`, { method: 'PATCH', headers: owner, body: JSON.stringify(writes) });
if (res.status >= 300) throw new Error(`join-invite: ${res.status} ${res.body}`);
