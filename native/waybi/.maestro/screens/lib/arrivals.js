/* global http, output, ANSWER, WANT, KAI */
// The test person's answer to being asked about arrivals (screens/arrivals.yaml). ANSWER=none takes it away, so the
// question shows on the map; WANT=true or WANT=false waits up to 30 s for the app's own answer to reach the database;
// KAI=off takes away Kai's arrivals in Family, as the server does for a no and no answer alike. Needs output.me from
// 10-people-circles-spots.js.
const NS = 'moondreams-dev-apps-default-rtdb';
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const at = (path) => `http://127.0.0.1:9000/waybi/${path}.json?ns=${NS}`;
const answer = at(`settings/${output.me}/arrivals`);
const remove = (url) => {
  const res = http.request(url, { method: 'DELETE', headers: owner });
  if (res.status >= 300) throw new Error(`arrivals: ${res.status} ${res.body}`);
};
if (typeof ANSWER !== 'undefined' && ANSWER === 'none') remove(answer);
if (typeof KAI !== 'undefined' && KAI === 'off') remove(at('arrivalsOn/seed-circle-family/seed-kai'));
if (typeof WANT !== 'undefined') {
  const until = Date.now() + 30000;
  let saved = null;
  while (Date.now() < until) {
    saved = JSON.parse(http.get(answer, { headers: owner }).body);
    if (String(saved) === WANT) break;
    const pause = Date.now() + 1000;
    while (Date.now() < pause) {
      // waiting
    }
  }
  if (String(saved) !== WANT) throw new Error(`the saved answer is ${saved}, not ${WANT}`);
}
