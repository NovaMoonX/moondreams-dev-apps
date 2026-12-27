import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  claimPath,
  DEFAULT_NOTIFY_HOUR,
  getDigestDay,
  getDigestWindowDay,
  isLastDigestTick,
  isReworkSettled,
  REWORK_SOON_MS,
  getRefreshDay,
  readDigestSettings,
  readStoredCount,
} from '../../functions/src/apps/runway/needsHomeDigestPlan.ts';
import {
  alertBody,
  alertPath,
  FREE_TO_SPEND_PATH,
  needsHomeBody,
  namedAlertBody,
} from '../../functions/src/apps/runway/notificationText.ts';

const source = readFileSync(
  new URL(
    '../../functions/src/apps/runway/notificationText.ts',
    import.meta.url,
  ),
  'utf8',
);

// Text: the only interpolation allowed is the count, the one function that names an envelope the person chose to have named,
// and the address that opens an envelope by its id (an id says nothing about the person's money).
const NAMED_FUNCTION = /export const namedAlertBody[\s\S]*?;\n/;
const PATH_FUNCTION = /export const envelopePath[\s\S]*?;\n/;
const named = NAMED_FUNCTION.exec(source)?.[0] ?? '';
const path = PATH_FUNCTION.exec(source)?.[0] ?? '';
const rest = source.replace(NAMED_FUNCTION, '').replace(PATH_FUNCTION, '');
assert.deepEqual(
  [...path.matchAll(/\$\{([^}]*)\}/g)].map((match) => match[1].trim()),
  ['encodeURIComponent(itemId)'],
  'the envelope address interpolates more than its id',
);
const holesOf = (text: string) =>
  [...text.matchAll(/\$\{([^}]*)\}/g)].map((match) => match[1].trim());
