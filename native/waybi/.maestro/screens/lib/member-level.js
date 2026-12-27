// Waits up to 30 s for the test person's level in a circle to reach WANT on the emulator's database (not-sent.yaml,
/* global CID, WANT */
// #1832), and fails if it never does: the change made offline was lost. Needs output.me from 10-people-circles-spots.js.
const PROJECT = 'moondreams-dev-apps';
const url = `http://127.0.0.1:9000/waybi/circles/${CID}/members/${output.me}/level.json?ns=${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner' };
const until = Date.now() + 30000;
let level = null;
while (Date.now() < until) {
  level = JSON.parse(http.get(url, { headers: owner }).body);
  if (level === WANT) break;
  const pause = Date.now() + 1000;
  while (Date.now() < pause) {
    // waiting
  }
}
if (level !== WANT) throw new Error(`the level in ${CID} is ${level}, not ${WANT}: the change made offline never arrived`);
output.memberLevel = level;
