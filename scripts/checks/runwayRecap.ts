import assert from 'node:assert/strict';

import {
  buildRecap,
  createRecapHold,
  buildSnapshot,
  keepSnapshots,
  toRecapCards,
  toRecapDay,
} from '../../src/apps/runway/recap/buildRecap.ts';
import { toRecapPlanChanges } from '../../src/apps/runway/recap/planChanges.ts';
import type { OpenChange, OpenVersion } from '../../src/apps/runway/types.ts';
import type { HomeCard } from '../../src/apps/runway/utils/homeCards.ts';
import type {
  Recap,
  RecapCard,
  RecapFigures,
  RecapInput,
  RecapSnapshot,
} from '../../src/apps/runway/recap/types.ts';

const DAY = 86_400_000;
const utc = (month: number, day: number, hour = 0, minute = 0) =>
  Date.UTC(2026, month - 1, day, hour, minute);
const flat = (text: string) => text.replace(/\u00a0/g, ' ');
const says = (changes: Recap['changed']) =>
  changes.map(({ title, detail }) =>
    flat(detail === null ? title : `${title} | ${detail}`),
  );

const BEFORE: RecapFigures = {
  freeCents: 31600,
  allCents: 214000,
  nextPay: null,
  holders: [
    { id: 'a1', name: 'Checking A', cents: 164000 },
    { id: 'c1', name: 'Venture X', cents: 20000 },
  ],
  envelopes: [{ id: 'e2', name: 'Dining out', cents: 500 }],
  paidBills: [],
};

const NOW = utc(12, 22, 16); // 8:00 in Los Angeles
const ZONE = 'America/Los_Angeles';
const YESTERDAY = buildSnapshot(BEFORE, NOW - DAY, ZONE);

const PAY = {
  dayKey: 'p1',
  name: 'Work pay',
  on: utc(12, 31),
  lowCents: 180000,
  highCents: 180000,
  isConfirmed: false,
  covers: null,
};

const INPUT: RecapInput = {
  now: NOW,
  timeZone: ZONE,
  cards: [],
  figures: { ...BEFORE, nextPay: PAY },
  snapshots: [YESTERDAY],
  purchases: [],
  planChanges: [],
  pays: [],
  level: 'track',
  behind: [],
  maxNeeds: 4,
  loadedFrom: null,
  areAmountsHidden: false,
  isOn: true,
  startDate: utc(11, 1),
  seenOn: null,
  openedOn: utc(12, 21),
  isLoaded: true,
};

const recap = (extra: Partial<RecapInput> = {}) =>
  buildRecap({ ...INPUT, ...extra });

// When it shows, and why not.
assert.equal(recap().isShown, true);
assert.equal(recap({ now: utc(12, 22, 19, 59) }).isShown, true);
assert.equal(recap({ now: utc(12, 22, 20, 0) }).hiddenReason, 'afterNoon');
// The same instant is morning in one zone and afternoon in another.
assert.equal(
  recap({ now: utc(12, 22, 16), timeZone: 'Europe/London' }).hiddenReason,
  'afterNoon',
);
// The day clocks spring forward: 18:59 UTC is 11:59 there, 19:00 is noon.
assert.equal(
  recap({ now: Date.UTC(2027, 2, 14, 18, 59), openedOn: null }).isShown,
  true,
);
assert.equal(
  recap({ now: Date.UTC(2027, 2, 14, 19, 0), openedOn: null }).hiddenReason,
  'afterNoon',
);
assert.equal(recap({ isOn: false }).hiddenReason, 'turnedOff');
assert.equal(recap({ isLoaded: false }).hiddenReason, 'loading');
assert.equal(recap({ startDate: null }).hiddenReason, 'noStartingDay');
assert.equal(recap({ seenOn: utc(12, 22) }).hiddenReason, 'alreadySeen');
assert.equal(recap({ seenOn: utc(12, 21) }).isShown, true);
assert.equal(recap({ openedOn: utc(12, 22) }).hiddenReason, 'notFirstOpen');

// Quiet.
const quiet = recap();
assert.equal(quiet.quiet, 'A quiet morning. Nothing needs you today.');
assert.deepEqual(quiet.changed, []);
assert.deepEqual(
  quiet.numbers.map((entry) => [entry.id, flat(entry.value), entry.change]),
  [
    ['free', '$316.00', null],
    ['all', '$2,140.00', null],
    ['nextPay', '$1,800.00 on Dec 31st', null],
  ],
);
assert.deepEqual(
  recap({ level: 'plan' }).numbers.map((entry) => entry.id),
  ['free', 'nextPay'],
);