assert.deepEqual(
  holesOf(named),
  ['envelope.trim().slice(0, 40)'],
  'the named alert body interpolates more than the envelope word',
);
assert.deepEqual(
  holesOf(rest).filter((hole) => hole !== 'count'),
  [],
  'a push template interpolates something other than the count',
);
assert.ok(
  !/\b(amount|cents|merchant|name|note|memo|payee|sealed)\b/i.test(
    rest.replace(/\/\*\*[\s\S]*?\*\//g, ''),
  ),
  'notificationText.ts reads a field named like a sealed field',
);
assert.equal(needsHomeBody(1), '1 purchase needs a home');
assert.equal(needsHomeBody(4), '4 purchases need a home');

// Alerts: words are fixed, an amount never appears, and a name only for an alert the person named.
const fts = { isFreeToSpend: true, itemId: null, envelope: null };
const env = { isFreeToSpend: false, itemId: 'item-1', envelope: null };
assert.equal(alertBody([fts]), 'One of your alerts went off.');
assert.equal(alertBody([env]), 'An envelope dropped below one of your alerts.');
assert.equal(
  alertBody([{ isFreeToSpend: false, envelope: 'Groceries' }]),
  'Groceries dropped below one of your alerts.',
);
assert.equal(
  namedAlertBody('  Groceries '),
  'Groceries dropped below one of your alerts.',
);
assert.equal(
  namedAlertBody('x'.repeat(80)),
  `${'x'.repeat(40)} dropped below one of your alerts.`,
);
assert.equal(alertBody([fts, env]), '2 of your alerts went off.');
assert.equal(
  alertBody([{ ...env, envelope: 'Groceries' }, env, fts]),
  '3 of your alerts went off.',
  'several alerts never name an envelope',
);
assert.equal(alertPath([fts]), FREE_TO_SPEND_PATH);
assert.equal(alertPath([env]), '/runway?openEnvelope=item-1');
assert.equal(alertPath([fts, env]), '/runway?tab=home');
[fts, env].forEach((one) =>
  assert.ok(!/\d|\$/.test(alertBody([one])), 'an alert push carries no figure'),
);

// Decision: hour match, UTC fallback, default hour, date roll-over.
const at = (iso: string) => Date.parse(iso);
const utc19 = at('2026-03-10T19:10:00Z');
assert.equal(DEFAULT_NOTIFY_HOUR, 19);
assert.deepEqual(readDigestSettings({}), { hour: 19, zone: null });
assert.deepEqual(
  readDigestSettings({ notifyHour: 7, notifyTimeZone: 'Asia/Tokyo' }),
  { hour: 7, zone: 'Asia/Tokyo' },
);
assert.equal(readDigestSettings({ notifyHour: 24 }).hour, 19);
assert.equal(readDigestSettings({ notifyHour: 7.5 }).hour, 19);
assert.equal(getDigestDay(utc19, readDigestSettings({})), '2026-03-10');
assert.equal(
  getDigestDay(at('2026-03-10T18:59:00Z'), readDigestSettings({})),
  null,
);
assert.equal(
  getDigestDay(utc19, { hour: 19, zone: 'Not/AZone' }),
  '2026-03-10',
);
const tokyo = { hour: 8, zone: 'Asia/Tokyo' };
assert.equal(getDigestDay(at('2026-03-10T23:30:00Z'), tokyo), '2026-03-11');
assert.equal(getDigestDay(at('2026-03-10T22:30:00Z'), tokyo), null);
const la = { hour: 19, zone: 'America/Los_Angeles' };
assert.equal(getDigestDay(at('2026-03-11T02:10:00Z'), la), '2026-03-10');
// The banks are asked in the half hour before the person's hour, never during it, so each day has one ask.
assert.equal(
  getRefreshDay(at('2026-03-10T18:30:00Z'), readDigestSettings({})),
  '2026-03-10',
);
assert.equal(
  getRefreshDay(at('2026-03-10T18:29:00Z'), readDigestSettings({})),
  null,
);
assert.equal(getRefreshDay(utc19, readDigestSettings({})), null);
assert.equal(getRefreshDay(at('2026-03-10T22:30:00Z'), tokyo), '2026-03-11');
// A deferred digest keeps its day through two hours after the hour, and the last tick sends anyway.
const utc = readDigestSettings({});
assert.equal(getDigestWindowDay(at('2026-03-10T19:00:00Z'), utc), '2026-03-10');
assert.equal(getDigestWindowDay(at('2026-03-10T20:30:00Z'), utc), '2026-03-10');
assert.equal(getDigestWindowDay(at('2026-03-10T21:00:00Z'), utc), '2026-03-10');
assert.equal(getDigestWindowDay(at('2026-03-10T21:30:00Z'), utc), null);
assert.equal(getDigestWindowDay(at('2026-03-10T18:30:00Z'), utc), null);
assert.equal(isLastDigestTick(at('2026-03-10T19:00:00Z'), utc), false);
assert.equal(isLastDigestTick(at('2026-03-10T20:30:00Z'), utc), false);
assert.equal(isLastDigestTick(at('2026-03-10T21:00:00Z'), utc), true);
assert.equal(
  getDigestWindowDay(at('2026-03-11T00:30:00Z'), { hour: 23, zone: 'UTC' }),
  '2026-03-10',
);
assert.equal(getDigestWindowDay(at('2026-03-11T02:30:00Z'), la), '2026-03-10');
assert.equal(isReworkSettled(null, 1_000_000), true);
assert.equal(
  isReworkSettled(
    { dueAt: 9e12, leaseUntil: 0, failures: 0, seq: 5, lastRunSeq: 4 },
    1_000_000,
  ),
  false,
  'a change no run has read yet is not settled',
);
assert.equal(
  isReworkSettled(
    { dueAt: 9e12, leaseUntil: 0, failures: 0, seq: 5, lastRunSeq: 5 },
    1_000_000,
  ),
  true,
);
assert.equal(
  isReworkSettled(
    {
      dueAt: Number.MAX_SAFE_INTEGER,
      leaseUntil: 0,
      failures: 0,
      seq: 0,
      lastRunSeq: null,
    },
    1_000_000,
  ),
  true,
);
assert.equal(
  isReworkSettled(
    { dueAt: 999_999, leaseUntil: 0, failures: 0, seq: 0, lastRunSeq: null },
    1_000_000,
  ),
  false,
);
assert.equal(
  isReworkSettled(
    {
      dueAt: 1_000_000 + REWORK_SOON_MS,
      leaseUntil: 0,
      failures: 0,
      seq: 0,
      lastRunSeq: null,
    },
    1_000_000,
  ),
  false,
);
assert.equal(
  isReworkSettled(
    {
      dueAt: 1_000_001 + REWORK_SOON_MS,
      leaseUntil: 0,
      failures: 0,
      seq: 0,
      lastRunSeq: null,
    },
    1_000_000,
  ),
  true,
);
assert.equal(
  isReworkSettled(
    {
      dueAt: 9e12,
      leaseUntil: 1_000_001,
      failures: 0,
      seq: 0,
      lastRunSeq: null,
    },
    1_000_000,
  ),
  false,
);
assert.equal(
  isReworkSettled(
    {
      dueAt: 9e12,
      leaseUntil: 1_000_000,
      failures: 0,
      seq: 0,
      lastRunSeq: null,
    },
    1_000_000,
  ),
  true,
);
assert.equal(
  isReworkSettled(
    { dueAt: 9e12, leaseUntil: 0, failures: 1, seq: 0, lastRunSeq: null },
    1_000_000,
  ),
  false,
);
assert.equal(
  claimPath('u1', '2026-03-10'),
  'apps/runway/server/u1/notified/needsHome_2026-03-10',
);

// The push sends only a count the latest run stored today, with this engine, so it never sends a figure the screen would not show.
const run = { lastRunAt: 100, nextMidnightAt: 1_000 };
const stamped = (count: unknown, engineVersion = 3, computedAt = 100) => ({
  count,
  engineVersion,
  computedAt,
});
assert.equal(readStoredCount(null, 3, run, 500), null);
assert.equal(readStoredCount(stamped(6, 2), 3, run, 500), null);
assert.equal(readStoredCount(stamped(-1), 3, run, 500), null);
assert.equal(readStoredCount(stamped(1.5), 3, run, 500), null);
assert.equal(readStoredCount(stamped(0), 3, run, 500), 0);
assert.equal(readStoredCount(stamped(6), 3, run, 500), 6);
assert.equal(
  readStoredCount(stamped(6, 3, 50), 3, run, 500),
  null,
  'a later run that failed to store its count',
);
assert.equal(
  readStoredCount(stamped(6), 3, run, 1_000),
  null,
  "a count from before the plan's midnight",
);
assert.equal(readStoredCount(stamped(6, 3, 50), 3, null, 500), 6);

console.log('runwayNotifyText: ok');
