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
import {
  DATA_GROUPS,
  editFields,
  getPayloadKeys,
  holdUntouched,
  openFields,
  rebaseChange,
  showFields,
  withFields,
  type FollowedKind,
} from '../../src/apps/runway/utils/startFields.ts';
import {
  MAX_DAY_EDITS,
  cancelDayEdit,
  clearDayItem,
  editDay,
  keepsForItem,
  listTakenDays,
  needsConnection,
} from '../../src/apps/runway/utils/dayEdits.ts';
import { hasOwnChoices } from '../../src/apps/runway/engine/moved.ts';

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

// Whatever one field the person touches, and whenever the change starts, saving writes only that
// field's group over the later stored change to every field.
type Fields = Record<string, unknown>;
const getStored = (kind: FollowedKind, value: string) =>
  Object.fromEntries(
    getPayloadKeys<Fields>(kind).map((key) => [key, `${String(key)} ${value}`]),
  );
const DATA_PAYLOAD: Record<string, Record<string, number>> = {
  pay: { amount: 0, stanceOverride: 0, hourly: 0 },
  bill: { amount: 0, stanceOverride: 0 },
  envelope: { funding: 0, maxCents: 1, refillBelow: 2 },
  goal: { funding: 0, targetCents: 1 },
};
const dates = [today, utc(1, 22), utc(2, 12), later, utc(2, 27), utc(4, 1)];

(Object.keys(DATA_GROUPS) as FollowedKind[]).forEach((kind) => {
  const groups = DATA_GROUPS[kind] as readonly (readonly string[])[];
  const versions = [
    { ...base, payload: getStored(kind, 'now') as Fields },
    {
      ...base,
      id: 'v2',
      createdAt: 2,
      effectiveFrom: later,
      payload: getStored(kind, 'later') as Fields,
    },
  ];
  const startData = Object.fromEntries(
    groups.flat().map((key) => [key, `${key} opened`]),
  ) as Fields;

  groups.forEach((keys, group) =>
    keys.forEach((field) => {
      [today, utc(1, 22), later, utc(2, 27)].forEach((start) => {
        const inForce = resolveVersion(versions, 'pay', start)!.payload;
        const inForceData = Object.fromEntries(
          groups.flat().map((key) => [key, `${key} on ${start}`]),
        ) as Fields;
        const state = editFields<Fields>(
          openFields<Fields>(undefined, startData, groups),
          (shown) => ({ ...shown, [field]: 'typed' }),
          { startData, inForce: inForceData, groups },
        );
        // A kept draft comes back touched in the same group and nowhere else.
        const reopened = openFields(state.data, startData, groups);
        assert.deepEqual(reopened.typed, state.typed, `${kind} ${field}`);
        const shown = showFields(reopened, inForceData, groups);
        groups.forEach((own) =>
          own.forEach((key) =>
            assert.equal(
              shown[key],
              key === field ? 'typed' : inForceData[key],
              `${kind} ${field}: ${key} follows the start`,
            ),
          ),
        );

        const current = { ...versions[0].payload, ...inForce };
        // The form's build is made to disagree on every field, so only the hold can keep them.
        const built = Object.fromEntries(
          Object.entries(current).map(([key, value]) => [
            key,
            DATA_PAYLOAD[kind][key] === group
              ? 'typed'
              : key === 'refillBelow' && group === 1
                ? value
                : 'rebuilt',
          ]),
        );
        const candidate = holdUntouched<Fields>(
          kind,
          built,
          current,
          state.typed,
        );
        const plan = planStretches(
          versions,
          'pay',
          { effectiveFrom: start, effectiveUntil: null },
          current,
          candidate,
        );
        const after = [
          ...versions,
          ...plan.written.map((stretch, index) => ({
            ...base,
            ...stretch,
            id: `new-${index}`,
            createdAt: 3,
          })),
        ];
        dates.forEach((date) => {
          const was = resolveVersion(versions, 'pay', date)!.payload;
          const is = resolveVersion(after, 'pay', date)!.payload;
          Object.keys(was)
            .filter((key) => DATA_PAYLOAD[kind][key] !== group)
            .forEach((key) =>
              assert.equal(
                is[key],
                was[key],
                `${kind} ${field} from ${start}: ${key} on ${date}`,
              ),
            );
        });
      });
    }),
  );
});

