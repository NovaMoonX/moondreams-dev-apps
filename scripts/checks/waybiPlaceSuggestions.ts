import assert from 'node:assert/strict';

import { kindsAround } from '../../native/waybi/src/map/whereLine.ts';

import {
  AREA_CELL_M,
  areaCells,
  currentStay,
  dayOf,
  FIRST_STAY_MS,
  keepRecentStops,
  MAX_STAY_GAP_MS,
  metersBetween,
  NEW_PLACE_MS,
  newPlaceHere,
  REPEAT_VISIT_MS,
  REPEAT_WINDOW_MS,
  shouldSuggestPlace,
  SUGGEST_GAP_MS,
  spotKind,
  stopToKeep,
  type PastStop,
  type TimedSpot,
} from '../../native/waybi/src/places/suggestions.ts';
import {
  empty,
  ideasOffKey,
  quietSpans,
  readMemory,
  withPlaceIdeas,
} from '../../native/waybi/src/places/suggestionsMemory.ts';
import { readFileSync } from 'node:fs';
import { buildTrialStay } from '../../native/waybi/src/places/trialStay.ts';
import { FIRST_PAGE, stayPoints } from '../../native/waybi/src/places/stayPoints.ts';

// Waybi's two quiet place offers (owner, Dec 28): native/waybi/src/places/suggestions.ts. Sample spots are made up.

let passed = 0;
const check = (name: string, run: () => void) => {
  run();
  passed += 1;
  console.log(`ok - ${name}`);
};
const H = 60 * 60 * 1000;
const D = 24 * H;
const NOW = Date.UTC(2027, 0, 10, 18);
const here = { lat: 40.7, lng: -74.0 };
/** A stay of `hours` ending now, one spot every 10 minutes, wobbling a little as a phone indoors does. */
const stay = (hours: number, at = here, end = NOW): TimedSpot[] => {
  const n = Math.round(hours * 6);
  return Array.from({ length: n + 1 }, (_, i) => ({
    ...at,
    lat: at.lat + (i % 2) * 0.0002,
    at: end - ((n - i) * H) / 6,
  }));
};
const base = {
  now: NOW,
  places: [],
  declinedCells: new Set<string>(),
  lastAskedAt: null,
  kind: 'unknown' as const,
  quiet: [],
  past: [] as PastStop[],
  offsetMinutes: 0,
};
const long = FIRST_STAY_MS / H;
const pastVisit = (daysAgo: number, hours = 2, at = here): PastStop => ({
  ...at,
  day: dayOf(NOW - daysAgo * D, 0),
  stayedMs: hours * H,
  endedAt: NOW - daysAgo * D,
});

