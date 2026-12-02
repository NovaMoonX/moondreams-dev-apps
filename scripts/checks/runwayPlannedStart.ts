import assert from 'node:assert/strict';

import type { Schedule } from '../../src/apps/runway/types.ts';
import { getPlannedStart } from '../../src/apps/runway/utils/billText.ts';

const utc = (year: number, month: number, day: number) =>
  Date.UTC(year, month - 1, day);
const every = (kind: Schedule['kind'], anchor: number | null): Schedule => ({
  kind,
  anchor,
  monthDays: [],
});
const dec1 = utc(2026, 12, 1);

const cases: [Schedule, number, number | null, string][] = [
  [
    every('monthly', utc(2027, 2, 1)),
    dec1,
    utc(2027, 2, 1),
    'a monthly bill first due two months out reads as planned',
  ],
  [
    every('monthly', utc(2027, 1, 1)),
    dec1,
    null,
    'a monthly bill first due exactly one month out reads as ongoing',
  ],
  [
    every('monthly', utc(2025, 1, 1)),
    dec1,
    null,
    'a bill already paying is not planned',
  ],
  [
    { ...every('everyMonths', utc(2028, 2, 1)), intervalMonths: 12 },
    dec1,
    utc(2028, 2, 1),
    'a yearly bill first due over a year out reads as planned',
  ],
  [
    every('once', utc(2027, 6, 1)),
    dec1,
    null,
    'a bill paid once keeps its own due date',
  ],
  [
    every('monthly', utc(2027, 3, 1)),
    utc(2027, 1, 30),
    utc(2027, 3, 1),
    'one month from Jan 30th is Feb 28th, so Mar 1st is planned',
  ],
  [
    every('weekly', utc(2026, 12, 11)),
    dec1,
    utc(2026, 12, 11),
    'a weekly bill first due ten days out reads as planned',
  ],
  [
    every('twiceMonthly', utc(2026, 12, 15)),
    dec1,
    null,
    'a twice-a-month bill first due this month reads as ongoing',
  ],
  [
    every('irregular', null),
    dec1,
    null,
    'a bill with no date has no planned start',
  ],
];

cases.forEach(([schedule, today, expected, message]) =>
  assert.equal(getPlannedStart(schedule, today), expected, message),
);

console.log('runwayPlannedStart: ok');
