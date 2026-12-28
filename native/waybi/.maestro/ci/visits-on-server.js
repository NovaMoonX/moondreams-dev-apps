/* global http, output */
// visits-offline.yaml: how many test arrivals are in waybi/visits/{uid} on the database emulator, read as its owner.
const PROJECT = 'moondreams-dev-apps';
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const lookup = http.post(
  `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`,
  { headers: owner, body: JSON.stringify({ email: ['test.person@example.com'] }) },
);
const uid = JSON.parse(lookup.body).users[0].localId;
const res = http.get(`http://127.0.0.1:9000/waybi/visits/${uid}.json?ns=${PROJECT}-default-rtdb`, { headers: owner });
const visits = JSON.parse(res.body) || {};
output.visitsOnServer = Object.keys(visits).filter((id) => id.endsWith('-a-ci-test-place-1')).length;