// $50 today with $80 stored from March: only the limit is changed, then March is picked.
const envelope = [
  { ...base, payload: { funding: 5_000, maxCents: 0 } },
  {
    ...base,
    id: 'v2',
    createdAt: 2,
    effectiveFrom: utc(3, 1),
    payload: { funding: 8_000, maxCents: 0 },
  },
];
const opened = { amount: '50', max: '' };
const limitGroups = [['amount'], ['max']] as const;
const limited = editFields<typeof opened>(
  openFields<typeof opened>(undefined, opened, limitGroups),
  (shown) => ({ ...shown, max: '900' }),
  { startData: opened, inForce: opened, groups: limitGroups },
);
const onMarch = showFields(limited, { amount: '80', max: '' }, limitGroups);
assert.deepEqual(onMarch, { amount: '80', max: '900' });
const marchCurrent = envelope[1].payload;
assert.deepEqual(
  planStretches(
    envelope,
    'pay',
    { effectiveFrom: utc(3, 1), effectiveUntil: null },
    marchCurrent,
    holdUntouched(
      'envelope',
      { funding: 5_000, maxCents: 90_000 },
      withFields(envelope[0].payload, marchCurrent, ['funding', 'maxCents']),
      limited.typed,
    ),
  ).written.map(({ payload }) => payload),
  [{ funding: 8_000, maxCents: 90_000 }],
);

// A day with its own amount keeps it: change another field for just this pay, then from this pay
// on. The form opened on that day shows its own figures, so only the change is carried.
const dayOn = utc(1, 22);
const chosen = { kind: 'chosen', dayKeys: ['jan22'] };
const every = { kind: 'everyIncomeDay' };
const money = (cents: number, cadence: object) => ({
  funding: { amount: { kind: 'exact', cents }, cadence },
  priority: 'should',
});
(['envelope', 'goal'] as const).forEach((kind) => {
  const stored = [
    { ...base, payload: money(150_000, every) },
    {
      ...base,
      id: 'v2',
      createdAt: 2,
      effectiveFrom: later,
      payload: money(160_000, every),
    },
  ];
  const own = money(170_000, chosen);
  const ongoing = resolveVersion(stored, 'pay', dayOn)!.payload;

  const justThis = rebaseChange(own, own, { ...own, priority: 'must' });
  assert.deepEqual(
    justThis.candidate,
    { ...own, priority: 'must' },
    `${kind}: just this pay keeps the day's amount`,
  );
  // From the Plan door the form shows the ongoing figures, and still only the change is stored.
  assert.deepEqual(
    rebaseChange(own, ongoing, { ...ongoing, priority: 'must' }).candidate,
    { ...own, priority: 'must' },
    `${kind}: the plan's door keeps the day's amount`,
  );

  [{ ...own, priority: 'want' }, money(180_000, chosen)].forEach((typed) => {
    const onward = rebaseChange(ongoing, own, typed);
    const { written } = planStretches(
      stored,
      'pay',
      { effectiveFrom: dayOn, effectiveUntil: null },
      onward.current,
      onward.candidate,
    );
    const after = [
      ...stored,
      ...written.map((stretch, index) => ({
        ...base,
        ...stretch,
        id: `new-${index}`,
        createdAt: 3,
      })),
    ];
    const isAmount = typed.priority === own.priority;
    [dayOn, later, utc(4, 1)].forEach((date) =>
      assert.deepEqual(
        resolveVersion(after, 'pay', date)!.payload.funding,
        isAmount
          ? money(180_000, every).funding
          : resolveVersion(stored, 'pay', date)!.payload.funding,
        `${kind}: from this pay on, ${date}`,
      ),
    );
  });
});

// A bill's or pay's own amount for one day is a stretch of its own; changing another field there
// and then from that day on leaves both that day's amount and the later ones.
(['bill', 'pay'] as const).forEach((kind) => {
  const oneDay = { effectiveFrom: dayOn, effectiveUntil: utc(1, 23) };
  const stored = [
    { ...base, payload: { amount: 100, stanceOverride: 'a' } },
    {
      ...base,
      id: 'v2',
      createdAt: 2,
      ...oneDay,
      payload: { amount: 170, stanceOverride: 'a' },
    },
    {
      ...base,
      id: 'v3',
      createdAt: 3,
      effectiveFrom: later,
      payload: { amount: 160, stanceOverride: 'a' },
    },
  ];
  const own = resolveVersion(stored, 'pay', dayOn)!.payload;
  const save = (
    versions: typeof stored,
    span: { effectiveFrom: number; effectiveUntil: number | null },
    stanceOverride: string,
  ) => [
    ...versions,
    ...planStretches(versions, 'pay', span, own, {
      ...own,
      stanceOverride,
    }).written.map((stretch, index) => ({
      ...base,
      ...stretch,
      id: `${stanceOverride}-${index}`,
      createdAt: stanceOverride === 'b' ? 4 : 5,
    })),
  ];
  const after = save(
    save(stored, oneDay, 'b'),
    { effectiveFrom: dayOn, effectiveUntil: null },
    'c',
  );
  [today, dayOn, utc(1, 23), later].forEach((date) =>
    assert.equal(
      resolveVersion(after, 'pay', date)!.payload.amount,
      resolveVersion(stored, 'pay', date)!.payload.amount,
      `${kind}: ${date}`,
    ),
  );
});

