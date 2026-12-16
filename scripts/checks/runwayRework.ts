// `npm run check:runway-rework` covers the pure rules that decide when a plan's figures are reworked on the server: the one-a-minute debounce, the run that comes back after a write during it, local midnight across clock changes, the backoff, the cost guard, the zone and which plan fields count.
import assert from 'node:assert/strict';

import {
  afterFailure,
  afterRun,
  backoffMs,
  dueAfterChange,
  gapAfterRun,
  HOUR_MS,
  isCountedPlanChange,
  MINUTE_MS,
  newReworkState,
  nextMidnightAfter,
  pickZone,
  type ReworkState,
} from '../../functions/src/apps/runway/figures/reworkState.ts';
import {
  buildRunwayCard,
  describeNeedWhen,
  type RunwayCardInput,
} from '../../functions/src/apps/runway/wallet/walletCard.ts';
import { getWalletAccountLines } from '../../src/apps/runway/engine/walletLines.ts';
import type { OpenAccount } from '../../src/apps/runway/types.ts';
import { logPassFailure } from '../../functions/src/apps/runway/figures/passes/passKit.ts';
import { applyPlaced } from '../../functions/src/apps/runway/figures/sortPurchases.ts';
import type { FiguresInput } from '../../functions/src/apps/runway/engine/figures.ts';
import type { OpenPurchase } from '../../functions/src/apps/runway/runwayTypes.ts';

const at = (iso: string) => Date.parse(iso);
const state = (patch: Partial<ReworkState> = {}): ReworkState => ({
  ...newReworkState('plan'),
  ...patch,
});

// A burst of writes moves dueAt at most once a minute: the first sets it, the rest keep it.
const burst = Array.from(
  { length: 50 },
  (_, index) => at('2026-05-01T12:00:00Z') + index * 500,
).reduce(
  (current, now) => ({
    ...current,
    seq: current.seq + 1,
    dueAt: dueAfterChange(current, now),
  }),
  state({
    lastRunAt: at('2026-05-01T11:59:30Z'),
    dueAt: at('2026-05-02T07:05:00Z'),
  }),
);
assert.equal(
  burst.dueAt,
  at('2026-05-01T12:00:30Z'),
  'a burst is due a minute after the last run',
);
assert.equal(burst.seq, 50);
assert.equal(
  dueAfterChange(
    state({ lastRunAt: 0, dueAt: Number.MAX_SAFE_INTEGER }),
    at('2026-05-01T12:00:00Z'),
  ),
  at('2026-05-01T12:00:00Z'),
  'a plan never reworked is due now',
);
assert.equal(
  dueAfterChange(
    state({
      lastRunAt: at('2026-05-01T11:00:00Z'),
      dueAt: at('2026-05-01T12:00:10Z'),
    }),
    at('2026-05-01T12:00:00Z'),
  ),
  at('2026-05-01T12:00:00Z'),
  'a change a long while after the last run is due now',
);
assert.equal(
  dueAfterChange(
    state({
      lastRunAt: at('2026-05-01T11:59:50Z'),
      dueAt: at('2026-05-01T12:00:20Z'),
    }),
    at('2026-05-01T12:00:00Z'),
  ),
  at('2026-05-01T12:00:20Z'),
  'a change never pushes dueAt later',
);

// A run that saw a write during it comes back in 60 seconds; a quiet one waits for midnight or six hours.
const started = at('2026-05-01T12:00:00Z');
const quiet = afterRun(state({ seq: 3 }), 3, started, 'UTC', null);
assert.equal(
  quiet.dueAt,
  started + 6 * HOUR_MS,
  'six hours when midnight is further',
);
assert.equal(quiet.seq, 3);
assert.equal(quiet.leaseUntil, 0);
assert.equal(quiet.lastRunAt, started);
assert.equal(quiet.lastRunSeq, 3);
assert.equal(
  afterRun(state({ seq: 4 }), 3, started, 'UTC', null).lastRunSeq,
  3,
);
assert.equal(
  afterRun(state({ seq: 3 }), 3, at('2026-05-01T20:00:00Z'), 'UTC', null).dueAt,
  at('2026-05-02T00:05:00Z'),
  'midnight when it is nearer than six hours',
);
assert.equal(
  afterRun(state({ seq: 4 }), 3, started, 'UTC', null).dueAt,
  started + MINUTE_MS,
  'a write during the run comes back in 60s',
);
assert.equal(
  afterRun(state({ seq: 4, failures: 2 }), 3, started, 'UTC', null).failures,
  0,
  'a run clears the failures',
);

