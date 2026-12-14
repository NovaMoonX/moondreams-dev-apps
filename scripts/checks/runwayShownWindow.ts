import assert from 'node:assert/strict';

import type { RootState } from '../../src/store/index.ts';
import type { ClosingState } from '../../src/apps/runway/engine/closings.ts';
import { toHeldWrite } from '../../src/utils/heldWrites.ts';
import {
  holdWrites,
  runwayReducer,
  runwaySlice,
  type RunwayState,
} from '../../src/apps/runway/store/runwaySlice.ts';
import {
  selectHistory,
  selectListenFrom,
} from '../../src/apps/runway/store/selectors/historySelectors.ts';
import {
  GUESS_SLACK_DAYS,
  guessListenFrom,
  pickListenFrom,
} from '../../src/apps/runway/store/historyView.ts';
import { DAY_MS } from '../../src/apps/runway/engine/dates.ts';
import { RECENT_DAYS_WINDOW } from '../../src/apps/runway/engine/engineConstants.ts';
import { selectIsRecordsReady } from '../../src/apps/runway/store/selectors/runwaySelectors.ts';
import type {
  OpenDay,
  OpenMove,
  OpenPlan,
  OpenPurchase,
  OpenRecord,
} from '../../src/apps/runway/types.ts';

const {
  setPlan,
  setLoadDay,
  setClosing,
  setDays,
  setMoves,
  setPurchases,
  setRecords,
  setFailedRebuild,
  setGuessFrom,
  clearRunway,
} = runwaySlice.actions;

const utc = (year: number, month: number, day: number) =>
  Date.UTC(year, month - 1, day);
const start = utc(2026, 1, 1);
const nov1 = utc(2026, 11, 1);
const dec1 = utc(2026, 12, 1);

const plan = (dirtyFrom: string | null, startDate = start) =>
  ({ startDate, dirtyFrom }) as unknown as OpenPlan;
const closing = (month: string) =>
  ({ month, startDate: start }) as unknown as ClosingState;
const day = (id: string, expectedOn: number) =>
  ({ id, expectedOn, status: 'confirmed' }) as unknown as OpenDay;
const move = (id: string, date: number, kind = 'transfer') =>
  ({ id, date, kind }) as unknown as OpenMove;
const purchase = (id: string, date: number) =>
  ({ id, date, needsHome: false }) as unknown as OpenPurchase;
const record = (id: string, dayId: string) =>
  ({ id, dayId }) as unknown as OpenRecord;

const novDay = day('nov-15', utc(2026, 11, 15));
const decDay = day('dec-1', dec1);
const startMove = move('start', start, 'start');
const novMove = move('nov-move', utc(2026, 11, 20));
const decMove = move('dec-move', utc(2026, 12, 3));
const novPurchase = purchase('nov-buy', utc(2026, 11, 18));
const decPurchase = purchase('dec-buy', utc(2026, 12, 4));
const novRecord = record('nov-rec', 'nov-15');
const decRecord = record('dec-rec', 'dec-1');

const asRoot = (state: RunwayState) => ({ runway: state }) as RootState;
const ids = (list: { id: string }[]) => list.map((item) => item.id).sort();

/** What the screens read always comes from one window: nothing older than the shown start, and the closing just before it. */
const checkOneWindow = (state: RunwayState, step: string) => {
  const { shown } = state;
  if (shown === null) return;
  assert.ok(
    state.days.every((item) => item.expectedOn >= shown.from),
    `${step}: a day before the window is drawn`,
  );
  assert.ok(
    state.moves.every(
      (item) => item.kind === 'start' || item.date >= shown.from,
    ),
    `${step}: a move before the window is drawn`,
  );
  assert.ok(
    state.purchases.every((item) => item.date >= shown.from),
    `${step}: a purchase before the window is drawn`,
  );
  const dayIds = new Set(state.days.map((item) => item.id));
  assert.ok(
    state.records.every((item) => dayIds.has(item.dayId)),
    `${step}: a record of a day outside the window is drawn`,
  );
  assert.equal(state.daysFrom, shown.from, `${step}: daysFrom`);
  assert.equal(state.movesFrom, shown.from, `${step}: movesFrom`);
  assert.equal(state.purchasesFrom, shown.from, `${step}: purchasesFrom`);
};