check('the times are the ones the owner chose', () => {
  assert.equal(FIRST_STAY_MS, 12 * H);
  assert.equal(REPEAT_VISIT_MS, 1 * H);
  assert.equal(REPEAT_WINDOW_MS, 7 * D);
});
check('one 12-hour stay at an unknown spot is asked about', () => {
  const answer = shouldSuggestPlace({ ...base, spots: stay(long + 0.5) });
  assert.equal(answer.ask && answer.why, 'long-stay');
});
check('an 11-hour stay with no other visits is not', () => {
  assert.deepEqual(shouldSuggestPlace({ ...base, spots: stay(long - 1) }), {
    ask: false,
    why: 'too-soon',
  });
});
check(
  'a third visit on a third day this week is asked about, and not on the second',
  () => {
    const spots = stay(1.5);
    const two = shouldSuggestPlace({ ...base, spots, past: [pastVisit(2)] });
    assert.deepEqual(two, { ask: false, why: 'too-soon' });
    const three = shouldSuggestPlace({
      ...base,
      spots,
      past: [pastVisit(2), pastVisit(4)],
    });
    assert.equal(three.ask && three.why, 'repeat-visits');
  },
);
check(
  'visits under an hour, on the same day, older than a week or elsewhere do not count',
  () => {
    const spots = stay(1.5);
    const sameDay = { ...pastVisit(0.2), day: dayOf(NOW, 0) };
    const elsewhere = { lat: 40.71, lng: -74.0 };
    for (const past of [
      [pastVisit(2, 0.5), pastVisit(4)],
      [sameDay, pastVisit(4)],
      [pastVisit(2), pastVisit(8)],
      [pastVisit(2), pastVisit(4, 2, elsewhere)],
    ])
      assert.equal(shouldSuggestPlace({ ...base, spots, past }).ask, false);
    assert.equal(
      shouldSuggestPlace({
        ...base,
        spots: stay(0.5),
        past: [pastVisit(2), pastVisit(4)],
      }).ask,
      false,
    );
  },
);
check(
  'a stay survives a restart or Waybi being closed, but not a gap long enough to have left',
  () => {
    const before = stay(6, here, NOW - 6 * H - 2 * H);
    const after = stay(6);
    assert.equal(
      shouldSuggestPlace({ ...base, spots: [...before, ...after] }).ask,
      true,
    );
    const gone = stay(6, here, NOW - 6 * H - MAX_STAY_GAP_MS - H);
    assert.equal(
      shouldSuggestPlace({ ...base, spots: [...gone, ...after] }).ask,
      false,
    );
  },
);
check('Hidden or a break is never part of a stay or kept', () => {
  const spots = stay(long + 1);
  const quiet = [{ from: NOW - 8 * H, to: NOW - 7 * H }];
  assert.equal(shouldSuggestPlace({ ...base, spots, quiet }).ask, false);
  const s = currentStay(spots, quiet);
  assert.ok(s && s.since >= NOW - 7 * H);
  assert.equal(
    shouldSuggestPlace({
      ...base,
      spots,
      quiet: [{ from: NOW - H, to: NOW + H }],
    }).ask,
    false,
  );
  const kept = stopToKeep(
    currentStay(stay(3), [{ from: NOW - 2.5 * H, to: NOW - 2 * H }]),
    0,
  );
  assert.ok(kept && kept.since >= NOW - 2 * H);
});
check('only one ask a day', () => {
  const spots = stay(long + 1);
  assert.equal(
    shouldSuggestPlace({
      ...base,
      spots,
      lastAskedAt: NOW - SUGGEST_GAP_MS + H,
    }).ask,
    false,
  );
  assert.equal(
    shouldSuggestPlace({
      ...base,
      spots,
      lastAskedAt: NOW - SUGGEST_GAP_MS - H,
    }).ask,
    true,
  );
});
check('one of your places, or near its edge, is never asked about', () => {
  const place = { lat: here.lat + 0.0015, lng: here.lng, radiusM: 100 };
  assert.ok(metersBetween(place, here) > 100);
  assert.deepEqual(
    shouldSuggestPlace({ ...base, spots: stay(long + 1), places: [place] }),
    { ask: false, why: 'a-place' },
  );
});
check('"Not here" covers the area around it, not only the spot', () => {
  const declined = new Set(areaCells(here));
  for (const step of [0, 30, 120, AREA_CELL_M * 0.9]) {
    const at = { lat: here.lat + step / 111_320, lng: here.lng };
    assert.equal(
      shouldSuggestPlace({
        ...base,
        spots: stay(long + 1, at),
        declinedCells: declined,
      }).ask,
      false,
      `${step} m`,
    );
  }
  const far = { lat: here.lat + 0.02, lng: here.lng };
  assert.equal(
    shouldSuggestPlace({
      ...base,
      spots: stay(long + 1, far),
      declinedCells: declined,
    }).ask,
    true,
  );
});
check(
  'shops, places to eat, airports, hospitals and places of worship are never asked about',
  () => {
    const near = { lat: here.lat + 0.0002, lng: here.lng };
    for (const cls of [
      'shop',
      'restaurant',
      'cinema',
      'lodging',
      'hospital',
      'place_of_worship',
    ])
      assert.equal(
        spotKind(here, [{ ...near, layer: 'poi', cls }], []),
        'skip',
        cls,
      );
    assert.equal(
      spotKind(here, [{ ...near, layer: 'poi', cls: 'park' }], []),
      'unknown',
    );
    assert.equal(
      spotKind(
        here,
        [],
        [{ layer: 'landuse', cls: 'retail', contains: () => true }],
      ),
      'skip',
    );
    assert.equal(
      spotKind(
        here,
        [],
        [{ layer: 'aeroway', cls: 'aerodrome', contains: () => true }],
      ),
      'skip',
    );
    assert.equal(
      spotKind(
        here,
        [],
        [{ layer: 'landuse', cls: 'residential', contains: () => true }],
      ),
      'unknown',
    );
    const answer = shouldSuggestPlace({
      ...base,
      spots: stay(1.5),
      past: [pastVisit(2), pastVisit(4)],
      kind: 'skip',
    });
    assert.deepEqual(answer, { ask: false, why: 'ordinary-stop' });
  },
);
check('kept stops older than a week are removed, also when read back', () => {
  assert.equal(keepRecentStops([pastVisit(2), pastVisit(8)], NOW).length, 1);
  const raw = JSON.stringify({
    stops: [
      { ...pastVisit(2), since: 1 },
      { ...pastVisit(9), since: 2 },
      { bad: 1 },
    ],
  });
  assert.equal(readMemory(raw, NOW).stops.length, 1);
  assert.deepEqual(readMemory('not json', NOW).stops, []);
});
check(
  'a new place where you stand, made by someone else this week, is told once',
  () => {
    const place = {
      ...here,
      radiusM: 100,
      key: 'p1',
      createdAt: NOW - 2 * D,
      createdBy: 'sam',
    };
    const input = {
      now: NOW,
      me: 'me',
      here,
      places: [place],
      shownKeys: new Set<string>(),
      blocked: new Set<string>(),
    };
    assert.equal(newPlaceHere(input)?.key, 'p1');
    assert.equal(newPlaceHere({ ...input, shownKeys: new Set(['p1']) }), null);
    // Made a moment "after" now by this phone's clock (the map's clock moves by the minute, a phone can run behind):
    // still just made. Far in the future is not (#2026's run on three-button).
    assert.equal(newPlaceHere({ ...input, places: [{ ...place, createdAt: NOW + 40_000 }] })?.key, 'p1');
    assert.equal(newPlaceHere({ ...input, places: [{ ...place, createdAt: NOW + 60 * 60 * 1000 }] }), null);
    // Nothing about someone you blocked, and another person's place there is still told.
    assert.equal(newPlaceHere({ ...input, blocked: new Set(['sam']) }), null);
    assert.equal(
      newPlaceHere({
        ...input,
        places: [place, { ...place, key: 'p2', createdBy: 'kai' }],
        blocked: new Set(['sam']),
      })?.key,
      'p2',
    );
    assert.equal(
      newPlaceHere({ ...input, places: [{ ...place, createdBy: 'me' }] }),
      null,
    );
    assert.equal(
      newPlaceHere({
        ...input,
        places: [{ ...place, createdAt: NOW - NEW_PLACE_MS - H }],
      }),
      null,
    );
    assert.equal(
      newPlaceHere({ ...input, here: { lat: here.lat + 0.01, lng: here.lng } }),
      null,
    );
  },
);