// A run that wrote nothing because a pass failed comes back in ten minutes, hourly once the day's full runs are spent.
const failedPass = { hasPassFailure: true };
assert.equal(
  afterRun(state({ seq: 3 }), 3, started, 'UTC', null, failedPass).dueAt,
  started + 10 * MINUTE_MS,
  'a failed pass is retried within minutes',
);
assert.equal(
  afterRun(
    state({ seq: 3, runsToday: 60, runsDay: at('2026-05-01T00:00:00Z') }),
    3,
    started,
    'UTC',
    null,
    failedPass,
  ).dueAt,
  started + HOUR_MS,
  'a pass that keeps failing waits an hour once the day is spent',
);
assert.equal(
  afterRun(state({ seq: 4 }), 3, started, 'UTC', null, failedPass).dueAt,
  started + MINUTE_MS,
  'a write during the run still comes back in 60s',
);
const failedRun = { uid: 'plan', failed: new Set<string>() };
logPassFailure('emailTwin', failedRun, new Error('aborted'));
assert.ok(
  failedRun.failed.has('emailTwin'),
  'a logged pass failure is recorded on the run, so the run asks for the retry wake',
);

// A held alert's morning wake brings the plan back sooner than its usual time, and never later.
const wake = at('2026-05-01T14:00:00Z');
assert.equal(afterRun(state({ seq: 3 }), 3, started, 'UTC', wake).dueAt, wake);
assert.equal(
  afterRun(state({ seq: 3 }), 3, started, 'UTC', started + 9 * HOUR_MS).dueAt,
  started + 6 * HOUR_MS,
  'a wake later than the usual time changes nothing',
);
assert.equal(
  afterRun(state({ seq: 4 }), 3, started, 'UTC', started + 10 * MINUTE_MS)
    .dueAt,
  started + MINUTE_MS,
  'a wake later than the gap after a write changes nothing',
);

// Midnight plus five minutes, in a zone, across a change of clocks.
const midnights: [string, string, string][] = [
  ['UTC', '2026-05-01T12:00:00Z', '2026-05-02T00:05:00Z'],
  ['UTC', '2026-05-01T23:59:00Z', '2026-05-02T00:05:00Z'],
  ['America/Los_Angeles', '2026-05-01T12:00:00Z', '2026-05-02T07:05:00Z'],
  ['America/Los_Angeles', '2026-03-07T20:00:00Z', '2026-03-08T08:05:00Z'],
  ['America/Los_Angeles', '2026-03-08T12:00:00Z', '2026-03-09T07:05:00Z'],
  ['America/Los_Angeles', '2026-11-01T12:00:00Z', '2026-11-02T08:05:00Z'],
  ['America/Los_Angeles', '2026-10-31T20:00:00Z', '2026-11-01T07:05:00Z'],
  ['Pacific/Auckland', '2026-05-01T12:00:00Z', '2026-05-02T12:05:00Z'],
  ['Pacific/Auckland', '2026-09-26T05:00:00Z', '2026-09-26T12:05:00Z'],
  ['Pacific/Auckland', '2026-09-27T05:00:00Z', '2026-09-27T11:05:00Z'],
  ['Pacific/Auckland', '2026-04-04T05:00:00Z', '2026-04-04T11:05:00Z'],
  ['Pacific/Auckland', '2026-04-05T05:00:00Z', '2026-04-05T12:05:00Z'],
];
midnights.forEach(([zone, now, expected]) =>
  assert.equal(
    new Date(nextMidnightAfter(at(now), zone)).toISOString(),
    new Date(at(expected)).toISOString(),
    `${zone} after ${now}`,
  ),
);