const run = (
  state: RunwayState,
  steps: [string, Parameters<typeof runwayReducer>[1]][],
) =>
  steps.reduce((current, [step, action]) => {
    const next = runwayReducer(current, action);
    checkOneWindow(next, step);
    return next;
  }, state);

const initial = runwayReducer(undefined, { type: 'init' });

const opening = run(initial, [
  ['plan', setPlan(plan(null))],
  ['load day', setLoadDay(utc(2026, 12, 20))],
  ['closing', setClosing({ closing: closing('2026-11'), key: 'none' })],
]);
assert.equal(selectHistory(asRoot(opening)).status, 'ready');
assert.equal(selectListenFrom(asRoot(opening)), dec1);

const readDec = run(opening, [
  ['days', setDays({ from: dec1, days: [decDay] })],
  ['moves', setMoves({ from: dec1, moves: [startMove, decMove] })],
  ['purchases', setPurchases({ from: dec1, purchases: [decPurchase] })],
]);
assert.equal(
  readDec.shown,
  null,
  'the first window waits for the records of its days',
);
const shownDec = run(readDec, [
  ['records', setRecords({ dayIds: 'dec-1', records: [decRecord] })],
]);
assert.equal(shownDec.shown?.from, dec1, 'the first window shows once read');
assert.equal(shownDec.shown?.closing?.month, '2026-11');
assert.ok(selectIsRecordsReady(asRoot(shownDec)));

const dirty = run(shownDec, [
  ['a write into November', setPlan(plan('2026-11'))],
]);
assert.equal(selectHistory(asRoot(dirty)).status, 'loading');
assert.equal(
  dirty.shown?.from,
  dec1,
  'a re-read closing keeps the window shown',
);
assert.equal(selectListenFrom(asRoot(dirty)), dec1);

const older = run(dirty, [
  [
    'older closing',
    setClosing({ closing: closing('2026-10'), key: '2026-11' }),
  ],
]);
const olderHistory = selectHistory(asRoot(older));
assert.equal(
  olderHistory.status,
  'ready',
  'an older closing that still applies is read on, never rebuilt on the phone',
);
assert.equal(selectListenFrom(asRoot(older)), nov1, 'the listeners widen');
assert.equal(
  older.shown?.from,
  dec1,
  'the old window stays until the wider one is read',
);

const widening = run(older, [
  ['wide days', setDays({ from: nov1, days: [novDay, decDay] })],
  [
    'wide moves',
    setMoves({ from: nov1, moves: [startMove, novMove, decMove] }),
  ],
  [
    'wide purchases',
    setPurchases({ from: nov1, purchases: [novPurchase, decPurchase] }),
  ],
]);
assert.equal(
  widening.shown?.from,
  dec1,
  'the wider window waits for its records',
);
assert.equal(widening.shown?.closing?.month, '2026-11');
assert.deepEqual(ids(widening.days), ['dec-1']);
assert.deepEqual(ids(widening.moves), ['dec-move', 'start']);
assert.deepEqual(ids(widening.purchases), ['dec-buy']);
assert.ok(
  selectIsRecordsReady(asRoot(widening)),
  'the days on screen keep their records while the wider ones are read',
);

const widened = run(widening, [
  [
    'wide records',
    setRecords({ dayIds: 'dec-1,nov-15', records: [novRecord, decRecord] }),
  ],
]);
assert.equal(widened.shown?.from, nov1, 'the wider window shows once read');
assert.equal(widened.shown?.closing?.month, '2026-10');
assert.deepEqual(ids(widened.days), ['dec-1', 'nov-15']);
assert.deepEqual(ids(widened.records), ['dec-rec', 'nov-rec']);
assert.deepEqual(ids(widened.purchases), ['dec-buy', 'nov-buy']);

const rebuilt = run(widened, [
  ['server rebuilt', setPlan(plan(null))],
  ['new closing', setClosing({ closing: closing('2026-11'), key: 'none' })],
]);
assert.equal(rebuilt.shown?.from, dec1, 'a narrower window shows at once');
assert.equal(rebuilt.shown?.closing?.month, '2026-11');
assert.deepEqual(ids(rebuilt.days), ['dec-1']);
assert.deepEqual(ids(rebuilt.records), ['dec-rec']);
assert.deepEqual(ids(rebuilt.moves), ['dec-move', 'start']);
assert.deepEqual(ids(rebuilt.purchases), ['dec-buy']);

