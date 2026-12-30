import assert from 'node:assert/strict';

import {
  buildRequestUrl,
  QUERY_CAP,
  readGeoapifyResults,
  readPlaceSearchRequest,
  searchPlaces,
  type PlaceSearchDeps,
} from '../../functions/src/apps/waybi/placeSearch.ts';

// Waybi's address search: what reaches Geoapify (only the text and rounded numbers), how its answer is read, and
// what the callable returns when the key, the budget or the service is missing.

let passed = 0;
async function check(title: string, run: () => void | Promise<void>) {
  try {
    await run();
  } catch (error) {
    console.error(`FAILED: ${title}`);
    throw error;
  }
  passed += 1;
}

const spot = { lat: 40.712_776, lng: -74.005_974 };
const answer = JSON.stringify({
  results: [
    {
      address_line1: '48 Maple Avenue',
      address_line2: 'Springfield, NJ',
      lat: 40.71,
      lon: -74.0,
      place_id: 'abc',
    },
    { address_line1: '', address_line2: 'No name', lat: 1, lon: 1 },
    { address_line1: 'No spot', lat: 'x', lon: 2 },
    {
      address_line1: '  48   Maple   Court ',
      address_line2: null,
      lat: 40.8,
      lon: -74.1,
    },
  ],
});

const deps = (over: Partial<PlaceSearchDeps> & { seen?: string[] } = {}) => {
  const seen = over.seen ?? [];
  return {
    seen,
    deps: {
      fetch: async (url: string) => {
        seen.push(url);
        return new Response(answer, { status: 200 });
      },
      readSecret: async () => 'test-key',
      reserve: async () => true,
      ...over,
    } satisfies PlaceSearchDeps,
  };
};
const signal = new AbortController().signal;

await check(
  'a search request keeps only the text and a spot, trimmed and capped',
  () => {
    assert.deepEqual(
      readPlaceSearchRequest({
        kind: 'search',
        query: '  48   Maple ',
        near: spot,
        uid: 'x',
      }),
      {
        kind: 'search',
        query: '48 Maple',
        near: spot,
      },
    );
    const long = readPlaceSearchRequest({
      kind: 'search',
      query: 'a'.repeat(500),
      near: null,
    });
    assert.equal(long?.kind === 'search' && long.query.length, QUERY_CAP);
    assert.equal(
      readPlaceSearchRequest({
        kind: 'search',
        query: 'Main',
        near: { lat: 200, lng: 0 },
      })?.kind,
      'search',
    );
    assert.equal(
      (
        readPlaceSearchRequest({
          kind: 'search',
          query: 'Main',
          near: { lat: 200, lng: 0 },
        }) as { near: unknown }
      ).near,
      null,
    );
  },
);

await check('anything else is not a request', () => {
  assert.equal(readPlaceSearchRequest(null), null);
  assert.equal(readPlaceSearchRequest({ kind: 'search', query: 3 }), null);
  assert.equal(
    readPlaceSearchRequest({ kind: 'street', lat: 'x', lng: 1 }),
    null,
  );
  assert.equal(readPlaceSearchRequest({ kind: 'delete' }), null);
});

await check(
  'Geoapify sees the search area rounded to a tenth of a degree, never the spot',
  () => {
    const url = new URL(
      buildRequestUrl({ kind: 'search', query: '48 Maple', near: spot }, 'k'),
    );
    assert.equal(url.searchParams.get('bias'), 'proximity:-74,40.7');
    assert.equal(url.searchParams.get('text'), '48 Maple');
    assert.ok(!url.href.includes('40.71'));
    assert.deepEqual([...url.searchParams.keys()].sort(), [
      'apiKey',
      'bias',
      'format',
      'limit',
      'text',
    ]);
  },
);

await check(
  'a street lookup sends the spot rounded to three decimals, about 110 m',
  () => {
    const url = new URL(buildRequestUrl({ kind: 'street', ...spot }, 'k'));
    assert.equal(url.pathname, '/v1/geocode/reverse');
    assert.equal(url.searchParams.get('lat'), '40.713');
    assert.equal(url.searchParams.get('lon'), '-74.006');
  },
);

await check(
  'results without a name or a spot are left out, and text is tidied',
  () => {
    assert.deepEqual(readGeoapifyResults(answer), [
      {
        id: 'abc',
        name: '48 Maple Avenue',
        detail: 'Springfield, NJ',
        lat: 40.71,
        lng: -74.0,
      },
      {
        id: '40.8,-74.1',
        name: '48 Maple Court',
        detail: '',
        lat: 40.8,
        lng: -74.1,
      },
    ]);
    assert.deepEqual(readGeoapifyResults('{"features":[]}'), []);
  },
);