check(
  'a quiet time still going on runs to now, and old ones are dropped on read',
  () => {
    const raw = JSON.stringify({
      quiet: [
        { from: NOW - 9 * D, to: NOW - 8 * D },
        { from: NOW - 3 * H, to: NOW - 2 * H },
      ],
      quietSince: NOW - H,
    });
    const memory = readMemory(raw, NOW);
    assert.deepEqual(quietSpans(memory, NOW), [
      { from: NOW - 3 * H, to: NOW - 2 * H },
      { from: NOW - H, to: NOW },
    ]);
  },
);

check(
  'the map tiles are read into named spots and the areas a spot is inside',
  () => {
    const tile = {
      roads: [],
      parks: [],
      places: [],
      spots: [
        {
          properties: { class: 'restaurant' },
          geometry: {
            type: 'Point',
            coordinates: [here.lng, here.lat + 0.0002],
          },
        },
      ],
      areas: [
        {
          properties: { class: 'retail', layerName: 'landuse' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [-74.01, 40.69],
                [-73.99, 40.69],
                [-73.99, 40.71],
                [-74.01, 40.71],
                [-74.01, 40.69],
              ],
            ],
          },
        },
        {
          properties: { class: 'aerodrome', layerName: 'aeroway' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [-73.8, 40.6],
                [-73.7, 40.6],
                [-73.7, 40.7],
                [-73.8, 40.6],
              ],
            ],
          },
        },
      ],
    };
    const { points, areas } = kindsAround({ lat: here.lat, lon: here.lng }, [
      tile,
    ]);
    assert.deepEqual(
      points.map((p) => p.cls),
      ['restaurant'],
    );
    assert.deepEqual(
      areas.map((a) => `${a.layer}:${a.cls}`),
      ['landuse:retail'],
    );
    assert.equal(spotKind(here, points, areas), 'skip');
    assert.equal(spotKind(here, [], []), 'unknown');
  },
);

check(
  'the pretend stays for trying the card pass the real rules, and a Not here still keeps it away',
  () => {
    for (const mode of ['long', 'days'] as const) {
      const trial = buildTrialStay(here, mode, NOW, 0);
      const answer = shouldSuggestPlace({
        ...base,
        spots: trial.points,
        past: trial.past,
      });
      assert.equal(
        answer.ask && answer.why,
        mode === 'long' ? 'long-stay' : 'repeat-visits',
        mode,
      );
      const declined = shouldSuggestPlace({
        ...base,
        spots: trial.points,
        past: trial.past,
        declinedCells: new Set(areaCells(here)),
      });
      assert.equal(declined.ask, false, `${mode} after Not here`);
    }
  },
);