// A pay that is today or tomorrow is said so.
for (const [on, said] of [
  [utc(12, 22), '$1,800.00 today'],
  [utc(12, 23), '$1,800.00 tomorrow'],
] as const) {
  const pay = INPUT.figures.nextPay;
  assert.ok(pay);
  const figures = { ...INPUT.figures, nextPay: { ...pay, on } };
  assert.equal(flat(recap({ figures }).numbers.at(-1)?.value ?? ''), said);
}

// One cause is one line.
const spent = {
  figures: {
    ...BEFORE,
    freeCents: 23200,
    allCents: 205600,
    holders: [
      { id: 'a1', name: 'Checking A', cents: 164000 },
      { id: 'c1', name: 'Venture X', cents: 28400 },
    ],
    envelopes: [{ id: 'e2', name: 'Dining out', cents: -1200 }],
  },
  purchases: [
    {
      id: 'Safeway',
      envelopeIds: [],
      isPay: false,
      name: 'Safeway',
      cents: 6000,
      createdAt: NOW - 1000,
      on: utc(12, 22),
      holderId: 'c1',
    },
    {
      id: 'Cafe',
      envelopeIds: [],
      isPay: false,
      name: 'Cafe',
      cents: 2400,
      createdAt: NOW - 500,
      on: utc(12, 22),
      holderId: 'c1',
    },
    {
      id: 'Old',
      envelopeIds: [],
      isPay: false,
      name: 'Old',
      cents: 9900,
      createdAt: NOW - 3 * DAY,
      on: utc(12, 19),
      holderId: 'c1',
    },
  ],
};
const afterSpend = recap(spent);
assert.deepEqual(says(afterSpend.changed), [
  'Free to Spend went down | 1 purchase at Safeway and 1 more',
  'Dining out went $12.00 over.',
]);
assert.deepEqual(afterSpend.changed[0].action, { door: 'spend' });
assert.equal(afterSpend.quiet, null);
assert.equal(afterSpend.since, null);
assert.equal(afterSpend.numbers[0].change, 'Down $84.00');

// A paid bill and a balance that moved with no purchase are their own lines.
const paid = recap({
  figures: {
    ...BEFORE,
    holders: [
      { id: 'a1', name: 'Checking A', cents: 39000 },
      { id: 'c1', name: 'Venture X', cents: 25000 },
    ],
    paidBills: [{ key: 'b1:1', name: 'Rent', cents: 125000, holderId: 'a1' }],
  },
});
assert.deepEqual(says(paid.changed), [
  'Rent was paid ($1,250.00).',
  'Venture X went from $200.00 to $250.00.',
]);

const many = recap({
  figures: {
    ...BEFORE,
    paidBills: [1, 2, 3, 4, 5, 6].map((n) => ({
      key: `b${n}`,
      name: `Bill ${n}`,
      cents: n * 100,
      holderId: null,
    })),
  },
});
assert.equal(many.changed.length, 4);
assert.match(many.changed[0].title, /^Bill 6/);

const income = recap({
  figures: { ...BEFORE, freeCents: 51600 },
  purchases: [
    {
      id: 'Payer',
      envelopeIds: [],
      isPay: false,
      name: 'Payer',
      cents: -20000,
      createdAt: NOW - 1000,
      on: utc(12, 22),
      holderId: 'a1',
    },
  ],
});
assert.deepEqual(says(income.changed), [
  'Free to Spend went up | Money came in',
]);
assert.deepEqual(income.changed[0].action, {
  door: 'purchase',
  purchaseId: 'Payer',
});

