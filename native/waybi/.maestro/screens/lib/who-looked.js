// Who looked at the test person today (who-looked.yaml), as the server's noteWaybiLooks writes it: Kai once and Mom
// three times today, and Sam yesterday, who must not show. With NOBODY 'yes' it takes them all away. The day is this
// computer's, which the emulator's phone shares. Needs output.me from 10-people-circles-spots.js.
/* global NOBODY */
const NS = 'moondreams-dev-apps-default-rtdb';
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

const two = (n) => String(n).padStart(2, '0');
const dayOf = (at) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
const now = Date.now();
const today = dayOf(new Date(now));
const yesterday = dayOf(new Date(now - 24 * 60 * 60 * 1000));

const nobody = typeof NOBODY !== 'undefined' && NOBODY === 'yes';
const res = http.request(`http://127.0.0.1:9000/waybi/whoLooked/${output.me}.json?ns=${NS}`, {
  method: 'PUT',
  headers: owner,
  body: JSON.stringify(
    nobody
      ? null
      : {
          'seed-kai': { day: today, count: 1, countedAt: now },
          'seed-mom': { day: today, count: 3, countedAt: now },
          'seed-sam': { day: yesterday, count: 9, countedAt: now - 24 * 60 * 60 * 1000 },
        },
  ),
});
if (res.status >= 300) throw new Error(`seed who looked: ${res.status} ${res.body}`);