// Backoff: 1, 5, 15, 60 minutes, then it stays at 60.
assert.deepEqual(
  [1, 2, 3, 4, 5, 9].map((failures) => backoffMs(failures) / MINUTE_MS),
  [1, 5, 15, 60, 60, 60],
);
const failed = afterFailure(state({ failures: 3, seq: 9 }), started);
assert.equal(failed.failures, 4);
assert.equal(failed.dueAt, started + HOUR_MS);
assert.equal(failed.leaseUntil, 0);
assert.equal(
  dueAfterChange(failed, started + 5 * MINUTE_MS),
  started + HOUR_MS,
  'writes during a backoff do not cut it short',
);

// Cost guard: 60 full reworks in a local day slow the plan to one run in ten minutes until local midnight.
const midnight = at('2026-05-02T00:05:00Z');
const noon = at('2026-05-01T12:00:00Z');
const gapAt = (runsToday: number, now: number) =>
  gapAfterRun({ failures: 0, runsToday, nextMidnightAt: midnight }, now) /
  MINUTE_MS;
assert.deepEqual(
  [59, 60, 61].map((runs) => gapAt(runs, noon)),
  [1, 10, 10],
);
assert.equal(gapAt(61, midnight), 1, 'the guard ends at local midnight');
const guarded = state({
  runsToday: 60,
  runsDay: at('2026-05-01T00:00:00Z'),
  nextMidnightAt: midnight,
  lastRunAt: noon,
});
assert.equal(
  dueAfterChange({ ...guarded, dueAt: noon + HOUR_MS }, noon + 2 * MINUTE_MS),
  noon + 10 * MINUTE_MS,
);
assert.equal(
  afterRun({ ...guarded, seq: 2 }, 1, noon + HOUR_MS, 'UTC', null).dueAt,
  noon + HOUR_MS + 10 * MINUTE_MS,
);
assert.equal(
  afterRun(guarded, 0, noon, 'UTC', null).runsToday,
  61,
  'runs are counted in the same local day',
);
const nextDay = afterRun({ ...guarded, seq: 2 }, 1, midnight, 'UTC', null);
assert.equal(nextDay.runsToday, 1, 'a new local day starts the count again');
assert.equal(nextDay.dueAt, midnight + MINUTE_MS);
const countedLA = afterRun(
  state({ runsDay: at('2026-05-01T00:00:00Z'), runsToday: 7 }),
  0,
  at('2026-05-02T05:00:00Z'),
  'America/Los_Angeles',
  null,
);
assert.equal(countedLA.runsToday, 8, 'the day is the plan zone day, not UTC');

// The zone: the plan's, else the push hour's, else UTC; a name that is not a zone is skipped.
assert.equal(pickZone('Europe/Paris', 'Asia/Tokyo'), 'Europe/Paris');
assert.equal(pickZone(null, 'Asia/Tokyo'), 'Asia/Tokyo');
assert.equal(pickZone(undefined, null), 'UTC');
assert.equal(pickZone('Not/AZone', 'Asia/Tokyo'), 'Asia/Tokyo');
assert.equal(pickZone('', ''), 'UTC');

// Which plan changes count.
const plan = {
  startDate: 1,
  trackingPeriods: [{ level: 'plan', from: 1 }],
  stance: 'middle',
  sealed: { value: 'a', nonce: 'n' },
  updatedAt: 5,
  dirtyFrom: null,
  keyId: 'k',
  shareSummary: { value: 's' },
  doneForYouSeenAt: 1,
  spendSeenAt: null,
  walletCardAt: null,
  notify: { needsHome: true },
  sorting: null,
};
const counts = (patch: Record<string, unknown>) =>
  isCountedPlanChange(plan, { ...plan, ...patch });
