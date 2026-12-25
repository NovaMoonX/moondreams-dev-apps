import assert from 'node:assert/strict';

import type { ComingDay } from '../../src/apps/runway/engine/comingDays.ts';
import {
  planStretches,
  resolveVersion,
} from '../../src/apps/runway/engine/resolve.ts';
import {
  getChangeSpan,
  getPayStartOptions,
  INITIAL_FROM_WHEN,
  type FromWhenValue,
} from '../../src/apps/runway/utils/fromWhen.ts';

const utc = (month: number, day: number) => Date.UTC(2027, month - 1, day);
const today = utc(1, 1);
const days: ComingDay[] = [8, 22, 36, 50].map((day) => ({
  dayKey: `day-${day}`,
  payLineId: 'pay',
  sourceId: null,
  on: utc(1, day),
  sourceName: null,
  payLineName: 'Paycheck',
  amount: { lowCents: 200_000, highCents: 200_000 },
  stanceOverride: null,
}));
const base = {
  id: 'v1',
  itemId: 'pay',
  effectiveFrom: Date.UTC(2026, 0, 1),
  effectiveUntil: null,
  createdAt: 1,
  payload: { cents: 200_000 },
};

/** What each coming pay brings once the answer is saved as the change flow writes it. */
const getPays = (from: FromWhenValue, presetDayKey: string | null) => {
  const { span } = getChangeSpan(from, { today, days, presetDayKey });
  assert.equal(span?.kind, 'version');
  if (span?.kind !== 'version') return [];
  const { written } = planStretches([base], 'pay', span, base.payload, {
    cents: 120_000,
  });
  const versions = [
    base,
    ...written.map((stretch, index) => ({
      ...base,
      ...stretch,
      id: `new-${index}`,
      createdAt: 2,
    })),
  ];
  return days.map(
    (day) => resolveVersion(versions, 'pay', day.on)?.payload.cents,
  );
};

const getOptions = (
  from: FromWhenValue,
  presetDayKey: string | null,
  isOnce = false,
) => getPayStartOptions({ days, from, presetDayKey, today, isOnce });

const [justThis, onward] = getOptions(INITIAL_FROM_WHEN, 'day-22').options;
assert.match(onward.label, /^From\sJan\s22nd.*\son$/);
assert.match(justThis.label, /^Just\sJan\s22nd/);
assert.deepEqual(
  getPays(onward.from, 'day-22'),
  [200_000, 120_000, 120_000, 120_000],
  'a change from a later pay on leaves every earlier pay as it was',
);
assert.deepEqual(
  getPays(justThis.from, 'day-22'),
  [200_000, 120_000, 200_000, 200_000],
  'just a later pay changes that pay alone',
);
assert.deepEqual(
  getPays(onward.from, null),
  getPays(onward.from, 'day-22'),
  'a kept answer still means its pay once the door is gone',
);
assert.equal(getOptions(justThis.from, null).chosen, 'stretch');

const [, fromNext] = getOptions(INITIAL_FROM_WHEN, null).options;
assert.match(
  fromNext.label,
  /^From\sJan\s8th.*\son$/,
  'no door is the next pay',
);
assert.deepEqual(
  getPays(fromNext.from, null),
  [120_000, 120_000, 120_000, 120_000],
);

const once = getOptions(INITIAL_FROM_WHEN, 'day-36', true).options;
assert.equal(once.length, 1, 'a one-time pay has one answer');
assert.match(once[0].label, /^Just\sFeb\s5th/);

console.log('runwayPayStart: ok');