// "From this pay on" means this pay too: the changed fields take the new value on a day with its
// own payload, and cancelling a change takes out only its own part, whatever order it is done in.
type Day = Parameters<typeof editDay>[0];
const EMPTY = {
  pairings: null,
  holdResolutions: {},
  payloads: {},
  billCents: {},
  horizonCents: null,
  planEdits: null,
};
(['envelope', 'goal'] as const).forEach((kind) => {
  const ongoing = money(150_000, every) as never;
  const own = { ...money(170_000, chosen), priority: 'must' };
  const start: Day = { payloads: { a: own as never }, planEdits: null };
  type Fields = { funding: { cadence: object }; priority: string };
  type Change = (shown: Fields) => Fields;
  let plan = ongoing as Fields;
  const save = (day: Day, changeId: string, change: Change) => {
    const current = (day.payloads.a ?? plan) as unknown as Fields;
    const candidate = change(current);
    plan = rebaseChange(plan, current, candidate).candidate;
    return editDay(day, {
      changeId,
      itemId: 'a',
      current: current as never,
      candidate: candidate as never,
      planned: plan as never,
    })!;
  };
  const amountTo =
    (cents: number): Change =>
    (shown) => ({ ...shown, ...money(cents, shown.funding.cadence) });
  const priorityTo =
    (priority: string): Change =>
    (shown) => ({ ...shown, priority });
  // money() resets the priority, so the amount alone keeps the shown one.
  const onlyAmount =
    (cents: number): Change =>
    (shown) => ({ ...amountTo(cents)(shown), priority: shown.priority });
  const amount = onlyAmount(180_000);
  const later = onlyAmount(190_000);

  const one = save(start, 'A', amount);
  assert.deepEqual(
    one.payloads.a,
    { ...money(180_000, chosen), priority: 'must' },
    `${kind}: the day takes the change`,
  );
  assert.deepEqual(cancelDayEdit(one, 'A').payloads, start.payloads);

  // Two edits of one day, cancelled in either order, end where the day started.
  [
    [amount, 'amount'],
    [priorityTo('want'), 'priority'],
  ].forEach(([first, firstField]) => {
    [
      [later, 'amount'],
      [priorityTo('should'), 'priority'],
    ].forEach(([second, secondField]) => {
      plan = ongoing;
      const both = save(
        save(start, 'A', first as Change),
        'B',
        second as Change,
      );
      const olderFirst = cancelDayEdit(both, 'A');
      const newerFirst = cancelDayEdit(both, 'B');
      [cancelDayEdit(olderFirst, 'B'), cancelDayEdit(newerFirst, 'A')].forEach(
        (day) => {
          assert.deepEqual(day.payloads, start.payloads, `${kind}: restored`);
          assert.deepEqual(day.planEdits, []);
        },
      );
      if (firstField === secondField)
        assert.deepEqual(
          olderFirst.payloads,
          both.payloads,
          `${kind}: the newer edit keeps its figure`,
        );
    });
  });

  // Nothing of its own left: the entry goes, and a later change is still noted on the day.
  const alone: Day = {
    payloads: { a: money(170_000, every) as never },
    planEdits: null,
  };
  plan = ongoing;
  const gone = save(alone, 'A', amount);
  assert.deepEqual(gone.payloads, {}, `${kind}: nothing of its own is left`);
  assert.deepEqual(cancelDayEdit(gone, 'A').payloads, alone.payloads);
  const after = save(gone, 'B', later);
  [
    cancelDayEdit(cancelDayEdit(after, 'A'), 'B'),
    cancelDayEdit(cancelDayEdit(after, 'B'), 'A'),
  ].forEach((day) => assert.deepEqual(day.payloads, alone.payloads));
  // A day changed by hand since keeps that newer choice.
  const byHand: Day = { ...one, payloads: { a: money(1, chosen) as never } };
  assert.deepEqual(cancelDayEdit(byHand, 'A').payloads, byHand.payloads);

  // Back to the plan after a change: cancelling it later must not bring the old figure back.
  const back = clearDayItem(one, 'a');
  assert.deepEqual(back, { payloads: {}, planEdits: [] });
  assert.deepEqual(cancelDayEdit(back, 'A').payloads, {});

  // History alone still counts, so it moves with its payday.
  assert.deepEqual(gone.payloads, {});
  assert.equal(keepsForItem(gone, 'a'), true);
  assert.equal(hasOwnChoices({ ...EMPTY, ...gone }), true);

  // A second phone's hold: nothing of its own here means no day write at all, and a day that
  // does take the change is read live, so the hold and figures on it stay.
  const theirs = {
    ...EMPTY,
    holdResolutions: { h: { choice: 'keep' } as never },
    billCents: { bill: 4_200 },
  };
  assert.equal(keepsForItem(theirs, 'a'), false);
  const change = {
    changeId: 'C',
    itemId: 'a',
    current: ongoing,
    candidate: money(180_000, every) as never,
    planned: money(180_000, every) as never,
  };
  assert.equal(editDay(theirs, change), null);
  const taken = editDay({ ...theirs, payloads: start.payloads }, change)!;
  assert.deepEqual(taken.holdResolutions, theirs.holdResolutions);
  assert.deepEqual(taken.billCents, theirs.billCents);

  const many = Array.from({ length: MAX_DAY_EDITS + 3 }).reduce<Day>(
    (day, _, index) => {
      plan = ongoing;
      return save(day, `n${index}`, onlyAmount(200_000 + index));
    },
    { ...start, planEdits: [{ ...one.planEdits![0], itemId: 'other' }] },
  );
  assert.equal(
    many.planEdits!.filter((edit) => edit.itemId === 'a').length,
    MAX_DAY_EDITS,
  );
  assert.equal(many.planEdits![0].itemId, 'other');
});

