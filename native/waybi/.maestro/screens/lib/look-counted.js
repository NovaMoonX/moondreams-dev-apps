// Whether the server has counted the test person's look at Kai (who-looked.yaml). With WANT 'none' it fails if a look
// was counted already; otherwise it waits up to 30 s for one. Needs output.me from 10-people-circles-spots.js.
/* global WANT */
const url = `http://127.0.0.1:9000/waybi/whoLooked/seed-kai/${output.me}/count.json?ns=moondreams-dev-apps-default-rtdb`;
const read = () => JSON.parse(http.get(url, { headers: { Authorization: 'Bearer owner' } }).body);
let count = read();
if (WANT === 'none') {
  if (count !== null) throw new Error(`a look at Kai was counted (${count}) before the test person was told`);
} else {
  const until = Date.now() + 30000;
  while (count === null && Date.now() < until) {
    const pause = Date.now() + 1000;
    while (Date.now() < pause) {
      // waiting
    }
    count = read();
  }
  if (!(count >= 1)) throw new Error('the look at Kai was never counted');
}
