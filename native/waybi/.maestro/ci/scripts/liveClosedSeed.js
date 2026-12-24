// Live with Waybi closed (live-closed.yaml): puts the test person on Live in the made-up Family circle, as picking
// Live on the Sharing tab would, and writes the copy of their own level that the server keeps for their phone
// (waybi/liveWanted, functions/src/apps/waybi/liveWanted.ts). The tracking service reads that copy about once an hour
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
put(`waybi/liveWanted/${me}/${fam}`, { level: 'stream' });
