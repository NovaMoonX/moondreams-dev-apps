import assert from 'node:assert/strict';

import {
  getHourlyRange,
  settleHourly,
} from '../../src/apps/runway/engine/hourlyPay.ts';
import type { Hourly, Schedule } from '../../src/apps/runway/types.ts';
import {
  readHoursDraft,
  toHoursDraft,
} from '../../src/apps/runway/utils/hoursDraft.ts';

const hours = (low: number, high = low, keepPercent = 100, rateCents = 2250) =>
  ({
    rateCents,
    minutesLow: low * 60,
    minutesHigh: high * 60,
    keepPercent,
  }) satisfies Hourly;
const amount = (lowCents: number, highCents = lowCents) => ({
  lowCents,
  highCents,
});

assert.deepEqual(getHourlyRange(hours(32), 'weekly'), amount(72_000));
assert.deepEqual(getHourlyRange(hours(32), null), amount(72_000));
assert.deepEqual(getHourlyRange(hours(32.5), 'weekly'), amount(73_100));
assert.deepEqual(getHourlyRange(hours(32, 32, 85), 'weekly'), amount(61_200));
assert.deepEqual(getHourlyRange(hours(32, 32, 80), 'weekly'), amount(57_600));
assert.deepEqual(
  getHourlyRange(hours(28, 40, 85), 'everyOtherWeek'),
  amount(107_100, 153_000),
);
assert.deepEqual(
  getHourlyRange(hours(40), 'twiceMonthly'),
  amount(195_000),
  'twice a month is 52 weeks over 24 pays',
);
assert.deepEqual(getHourlyRange(hours(30), 'monthly'), amount(292_500));
assert.deepEqual(
  getHourlyRange(hours(1, 1, 100, 1050), null),
  amount(1_100),
  'half a dollar rounds up',
);
assert.deepEqual(
  getHourlyRange(hours(1, 1, 100, 1049), null),
  amount(1_000),
  'under half a dollar rounds down',
);

const weekly: Schedule = { kind: 'weekly', anchor: 0, monthDays: [] };
const pay = { schedule: weekly, amount: amount(72_000), hourly: hours(32) };
assert.deepEqual(settleHourly(pay).hourly, hours(32));
assert.equal(
  settleHourly({ ...pay, amount: amount(80_000) }).hourly,
  null,
  'a change to only the amount drops the hours',
);
assert.equal(
  settleHourly({ ...pay, schedule: { ...weekly, kind: 'monthly' } }).hourly,
  null,
);
assert.equal(
  settleHourly({ ...pay, schedule: { ...weekly, kind: 'once' } }).hourly,
  null,
);
assert.equal(
  settleHourly({ schedule: weekly, amount: amount(72_000) }).hourly,
  null,
  'a pay saved before hours existed reads as null',
);

assert.deepEqual(
  readHoursDraft({ rate: '22.50', low: '32.5', high: '40', keep: '85' }),
  { rateCents: 2250, minutesLow: 1950, minutesHigh: 2400, keepPercent: 85 },
);
assert.equal(
  readHoursDraft({ rate: '22.50', low: '40', high: '28', keep: '85' }),
  null,
);
assert.deepEqual(
  readHoursDraft(toHoursDraft(hours(28, 40, 80))),
  hours(28, 40, 80),
);

console.log('Runway hourly pay: all cases pass.');
