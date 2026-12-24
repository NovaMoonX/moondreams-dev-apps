// Ask to check in, for the check-in answer screen (check-in.yaml): Kai asked the test person how they are a moment ago,
// as the server writes it (waybi/checkIns/{asked}/{asker}).
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const res = http.request(`${DB}/waybi/checkIns/${output.me}/${output.ids.kai}.json?ns=${NS}`, {
  method: 'PUT',
  headers: owner,
  body: JSON.stringify({ askedAt: Date.now() - 30 * 1000 }),
});
if (res.status >= 300) throw new Error(`seed check-in: ${res.status} ${res.body}`);