[
  { startDate: 2 },
  { trackingPeriods: [] },
  { trackingPeriods: [{ level: 'plan', from: 2 }] },
  { stance: 'optimistic' },
  { sealed: { value: 'b', nonce: 'n' } },
  { updatedAt: 6 },
  { dirtyFrom: '2026-01' },
  { keyId: 'k2' },
  { walletCardAt: 7 },
].forEach((patch) =>
  assert.equal(counts(patch), true, `${Object.keys(patch)[0]} counts`),
);
[
  { shareSummary: { value: 't' } },
  { shareSummary: null },
  { doneForYouSeenAt: 2 },
  { notify: { needsHome: false } },
  { sorting: { x: 1 } },
  { somethingElse: true },
  { spendSeenAt: 9 },
].forEach((patch) =>
  assert.equal(counts(patch), false, `${Object.keys(patch)[0]} does not count`),
);
assert.equal(
  isCountedPlanChange(
    { ...plan, walletCardAt: 7 },
    { ...plan, walletCardAt: null },
  ),
  true,
  'turning the card off counts',
);
assert.equal(
  isCountedPlanChange(
    { ...plan, walletCardAt: 7, spendSeenAt: 1 },
    { ...plan, walletCardAt: 7, spendSeenAt: 2 },
  ),
  true,
  'what was seen in Spend counts while the card is on',
);
assert.equal(isCountedPlanChange(plan, plan), false);
assert.equal(
  isCountedPlanChange(undefined, plan),
  true,
  'a created plan counts',
);
assert.equal(
  isCountedPlanChange(plan, undefined),
  true,
  'a deleted plan counts',
);

// What the sort wrote is patched into the lists as a fresh read would give them: out of Needs a home, replaced in the window, added only when the window reaches its day.
const bought = (id: string, date: number) =>
  ({ id, date, needsHome: true, updatedAt: 1 }) as OpenPurchase;
const placedFrom = (purchase: OpenPurchase) => ({
  before: purchase,
  after: { ...purchase, needsHome: false, updatedAt: 2 },
});
const lists = {
  needsHome: [bought('a', 10), bought('b', 10), bought('old', 1)],
  purchases: [bought('a', 10), bought('c', 10)],
} as unknown as FiguresInput;
const patched = applyPlaced(
  lists,
  [placedFrom(bought('a', 10)), placedFrom(bought('old', 1))],
  5,
);
assert.deepEqual(
  patched.needsHome.map(({ id }) => id),
  ['b'],
);
assert.deepEqual(
  patched.purchases.map(({ id, needsHome }) => [id, needsHome]),
  [
    ['a', false],
    ['c', true],
  ],
  'a placement older than the window is not added to it',
);

console.log('runway rework: every case passed');

// The Wallet card's front says what needs the person, in one line, and its links open each item.
{
  const day = (month: number, date: number) => Date.UTC(2026, month - 1, date);
  const today = day(12, 8);
  assert.equal(describeNeedWhen(today, today, false), 'due today');
  assert.equal(describeNeedWhen(day(12, 9), today, false), 'due tomorrow');
  assert.equal(describeNeedWhen(day(12, 10), today, false), 'due in 2 days');
  assert.equal(describeNeedWhen(day(12, 11), today, false), 'due in 3 days');
  assert.equal(describeNeedWhen(day(12, 7), today, true), 'was due yesterday');
  assert.equal(describeNeedWhen(day(12, 5), today, true), 'was due 3 days ago');
  assert.equal(describeNeedWhen(day(12, 1), today, true), 'was due Dec 1st');
  assert.equal(
    describeNeedWhen(day(12, 12), today, false),
    'due Sat, Dec 12th',
  );
  const base: RunwayCardInput = {
    objectId: 'o',
    classId: 'c',
    currency: 'USD',
    zone: 'UTC',
    now: today,
    isTracking: true,
    freeToSpend: { kind: 'amount', cents: 100_00 },
    moneyOnHandCents: 100_00,
    pinned: [],
    others: [],
    newPurchases: 3,
    needs: [],
    cards: [],
    accounts: [],
    nextIncome: null,
  };
  const need = (
    kind: 'bill' | 'card',
    id: string,
    name: string,
    when: string,
  ) => ({
    kind,
    id,
    name,
    when,
  });
  const front = (input: RunwayCardInput) =>
    (
      buildRunwayCard(input).textModulesData as {
        id: string;
        header: string;
        body: string;
      }[]
    ).find(({ id }) => id === 'newPurchases');
  assert.equal(
    front(base)?.header,
    'Spend',
    'no needs keeps the purchases line',
  );
  const needs = [
    need('bill', 'rent', 'Rent', 'due today'),
    need('card', 'venture', 'Venture X', 'due tomorrow'),
  ];
  assert.deepEqual(front({ ...base, needs }), {
    id: 'newPurchases',
    header: 'Needs you',
    body: 'Rent due today · 1 more · 3 new purchases',
  });
  assert.equal(
    front({
      ...base,
      newPurchases: 0,
      needs: [
        ...needs,
        need('bill', 'a', 'Gym', 'due today'),
        need('bill', 'b', 'Phone', 'due today'),
      ],
    })?.body,
    'Rent due today · 3 more',
    'the soonest named, then the rest counted',
  );
  assert.equal(
    front({ ...base, newPurchases: 0 }),
    undefined,
    'nothing to say hides the line',
  );
  const links = (
    buildRunwayCard({ ...base, needs }).linksModuleData as {
      uris: { id: string; description: string; uri: string }[];
    }
  ).uris;
  assert.deepEqual(
    links.map(({ id, description }) => [id, description]),
    [['open', 'Open Runway']],
    'the back carries one link, into Runway',
  );
}