// No snapshot, an older one, and one too old.
const none = recap({ ...spent, snapshots: [] });
assert.deepEqual(none.changed, []);
assert.equal(none.since, null);
const older: RecapSnapshot = { ...YESTERDAY, on: utc(12, 19) };
const since = recap({ ...spent, snapshots: [older] });
assert.equal(flat(since.since ?? ''), 'Since Dec 19th');
assert.equal(since.changed.length, 2);
// Back after three weeks: the last figures kept, under their own day.
const weeks: RecapSnapshot = { ...YESTERDAY, on: utc(12, 1) };
const back = recap({ ...spent, snapshots: [weeks] });
assert.equal(flat(back.since ?? ''), 'Since Dec 1st');
// After a long gap no reason is given, so the purchases keep their own line.
assert.equal(back.changed.length, 1);
// With nothing changed there is nothing for the day to head.
assert.equal(recap({ snapshots: [weeks] }).since, null);
assert.equal(recap().since, null);
// Older than what is loaded, a count and a total would be too low, so neither is said.
const unread = recap({
  ...spent,
  snapshots: [weeks],
  loadedFrom: utc(12, 10),
  figures: {
    ...spent.figures,
    paidBills: [{ key: 'b1:1', name: 'Rent', cents: 125000, holderId: null }],
  },
});
assert.doesNotMatch(
  says(unread.changed).join(' '),
  /purchase|came in|was paid/,
);
assert.equal(flat(unread.since ?? ''), 'Since Dec 1st');
assert.deepEqual(
  keepSnapshots([weeks], { ...YESTERDAY, on: utc(12, 22) }).map(
    (entry) => entry.on,
  ),
  [utc(12, 1), utc(12, 22)],
);
// Today's own snapshot is never compared with.
assert.deepEqual(
  recap({ ...spent, snapshots: [{ ...YESTERDAY, on: utc(12, 22) }] }).changed,
  [],
);

const kept = Array.from({ length: 12 }, (_, index) => ({
  ...YESTERDAY,
  on: utc(12, 10 + index),
})).reduce<RecapSnapshot[]>((list, entry) => keepSnapshots(list, entry), []);
assert.equal(kept.length, 8);
assert.equal(kept[0].on, utc(12, 14));
assert.equal(keepSnapshots(kept, kept[7]).length, 8);

// Cards.
const card = (rank: number, need: 'act' | 'know' = 'act'): RecapCard => ({
  id: `card${rank}`,
  kind: 'bill',
  need,
  rank,
  title: `Pay Rent $${rank}00.00`,
  line: 'Rent is $40.00 short',
  door: null,
});
const six = recap({ cards: [6, 5, 4, 3, 2, 1].map((n) => card(n)) });
assert.deepEqual(
  six.needsYou.map((entry) => entry.rank),
  [1, 2, 3, 4],
);
assert.equal(six.more?.label, '2 more');
assert.deepEqual(
  [...six.needsYou, ...(six.more?.rows ?? [])].map((need) => need.id),
  ['card1', 'card2', 'card3', 'card4', 'card5', 'card6'],
);
assert.equal(six.headline, 'Needs you');
assert.equal(recap({ cards: [card(1)] }).headline, 'Needs you');
const short = recap({ cards: [card(1), card(2), card(3)], maxNeeds: 2 });
assert.equal(short.needsYou.length, 2);
assert.equal(short.more?.count, 1);
assert.equal(six.quiet, null);
assert.equal(recap({ cards: [card(1, 'know')] }).needsYou.length, 0);

// Hidden amounts: no figure and nothing that gives one away.
const hidden = recap({
  ...spent,
  figures: {
    ...spent.figures,
    nextPay: PAY,
    paidBills: [{ key: 'b1:1', name: 'Rent', cents: 125000, holderId: null }],
  },
  // The words Home's own cards use while hidden.
  cards: [1, 2].map((rank) => ({
    ...card(rank),
    title: 'Rent is due today',
    line: 'Due today',
  })),
  areAmountsHidden: true,
});
const drawn = flat(
  JSON.stringify([
    hidden.headline,
    hidden.needsYou,
    hidden.numbers,
    hidden.changed,
    hidden.quiet,
    hidden.more,
  ]),
);
assert.doesNotMatch(drawn, /\$|\bshort\b|\bover\b|\bUp\b|\bDown\b|went from/);
assert.deepEqual(says(hidden.changed), ['2 new purchases.', 'Rent was paid.']);
assert.equal(hidden.needsYou.length, 2);

// What is late or short with no card of its own is a row each.
const lateRow = (id: string, title: string): RecapCard => ({
  id,
  kind: 'behind',
  need: 'act',
  rank: 0,
  title,
  line: 'Bill · was due Dec 18th',
  door: null,
  action: { door: 'bill', itemId: id },
});
const behind = [
  lateRow('rent', 'Rent is still late'),
  lateRow('venue', 'Venue is still late'),
];
const late = recap({ behind });
assert.deepEqual(
  late.needsYou.map((entry) => entry.title),
  ['Rent is still late', 'Venue is still late'],
);
assert.equal(late.quiet, null);
assert.equal(late.headline, 'Needs you');
assert.deepEqual(
  recap({ behind, cards: [card(1)] }).needsYou.map((entry) => entry.id),
  ['card1'],
);
// Hidden, what is due or late keeps its name; only a shortfall folds into the neutral row.
assert.deepEqual(
  recap({
    behind: [...behind, lateRow('short:Trip', 'Trip is still short')],
    areAmountsHidden: true,
  }).needsYou.map((entry) => entry.title),
  ['Rent is still late', 'Venue is still late', 'Something needs a look'],
);
assert.equal(
  recap({ cards: [card(1), card(2)], areAmountsHidden: true }).headline,
  'Needs you',
);

