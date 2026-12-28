// Look now (#1784): Kai's open ask to look at the test person, as askWaybiLook writes it (only the server writes a
// Look, so this writes as the emulator's owner). Nothing on the map shows an open ask, so every other flow's pictures
// stay as they were. LOOKING ('1') also writes a running Look from Mom, which puts the "Mom is looking at where you are"
// sign on the map and the Sharing tab: look-now.yaml runs this again with it, just before those pictures, since a Look
// lasts 5 min. Reads output.me, output.now and output.ids from 10-people-circles-spots.js.
/* global LOOKING */
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const put = (path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(value) });
  if (res.status >= 300) throw new Error(`seed ${path}: ${res.status} ${res.body}`);
};

const me = output.me;
const { kai, mom, sam } = output.ids;
const now = Date.now();
const look = (viewer, record) => {
  put(`waybi/looks/${me}/${viewer}`, record);
  put(`waybi/lookOut/${viewer}/${me}`, record);
};

// The test person lets Sam look anytime, so the Sharing tab's list shows an Always allow beside the Never set below.
put(`waybi/lookSettings/${me}/${sam}`, 'always');
// Kai sees the test person On the map in Family and asked a moment ago; the ask can be answered for 5 min.
look(kai, { askedAt: now - 20 * 1000, state: 'ask' });
// Mom asked, the test person said yes, and Mom's Look has 4 min left.
if (typeof LOOKING !== 'undefined' && LOOKING === '1')
  look(mom, { askedAt: now - 70 * 1000, state: 'allowed', answeredAt: now - 60 * 1000, untilMs: now + 4 * 60 * 1000 });
