// Day history sharing (day-sharing.yaml, plan.md): Kai has asked to see the test person's day, as the server writes an
// ask (`waybi/historyAsks/{owner}/{asker}`), and the test person hasn't said yes to sharing their day yet. Kai's own
// day doesn't reach the test person either, so their day screen offers Ask Kai. Made-up data only.
/* global http, output */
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
req('DELETE', 'waybi/historyShared/seed-kai/' + output.me);

// Mom shares her day, and the test person's own copy of it (as the server's historyShare.ts writes it) shows yesterday
// with her routes, a break and a time she was Hidden. Sam shares too, but the test person sees Sam at Arrive & leave in
// Family, so Sam's copy has only Family's places and "Away from" the rest. Fixed hours of yesterday, so any run time
// has the whole day.
const HOUR = 60 * 60 * 1000;
// The test person picks days in New York time and the copies are kept by the day they were lived (here in UTC), so the
// same day goes under the two keys "Yesterday" can mean there, whatever the hour.
const KEYS = [1, 2].map((back) => new Date(Date.now() - back * 24 * HOUR).toISOString().slice(0, 10));
const midnightOf = (key) => Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));
const HOME = { lat: 40.6829, lon: -73.9406 };
const SCHOOL = { lat: 40.6902, lon: -73.9561 };
const line = (a, b, from, to) =>
  [0, 1, 2, 3, 4, 5, 6].map((k) => ({
    lat: a.lat + ((b.lat - a.lat) * k) / 6 + (k === 3 ? 0.002 : 0),
    lon: a.lon + ((b.lon - a.lon) * k) / 6,
    atMs: from + Math.round(((to - from) * k) / 6),
  }));
for (const key of KEYS) {
const at = (h) => midnightOf(key) + Math.round(h * HOUR);
req('PUT', 'waybi/historyShared/seed-mom/' + output.me + '/days/' + key, {
  zone: 'UTC',
  computedAt: at(24) - 1,
  entries: [
    { kind: 'stop', lat: HOME.lat, lon: HOME.lon, fromMs: at(0), toMs: at(8) },
    { kind: 'trip', fromMs: at(8), toMs: at(8.4), distanceM: 2400, ongoing: false, route: line(HOME, SCHOOL, at(8), at(8.4)) },
    { kind: 'stop', lat: SCHOOL.lat, lon: SCHOOL.lon, fromMs: at(8.4), toMs: at(15) },
    { kind: 'break', fromMs: at(15), toMs: at(16.5) },
    { kind: 'hidden', fromMs: at(16.5), toMs: at(18) },
    { kind: 'trip', fromMs: at(18), toMs: at(18.4), distanceM: 2400, ongoing: false, route: line(SCHOOL, HOME, at(18), at(18.4)) },
    { kind: 'stop', lat: HOME.lat, lon: HOME.lon, fromMs: at(18.4), toMs: at(24) - 1 },
  ],
});
req('PUT', 'waybi/historyShared/seed-sam/' + output.me + '/days/' + key, {
  zone: 'UTC',
  computedAt: at(24) - 1,
  entries: [
    { kind: 'atPlace', place: 'Home', fromMs: at(0), toMs: at(7.9) },
    { kind: 'away', circle: 'Family', fromMs: at(7.9), toMs: at(8.3) },
    { kind: 'atPlace', place: 'School', fromMs: at(8.3), toMs: at(15) },
    { kind: 'break', fromMs: at(15), toMs: at(16.4) },
    { kind: 'away', circle: 'Family', fromMs: at(16.4), toMs: at(17.6) },
    { kind: 'atPlace', place: 'Home', fromMs: at(17.6), toMs: at(24) - 1 },
  ],
});
}