await check(
  'a street lookup also gives the road without its house number, and the town, only when Geoapify has them',
  () => {
    const street = JSON.stringify({
      results: [
        {
          address_line1: '48 Maple Avenue',
          address_line2: 'Round Rock, TX',
          street: 'Maple Avenue',
          housenumber: '48',
          city: 'Round Rock',
          lat: 30.5,
          lon: -97.7,
          place_id: 'r1',
        },
        {
          address_line1: 'Farm Road',
          street: '  ',
          village: 'Jollyville',
          lat: 30.4,
          lon: -97.7,
          place_id: 'r2',
        },
      ],
    });
    const [first, second] = readGeoapifyResults(street);
    assert.equal(first.street, 'Maple Avenue');
    assert.equal(first.town, 'Round Rock');
    assert.ok(!JSON.stringify(first.street).includes('48'));
    assert.equal('street' in second, false);
    assert.equal(second.town, 'Jollyville');
  },
);

await check(
  'a street lookup with no street gives the neighborhood, and a lake or trail its name, for the next largest name',
  () => {
    const [rural, lake, county] = readGeoapifyResults(
      JSON.stringify({
        results: [
          {
            address_line1: 'Pleasant Valley',
            suburb: 'Pleasant Valley',
            city: 'Hutto',
            result_type: 'suburb',
            lat: 30.5,
            lon: -97.5,
          },
          {
            address_line1: 'Lady Bird Lake',
            name: 'Lady Bird Lake',
            city: 'Austin',
            result_type: 'amenity',
            lat: 30.26,
            lon: -97.75,
          },
          {
            address_line1: 'Williamson County',
            county: 'Williamson County',
            result_type: 'county',
            lat: 30.7,
            lon: -97.6,
          },
        ],
      }),
    );
    assert.equal(rural.neighborhood, 'Pleasant Valley');
    assert.equal('area' in rural, false);
    assert.equal(lake.area, 'Lady Bird Lake');
    assert.equal(county.area, 'Williamson County');
    assert.equal('street' in county, false);
  },
);

await check('fewer than three letters asks nobody', async () => {
  const { deps: d, seen } = deps();
  assert.deepEqual(
    await searchPlaces({ kind: 'search', query: '48', near: null }, d, signal),
    { places: [], skipped: null },
  );
  assert.equal(seen.length, 0);
});

await check('a search answers with the places', async () => {
  const { deps: d, seen } = deps();
  const result = await searchPlaces(
    { kind: 'search', query: '48 Maple', near: spot },
    d,
    signal,
  );
  assert.equal(result.skipped, null);
  assert.equal(result.places.length, 2);
  assert.equal(seen.length, 1);
});

await check(
  'no key, a used-up budget and a failure are each said, and never thrown',
  async () => {
    const request = { kind: 'search', query: '48 Maple', near: null } as const;
    assert.equal(
      (
        await searchPlaces(
          request,
          deps({ readSecret: async () => null }).deps,
          signal,
        )
      ).skipped,
      'noKey',
    );
    const capped = deps({ reserve: async () => false });
    assert.equal(
      (await searchPlaces(request, capped.deps, signal)).skipped,
      'capped',
    );
    assert.equal(capped.seen.length, 0);
    const down = { fetch: async () => new Response('nope', { status: 503 }) };
    assert.equal(
      (await searchPlaces(request, deps(down).deps, signal)).skipped,
      'failed',
    );
    const broken = {
      fetch: async () => new Response('<html>', { status: 200 }),
    };
    assert.equal(
      (await searchPlaces(request, deps(broken).deps, signal)).skipped,
      'failed',
    );
    const offline = {
      fetch: async () => {
        throw new TypeError('fetch failed');
      },
    };
    assert.equal(
      (await searchPlaces(request, deps(offline).deps, signal)).skipped,
      'failed',
    );
  },
);

await check('a named place keeps its kind; a malformed one is dropped', () => {
  const [shop, odd, street] = readGeoapifyResults(
    JSON.stringify({
      results: [
        {
          address_line1: 'Corner Market',
          lat: 40,
          lon: -74,
          result_type: 'amenity',
          category: 'commercial.supermarket',
        },
        {
          address_line1: 'Odd',
          lat: 40,
          lon: -74,
          result_type: 'amenity',
          category: 'Not A Category!',
        },
        {
          address_line1: '12 Main St',
          lat: 40,
          lon: -74,
          result_type: 'building',
        },
      ],
    }),
  );
  assert.equal(shop?.category, 'commercial.supermarket');
  assert.equal(odd?.category, undefined);
  assert.equal(street?.category, undefined);
});

console.log(`waybi place search: ${passed} checks passed`);
