// Changes the test person's level in Family and Family's name, for .maestro/screens/circle-badge.yaml only (not in seed.yaml).
/* global LEVEL, NAME */
// Maestro's JavaScript: `http`, `output` and the env variables are Maestro's own. Writes as the emulator's owner, and
// needs output.me from 10-people-circles-spots.js.
const PROJECT = 'moondreams-dev-apps';
const family = 'http://127.0.0.1:9000/waybi/circles/seed-circle-family';
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const put = (path, value) => {
  const res = http.request(`${family}/${path}.json?ns=${PROJECT}-default-rtdb`, {
    method: 'PUT',
    headers: owner,
    body: JSON.stringify(value),
  });
  if (res.status >= 300) throw new Error(`my-circle ${path}: ${res.status} ${res.body}`);
};
put(`members/${output.me}/level`, LEVEL);
put('meta/name', NAME);
