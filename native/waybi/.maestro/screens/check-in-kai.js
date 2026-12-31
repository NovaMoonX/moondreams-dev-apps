// Beside the flow, not in lib/: a change in lib/ runs every screens flow.
// For check-in.yaml only: Kai asked the test person how they are a moment ago, as the server writes it
// (waybi/checkIns/{asked}/{asker}), and nothing of the test person's own asks to Kai is left from an earlier run.
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const at = Date.now() - 30 * 1000;
const put = (path, body) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(body) });
  if (res.status >= 300) throw new Error(`check-in seed ${path}: ${res.status} ${res.body}`);
};
put(`waybi/checkIns/${output.me}/${output.ids.kai}`, { askedAt: at, asks: { [String(at)]: true } });
put(`waybi/checkIns/${output.ids.kai}/${output.me}`, null);