// The pay a change starts on takes it wherever the start day came from; the door's pay too when
// the change covers it.
const coming = [
  { dayKey: 'a', on: utc(1, 8) },
  { dayKey: 'b', on: dayOn },
  { dayKey: 'c', on: utc(2, 5) },
];
const takenFrom = (effectiveFrom: number, preset: string | null) =>
  listTakenDays(coming, { effectiveFrom, effectiveUntil: null }, preset).map(
    ({ dayKey }) => dayKey,
  );
assert.deepEqual(takenFrom(dayOn, null), ['b']);
assert.deepEqual(takenFrom(today, 'b'), ['b']);
assert.deepEqual(takenFrom(today, null), []);
assert.deepEqual(takenFrom(utc(2, 5), 'b'), ['c']);

// Only a save that reads the server first needs a connection.
const plain = {
  isOneDay: false,
  isEvent: false,
  isLinked: false,
  hasFollowUp: false,
  carried: 0,
  takenDays: 0,
};
assert.equal(needsConnection(plain), false);
[
  { isOneDay: true },
  { isEvent: true },
  { isLinked: true },
  { hasFollowUp: true },
  { carried: 1 },
  { takenDays: 1 },
].forEach((change) =>
  assert.equal(needsConnection({ ...plain, ...change }), true),
);

// A bill's or pay's own amount for one day is a version, so a change from that day on takes it.
(['bill', 'pay'] as const).forEach((kind) => {
  const stored = [
    { ...base, payload: { amount: 100, stanceOverride: 'a' } },
    {
      ...base,
      id: 'v2',
      createdAt: 2,
      effectiveFrom: dayOn,
      effectiveUntil: utc(1, 23),
      payload: { amount: 170, stanceOverride: 'own' },
    },
  ];
  const own = stored[1].payload;
  [{ amount: 180 }, { stanceOverride: 'b' }].forEach((change) => {
    const { written } = planStretches(
      stored,
      'pay',
      { effectiveFrom: dayOn, effectiveUntil: null },
      own,
      { ...own, ...change },
    );
    const after = [
      ...stored,
      ...written.map((stretch, index) => ({
        ...base,
        ...stretch,
        id: `taken-${index}`,
        createdAt: 3,
      })),
    ];
    assert.deepEqual(
      resolveVersion(after, 'pay', dayOn)!.payload,
      { ...own, ...change },
      `${kind}: that day takes the change and keeps the rest`,
    );
    // Cancelling writes nothing over the versions that were there, so the day reads as before.
    assert.deepEqual(resolveVersion(stored, 'pay', dayOn)!.payload, own);
  });
});

console.log('runwayPayStart: ok');
