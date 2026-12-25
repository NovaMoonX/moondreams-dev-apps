// Live with Waybi closed (live-closed.yaml): puts the test person on Live in the made-up Family circle, as picking
// Live on the Sharing tab would. The server function copies their level to waybi/liveWanted for their phone
// (functions/src/apps/waybi/liveWanted.ts); the check waits for that copy and fails if it's wrong. The tracking service reads that copy about once an hour
// to renew Live with Waybi closed (#1805). Runs after the screens seed (../screens/lib/10-people-circles-spots.js),
// which sets output.me and output.ids.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const me = output.me;
const fam = output.ids.fam;
const put = (path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`live-closed seed ${path}: ${res.status} ${res.body}`);
};
put(`waybi/circles/${fam}/members/${me}/level`, 'stream');
