import assert from 'node:assert/strict';

import type { ComingDay } from '../../src/apps/runway/engine/comingDays.ts';
import {
  planStretches,
  resolveVersion,
} from '../../src/apps/runway/engine/resolve.ts';
import {
  getChangeSpan,
  getPayStartOptions,
  getStartOn,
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

// A saved change on Feb 13th, then another made from around it, for each kind's money field.
const later = utc(2, 13);
interface Money {
  amount?: number;
  funding?: { amount: number };
  targetCents?: number;
}
const pickMoney = ({ funding, targetCents }: Money): Money =>
  targetCents === undefined ? { funding } : { funding, targetCents };
const KINDS: Record<string, (cents: number) => Money> = {
  pay: (cents: number) => ({ amount: cents }),
  bill: (cents: number) => ({ amount: cents }),
  envelope: (cents: number) => ({ funding: { amount: cents } }),
  goal: (cents: number) => ({ funding: { amount: cents }, targetCents: cents }),
};
Object.entries(KINDS).forEach(([kind, money]) => {
  const first = {
    ...base,
    payload: { ...money(214_000), name: 'Old' } as Money & { name: string },
  };
  const saved = [
    first,
    {
      ...base,
      id: 'v2',
      createdAt: 2,
      effectiveFrom: later,
      payload: { ...money(230_000), name: 'New' } as Money & { name: string },
    },
  ];
  const save = (effectiveFrom: number, effectiveUntil: number | null) => {
    const inForce = resolveVersion(saved, 'pay', effectiveFrom)!.payload;
    // The form's baseline: the opening payload with the money in force on the start.
    const held: Money & { name: string } = {
      ...first.payload,
      ...('funding' in inForce
        ? pickMoney(inForce)
        : { amount: inForce.amount }),
    };
    const plan = planStretches(
      saved,
      'pay',
      { effectiveFrom, effectiveUntil },
      held,
      { ...held, ...money(250_000) },
    );
    const versions = [
      ...saved,
      ...plan.written.map((stretch, index) => ({
        ...base,
        ...stretch,
        id: `new-${index}`,
        createdAt: 3,
      })),
    ];
    const on = (date: number) => {
      const { payload } = resolveVersion(versions, 'pay', date)!;
      return [
        'funding' in payload ? payload.funding!.amount : payload.amount,
        payload.name,
      ];
    };
    return { on, replaced: plan.replaced.map((entry) => entry.effectiveFrom) };
  };

  const after = save(utc(2, 27), null);
  assert.deepEqual(after.on(utc(2, 20)), [230_000, 'New'], `${kind}: earlier`);
  assert.deepEqual(after.on(utc(3, 1)), [250_000, 'New'], `${kind}: from on`);
  assert.deepEqual(after.replaced, [], `${kind}: nothing later to replace`);

  const before = save(utc(1, 22), null);
  assert.deepEqual(before.on(utc(1, 8)), [214_000, 'Old'], `${kind}: earlier`);
  assert.deepEqual(
    before.on(utc(3, 1)),
    [250_000, 'New'],
    `${kind}: replaces the later amount and keeps its other field`,
  );
  assert.deepEqual(before.replaced, [later], `${kind}: and says which`);

  const bounded = save(utc(1, 22), utc(2, 5));
  assert.deepEqual(bounded.on(utc(2, 6)), [214_000, 'Old'], `${kind}: back`);
  assert.deepEqual(bounded.on(utc(3, 1)), [230_000, 'New'], `${kind}: kept`);
  assert.deepEqual(bounded.replaced, []);
});

const startOn = (
  from: FromWhenValue,
  presetDayKey: string | null,
  hasPickedWhen: boolean,
) => getStartOn(from, { today, days, presetDayKey, hasPickedWhen });
assert.equal(startOn(INITIAL_FROM_WHEN, 'day-22', false), utc(1, 22));
assert.equal(startOn(INITIAL_FROM_WHEN, 'day-22', true), today);
assert.equal(startOn(INITIAL_FROM_WHEN, null, false), today);
assert.equal(
  startOn(
    { ...INITIAL_FROM_WHEN, choice: 'date', date: '2027-02-27' },
    null,
    true,
  ),
  utc(2, 27),
);
assert.equal(
  startOn(
    { ...INITIAL_FROM_WHEN, choice: 'fromDay', dayKey: 'day-36' },
    null,
    true,
  ),
  utc(1, 36),
);

console.log('runwayPayStart: ok');
