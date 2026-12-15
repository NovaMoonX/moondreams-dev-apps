import assert from 'node:assert/strict';

import {
  formatDateOrdinal,
  formatDateShortUTC,
  formatNearDay,
  formatNearDayUTC,
  formatTimeAgo,
} from '../../src/utils/formatUtils.ts';

const NOW = new Date(2026, 10, 23, 15, 30, 0).getTime();
const MIN = 60_000;
const HOUR = 60 * MIN;
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 10, day, hour, minute).getTime();

assert.equal(formatTimeAgo(NOW - 20_000, NOW), 'Just now');
assert.equal(formatTimeAgo(NOW + 5 * MIN, NOW), 'Just now');
assert.equal(formatTimeAgo(NOW - 5 * MIN, NOW), '5 min ago');
assert.equal(formatTimeAgo(NOW - 59 * MIN, NOW), '59 min ago');
assert.equal(formatTimeAgo(NOW - 2 * HOUR, NOW), '2 hr ago');
assert.equal(formatTimeAgo(at(23, 0, 5), NOW), '15 hr ago');
assert.match(formatTimeAgo(at(22, 15, 15), NOW), /^Yesterday at .*3:15/);
assert.match(formatTimeAgo(at(22, 23, 0), NOW), /^Yesterday at /);
assert.equal(formatTimeAgo(at(21, 9), NOW), '2 days ago');
assert.equal(formatTimeAgo(at(17, 9), NOW), '6 days ago');
assert.equal(formatTimeAgo(at(16, 9), NOW), formatDateOrdinal(at(16, 9)));
assert.equal(formatTimeAgo(NOW - 20_000, NOW, true), 'just now');
assert.match(formatTimeAgo(at(22, 15, 15), NOW, true), /^yesterday at /);
assert.equal(formatTimeAgo(NOW - 5 * MIN, NOW, true), '5 min ago');

const DAY = 86_400_000;
const TODAY = Date.UTC(2026, 11, 15);
assert.equal(formatNearDayUTC(TODAY, TODAY), 'today');
assert.equal(formatNearDayUTC(TODAY + DAY, TODAY), 'tomorrow');
assert.equal(formatNearDayUTC(TODAY - DAY, TODAY), 'yesterday');
assert.equal(formatNearDayUTC(TODAY + 2 * DAY, TODAY), 'in 2 days');
assert.equal(formatNearDayUTC(TODAY + 3 * DAY, TODAY), 'in 3 days');
assert.equal(
  formatNearDayUTC(TODAY + 4 * DAY, TODAY),
  formatDateShortUTC(TODAY + 4 * DAY),
);
assert.equal(formatNearDayUTC(TODAY - 3 * DAY, TODAY), '3 days ago');
assert.equal(
  formatNearDayUTC(TODAY - 4 * DAY, TODAY, () => 'Dec 11th'),
  'Dec 11th',
);
assert.equal(formatNearDay(at(25, 23, 30), at(23, 0, 10)), 'in 2 days');
assert.equal(formatNearDay(at(23, 23, 59), at(23, 0, 1)), 'today');
assert.equal(formatNearDay(at(22, 1), NOW), 'yesterday');

console.log('check:time-ago passed');