const noFallback = run(widened, [
  ['a write into the first month', setPlan(plan('2026-01'))],
  ['no closing before it', setClosing({ closing: null, key: '2026-01' })],
]);
assert.equal(
  selectHistory(asRoot(noFallback)).status,
  'building',
  'with no closing to fall back on the phone rebuilds',
);
assert.equal(
  noFallback.shown?.from,
  nov1,
  'the last window stays shown while it rebuilds',
);

const restarted = run(widened, [
  ['a new starting day', setPlan(plan(null, utc(2026, 6, 1)))],
]);
assert.equal(restarted.shown, null, 'a new starting day drops the window');
assert.deepEqual(
  ids(restarted.days),
  ['dec-1', 'nov-15'],
  'with no window shown the lists pass as read',
);

const heldNov = purchase('held-nov', utc(2026, 11, 25));
const heldDec = purchase('held-dec', utc(2026, 12, 5));
const holding = run(older, [
  [
    'a purchase saved while the window widens',
    holdWrites({
      token: 'tap',
      purchases: [
        toHeldWrite('held-nov', heldNov, ['date'], 'tap'),
        toHeldWrite('held-dec', heldDec, ['date'], 'tap'),
      ],
    }),
  ],
]);
assert.deepEqual(
  ids(holding.purchases),
  ['dec-buy', 'held-dec'],
  'a held write before the shown window waits with it',
);
const heldWidened = run(holding, [
  ['wide days', setDays({ from: nov1, days: [novDay, decDay] })],
  [
    'wide moves',
    setMoves({ from: nov1, moves: [startMove, novMove, decMove] }),
  ],
  [
    'wide purchases with the local copy of the saved one',
    setPurchases({
      from: nov1,
      purchases: [novPurchase, decPurchase, heldNov],
    }),
  ],
  [
    'wide records',
    setRecords({ dayIds: 'dec-1,nov-15', records: [novRecord, decRecord] }),
  ],
]);
assert.equal(heldWidened.shown?.from, nov1);
assert.deepEqual(
  ids(heldWidened.purchases),
  ['dec-buy', 'held-dec', 'held-nov', 'nov-buy'],
  'a held write shows once its window does',
);

const heldDay = run(older, [
  [
    'a day confirmed while the window widens',
    holdWrites({
      token: 'confirm',
      days: [
        toHeldWrite(
          'nov-28',
          day('nov-28', utc(2026, 11, 28)),
          ['status'],
          'confirm',
        ),
      ],
    }),
  ],
  ['wide days', setDays({ from: nov1, days: [novDay, decDay] })],
  [
    'wide moves',
    setMoves({ from: nov1, moves: [startMove, novMove, decMove] }),
  ],
  [
    'wide purchases',
    setPurchases({ from: nov1, purchases: [novPurchase, decPurchase] }),
  ],
  [
    'records without the held day',
    setRecords({ dayIds: 'dec-1,nov-15', records: [novRecord, decRecord] }),
  ],
]);
assert.equal(
  heldDay.shown?.from,
  dec1,
  'the wider window waits for the records of a day confirmed meanwhile',
);
const heldDayShown = run(heldDay, [
  [
    'records with the held day',
    setRecords({
      dayIds: 'dec-1,nov-15,nov-28',
      records: [novRecord, decRecord],
    }),
  ],
]);
assert.equal(heldDayShown.shown?.from, nov1);

const failed = run(noFallback, [
  [
    'the rebuild fails',
    setFailedRebuild(
      JSON.stringify(
        (
          selectHistory(asRoot(noFallback)) as {
            need: unknown;
          }
        ).need,
      ),
    ),
  ],
]);
assert.equal(
  selectHistory(asRoot(failed)).status,
  'failed',
  'a failed rebuild with no closing to fall back on says so',
);
assert.equal(failed.shown?.from, nov1, 'a failure never redraws a window');

