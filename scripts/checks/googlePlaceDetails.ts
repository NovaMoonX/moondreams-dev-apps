import assert from 'node:assert/strict';

import {
  fetchPlaceDetails,
  isPlaceId,
  PlaceDetailsFailure,
} from '../../functions/src/googleMaps/placeDetails.ts';
import type {
  FetchInit,
  FetchLike,
} from '../../functions/src/imageSearch/types.ts';

const KEY = 'secret-key-123';
const tests: [string, () => void | Promise<void>][] = [];
const test = (name: string, run: () => void | Promise<void>) =>
  tests.push([name, run]);

const run = (
  status: number,
  body: unknown,
  seen?: { url: string; init: FetchInit }[],
) => {
  const fake: FetchLike = async (url, init) => {
    seen?.push({ url, init });
    return new Response(
      typeof body === 'string' ? body : JSON.stringify(body),
      {
        status,
      },
    );
  };
  return fetchPlaceDetails({
    apiKey: KEY,
    placeId: 'abc',
    fetch: fake,
    signal: new AbortController().signal,
  });
};

const hours = (periods: unknown[]) => ({ regularOpeningHours: { periods } });
const at = (day: number, hour: number, minute = 0) => ({ day, hour, minute });

test('normal week', async () => {
  const result = await run(200, {
    websiteUri: 'https://example.com/',
    ...hours([
      { open: at(1, 9), close: at(1, 17, 30) },
      { open: at(2, 9), close: at(2, 17, 30) },
    ]),
  });
  assert.equal(result.websiteUri, 'https://example.com/');
  assert.deepEqual(result.periods?.[0], {
    openDay: 1,
    openTime: '09:00',
    closeDay: 1,
    closeTime: '17:30',
  });
  assert.equal(result.periods?.length, 2);
});

test('24 hours', async () => {
  const result = await run(200, hours([{ open: at(0, 0) }]));
  assert.deepEqual(result.periods, [
    { openDay: 0, openTime: '00:00', closeDay: null, closeTime: null },
  ]);
});

test('close at hour 24 is next day midnight', async () => {
  const result = await run(200, hours([{ open: at(6, 10), close: at(6, 24) }]));
  assert.deepEqual(result.periods?.[0], {
    openDay: 6,
    openTime: '10:00',
    closeDay: 0,
    closeTime: '00:00',
  });
});

test('overnight keeps close day', async () => {
  const result = await run(200, hours([{ open: at(5, 22), close: at(6, 2) }]));
  assert.deepEqual(result.periods?.[0], {
    openDay: 5,
    openTime: '22:00',
    closeDay: 6,
    closeTime: '02:00',
  });
});

test('bad parts are dropped', async () => {
  const result = await run(
    200,
    hours([
      { open: at(7, 9), close: at(1, 17) },
      { open: at(1, 25), close: at(1, 17) },
      { open: { day: 1, hour: 9.5, minute: 0 }, close: at(1, 17) },
      { open: at(1, 9), close: at(1, 17, 60) },
      { open: at(2, 9), close: at(2, 17) },
    ]),
  );
  assert.equal(result.periods?.length, 1);
  assert.equal(result.periods?.[0].openDay, 2);
});

test('no opening hours is null periods', async () => {
  const result = await run(200, { websiteUri: 'https://a.example' });
  assert.equal(result.periods, null);
});

test('non-http website is null', async () => {
  const result = await run(200, { websiteUri: 'javascript:alert(1)' });
  assert.equal(result.websiteUri, null);
});

test('403 fails without the key in the message', async () => {
  await assert.rejects(
    () => run(403, { error: KEY }),
    (error) =>
      error instanceof PlaceDetailsFailure &&
      error.status === 403 &&
      !error.message.includes(KEY),
  );
});

test('unparseable answer fails', async () => {
  await assert.rejects(
    () => run(200, 'not json'),
    (error) => error instanceof PlaceDetailsFailure && error.status === 200,
  );
});

test('request carries key and field mask', async () => {
  const seen: { url: string; init: FetchInit }[] = [];
  await run(200, {}, seen);
  assert.equal(seen[0].url, 'https://places.googleapis.com/v1/places/abc');
  assert.equal(seen[0].init.headers['X-Goog-Api-Key'], KEY);
  assert.equal(
    seen[0].init.headers['X-Goog-FieldMask'],
    'websiteUri,regularOpeningHours',
  );
});

test('isPlaceId', () => {
  assert.equal(isPlaceId('../x'), false);
  assert.equal(isPlaceId(''), false);
  assert.equal(isPlaceId('ChIJ-abc_123'), true);
});

for (const [name, body] of tests) {
  try {
    await body();
  } catch (error) {
    console.error(`FAILED: ${name}`);
    throw error;
  }
}
console.log(`${tests.length} place details cases passed`);
