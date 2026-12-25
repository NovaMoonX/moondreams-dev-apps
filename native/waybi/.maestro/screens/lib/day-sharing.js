// Day history sharing (day-sharing.yaml, Dec 25): Kai has asked to see the test person's day, as the server writes an
// ask (`waybi/historyAsks/{owner}/{asker}`), and the test person hasn't said yes to sharing their day yet. Kai's own
// day doesn't reach the test person either, so their day screen offers Ask Kai. Made-up data only.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const req = (method, path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method, headers: owner, body: value === undefined ? undefined : JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`day-sharing ${path}: ${res.status} ${res.body}`);
};
req('DELETE', 'waybi/historyStart/' + output.me);
req('PUT', 'waybi/historyAsks/' + output.me + '/seed-kai', { askedAt: Date.now() - 5 * 60 * 1000 });
req('DELETE', 'waybi/historyAsks/seed-kai/' + output.me);
req('DELETE', 'waybi/access/seed-kai/' + output.me + '/history');
