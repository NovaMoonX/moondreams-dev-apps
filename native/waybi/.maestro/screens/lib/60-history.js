/* global http, output */
// Seeds the test person's own days for the History screen flow (screens/history.yaml), as the server's history
// function writes them (functions/src/apps/waybi/historyDays.ts): `waybi/history/{me}/days/{YYYY-MM-DD}` =
// { zone, entries, computedAt, throughKey }, in New York time, with the places that name the stops. Runs after
// seed.yaml, as the emulator's owner. Maestro's JavaScript: `http` and `output` are Maestro's own, and it may have no
// Intl, so New York's clock is worked out by hand (US daylight time: second Sunday of March to first Sunday of
// November).
const PROJECT = 'moondreams-dev-apps';
const DB = `http://127.0.0.1:9000`;
const NS = `${PROJECT}-default-rtdb`;
const AUTH = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

const found = http.post(AUTH, { headers: owner, body: JSON.stringify({ email: ['test.person@example.com'] }) });
const me = JSON.parse(found.body).users[0].localId;

const put = (path, value) => {
  const res = http.request(`${DB}/${path}.json?ns=${NS}`, {
    method: 'PUT',
    headers: owner,
    body: JSON.stringify(value),
  });
  if (res.status >= 300) throw new Error(`seed ${path}: ${res.status} ${res.body}`);
};

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const ZONE = 'America/New_York';
const now = Date.now();

// The nth Sunday of a month, as a UTC date.
const nthSunday = (year, month, n) => {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  return 1 + ((7 - first) % 7) + 7 * (n - 1);
};
// New York's offset from UTC at `ms`, in hours.
const nyOffset = (ms) => {
  const year = new Date(ms).getUTCFullYear();
  const start = Date.UTC(year, 2, nthSunday(year, 2, 2), 7);
  const end = Date.UTC(year, 10, nthSunday(year, 10, 1), 6);
  return ms >= start && ms < end ? -4 : -5;
};
const nyLocal = (ms) => new Date(ms + nyOffset(ms) * HOUR);
const keyOf = (ms) => nyLocal(ms).toISOString().slice(0, 10);
const midnightOf = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d) + 5 * HOUR;
  return Date.UTC(y, m - 1, d) - nyOffset(guess) * HOUR;
};

const today = keyOf(now);
const yesterday = keyOf(midnightOf(today) - HOUR);

// Near Elm Street in Brooklyn, where seed.js puts everyone: Home is the test person's own spot there.
const HOME = { lat: 40.6829, lon: -73.9406 };
const SCHOOL = { lat: 40.6902, lon: -73.9561 };
const LIBRARY = { lat: 40.6782, lon: -73.9442 };
const WORK = { lat: 40.7033, lon: -73.9881 };

// A day as minutes after local midnight; `null` for an end is "here now" (stored with no toMs, as the database keeps no
// nulls). A scale below 1 squeezes the day (times and distances together, so a walk still reads as a walk); times are
// kept to the millisecond, so a squeezed day never rounds past now.
const build = (key, plan, scale) => {
  const start = midnightOf(key);
  const at = (m) => start + Math.round(m * scale * MIN);
  return plan.map((e, i) => {
    const fromMs = at(e.from);
    if (e.kind === 'trip')
      return {
        kind: 'trip',
        fromMs,
        toMs: at(e.to),
        distanceM: Math.round(e.m * scale),
        ongoing: false,
        route: routeBetween(plan[i - 1].place, plan[i + 1].place, fromMs, at(e.to), e.via),
      };
    if (e.kind === 'unknown') return { kind: 'unknown', fromMs, toMs: at(e.to) };
    const stop = { kind: 'stop', lat: e.place.lat, lon: e.place.lon, fromMs };
    if (e.to !== null) stop.toMs = at(e.to);
    return stop;
  });
};
const hm = (h, m) => h * 60 + m;