check('place ideas turned off are read back off, and missing means on', () => {
  assert.equal(readMemory(null).ideasOff, false);
  assert.equal(readMemory(JSON.stringify({ stops: [] })).ideasOff, false);
  assert.equal(readMemory(JSON.stringify({ ideasOff: true })).ideasOff, true);
});

check('turning place ideas off deletes the stops and quiet times, and the choice outlives sign-out', () => {
  const kept = {
    ...empty(),
    declinedCells: ['a'],
    stops: [{ lat: 1, lng: 2, day: '2026-12-28', stayedMs: 3_600_000, endedAt: 5, since: 1 }],
    quiet: [{ from: 1, to: 2 }],
    quietSince: 3,
  };
  const off = withPlaceIdeas(kept, false, 10);
  assert.deepEqual([off.ideasOff, off.stops, off.quiet, off.quietSince], [true, [], [], null]);
  assert.deepEqual(off.declinedCells, ['a']);
  const on = withPlaceIdeas(off, true, 10);
  assert.equal(on.ideasOff, false);
  assert.deepEqual(on.quiet, [{ from: 0, to: 10 }]);
  // The choice has its own key per account, which sign-out leaves and deleting the account removes.
  const store = readFileSync('native/waybi/src/places/suggestionsStore.ts', 'utf8');
  const forget = store.slice(store.indexOf('export async function forgetSuggestionMemory'));
  assert.ok(!forget.slice(0, forget.indexOf('\n}')).includes('ideasOffKey'));
  assert.match(ideasOffKey('u1'), /u1$/);
  const gone = readFileSync('native/waybi/src/account/useAccountGone.ts', 'utf8');
  assert.ok(gone.includes('forgetPlaceIdeasChoice(uid)'));
  const offers = readFileSync('native/waybi/src/places/PlaceSuggestionCards.tsx', 'utf8');
  assert.ok(offers.indexOf('applyPlaceIdeasChoice(uid)') < offers.indexOf('noteQuiet(quietNow'));
});

console.log(`${passed} checks passed`);

check('place ideas read only the newest points the stay going on needs, and find the same stay as all of them', () => {
  const now = Date.UTC(2026, 11, 31, 16, 0);
  const home = { lat: 40.6782, lng: -73.9442 };
  // Nova's phone after long drives: 20,000 points, a point every 3 s of driving, then 30 minutes still at home.
  const all: TimedSpot[] = [];
  for (let i = 0; i < 20_000; i += 1) {
    const at = now - (20_000 - 1 - i) * 3000;
    const still = i >= 20_000 - 600;
    const a = (i * 60) / 4000;
    all.push(still ? { ...home, at } : { lat: home.lat + 0.036 * Math.sin(a), lng: home.lng + 0.047 * (1 - Math.cos(a)), at });
  }
  const newestFirst = [...all].reverse();
  const asked: number[] = [];
  const read = (limit: number) => {
    asked.push(limit);
    return newestFirst.slice(0, limit);
  };
  const from = now - 17 * 60 * 60 * 1000;
  const got = stayPoints(read, from, now);
  const whole = currentStay(all.filter((p) => p.at >= from));
  assert.deepEqual(currentStay(got), whole);
  assert.ok(got.length <= 4 * FIRST_PAGE, `read ${got.length} of 20,000 points for a 30-minute stay`);
  assert.ok(asked.length <= 3, `asked ${asked.length} times`);
  // A still phone keeps few points: a 14-hour stay with a point every 10 minutes is read whole, and found whole.
  const sparse: TimedSpot[] = [];
  for (let t = now - 14 * 60 * 60 * 1000; t <= now; t += 10 * 60 * 1000) sparse.push({ ...home, at: t });
  const sparseFirst = [...sparse].reverse();
  const stay = currentStay(stayPoints((limit) => sparseFirst.slice(0, limit), from, now));
  assert.equal(stay?.since, sparse[0].at);
  // A stay longer than a page of points doubles the page until it starts inside it.
  const dense: TimedSpot[] = [];
  for (let t = now - 5 * 60 * 60 * 1000; t <= now; t += 30 * 1000) dense.push({ ...home, at: t });
  const denseFirst = [...dense].reverse();
  assert.equal(currentStay(stayPoints((limit) => denseFirst.slice(0, limit), from, now))?.since, dense[0].at);
});