// The Wallet card's back lists cards and accounts by the person's own names, amounts only.
{
  const day = (month: number, date: number) => Date.UTC(2026, month - 1, date);
  const input: RunwayCardInput = {
    objectId: 'o',
    classId: 'c',
    currency: 'USD',
    zone: 'UTC',
    now: day(12, 8),
    isTracking: true,
    freeToSpend: { kind: 'amount', cents: 100_00 },
    moneyOnHandCents: 100_00,
    pinned: [],
    others: [],
    newPurchases: 0,
    needs: [],
    cards: [
      {
        id: 'v',
        name: 'Venture X',
        owedCents: 820_50,
        dueOn: day(12, 14),
        isPastDue: false,
        soonText: null,
        agoText: null,
      },
      {
        id: 's',
        name: 'Savor',
        owedCents: 40_00,
        dueOn: null,
        isPastDue: false,
        soonText: null,
        agoText: null,
      },
    ],
    accounts: [
      { id: 'a', name: 'Joint', cents: 2_140_00 },
      { id: 'b', name: 'Savings', cents: 500_25 },
    ],
    nextIncome: null,
  };
  const module = (card: RunwayCardInput, id: string) =>
    (
      buildRunwayCard(card).textModulesData as {
        id: string;
        header: string;
        body: string;
      }[]
    ).find((entry) => entry.id === id);
  assert.deepEqual(
    module(
      {
        ...input,
        needs: [{ kind: 'card', id: 'v', name: 'Venture X', when: 'due Sun' }],
      },
      'cards',
    ),
    {
      id: 'cards',
      header: 'Cards · $860.50 owed',
      body: '$820.50 · Venture X · due Dec 14th',
    },
    'only a due card is listed, the total is every card',
  );
  assert.equal(module(input, 'cards')?.body, 'Nothing due right now');
  assert.deepEqual(module(input, 'allMoney'), {
    id: 'allMoney',
    header: 'All money',
    body: '$100.00 across 2 accounts',
  });
  assert.equal(
    module({ ...input, cards: [] }, 'cards'),
    undefined,
    'Plan level has no cards module',
  );
  assert.equal(
    module({ ...input, accounts: [] }, 'allMoney')?.body,
    '$100.00',
    'the total stands without accounts',
  );
  const lines = getWalletAccountLines([
    {
      id: 'x',
      name: 'Capital One 360 Checking',
      institution: 'Capital One',
      kind: 'checking',
      countedTowardTotal: true,
      isPullAccount: false,
      balanceCents: 1_00,
      createdAt: 1,
      archivedAt: null,
    },
    {
      id: 'y',
      name: 'Chase',
      institution: 'Chase',
      kind: 'checking',
      countedTowardTotal: true,
      isPullAccount: false,
      balanceCents: 0,
      createdAt: 2,
      archivedAt: null,
    },
  ] as unknown as OpenAccount[]);
  assert.deepEqual(
    lines.map(({ name }) => name),
    ['360 Checking', 'Checking'],
    'the bank is taken out of an account name',
  );
}