// Overnight: the small hours belong to the day before, and the morning after is its own.
const night = Date.UTC(2026, 11, 23, 10); // 2:00 in Los Angeles
assert.equal(recap({ now: night }).hiddenReason, 'beforeMorning');
assert.equal(toRecapDay(night, ZONE), utc(12, 22));
assert.equal(toRecapDay(night + 2 * 3_600_000, ZONE), utc(12, 23));
assert.equal(
  recap({ now: night + 6 * 3_600_000, openedOn: toRecapDay(night, ZONE) })
    .isShown,
  true,
);

// The first day, and a morning with nothing to say yet.
assert.equal(recap({ startDate: utc(12, 22) }).hiddenReason, 'firstDay');
assert.equal(recap({ snapshots: [] }).hiddenReason, 'nothingYet');
assert.equal(recap({ snapshots: [], cards: [card(1)] }).isShown, true);

// A bank linked today brings months of purchases, none of them news.
const linked = recap({
  purchases: [
    {
      id: 'Old store',
      envelopeIds: [],
      isPay: false,
      name: 'Old store',
      cents: 5000,
      createdAt: NOW - 1000,
      on: utc(10, 1),
      holderId: null,
    },
  ],
});
assert.deepEqual(linked.changed, []);

// Records read again leave the last whole input on screen, and hiding reaches it at once.
const hold = createRecapHold<string>();
const partial: RecapInput = { ...INPUT, isLoaded: false, snapshots: [] };
assert.equal(hold(partial, 'none').input, partial);
assert.equal(hold(INPUT, 'whole').input, INPUT);
const held = hold({ ...partial, areAmountsHidden: true }, 'none');
assert.equal(held.cards, 'whole');
assert.equal(held.input.snapshots, INPUT.snapshots);
assert.equal(held.input.areAmountsHidden, true);
const next: RecapInput = { ...INPUT, cards: [] };
assert.equal(hold(next, 'new').input, next);

// Rows built while amounts showed don't outlive hiding them during a reload.
const hideWhileHeld = (extra: Partial<RecapInput>) => {
  const keep = createRecapHold<null>();
  keep({ ...INPUT, ...extra }, null);
  const shown = keep({ ...partial, areAmountsHidden: true }, null);
  return buildRecap({ ...shown.input, openedOn: INPUT.openedOn });
};
const shortRecap = hideWhileHeld({
  cards: [
    {
      id: 'shortfall',
      kind: 'shortfall',
      need: 'act',
      rank: 1,
      title: 'Venue is $40.00 short',
      line: 'Dining out went over',
      door: null,
    },
  ],
});
assert.deepEqual(
  shortRecap.needsYou.map((need) => need.id),
  ['needsLook'],
);
assert.equal(shortRecap.quiet, null);
assert.deepEqual(shortRecap.needsYou[0].action, {
  door: 'fixes',
  reveals: true,
});
assert.doesNotMatch(
  JSON.stringify([shortRecap.needsYou, shortRecap.changed, shortRecap.quiet]),
  /Venue|Dining out|short|over\b/,
);
const healthy = hideWhileHeld({});
assert.deepEqual(healthy.needsYou, []);
assert.equal(healthy.quiet, quiet.quiet);

// Why Free to Spend moved: said when the app knows, silent when it doesn't, never the tile's figure.
const up = { ...BEFORE, freeCents: BEFORE.freeCents! + 5471 };
assert.deepEqual(recap({ figures: up }).changed, []);
const version = (
  id: string,
  changeId: string,
  createdAt: number,
  payload: Record<string, unknown>,
) =>
  ({
    id,
    itemId: 'rent',
    kind: 'bill',
    createdAt,
    effectiveFrom: utc(11, 1),
    effectiveUntil: null,
    changeId,
    payload,
  }) as unknown as OpenVersion;
const entry = (id: string, createdAt: number) =>
  ({
    id,
    kind: 'planChange',
    createdAt,
    effectiveFrom: utc(11, 1),
    itemIds: ['rent'],
    summary: id,
    note: null,
    move: null,
    isUnreadable: false,
  }) as OpenChange;