const signedOut = run(widened, [['plan gone', setPlan(null)]]);
assert.equal(signedOut.shown, null, 'a plan that is gone drops the window');
const cleared = run(widened, [['cleared', clearRunway()]]);
assert.equal(cleared.shown, null, 'clearing Runway drops the window');

const dec20 = utc(2026, 12, 20);
assert.equal(
  guessListenFrom(null, dec20),
  nov1,
  'with nothing remembered the reads start at the last month a closing may cover',
);
assert.equal(guessListenFrom(dec1, dec20), dec1, 'a remembered start is used');
assert.equal(
  guessListenFrom(utc(2027, 1, 1), dec20),
  nov1,
  'a remembered start after today is not',
);
assert.equal(
  guessListenFrom(utc(2025, 1, 1), dec20),
  nov1,
  'nor one from long ago',
);
assert.equal(
  guessListenFrom(dec20, dec20),
  dec20,
  'a start remembered as today is used',
);
const oldestKept = dec20 - (RECENT_DAYS_WINDOW + GUESS_SLACK_DAYS) * DAY_MS;
assert.equal(
  guessListenFrom(oldestKept, dec20),
  oldestKept,
  'a start at the oldest a window can reach is used',
);
assert.equal(
  guessListenFrom(oldestKept - DAY_MS, dec20),
  nov1,
  'a day older is not',
);
const readyFromDec = { status: 'ready', closing: null, from: dec1 } as const;
assert.equal(
  pickListenFrom(readyFromDec, null, dec1),
  dec1,
  'a guess on the wanted start is kept',
);
const slackEdge = dec1 - GUESS_SLACK_DAYS * DAY_MS;
assert.equal(
  pickListenFrom(readyFromDec, null, slackEdge),
  slackEdge,
  'a guess as early as the slack allows is kept',
);
assert.equal(
  pickListenFrom(readyFromDec, null, slackEdge - DAY_MS),
  dec1,
  'a guess a day earlier gives way',
);

const guessed = run(initial, [
  ['load day', setLoadDay(dec20)],
  ['guess', setGuessFrom(nov1)],
]);
assert.equal(
  selectListenFrom(asRoot(guessed)),
  nov1,
  'the reads start from the guess before the plan or a closing is read',
);
const guessedRead = run(guessed, [
  ['days', setDays({ from: nov1, days: [novDay, decDay] })],
  ['moves', setMoves({ from: nov1, moves: [startMove, novMove, decMove] })],
  [
    'purchases',
    setPurchases({ from: nov1, purchases: [novPurchase, decPurchase] }),
  ],
  [
    'records',
    setRecords({ dayIds: 'dec-1,nov-15', records: [novRecord, decRecord] }),
  ],
  ['plan', setPlan(plan(null))],
  ['closing', setClosing({ closing: closing('2026-11'), key: 'none' })],
]);
assert.equal(
  selectListenFrom(asRoot(guessedRead)),
  nov1,
  'a guess just before the wanted window is kept as where the reads start',
);
assert.equal(
  guessedRead.shown?.from,
  dec1,
  'the window shows from the guessed reads, cut to where it starts',
);
assert.deepEqual(ids(guessedRead.days), ['dec-1']);
assert.deepEqual(ids(guessedRead.purchases), ['dec-buy']);

const lateGuess = run(guessed, [
  ['late guess', setGuessFrom(dec1)],
  ['plan', setPlan(plan(null))],
  ['older closing', setClosing({ closing: closing('2026-10'), key: 'none' })],
]);
assert.equal(
  selectListenFrom(asRoot(lateGuess)),
  nov1,
  'a guess after the wanted window gives way to it',
);
assert.equal(
  pickListenFrom(
    { status: 'ready', closing: null, from: dec1 },
    null,
    utc(2026, 9, 1),
  ),
  dec1,
  'a guess far before the wanted window gives way to it',
);
assert.equal(
  pickListenFrom({ status: 'building' } as never, nov1, dec1),
  nov1,
  'while the history is rebuilt the reads stay on the window shown',
);
assert.equal(
  run(guessed, [['cleared', clearRunway()]]).guessFrom,
  null,
  'clearing Runway drops the guess',
);

console.log('runway shown window: ok');
