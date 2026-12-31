import assert from 'node:assert/strict';

import {
  priceMetric,
  USAGE_METRICS,
} from '../../functions/src/firebaseUsage/pricing.ts';
import {
  buildSpikePush,
  CPU_FLOOR_VCPU_SECONDS,
  CPU_GROWTH_FLOOR,
  judgeMetric,
  planAlerts,
  RTDB_DOWNLOAD_FLOOR_BYTES,
  SPIKE_METRICS,
  type SpikeFlag,
} from '../../functions/src/firebaseUsage/usageSpikes.ts';

const RTDB_BYTES = [
  336326, 549310, 1034479, 8061471, 292206776, 83529668, 14100599, 21710063,
  2557768398,
];
const CPU_SECONDS = [
  17326, 17609, 19871, 22149, 12161, 12804, 13182, 10895, 13258, 17156, 29732,
  18031, 17755, 14741, 15778, 24277, 22731, 34335, 19415, 16418, 14758, 32784,
  24334, 32279, 39416, 23422, 22603, 16634, 23044, 30437,
];
const DAY_MS = 86_400_000;

const flaggedDays = (series: number[], floor: number, firstDay: number) =>
  series.flatMap((_, index) =>
    judgeMetric('x', series.slice(0, index + 1), floor).status === 'flag'
      ? [new Date(firstDay + index * DAY_MS).toISOString().slice(5, 10)]
      : [],
  );

// Realtime Database: 12-20 to 12-28, only the last day is a spike (12-24's 292 MB is under the free amount).
const rtdb = judgeMetric(
  'rtdb-download',
  RTDB_BYTES,
  RTDB_DOWNLOAD_FLOOR_BYTES,
);
assert.equal(rtdb.status, 'flag');
assert.equal(rtdb.flag?.reason, 'spike');
assert.deepEqual(
  flaggedDays(RTDB_BYTES, RTDB_DOWNLOAD_FLOOR_BYTES, Date.UTC(2026, 11, 20)),
  ['12-28'],
);

// Function CPU, 11-30 to 12-29: one spike, and no alert for a day only 1.9 times normal.
assert.deepEqual(
  flaggedDays(CPU_SECONDS, CPU_FLOOR_VCPU_SECONDS, Date.UTC(2026, 10, 30)),
  ['12-17'],
);

// The same month's slow climb (16,443 to 26,834 a day) is told, though no week was 1.5 times the last.
const climb = judgeMetric(
  'functions-cpu',
  [...CPU_SECONDS.slice(0, 7), ...CPU_SECONDS.slice(2)],
  CPU_FLOOR_VCPU_SECONDS,
  CPU_GROWTH_FLOOR,
);
assert.equal(climb.days, 35);
assert.equal(climb.flag?.reason, 'monthGrowth');
assert.equal(
  buildSpikePush([climb.flag!]).body,
  'Function CPU time averaged 26,834 vCPU-seconds a day this week, about 1.6 times four weeks ago.',
);

// Too few earlier days: no alert.
assert.equal(
  judgeMetric('x', [1, 1, 1, 1, 1, 1, 500_000_000], 100).status,
  'too-short',
);

// The floor holds back a big ratio on a tiny number.
assert.equal(
  judgeMetric('x', [...Array.from({ length: 14 }, () => 10), 900], 1000).status,
  'ok',
);
assert.equal(
  judgeMetric('x', [...Array.from({ length: 14 }, () => 10), 1500], 1000).flag
    ?.reason,
  'spike',
);

// Exactly twice the median flags; just under does not.
const flat = Array.from({ length: 14 }, () => 100_000);
assert.equal(judgeMetric('x', [...flat, 200_000], 1000).status, 'flag');
assert.equal(judgeMetric('x', [...flat, 199_999], 1000).status, 'ok');

// Slow growth: a week 1.5 times the one before flags, without any single day doubling.
const climbing = [
  ...Array.from({ length: 8 }, () => 100_000),
  ...Array.from({ length: 7 }, () => 150_000),
];
const growth = judgeMetric('x', climbing, 1000);
assert.equal(growth.flag?.reason, 'growth');
assert.equal(growth.flag?.baseline, 100_000);
assert.equal(
  judgeMetric(
    'x',
    [
      ...Array.from({ length: 8 }, () => 100_000),
      ...Array.from({ length: 7 }, () => 140_000),
    ],
    1000,
  ).status,
  'ok',
);
assert.equal(judgeMetric('x', climbing, 1_000_000).status, 'ok');

// Gaps read as zero and never divide by it.
assert.equal(
  judgeMetric('x', [...Array.from({ length: 14 }, () => 0), 5000], 1000).flag
    ?.reason,
  'spike',
);