// A made-up route the way the server keeps one (dayHistory.ts routeOf): along the street grid, first north or south
// and then east or west unless `via` says east first, with a point every few blocks and the time at each.
const routeBetween = (a, b, fromMs, toMs, via) => {
  const corner = via === 'east' ? { lat: a.lat, lon: b.lon } : { lat: b.lat, lon: a.lon };
  const legs = [a, corner, b];
  const pts = [];
  for (let leg = 0; leg < 2; leg += 1)
    for (let k = 0; k < 4; k += 1) {
      const f = k / 4;
      const [p, q] = [legs[leg], legs[leg + 1]];
      pts.push({ lat: p.lat + (q.lat - p.lat) * f, lon: p.lon + (q.lon - p.lon) * f });
    }
  pts.push(b);
  return pts.map((pt, k) => ({
    lat: Math.round(pt.lat * 1e5) / 1e5,
    lon: Math.round(pt.lon * 1e5) / 1e5,
    atMs: Math.round(fromMs + ((toMs - fromMs) * k) / (pts.length - 1)),
  }));
};

// Today's morning: Home, a drive, a short School drop-off, a walk, Elm Street Library, time with tracking off, Home.
const morning = [
  { kind: 'stop', place: HOME, from: 0, to: hm(7, 52) },
  { kind: 'trip', from: hm(7, 52), to: hm(8, 1), m: 2400 },
  { kind: 'stop', place: SCHOOL, from: hm(8, 1), to: hm(8, 9) },
  { kind: 'trip', from: hm(8, 9), to: hm(8, 31), m: 1700 },
  { kind: 'stop', place: LIBRARY, from: hm(8, 31), to: hm(9, 40) },
  { kind: 'unknown', from: hm(9, 40), to: hm(11, 5) },
  { kind: 'stop', place: HOME, from: hm(11, 5), to: null },
];
// Before noon in New York (a run at night) the morning hasn't happened yet: it is squeezed into the time since
// midnight, ending 3 minutes before now (before the day's last point, 2 minutes ago), so the screenshot still shows
// every kind of row and nothing starts in the future, even just after midnight, when the morning shrinks towards it.
const sinceMidnight = now - midnightOf(today);
const scale = sinceMidnight >= hm(12, 0) * MIN ? 1 : Math.max(0, sinceMidnight - 3 * MIN) / (hm(11, 5) * MIN);
put(`waybi/history/${me}/zone`, ZONE);
put(`waybi/history/${me}/days/${today}`, {
  zone: ZONE,
  entries: build(today, morning, scale),
  computedAt: now - 2 * MIN,
  throughKey: now - 2 * MIN,
});

// Yesterday: School and work, the library on the way back, and home for the evening.
const day = [
  { kind: 'stop', place: HOME, from: 0, to: hm(8, 5) },
  { kind: 'trip', from: hm(8, 5), to: hm(8, 14), m: 2300 },
  { kind: 'stop', place: SCHOOL, from: hm(8, 14), to: hm(8, 22) },
  { kind: 'trip', from: hm(8, 22), to: hm(8, 48), m: 4100 },
  { kind: 'stop', place: WORK, from: hm(8, 48), to: hm(17, 10) },
  { kind: 'trip', from: hm(17, 10), to: hm(17, 34), m: 4300, via: 'east' },
  { kind: 'stop', place: LIBRARY, from: hm(17, 34), to: hm(18, 20) },
  { kind: 'trip', from: hm(18, 20), to: hm(18, 31), m: 850 },
  { kind: 'stop', place: HOME, from: hm(18, 31), to: hm(24, 0) },
];
const yesterdayEnd = midnightOf(today);
put(`waybi/history/${me}/days/${yesterday}`, {
  zone: ZONE,
  entries: build(yesterday, day, 1),
  computedAt: yesterdayEnd + 5 * MIN,
  throughKey: yesterdayEnd + 5 * MIN,
});

// The places that name the stops, the test person's own (work is left unsaved, so it shows as a spot with no name).
const place = (name, kind, spot, radiusM) => ({
  name,
  kind,
  lat: spot.lat,
  lng: spot.lon,
  radiusM,
  createdAt: now - 20 * 24 * HOUR,
  updatedAt: now - 20 * 24 * HOUR,
});
put(`waybi/userPlaces/${me}/seed-history-home`, place('Home', 'home', HOME, 150));
put(`waybi/userPlaces/${me}/seed-history-school`, place('School', 'school', SCHOOL, 150));
put(`waybi/userPlaces/${me}/seed-history-library`, place('Elm Street Library', 'pin', LIBRARY, 100));
output.historyToday = today;
output.historyYesterday = yesterday;