const rent = (name: string, highCents: number) => ({
  name,
  emoji: null,
  priority: 'must',
  amount: { lowCents: highCents, highCents },
});
// A rename beside a real change: only the change that moved money is a cause.
const read = toRecapPlanChanges(
  [entry('resize', NOW - 2000), entry('rename', NOW - 1000)],
  [
    version('v1', 'first', NOW - 5 * DAY, rent('Rent', 100000)),
    version('v2', 'resize', NOW - 2000, rent('Rent', 96000)),
    version('v3', 'rename', NOW - 1000, rent('Home rent', 96000)),
  ],
  [{ id: 'rent' }],
  utc(12, 22),
);
assert.equal(read.length, 1);
const changedPlan = recap({ figures: up, planChanges: read });
assert.deepEqual(says(changedPlan.changed), [
  'Free to Spend went up | Rent went down $40.00',
]);
assert.deepEqual(changedPlan.changed[0].action, { door: 'history' });
const moved = (name: string, cents: number) => ({
  createdAt: NOW - 1000,
  effect: 'resized' as const,
  name,
  isUp: true,
  cents: -cents,
});
assert.deepEqual(
  says(
    recap({
      figures: up,
      planChanges: [moved('Gym', 500), moved('Rent', 4000), moved('Web', 900)],
    }).changed,
  ),
  ['Free to Spend went up | Rent went down $40.00 and 2 more'],
);
assert.deepEqual(
  recap({
    figures: up,
    planChanges: Array.from({ length: 56 }, (_, n) =>
      moved(`Item ${n}`, n + 1),
    ),
  }).changed,
  [],
);
assert.deepEqual(
  recap({
    figures: up,
    snapshots: [{ ...YESTERDAY, on: utc(12, 18) }],
    planChanges: [moved('Rent', 4000)],
  }).changed,
  [],
);
const paydayIn = recap({
  figures: up,
  pays: [{ dayKey: 'p_1', on: utc(12, 21), confirmedAt: NOW - 1000 }],
});
assert.deepEqual(says(paydayIn.changed), [
  'Free to Spend went up | Your Dec 21st pay came in',
]);
assert.deepEqual(paydayIn.changed[0].action, { door: 'day', dayKey: 'p_1' });
const bothWays = recap({
  figures: up,
  pays: [{ dayKey: 'p_1', on: utc(12, 21), confirmedAt: NOW - 1000 }],
  planChanges: [moved('Rent', 4000)],
});
assert.deepEqual(bothWays.changed[0].action, { door: 'history' });
// The one account holds everything, so its own line would only repeat the tile.
assert.deepEqual(
  recap({
    figures: {
      ...BEFORE,
      allCents: 169471,
      holders: [{ id: 'a1', name: 'Checking A', cents: 169471 }],
    },
  }).changed,
  [],
);

const homeCard = (id: string, extra: Partial<HomeCard> = {}): HomeCard => ({
  id,
  kind: 'billDue',
  need: 'act',
  rank: 20,
  icon: 'late',
  tone: 'plain',
  eyebrow: '',
  title: id,
  line: '',
  action: { door: 'billsDue' },
  otherAction: null,
  closeIds: [],
  more: [],
  brief: null,
  why: '',
  ...extra,
});
const latePay = (day: number) =>
  homeCard(`payLate:p_${day}`, {
    kind: 'payLate',
    title: `No sign of your Dec ${day}th pay yet`,
    action: {
      door: 'latePay',
      dayKey: `p_${day}`,
      cardId: `payLate:p_${day}`,
      on: utc(12, day),
    },
  });
const [oneLate] = toRecapCards([latePay(11)]);
assert.equal(oneLate.title, 'No sign of your Dec 11th pay yet');
const [together, ...others] = toRecapCards([latePay(18), latePay(11)]);
assert.equal(others.length, 0);
assert.equal(together.title, '2 pays haven’t shown up');
assert.equal(flat(together.line), 'Dec 11th and Dec 18th');
assert.equal(
  together.action?.door === 'latePay' && together.action.dayKey,
  'p_11',
);
assert.deepEqual(
  together.next?.map((action) => action.door === 'latePay' && action.dayKey),
  ['p_18'],
);
const [counted] = toRecapCards([
  homeCard('fix', {
    title: '19 things to fix',
    brief: {
      title: 'Phone is $40 short',
      line: 'and 18 more',
      action: { door: 'fixes' },
    },
  }),
]);
assert.equal(counted.title, 'Phone is $40 short');
assert.equal(counted.line, 'and 18 more');
assert.deepEqual(counted.action, { door: 'fixes' });

console.log('runway recap checks passed');