// Telling again: a metric flagged the day before is told only when it got worse than what was told.
const flag = (id: string, latest: number): SpikeFlag => ({
  id,
  reason: 'spike',
  latest,
  baseline: 100,
});
const first = planAlerts([flag('a', 1000), flag('b', 500)], {}, '2026-12-28');
assert.deepEqual(
  first.announce.map((item) => item.id),
  ['a', 'b'],
);
const second = planAlerts(
  [flag('a', 1100), flag('b', 900), flag('c', 50)],
  first.memos,
  '2026-12-29',
);
assert.deepEqual(
  second.announce.map((item) => item.id),
  ['b', 'c'],
  'a is 1.1 times what was told; b is 1.8 times',
);
assert.equal(
  second.memos['a:spike'].toldValue,
  1000,
  'a keeps the figure the person was told',
);
const third = planAlerts([flag('a', 1300)], second.memos, '2026-12-30');
assert.deepEqual(
  third.announce.map((item) => item.id),
  ['a'],
  '1.3 times what was told on the 28th',
);
const afterGap = planAlerts([flag('a', 1000)], third.memos, '2026-12-31');
assert.deepEqual(
  afterGap.announce.map((item) => item.id),
  [],
  'flagged the day before at the same level',
);
const returned = planAlerts([flag('a', 1000)], afterGap.memos, '2027-01-02');
assert.deepEqual(
  returned.announce.map((item) => item.id),
  ['a'],
  'a day without a flag in between tells it again',
);
assert.deepEqual(planAlerts([], afterGap.memos, '2027-01-08').memos, {});
const climbFlag = (latest: number): SpikeFlag => ({
  ...flag('a', latest),
  reason: 'monthGrowth',
});
const toldClimb = planAlerts([climbFlag(1000)], {}, '2026-12-20').memos;
const quietDay = planAlerts([], toldClimb, '2026-12-22').memos;
assert.equal(
  planAlerts([climbFlag(1050)], quietDay, '2026-12-24').announce.length,
  0,
  'a climb that dips under the line and returns within the week is not told twice',
);
assert.equal(
  planAlerts([climbFlag(1050)], quietDay, '2026-12-29').announce.length,
  1,
);
assert.deepEqual(
  planAlerts([flag('toString', 9)], {}, '2026-12-31').announce.length,
  1,
);

// A big spike never hides the climb that follows it, and a quiet climb never hides a spike.
const bigSpike = planAlerts([flag('a', 2_560)], {}, '2026-12-01').memos;
const afterSpike = planAlerts([climbFlag(1000)], bigSpike, '2026-12-02');
assert.equal(afterSpike.announce.length, 1);
assert.equal(
  planAlerts([climbFlag(1000)], afterSpike.memos, '2026-12-03').announce.length,
  0,
);
assert.equal(
  planAlerts([flag('a', 1040)], afterSpike.memos, '2026-12-04').announce.length,
  1,
);

// A day of missing data in the week before never makes a normal week a climb.
assert.equal(
  judgeMetric(
    'x',
    [
      ...Array.from({ length: 4 }, () => 100_000),
      0,
      0,
      0,
      ...Array.from({ length: 7 }, () => 100_000),
    ],
    1000,
  ).status,
  'ok',
);

// December's compute line prices near its bill, $6.29.
const cpuSpec = USAGE_METRICS.find((spec) => spec.id === 'functions-cpu')!;
const cpuLine = priceMetric({
  spec: cpuSpec,
  daily: [597_491],
  daysElapsed: 29,
  daysInMonth: 31,
});
assert.ok(Math.abs(cpuLine.monthToDateCostUsd - 6.29) < 0.02);

// The words.
const words = buildSpikePush([
  {
    id: 'rtdb-download',
    reason: 'spike',
    latest: 2_557_768_398,
    baseline: 11_081_035,
  },
]);
assert.equal(
  words.body,
  'Realtime Database downloads were 2.6 GB yesterday, about 230 times normal.',
);
const many = buildSpikePush(
  SPIKE_METRICS.slice(0, 4).map((metric) => ({
    id: metric.id,
    reason: 'spike' as const,
    latest: metric.floor * 3,
    baseline: metric.floor,
  })),
);
assert.ok(many.body.endsWith('2 more also changed.'), many.body);
assert.equal(many.body.split('. ').length, 3, 'two named, then the count');
const growing = buildSpikePush([
  { id: 'functions-calls', reason: 'growth', latest: 30_000, baseline: 15_000 },
]);
assert.equal(growing.title, 'Google usage is climbing');
assert.equal(
  growing.body,
  'Function requests averaged 30,000 a day this week, about 2 times the week before.',
);

console.log('usage spike checks passed');
