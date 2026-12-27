import assert from 'node:assert/strict';

import {
  buildRecap,
  createRecapHold,
  buildSnapshot,
  keepSnapshots,
  toRecapCards,
  toRecapDay,
} from '../../src/apps/runway/recap/buildRecap.ts';
import { toRecapMovements } from '../../src/apps/runway/recap/movements.ts';
import type {
  OpenDay,
  OpenMove,
  OpenRecord,
  OpenVersion,
} from '../../src/apps/runway/types.ts';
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
  movements: [],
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
      lines: [{ envelopeId: null, cents: 6000 }],
      name: 'Safeway',
      cents: 6000,
      createdAt: NOW - 1000,
      on: utc(12, 22),
      holderId: 'c1',
    },
    {
      id: 'Cafe',
      lines: [{ envelopeId: null, cents: 2400 }],
      name: 'Cafe',
      cents: 2400,
      createdAt: NOW - 500,
      on: utc(12, 22),
      holderId: 'c1',
    },
    {
      id: 'Old',
      lines: [{ envelopeId: null, cents: 9900 }],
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

const [safeway, cafe] = spent.purchases;
assert.equal(
  says(
    recap({
      ...spent,
      purchases: [{ ...safeway, name: null }],
      figures: { ...spent.figures, freeCents: spent.figures.freeCents + 2400 },
    }).changed,
  )[0],
  'Free to Spend went down | 1 purchase',
);
assert.equal(
  says(
    recap({
      ...spent,
      purchases: [{ ...safeway, name: null }],
      figures: {
        ...spent.figures,
        envelopes: [],
        freeCents: spent.figures.freeCents - 1,
      },
    }).changed,
  )[1],
  '1 purchase of $60.00.',
);
const mixed = (first: string | null, second: string | null) =>
  says(
    recap({
      ...spent,
      purchases: [
        { ...safeway, name: first },
        { ...cafe, name: second },
      ],
      figures: {
        ...spent.figures,
        envelopes: [],
        freeCents: spent.figures.freeCents - 1,
      },
    }).changed,
  )[1];
assert.equal(
  mixed('Safeway', null),
  '2 purchases totalling $84.00, the largest at Safeway.',
);
assert.equal(mixed(null, 'Cafe'), '2 purchases totalling $84.00.');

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
      lines: [{ envelopeId: null, cents: -20000 }],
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
assert.equal(says(back.changed)[0], 'Free to Spend went down');
assert.equal(back.changed.length, 2);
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
      lines: [{ envelopeId: null, cents: 5000 }],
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
const moveBy = (cents: number) => ({
  ...BEFORE,
  freeCents: BEFORE.freeCents! + cents,
});
const versionOf = (itemId: string, name: string, createdAt: number) =>
  ({
    id: `${itemId}${createdAt}`,
    itemId,
    createdAt,
    payload: { name },
  }) as unknown as OpenVersion;
// Renamed since: the latest name is the one said.
const versions = [
  versionOf('rent', 'Rent', 1),
  versionOf('rent', 'Home', 2),
  versionOf('trip', 'Trip', 1),
  versionOf('gym', 'Gym', 1),
  versionOf('web', 'Web', 1),
];
const transfer = (
  id: string,
  fromId: string | null,
  toId: string | null,
  cents: number,
  reversesMoveId: string | null = null,
) =>
  ({
    id,
    kind: 'transfer',
    refId: null,
    reversesMoveId,
    createdAt: NOW - 1000,
    payload: { fromId, toId, cents, isOutside: false },
  }) as unknown as OpenMove;
const billPaid = (refId: string, amountCents: number, fromFreeCents: number) =>
  ({
    id: `paid-${refId}`,
    kind: 'billPaid',
    refId,
    reversesMoveId: null,
    createdAt: NOW - 1000,
    payload: { amountCents, fromFreeCents },
  }) as unknown as OpenMove;
const why = (
  delta: number,
  moves: OpenMove[],
  extra: Partial<RecapInput> = {},
) =>
  says(
    recap({
      figures: moveBy(delta),
      movements: toRecapMovements(moves, [], [], versions),
      ...extra,
    }).changed,
  )[0];
const DOWN = 'Free to Spend went down';
const UP = 'Free to Spend went up';
// A payment that was fully set aside took nothing from Free to Spend.
assert.equal(why(-5000, [billPaid('rent', 125000, 0)]), DOWN);
// A plan edit moves no money, however it reads.
assert.deepEqual(toRecapMovements([], [], [], versions), []);
assert.equal(why(5000, []), UP);
// $500 set aside and taken back nets to nothing, so it can't stand for another $12.
const roundTrip = [
  transfer('a', null, 'trip', 50000),
  transfer('b', 'trip', null, 50000),
];
assert.equal(why(-1200, roundTrip), DOWN);
assert.equal(
  why(-1200, [
    transfer('a', null, 'trip', 50000),
    transfer('c', null, 'trip', 50000, 'a'),
  ]),
  DOWN,
);
// A $5 refund doesn't explain $900.
assert.equal(
  why(90000, [], {
    purchases: [
      {
        id: 'Shop',
        lines: [{ envelopeId: null, cents: -500 }],
        name: 'Shop',
        cents: -500,
        createdAt: NOW - 1000,
        on: utc(12, 22),
        holderId: null,
      },
    ],
  }),
  UP,
);
// Exact: one, then two that add up, then a cent off.
assert.equal(
  why(-4000, [billPaid('rent', 125000, 4000)]),
  `${DOWN} | Home was paid`,
);
const two = [billPaid('rent', 125000, 4000), transfer('d', null, 'gym', 500)];
assert.equal(why(-4500, two), `${DOWN} | Home was paid and 1 more`);
assert.equal(why(-4501, two), DOWN);
assert.equal(
  why(3000, [transfer('e', 'trip', null, 3000)]),
  `${UP} | Money back from Trip`,
);
assert.equal(
  why(-3000, [
    transfer('f', null, 'trip', 1000),
    transfer('g', null, 'trip', 2000),
  ]),
  `${DOWN} | Money set aside for Trip`,
);
// More than three reasons are not said.
assert.equal(
  why(-4000, [
    transfer('1', null, 'rent', 1000),
    transfer('2', null, 'trip', 1000),
    transfer('3', null, 'gym', 1000),
    transfer('4', null, 'web', 1000),
  ]),
  DOWN,
);
// An envelope pushed over takes only what it didn't hold.
assert.equal(
  why(-1200, [], {
    figures: {
      ...moveBy(-1200),
      envelopes: [{ id: 'e2', name: 'Dining out', cents: -1200 }],
    },
    purchases: [
      {
        id: 'Cafe',
        lines: [{ envelopeId: 'e2', cents: 1700 }],
        name: 'Cafe',
        cents: 1700,
        createdAt: NOW - 1000,
        on: utc(12, 22),
        holderId: null,
      },
    ],
  }),
  `${DOWN} | Dining out went over`,
);
// A pay counts for the part that stayed free, and a correction for what it changed.
const day = {
  id: 'd1',
  payLineId: 'p',
  expectedOn: utc(12, 21),
} as unknown as OpenDay;
const record = (
  id: string,
  kind: 'confirmed' | 'correction',
  createdAt: number,
  arrivedCents: number,
) =>
  ({
    id,
    dayId: 'd1',
    kind,
    createdAt,
    ...(kind === 'correction' ? { supersedesId: 'r1' } : {}),
    payload: { arrivedCents, lines: [{ cents: 150000, repaysFree: false }] },
  }) as unknown as OpenRecord;
const confirmed = record('r1', 'confirmed', NOW - 1000, 180000);
const paydayIn = recap({
  figures: moveBy(30000),
  movements: toRecapMovements([], [confirmed], [day], versions),
});
assert.deepEqual(says(paydayIn.changed), [`${UP} | Your Dec 21st pay came in`]);
assert.equal(paydayIn.changed[0].action?.door, 'day');
assert.equal(
  says(
    recap({
      figures: moveBy(1000),
      movements: toRecapMovements(
        [],
        [
          record('r1', 'confirmed', NOW - 5 * DAY, 180000),
          record('r2', 'correction', NOW - 1000, 181000),
        ],
        [day],
        versions,
      ),
    }).changed,
  )[0],
  `${UP} | Your Dec 21st pay was corrected`,
);
// An undoing says it was undone, never the words of what it undid.
const old = <Move extends OpenMove>(move: Move) => ({
  ...move,
  createdAt: NOW - 5 * DAY,
});
const undoOf = (move: OpenMove) =>
  ({ ...move, id: `undo-${move.id}`, reversesMoveId: move.id }) as OpenMove;
const rentPaid = billPaid('rent', 125000, 4000);
const costPaid = {
  ...billPaid('trip', 9000, 9000),
  kind: 'costPaid',
  payload: { amountCents: 9000, fromFreeCents: 9000, mark: 'item' },
} as unknown as OpenMove;
const setAside = transfer('s', null, 'trip', 2000);
const takenBack = transfer('t', 'gym', null, 700);
(
  [
    [rentPaid, 4000, `${UP} | Home's payment was undone`],
    [costPaid, 9000, `${UP} | Trip's payment was undone`],
    [setAside, 2000, `${UP} | Setting money aside for Trip was undone`],
    [takenBack, -700, `${DOWN} | Taking money back from Gym was undone`],
  ] as const
).forEach(([move, delta, expected]) => {
  // Undone today, having been made before the last look.
  assert.equal(why(delta, [old(move), undoOf(move)]), expected);
  // Made and undone since the last look: nothing happened.
  assert.equal(why(5000, [move, undoOf(move)]), UP);
  assert.equal(
    why(-500, [move, undoOf(move), transfer('z', null, 'web', 500)]),
    `${DOWN} | Money set aside for Web`,
  );
});
// Paid again after an undoing, for more: the words go the way the money did.
assert.equal(
  why(-1000, [
    old(rentPaid),
    undoOf(rentPaid),
    { ...billPaid('rent', 125000, 5000), id: 'again' },
  ]),
  `${DOWN} | Home was paid`,
);
// A removed purchase and a removed pay leave no record, so no cause is made up.
assert.equal(why(1200, []), UP);
assert.equal(
  says(
    recap({
      figures: moveBy(-30000),
      movements: toRecapMovements([], [], [day], versions),
    }).changed,
  )[0],
  DOWN,
);
// A pay taken down by a correction is worded as one, not as a pay coming in.
assert.equal(
  says(
    recap({
      figures: moveBy(-30000),
      movements: toRecapMovements(
        [],
        [
          record('r1', 'confirmed', NOW - 5 * DAY, 180000),
          record('r2', 'correction', NOW - 1000, 150000),
        ],
        [day],
        versions,
      ),
    }).changed,
  )[0],
  `${DOWN} | Your Dec 21st pay was corrected`,
);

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
  act: null,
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
