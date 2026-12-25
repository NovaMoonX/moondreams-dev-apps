// Money moved into a bill after its pay-on or due day stays with that payment: `npm run check:runway-engine`.
import assert from 'node:assert/strict';
import { mock } from 'node:test';

import {
  computeFigures,
  toFiguresInput,
  type FiguresInput,
} from '../../src/apps/runway/engine/figures.ts';
import { getNextTierRank } from '../../src/apps/runway/engine/priorities.ts';
import { DAY_MS, toDayKey } from '../../src/apps/runway/engine/dates.ts';
import {
  collectItemMoney,
  withHeldAfter,
} from '../../src/apps/runway/engine/itemMoney.ts';
import { deriveBalances } from '../../src/apps/runway/engine/balances.ts';
import {
  getHeldFor,
  toWrittenMark,
} from '../../src/apps/runway/engine/autoPayWrite.ts';
import {
  describePaidEffect,
  getPaidEffect,
  getPaymentShortCents,
  isFundable,
} from '../../src/apps/runway/utils/billFill.ts';
import { selectBalanceInputs } from '../../src/apps/runway/store/selectors/balanceSelectors.ts';
import {
  stateWithMoves,
  withMove,
} from '../../src/apps/runway/store/selectors/lateBillSelectors.ts';
import { selectBillFillFacts } from '../../src/apps/runway/store/selectors/billFillSelectors.ts';
import {
  computeDraftView,
  selectBillPayments,
  selectBillProgress,
  selectDraftHeldByItem,
  selectRefillWaitingIds,
  selectSettledKey,
  selectStance,
} from '../../src/apps/runway/store/selectors/runwaySelectors.ts';
import {
  getPreviewInputs,
  previewChange,
  previewLookahead,
  toAddedChange,
  type PreviewChange,
  type PreviewVersion,
} from '../../src/apps/runway/store/selectors/previewSelectors.ts';
import { selectLookahead } from '../../src/apps/runway/store/selectors/lookaheadSelectors.ts';
import {
  describeLateBill,
  describeLateLabel,
  describeLateRows,
  describeLateToast,
  getLateBillSplit,
  getLateDueOns,
  getNextUnpaidDueOn,
} from '../../src/apps/runway/utils/lateBill.ts';
import { formatDateOrdinalUTC } from '../../src/utils/formatUtils.ts';
import {
  toHandMoves,
  toMatchMoves,
} from '../../src/apps/runway/utils/paidPreview.ts';
import { maskFigures } from '../../src/apps/runway/utils/maskText.ts';
import { LATE_BILL_WORDS } from '../../src/apps/runway/constants.ts';
import type { RootState } from '../../src/store/index.ts';
import type {
  OpenDay,
  OpenMove,
  OpenPurchase,
  OpenRecord,
  OpenVersion,
  PlanItemDoc,
  Schedule,
} from '../../src/apps/runway/types.ts';

/** Dec 2026 and the first months of 2027. */
const d = (month: number, day: number) =>
  Date.UTC(month > 6 ? 2026 : 2027, month - 1, day);
const start = d(11, 20);
const never = { onDate: null, afterCount: null };
const exact = (cents: number) => ({ lowCents: cents, highCents: cents });

const item = (
  id: string,
  kind: PlanItemDoc['kind'],
  parentId: string | null = null,
): PlanItemDoc => ({
  id,
  kind,
  parentId,
  createdAt: start,
  endedAt: null,
  archivedAt: null,
  heldReleasedOn: null,
  becameItemId: null,
});

const version = (itemId: string, kind: string, payload: object) =>
  ({
    id: `v_${itemId}`,
    itemId,
    kind,
    createdAt: start,
    effectiveFrom: start,
    effectiveUntil: null,
    payload,
  }) as unknown as OpenVersion;

const monthly: Schedule = {
  kind: 'monthly',
  anchor: d(1, 1),
  monthDays: [1],
};
const once: Schedule = { kind: 'once', anchor: d(1, 1), monthDays: [] };
const weekly: Schedule = { kind: 'weekly', anchor: d(1, 1), monthDays: [] };

const move = (id: string, kind: string, date: number, payload: object) =>
  ({
    id,
    kind,
    date,
    refId: kind === 'start' ? null : 'rent',
    reversesMoveId: null,
    createdAt: date,
    payload,
  }) as unknown as OpenMove;
const begin = (cents: number) =>
  move('start', 'start', start, { amountCents: cents, holding: 'money' });
const moved = (date: number, cents = 120_000) =>
  move(`t_${date}`, 'transfer', date, {
    fromId: null,
    toId: 'rent',
    cents,
    note: null,
    isOutside: false,
  });
const takenBack = (date: number, of: OpenMove) =>
  ({
    ...of,
    id: `back_${of.id}`,
    date,
    createdAt: date,
    reversesMoveId: of.id,
  }) as OpenMove;
const paid = (dueOn: number, paidOn: number, cents = 120_000) =>
  move(`p_${dueOn}`, 'billPaid', dueOn, {
    amountCents: cents,
    paidOn,
    fromFreeCents: 0,
  });

/** A confirmed pay day that set `cents` aside for the bill. */
const confirmedPay = (on: number, cents: number) => ({
  day: {
    id: `pay_${on}`,
    payLineId: 'line',
    sourceId: 'job',
    expectedOn: on,
    arrivedOn: on,
    confirmedAt: on,
    status: 'confirmed',
    doneLineIds: [],
    handDoneLineIds: [],
    handUndoneLineIds: [],
    moveNotes: {},
    override: {
      pairings: null,
      holdResolutions: {},
      payloads: {},
      billCents: {},
      horizonCents: null,
    },
  } as OpenDay,
  record: {
    id: `rec_${on}`,
    dayId: `pay_${on}`,
    kind: 'confirmed',
    createdAt: on,
    payload: {
      arrivedCents: 0,
      lines: [
        {
          lineId: `pay_${on}:rent`,
          itemId: 'rent',
          cents,
          repaysFree: false,
          costId: null,
        },
      ],
    },
  } as unknown as OpenRecord,
});

interface Case {
  today: number;
  moves?: OpenMove[];
  schedule?: Schedule;
  payOnDay?: number | null;
  /** A ranged bill; the exact $1,200 otherwise. */
  amount?: { lowCents: number; highCents: number };
  startCents?: number;
  pays?: ReturnType<typeof confirmedPay>[];
  /** A monthly pay still to come, on this day of the month. */
  comingPay?: { day: number; cents: number };
  /** At Link, the bank's figure for the one account. */
  bankCents?: number;
  level?: 'plan' | 'track' | 'link';
  charges?: OpenPurchase[];
  /** The card the bill is charged to, with no balance from a bank. */
  cardId?: string;
}

const inputOf = (o: Case): FiguresInput => {
  const level = o.level ?? 'plan';
  const pay = o.comingPay;
  return toFiguresInput({
    today: o.today,
    zone: null,
    plan: {
      startDate: start,
      stance: 'conservative',
      trackingPeriods:
        level === 'plan'
          ? []
          : [
              {
                from: start,
                to: null,
                linkedFrom: level === 'link' ? start : null,
              },
            ],
    },
    items: [
      item('rent', 'bill'),
      ...(pay ? [item('job', 'source'), item('line', 'payLine', 'job')] : []),
    ],
    versions: [
      version('rent', 'bill', {
        name: 'Rent',
        emoji: null,
        priority: 'must',
        orderIndex: 1,
        amount: o.amount ?? exact(120_000),
        timing: { kind: 'date', schedule: o.schedule ?? monthly },
        ending: never,
        fundedBy: { kind: 'suggested' },
        stanceOverride: null,
        groupId: null,
        payOnDay: o.payOnDay ?? null,
        ...(o.cardId ? { paidByCardId: o.cardId } : {}),
      }),
      ...(pay
        ? [
            version('job', 'source', { name: 'Job', pairings: [] }),
            version('line', 'payLine', {
              name: 'Pay',
              accountId: null,
              schedule: {
                kind: 'monthly',
                anchor: d(12, pay.day),
                monthDays: [pay.day],
              },
              amount: exact(pay.cents),
              ending: never,
              stanceOverride: null,
              pairings: [],
            }),
          ]
        : []),
    ],
    days: (o.pays ?? []).map((entry) => entry.day),
    records: (o.pays ?? []).map((entry) => entry.record),
    moves: [begin(o.startCents ?? 500_000), ...(o.moves ?? [])],
    purchases: o.charges ?? [],
    needsHome: (o.charges ?? []).filter((charge) => charge.needsHome),
    cards: o.cardId
      ? [
          {
            id: o.cardId,
            createdAt: start,
            updatedAt: start,
            archivedAt: null,
            linkId: null,
            issuer: 'Chase',
            name: 'Sapphire',
            dueDay: null,
          },
        ]
      : [],
    savedAccounts:
      o.bankCents === undefined
        ? []
        : [
            {
              id: 'checking',
              createdAt: start,
              updatedAt: start,
              archivedAt: null,
              linkId: 'bank',
              name: 'Checking',
              institution: 'Bank',
              kind: 'checking',
              countedTowardTotal: true,
              isPullAccount: true,
              lastFour: '1111',
              balanceCents: null,
              balanceOn: null,
              holds: [],
              apyBps: null,
              interestDay: null,
            },
          ],
    accountBalances:
      o.bankCents === undefined
        ? []
        : [
            {
              id: 'checking',
              asOf: o.today,
              cents: o.bankCents,
              availableCents: null,
              limitCents: null,
              hasInstantBalance: null,
            },
          ],
    startedPayments: [],
    closing: null,
  });
};

/** Free to Spend, then each of the first payments as `[funded, covered by Free to Spend]`. */
const read = (o: Case, count = 2) => {
  const figures = computeFigures(inputOf(o));
  return [
    figures.balances.freeToSpendCents,
    ...figures.detail.payments.rent
      .slice(0, count)
      .map((payment) => [
        payment.fundedCents,
        figures.billCover.payments.find(
          (entry) => entry.dueOn === payment.dueOn,
        )?.coveredCents ?? 0,
      ]),
  ];
};

const stateOf = (o: Case) => {
  const input = inputOf(o);
  return {
    runway: {
      ...input,
      isLoaded: true,
      isCardsLoaded: true,
      shown: { from: start, closing: null, startDate: start },
      recordsFor: input.days.map((day) => day.id).join(','),
      links: [],
      matchKeys: {},
      matchSources: {},
      closingFor: 'none',
      loadDay: o.today,
      failedRebuild: null,
    },
  } as unknown as RootState;
};
/** The selectors read the clock, so they are read as of the case's own day. */
const asOf = <T>(today: number, read: () => T): T => {
  mock.timers.enable({ apis: ['Date'], now: today + DAY_MS / 2 });
  const result = read();
  mock.timers.reset();
  return result;
};
const lookaheadFor = (o: Case) =>
  asOf(o.today, () => selectLookahead(stateOf(o), o.today));

const dec20 = moved(d(12, 20));
const jan3 = moved(d(1, 3));
const payOn = { payOnDay: 15 };

// Monthly, paid on the 15th, moved Dec 20th: January holds it, February is covered and not funded.
const early = { ...payOn, today: d(12, 20), moves: [dec20] };
const held = [260_000, [120_000, 0], [0, 120_000]];
assert.deepEqual(read(early), held);
assert.deepEqual(
  read({ ...early, moves: [dec20, paid(d(1, 1), d(12, 20))] }),
  held,
  'once paid, February is not funded by money already spent',
);

// No pay-on day, moved late on Jan 3rd; then the same with a pay-on day.
const late = { today: d(1, 3), moves: [jan3] };
assert.deepEqual(read(late), held);
assert.deepEqual(
  read({ ...late, moves: [jan3, paid(d(1, 1), d(1, 3))] }),
  held,
);
assert.deepEqual(read({ ...payOn, ...late }), held);

// One-time bill moved after its pay-on day, then paid.
const single = { ...early, schedule: once };
assert.deepEqual(read(single, 1), [380_000, [120_000, 0]]);
assert.deepEqual(
  read({ ...single, moves: [dec20, paid(d(1, 1), d(12, 20))] }, 1),
  [380_000, [120_000, 0]],
);

// Bigger than the payment: the rest goes to the next.
assert.deepEqual(read({ ...early, moves: [moved(d(12, 20), 200_000)] }), [
  260_000,
  [200_000, 0],
  [80_000, 40_000],
]);

// Partial: Free to Spend covers what is missing.
assert.deepEqual(read({ ...early, moves: [moved(d(12, 20), 50_000)] }), [
  260_000,
  [50_000, 70_000],
  [0, 120_000],
]);

// Taken back: nothing is funded and both are covered.
assert.deepEqual(
  read({ ...early, moves: [dec20, takenBack(d(12, 20), dec20)] }),
  [260_000, [0, 120_000], [0, 120_000]],
);

// Weekly, two payments late: the older takes the move first, the next the rest.
assert.deepEqual(
  read(
    { schedule: weekly, today: d(1, 9), moves: [moved(d(1, 9), 180_000)] },
    3,
  ),
  [0, [180_000, 0], [60_000, 0], [0, 120_000]],
);
// Weekly, the first paid on its day: a move after it belongs to the second.
assert.deepEqual(
  read({
    schedule: weekly,
    today: d(1, 3),
    moves: [moved(d(1, 1)), paid(d(1, 1), d(1, 1)), moved(d(1, 3))],
  }),
  [0, [120_000, 0], [120_000, 0]],
);

// A pay that lands after the move is the next payment's; one before it stays, and the surplus moves on.
assert.deepEqual(
  read({ ...early, today: d(12, 22), pays: [confirmedPay(d(12, 22), 60_000)] }),
  [260_000, [120_000, 0], [60_000, 60_000]],
);
assert.deepEqual(read({ ...early, pays: [confirmedPay(d(12, 1), 60_000)] }), [
  260_000,
  [180_000, 0],
  [60_000, 60_000],
]);
assert.deepEqual(
  read({ ...late, today: d(1, 5), pays: [confirmedPay(d(1, 5), 60_000)] }),
  [260_000, [120_000, 0], [60_000, 60_000]],
);

// Track, and Link, where Free to Spend follows the bank's figure.
assert.deepEqual(read({ ...early, level: 'track' }), held);
assert.deepEqual(read({ ...early, level: 'link', bankCents: 500_000 }), held);
assert.deepEqual(read({ ...late, level: 'link', bankCents: 500_000 }), held);

// A payment never marked paid takes a late move only for 15 days, so a later one is the next payment's.
const junDue = (o: Case) => {
  const figures = computeFigures(inputOf(o));
  return [
    figures.balances.freeToSpendCents,
    ...figures.detail.payments.rent
      .slice(5, 7)
      .map((payment) => payment.fundedCents),
  ];
};
assert.deepEqual(
  junDue({ today: d(6, 20), moves: [moved(d(6, 20))] }),
  [380_000, 0, 120_000],
);
assert.deepEqual(
  junDue({ today: d(6, 10), moves: [moved(d(6, 10))] }),
  [260_000, 120_000, 0],
  'still listed as late, June takes it',
);
assert.deepEqual(
  computeFigures(
    inputOf({ schedule: weekly, today: d(2, 26), moves: [moved(d(2, 26))] }),
  )
    .detail.payments.rent.slice(5, 8)
    .map((payment) => [payment.dueOn, payment.fundedCents]),
  [
    [d(2, 5), 0],
    [d(2, 12), 120_000],
    [d(2, 19), 0],
  ],
  'weekly: only one still within its 15 days takes it',
);

// A skipped payment with a later one paid is no longer owed.
assert.deepEqual(
  read(
    { today: d(2, 20), moves: [paid(d(2, 1), d(2, 1)), moved(d(2, 20))] },
    3,
  ),
  [260_000, [0, 0], [0, 0], [120_000, 0]],
);

// Paid for more than planned, out of the money moved in: nothing is left for February.
assert.deepEqual(
  read({
    today: d(1, 3),
    moves: [moved(d(1, 3), 150_000), paid(d(1, 1), d(1, 3), 150_000)],
  }),
  [230_000, [150_000, 0], [0, 120_000]],
);
// Paid for less: the rest is February's.
assert.deepEqual(
  read({
    today: d(1, 3),
    moves: [moved(d(1, 3)), paid(d(1, 1), d(1, 3), 90_000)],
  }),
  [290_000, [120_000, 0], [30_000, 90_000]],
);
// A ranged bill paid under the planned figure leaves the difference too.
assert.deepEqual(
  read({
    amount: { lowCents: 90_000, highCents: 150_000 },
    today: d(1, 3),
    moves: [moved(d(1, 3), 150_000), paid(d(1, 1), d(1, 3), 100_000)],
  }),
  [250_000, [150_000, 0], [50_000, 100_000]],
);

// Paid early, then money moved before the due day: it settles the paid payment, as `settlePaid` reads it.
assert.deepEqual(read({ ...early, moves: [paid(d(1, 1), d(12, 15)), dec20] }), [
  260_000,
  [120_000, 0],
  [0, 120_000],
]);

// Money a later paid mark spent is not still shown on the payment it skipped.
assert.deepEqual(
  read({
    today: d(2, 3),
    startCents: 0,
    pays: [confirmedPay(d(12, 22), 120_000)],
    moves: [paid(d(2, 1), d(2, 1))],
  }).slice(1),
  [
    [0, 0],
    [0, 0],
  ],
);

// Random plans from a fixed seed: unpaid payments never show more between them than the bill holds.
const random = (seed: number) => {
  const next = (state: number) => (state * 48_271) % 2_147_483_647;
  const states = Array.from({ length: 40 }).reduce<number[]>(
    (acc) => [...acc, next(acc[acc.length - 1])],
    [next(seed)],
  );
  return (at: number, below: number) => states[at] % below;
};
const planAt = (index: number): Case => {
  const pick = random(1_000 + index * 7_919);
  const today = d(12, 1) + pick(0, 100) * DAY_MS;
  const span = (today - start) / DAY_MS;
  const at = (slot: number) => start + pick(slot, span + 1) * DAY_MS;
  const schedule = [monthly, once, weekly][pick(1, 3)];
  const gap = schedule === weekly ? 7 : 31;
  const moves = [0, 1, 2]
    .slice(0, pick(2, 4))
    .map((n) => moved(at(3 + n), [50_000, 120_000, 200_000][pick(6 + n, 3)]));
  const marks = [0, 1, 2, 3].flatMap((n) => {
    const dueOn =
      schedule === weekly ? d(1, 1) + n * gap * DAY_MS : d(n + 1, 1);
    const on = dueOn + (pick(9 + n, 45) - 20) * DAY_MS;
    const cents = [90_000, 120_000, 150_000][pick(13 + n, 3)];
    return pick(17 + n, 2) === 0 && on >= start && on <= today
      ? [paid(dueOn, on, cents)]
      : [];
  });
  const pays = [0, 1]
    .slice(0, pick(21, 3))
    .map((n) => confirmedPay(at(22 + n), [30_000, 60_000][pick(24 + n, 2)]));
  return {
    today,
    schedule,
    payOnDay: schedule === weekly ? null : [null, 15, 25][pick(26, 3)],
    amount:
      pick(27, 3) === 0 ? { lowCents: 90_000, highCents: 150_000 } : undefined,
    startCents: 900_000,
    moves: [
      ...new Map(
        [...moves, ...marks].map((entry) => [entry.id, entry]),
      ).values(),
    ],
    pays: [...new Map(pays.map((entry) => [entry.day.id, entry])).values()],
  };
};
Array.from({ length: 3_000 }, (_, index) => {
  const figures = computeFigures(inputOf(planAt(index)));
  const balances = figures.balances;
  const payments = figures.detail.payments.rent;
  const shown = payments
    .filter((payment) => payment.paid === null)
    .reduce(
      (sum, payment) => sum + Math.min(payment.fundedCents, payment.totalCents),
      0,
    );
  const held = figures.detail.assignedByItem.rent ?? 0;
  assert.ok(shown <= Math.max(0, held), `plan ${index}: ${shown} > ${held}`);
  assert.equal(
    balances.freeToSpendCents,
    balances.moneyOnHandCents - balances.assignedToBillsCents,
    `plan ${index}`,
  );
  return index;
});

// Lookahead: February, no longer funded by January's money, is asked of its pay and named short there.
const tight = {
  ...early,
  startCents: 150_000,
  comingPay: { day: 28, cents: 50_000 },
};
const [firstProblem] = lookaheadFor(tight).problems;
assert.deepEqual(
  firstProblem.kind === 'short' && [firstProblem.on, firstProblem.shortBy],
  [d(12, 28), 70_000],
);
const askedOfFirstPay = (o: Case) =>
  lookaheadFor(o).steps[0].lines.find((line) => line.itemId === 'rent')?.cents;
assert.equal(askedOfFirstPay(tight), 50_000);
assert.equal(
  askedOfFirstPay({ ...late, comingPay: { day: 15, cents: 200_000 } }),
  120_000,
  'a late move is not counted toward the next payment by the draft',
);

// What the bill's sheet says while an earlier payment is late and unpaid.
const factsOf = (o: Case) =>
  asOf(o.today, () => selectBillFillFacts(stateOf(o), o.today, null));
const splitOf = (o: Case, nextDueOn: number) =>
  getLateBillSplit(
    'rent',
    factsOf(o),
    getLateDueOns(lookaheadFor(o), 'rent', o.today),
    nextDueOn,
  );
const onThe20th: Schedule = {
  kind: 'monthly',
  anchor: d(12, 20),
  monthDays: [20],
};
/** Without no-break spaces, and without the year a date carries when it isn't this one. */
const plain = (text: string) =>
  text
    .replace(/,\u00a0\d{4}/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\u2060/g, '');
const lateRent = {
  schedule: onThe20th,
  today: d(12, 23),
  moves: [moved(d(12, 19), 70_000)],
  pays: [confirmedPay(d(12, 22), 40_000)],
};
// Nothing is left free here, so what the bill lacks is what it is short.
const brokeRent = { ...lateRent, startCents: 70_000 };
/** A raise or a lowering made today, `at` milliseconds into it. */
const change = (difference: number, at: number) => {
  const made =
    difference > 0
      ? moved(d(12, 23), difference)
      : move('lower', 'transfer', d(12, 23), {
          fromId: 'rent',
          toId: null,
          cents: -difference,
          note: null,
          isOutside: false,
          route: null,
        });
  return { ...made, id: `${made.id}_${at}`, createdAt: d(12, 23) + at };
};
const setTo = (total: number) =>
  splitOf(
    { ...brokeRent, moves: [...brokeRent.moves, change(total - 110_000, 1)] },
    d(1, 20),
  )!;
const figuresOfSplit = (split: ReturnType<typeof setTo>) => [
  split.lateHeldCents,
  split.upcoming[0]?.heldCents,
  split.heldCents,
];
assert.equal(
  plain(describeLateBill(splitOf(lateRent, d(1, 20))!)),
  'Dec 20th is late, but the money is ready',
  'Free to Spend covers it',
);
const rowsOf = (split: ReturnType<typeof setTo>) =>
  describeLateRows(split).map((row) => plain(`${row.name} | ${row.text}`));

const short = splitOf(brokeRent, d(1, 20))!;
assert.deepEqual(figuresOfSplit(short), [70_000, 40_000, 110_000]);
assert.equal(plain(describeLateBill(short)), 'Dec 20th is late: $500.00 short');
assert.equal(
  plain(describeLateLabel(short)),
  'For Dec 20th and Jan 20th together',
);
assert.deepEqual(rowsOf(short), [
  'Dec 20th | $500.00 short',
  'Jan 20th | $400.00 set aside',
]);
assert.deepEqual(
  short.late[0].sources.map((source) => source.cents),
  [70_000],
);

const covered = setTo(160_000);
assert.deepEqual(figuresOfSplit(covered), [120_000, 40_000, 160_000]);
assert.equal(
  plain(describeLateBill(covered)),
  'Dec 20th is late, but the money is ready',
);
assert.equal(
  plain(describeLateToast(covered, true, '$500.00')),
  'Set aside $500.00. Dec 20th is covered.',
);
assert.equal(
  plain(describeLateToast(setTo(50_000), false, '$600.00')),
  'Took back $600.00. Dec 20th is $500.00 short.',
);

// What is typed is what the two read together, raised or lowered.
assert.deepEqual(figuresOfSplit(setTo(90_000)), [70_000, 20_000, 90_000]);
assert.deepEqual(figuresOfSplit(setTo(50_000)), [50_000, 0, 50_000]);
assert.equal(setTo(200_000).heldCents, 200_000);

// A payment two ahead counts the one between.
const twoAhead = splitOf(brokeRent, d(2, 20))!;
assert.deepEqual(
  twoAhead.upcoming.map((entry) => entry.dueOn),
  [d(1, 20), d(2, 20)],
);
assert.equal(
  plain(describeLateLabel(twoAhead)),
  'For Dec 20th to Feb 20th together',
);

// Mark paid takes the late payment, and says what the mark would write.
const [owed] = computeFigures(inputOf(lateRent)).detail.payments.rent;
assert.deepEqual([owed.dueOn, owed.heldNowCents], [d(12, 20), 110_000]);

// And says what it takes of the money set aside for the next one.
type Figures = ReturnType<typeof computeFigures>;
const sideOf = (figures: Figures) => ({
  payments: figures.detail.payments,
  freeCents: figures.balances.freeToSpendCents,
  cover: figures.billCover,
});
type Marked = {
  payment: Figures['detail']['payments']['rent'][number];
  amountCents: number;
};
const effectFrom = (
  marked: readonly Marked[],
  before: Figures,
  after: Figures,
) =>
  getPaidEffect({
    marks: marked.map((mark) => ({ billId: 'rent', ...mark })),
    before: sideOf(before),
    after: sideOf(after),
  });
const sayEffect = (effect: ReturnType<typeof effectFrom>, isDone = false) =>
  describePaidEffect(effect, String, { isDone, isHidden: false }).map((line) =>
    // A date in another year is written the other way round.
    plain(line).replace(/([A-Z][a-z]{2} \d+\w{2})’s (\d+)/g, '$2 from $1'),
  );
/** The confirm's words against the figures they stand for. */
const checkWords = (
  label: string,
  marked: readonly Marked[],
  before: Figures,
  after: Figures,
) => {
  const effect = effectFrom(marked, before, after);
  const markedDueOns = marked.map((mark) => mark.payment.dueOn);
  const change =
    after.balances.freeToSpendCents - before.balances.freeToSpendCents;
  const others = before.detail.payments.rent.flatMap((entry) => {
    const next = after.detail.payments.rent.find(
      (later) => later.dueOn === entry.dueOn,
    );
    if (!next || entry.paid !== null || markedDueOns.includes(entry.dueOn))
      return [];
    const covered = (of: typeof entry) =>
      Math.min(of.fundedCents, of.totalCents);
    return [
      {
        date: plain(formatDateOrdinalUTC(entry.dueOn)),
        lost: covered(entry) - covered(next),
        isUnheld:
          markedDueOns.some((dueOn) => dueOn > entry.dueOn) &&
          covered(next) === 0 &&
          !after.billCover.payments.some(
            (cover) => cover.dueOn === entry.dueOn && cover.coveredCents > 0,
          ),
      },
    ];
  });
  const lost = others.filter((other) => other.lost > 0);
  const unheld = others.filter((other) => other.isUnheld);
  // A plan that never said what it holds has no Free to Spend to speak of.
  const silent = getPaidEffect({
    marks: marked.map((mark) => ({ billId: 'rent', ...mark })),
    before: { ...sideOf(before), freeCents: null },
    after: { ...sideOf(after), freeCents: null },
  });
  [false, true].forEach((isDone) =>
    assert.ok(
      !sayEffect(silent, isDone).join(' ').includes('Free to Spend'),
      `${label}: said with no money`,
    ),
  );
  const sources = [
    ...lost.map((other) => ({ cents: other.lost, date: other.date })),
    ...(change < 0 && effect.fromFreeCents > 0
      ? [{ cents: effect.fromFreeCents, date: null }]
      : []),
  ];
  [false, true].forEach((isDone) => {
    const lines = sayEffect(effect, isDone);
    const text = lines.join(' | ');
    const at = `${label} ${isDone ? 'done' : 'ahead'}: ${text}`;
    assert.ok(lines.length <= 2, `${at}: over two sentences`);
    const over = text.match(/leaving (?:it|Free to Spend) (\d+) over/);
    const left = after.balances.freeToSpendCents;
    assert.equal(
      over ? Number(over[1]) : null,
      change < 0 && left < 0 ? -left : null,
      `${at}: over`,
    );
    const hidden = describePaidEffect(effect, String, {
      isDone,
      isHidden: true,
    });
    assert.ok(!hidden.join(' ').includes(' over'), `${at}: hidden`);
    const down = text.match(/Free to Spend goes down (\d+)/);
    const up = text.match(/Free to Spend goes up (\d+)/);
    const fromFree = text.match(/(\d+) (?:comes from|from) Free to Spend/);
    const net = down ? -Number(down[1]) : up ? Number(up[1]) : null;
    // Free to Spend is folded away only as the smallest of three or more sources.
    if (net !== null) assert.equal(net, change, at);
    else if (fromFree) assert.equal(-Number(fromFree[1]), change, at);
    else if (!text.includes('from other places')) assert.equal(change, 0, at);
    if (net !== null && fromFree)
      assert.notEqual(Number(fromFree[1]), -change, `${at}: said twice`);
    const named = [
      ...text.matchAll(/(\d+) from ([A-Z][a-z]{2} \d+\w{2})/g),
    ].map((match) => `${match[2]} ${match[1]}`);
    const expected = lost.map((other) => `${other.date} ${other.lost}`);
    if (sources.length <= 2) assert.deepEqual(named, expected, `${at}: used`);
    else {
      assert.equal(named.length <= 2, true, at);
      named.forEach((entry) => assert.ok(expected.includes(entry), at));
      const total = [
        ...named.map((entry) => Number(entry.split(' ').at(-1))),
        ...(fromFree ? [Number(fromFree[1])] : []),
        Number(text.match(/(\d+) from other/)?.[1] ?? 0),
      ].reduce((sum, cents) => sum + cents, 0);
      assert.equal(
        total,
        sources.reduce((sum, source) => sum + source.cents, 0),
        `${at}: folded`,
      );
    }
    const line = lines.find((entry) => /stays? unpaid/.test(entry)) ?? '';
    assert.equal(line !== '', unheld.length > 0, `${at}: unheld`);
    unheld.forEach((other) =>
      assert.ok(line.includes(other.date), `${at}: unheld ${other.date}`),
    );
  });
};

// Marked paid, late or early, for part or all of it: what it used leaves the bill, and the next one too.
const markedCount = Array.from({ length: 3_000 }, (_, index) => {
  const plan = planAt(index);
  const before = computeFigures(inputOf(plan));
  const payments = before.detail.payments.rent;
  const unpaid = payments.filter((payment) => payment.paid === null);
  const pick = random(2_000 + index * 3_571);
  const payment = unpaid[pick(1, Math.min(3, unpaid.length) || 1)];
  if (!payment) return 0;
  const amountCents = Math.round(
    payment.totalCents * [1, 0.4, 0.75, 1.25][pick(2, 4)],
  );
  const fromFreeCents = Math.max(
    0,
    amountCents - getHeldFor(payment, amountCents),
  );
  const usedCents = amountCents - fromFreeCents;
  const mark = move(`m_${payment.dueOn}`, 'billPaid', payment.dueOn, {
    amountCents,
    paidOn: plan.today,
    fromFreeCents,
  });
  const after = computeFigures(
    inputOf({ ...plan, moves: [...(plan.moves ?? []), mark] }),
  );
  const held = after.detail.assignedByItem.rent ?? 0;
  const shown = after.detail.payments.rent
    .filter((entry) => entry.paid === null)
    .reduce(
      (sum, entry) => sum + Math.min(entry.fundedCents, entry.totalCents),
      0,
    );
  const label = `mark ${index} ${payment.dueOn < plan.today ? 'late' : 'early'}`;
  assert.ok(shown <= Math.max(0, held), `${label}: ${shown} > ${held}`);
  assert.equal(
    held,
    (before.detail.assignedByItem.rent ?? 0) - usedCents,
    `${label} held`,
  );
  checkWords(label, [{ payment, amountCents }], before, after);
  return unpaid[0].dueOn === payment.dueOn ? 0 : 1;
}).reduce<number>((sum, used) => sum + used, 0);
assert.ok(markedCount > 200, `marks out of turn: ${markedCount}`);

/** What marking one of `lateRent`'s payments paid today, in full, says. */
const saidOf = (dueOn: number) => {
  const before = computeFigures(inputOf(lateRent));
  const payment = before.detail.payments.rent.find(
    (entry) => entry.dueOn === dueOn,
  )!;
  const amountCents = payment.totalCents;
  const mark = move('preview', 'billPaid', dueOn, {
    amountCents,
    paidOn: lateRent.today,
    fromFreeCents: amountCents - getHeldFor(payment, amountCents),
  });
  const after = computeFigures(
    inputOf({ ...lateRent, moves: [...lateRent.moves, mark] }),
  );
  checkWords(`lateRent ${dueOn}`, [{ payment, amountCents }], before, after);
  return sayEffect(effectFrom([{ payment, amountCents }], before, after));
};
assert.deepEqual(saidOf(d(12, 20)), [
  'Takes 40000 from Jan 20th and 10000 from Free to Spend',
  'Free to Spend goes down 50000 in all',
]);

// Mark everything paid writes several payments at once, each as a hand mark.
const byHand = (plan: Case, payment: Marked['payment'], amountCents: number) =>
  toHandMoves(stateOf(plan), plan.today, [
    { billId: 'rent', payment, amountCents },
  ])[0];
const withMoves = (plan: Case, ...moves: OpenMove[]) =>
  computeFigures(
    inputOf({ ...plan, moves: [...(plan.moves ?? []), ...moves] }),
  );
Array.from({ length: 600 }, (_, index) => {
  const plan = planAt(index);
  const before = computeFigures(inputOf(plan));
  const pick = random(11_000 + index * 2_917);
  const marked = before.detail.payments.rent
    .filter((payment) => payment.paid === null)
    .slice(0, 4)
    .filter((_, at) => pick(at, 2) === 1)
    .map((payment) => ({ payment, amountCents: payment.totalCents }));
  const after = withMoves(
    plan,
    ...toHandMoves(
      stateOf(plan),
      plan.today,
      marked.map((mark) => ({ billId: 'rent', ...mark })),
    ),
  );
  checkWords(`mark all ${index}`, marked, before, after);
  return index;
});

// A bill charged to a card: the preview is the mark the write makes, so the words say what the write does.
const changedByCard = Array.from({ length: 600 }, (_, index) => {
  const level = index % 2 === 0 ? 'track' : 'link';
  const plan: Case = {
    ...planAt(index),
    level,
    bankCents: 900_000,
    cardId: 'visa',
  };
  const before = computeFigures(inputOf(plan));
  const pick = random(17_000 + index * 3_301);
  const marked = before.detail.payments.rent
    .filter((payment) => payment.paid === null)
    .slice(0, 3)
    .filter((_, at) => at === 0 || pick(at, 2) === 1)
    .map((payment) => ({ payment, amountCents: payment.totalCents }));
  if (marked.length === 0) return 0;
  const written = marked.map(({ payment, amountCents }) =>
    move(`m_${payment.dueOn}`, 'billPaid', payment.dueOn, {
      amountCents,
      paidOn: plan.today,
      fromFreeCents: Math.max(
        0,
        amountCents - getHeldFor(payment, amountCents),
      ),
      cardId: 'visa',
    }),
  );
  // A real write is made after every move already there.
  const after = withMoves(
    plan,
    ...written.map((entry) => ({ ...entry, createdAt: plan.today + 1 })),
  );
  const previewed = withMoves(
    plan,
    ...toHandMoves(
      stateOf(plan),
      plan.today,
      marked.map((mark) => ({ billId: 'rent', ...mark })),
    ),
  );
  const figuresOf = (figures: Figures) => [
    figures.balances.freeToSpendCents,
    ...figures.detail.payments.rent.map((payment) => payment.fundedCents),
  ];
  assert.deepEqual(
    figuresOf(previewed),
    figuresOf(after),
    `card ${index} ${level}: preview and write`,
  );
  checkWords(`card ${index} ${level}`, marked, before, after);
  return after.balances.freeToSpendCents === before.balances.freeToSpendCents
    ? 0
    : 1;
}).reduce<number>((sum, used) => sum + used, 0);
assert.ok(changedByCard < 600, 'some card marks leave Free to Spend alone');

// A card-charged bill takes from Free to Spend too, so its words say the same real drop.
const cardDrops = Array.from({ length: 600 }, (_, index) => {
  const plan: Case = { ...planAt(index), level: 'track', cardId: 'visa' };
  const before = computeFigures(inputOf(plan));
  const payment = before.detail.payments.rent.find(
    (entry) => entry.paid === null,
  );
  if (!payment) return 0;
  const amountCents = Math.round(payment.totalCents * (index % 2 ? 1.25 : 1));
  const mark = byHand(plan, payment, amountCents);
  assert.equal(mark.payload.cardId, 'visa');
  const after = withMoves(plan, mark);
  checkWords(`card ${index}`, [{ payment, amountCents }], before, after);
  return after.balances.freeToSpendCents < before.balances.freeToSpendCents
    ? 1
    : 0;
}).reduce<number>((sum, used) => sum + used, 0);
assert.ok(cardDrops > 100, `card drops: ${cardDrops}`);

// A bank charge picked for a payment, unmarked or already marked by hand.
const chargeOf = (amountCents: number, date: number) =>
  ({
    id: 'charge',
    date,
    createdAt: date,
    updatedAt: date,
    source: 'link',
    status: 'posted',
    merchant: 'Landlord',
    amountCents,
    needsHome: true,
    lines: [],
    billRef: null,
    costRef: null,
    pairedWithId: null,
    incomeDayId: null,
    paidByCardId: null,
    accountId: 'checking',
  }) as unknown as OpenPurchase;
Array.from({ length: 600 }, (_, index) => {
  const level = index % 2 === 0 ? 'track' : 'link';
  const plan: Case = { ...planAt(index), level, bankCents: 900_000 };
  const pick = random(13_000 + index * 4_409);
  const open = computeFigures(inputOf(plan)).detail.payments.rent.filter(
    (payment) => payment.paid === null,
  );
  const chosen = open[pick(1, Math.min(3, open.length) || 1)];
  if (!chosen) return index;
  const amountCents = Math.round(
    chosen.totalCents * [1, 0.4, 1.25][pick(2, 3)],
  );
  const charge = chargeOf(amountCents, plan.today);
  const earlier =
    pick(3, 3) === 0 ? [byHand(plan, chosen, chosen.totalCents)] : [];
  const started: Case = {
    ...plan,
    moves: [...(plan.moves ?? []), ...earlier],
    charges: [charge],
  };
  const before = computeFigures(inputOf(started));
  const payment = before.detail.payments.rent.find(
    (entry) => entry.dueOn === chosen.dueOn,
  )!;
  const replace = payment.paid ? toWrittenMark('rent', payment.paid) : null;
  const match = toMatchMoves(
    stateOf(started),
    plan.today,
    charge,
    'rent',
    payment.dueOn,
  )!;
  assert.equal(match.moves.length, replace ? 2 : 1, `match ${index} replaces`);
  const after = computeFigures(
    inputOf({
      ...started,
      moves: [
        ...(started.moves ?? []),
        ...match.moves.map((entry) => ({
          ...entry,
          createdAt: plan.today + 1,
        })),
      ],
      charges: [match.matched],
    }),
  );
  checkWords(
    `match ${index} ${level} ${replace ? 'replacing' : 'new'}`,
    [{ payment, amountCents }],
    before,
    after,
  );
  return index;
});

// Over several bills, each date is the bill's.
assert.deepEqual(
  describePaidEffect(
    {
      fromFreeCents: 0,
      freeChangeCents: 0,
      freeAfterCents: 0,
      uses: [{ billId: 'rent', cents: 7, dueOn: d(1, 20) }],
      unheld: [{ billId: 'gym', dueOn: d(12, 20) }],
    },
    String,
    { isDone: true, isHidden: false },
    (billId) => ({ rent: 'Rent', gym: 'Gym' })[billId] ?? '',
  ).map(plain),
  ['7 from Rent’s Jan 20th', 'Gym’s Dec 20th stays unpaid'],
);

// More than two sources name the two largest and add up the rest.
const manySources = {
  fromFreeCents: 100,
  freeChangeCents: -100,
  freeAfterCents: 0,
  uses: [
    { billId: 'rent', cents: 700, dueOn: d(12, 20) },
    { billId: 'rent', cents: 30, dueOn: d(1, 20) },
    { billId: 'rent', cents: 10, dueOn: d(2, 20) },
  ],
  unheld: [],
};
assert.deepEqual(
  describePaidEffect(manySources, String, {
    isDone: true,
    isHidden: false,
  }).map(plain),
  ['700 from Dec 20th, 100 from Free to Spend, 40 from other payments'],
);

// Hiding amounts leaves the word after one readable.
assert.equal(
  plain(maskFigures(LATE_BILL_WORDS.late(1, 'Dec 20th', '$500.00'))),
  'Dec 20th is late: •••• short',
);

// A save in flight already holds the move, so the preview of it is not counted twice.
const stored = selectBalanceInputs(
  stateOf({ ...lateRent, moves: [...lateRent.moves, dec20] }),
);
const unstored = selectBalanceInputs(stateOf(lateRent));
assert.deepEqual(
  deriveBalances({ ...stored, moves: withMove(stored.moves, dec20) })
    .assignedByItem,
  deriveBalances({ ...unstored, moves: withMove(unstored.moves, dec20) })
    .assignedByItem,
);

// With a later payment paid, the late figure shows none of the money that paid it.
const spent = {
  today: d(2, 3),
  startCents: 0,
  pays: [confirmedPay(d(12, 22), 120_000)],
  moves: [paid(d(2, 1), d(2, 1))],
};
assert.equal(splitOf(spent, d(3, 1))?.lateHeldCents ?? 0, 0);

// The next payment a move is previewed against is the first one still unpaid.
assert.equal(
  getNextUnpaidDueOn(
    computeFigures(
      inputOf({ today: d(12, 20), moves: [paid(d(1, 1), d(12, 15))] }),
    ).detail.payments.rent,
    d(12, 20),
  ),
  d(2, 1),
);

// What is previewed is what is read back once written, wherever the move lands in the list, with a save
// in flight or not, and no payment or running total goes below nothing.
const written = (moves: OpenMove[]) => ({ ...lateRent, moves });
Array.from({ length: 300 }, (_, index) => {
  const pick = random(5_000 + index * 6_271);
  const steps = [0, 1, 2].reduce<{ made: OpenMove[]; held: number }>(
    ({ made, held }, n) => {
      const total = pick(n, 26) * 10_000;
      return total === held
        ? { made, held }
        : { made: [...made, change(total - held, n + 1)], held: total };
    },
    { made: [], held: 110_000 },
  );
  if (steps.made.length === 0) return index;
  const earlier = steps.made.slice(0, -1);
  const last = steps.made[steps.made.length - 1];
  const before = written([...lateRent.moves, ...earlier]);
  // The write can be read back ahead of moves made before it.
  const after = written([last, ...earlier, ...lateRent.moves]);
  const preview = (o: Case) =>
    selectBillPayments(
      stateWithMoves(stateOf(o), [{ ...last, createdAt: o.today }]),
      o.today,
    ).rent;
  const readBack = computeFigures(inputOf(after)).detail.payments.rent;
  const amounts = (list: typeof readBack) =>
    list.slice(0, 3).map((payment) => payment.fundedCents);
  assert.deepEqual(amounts(preview(before)), amounts(readBack), `set ${index}`);
  assert.deepEqual(
    amounts(preview(after)),
    amounts(readBack),
    `saving ${index}`,
  );
  assert.ok(
    readBack.every((payment) => payment.fundedCents >= 0),
    `below nothing ${index}`,
  );
  const rows = withHeldAfter(
    collectItemMoney('rent', selectBalanceInputs(stateOf(after))),
    computeFigures(inputOf(after)).detail.assignedByItem.rent ?? 0,
    true,
  );
  assert.ok(
    rows.every((row) => row.heldAfterCents >= 0),
    `history ${index}: ${rows.map((row) => row.heldAfterCents)}`,
  );
  return index;
});

// A day's additions come before its removals, whatever a device's clock says.
const byClock = (times: number[]) => {
  const moves = [change(80_000, times[0]), change(-60_000, times[1])];
  const figures = computeFigures(
    inputOf(written([...lateRent.moves, ...moves])),
  );
  return [
    figures.detail.assignedByItem.rent,
    ...figures.detail.payments.rent.slice(0, 2).map((p) => p.fundedCents),
  ];
};
assert.deepEqual(byClock([2, 1]), byClock([1, 2]), 'a clock running behind');

// Any times within a day give the same total held, never more than the bill holds, and no history below nothing.
Array.from({ length: 300 }, (_, index) => {
  const pick = random(9_000 + index * 5_381);
  const made = [0, 1, 2, 3].reduce<{ moves: OpenMove[]; held: number }>(
    ({ moves, held }, n) => {
      const total = pick(n, 26) * 10_000;
      return total === held
        ? { moves, held }
        : { moves: [...moves, change(total - held, n + 1)], held: total };
    },
    { moves: [], held: 110_000 },
  );
  const shuffled = made.moves.map((entry, at) => ({
    ...entry,
    createdAt: entry.date + pick(at + 8, 1_000),
  }));
  const o = written([...lateRent.moves, ...shuffled]);
  const figures = computeFigures(inputOf(o));
  const held = figures.detail.assignedByItem.rent ?? 0;
  const shown = figures.detail.payments.rent.reduce(
    (sum, p) => sum + Math.min(p.fundedCents, p.totalCents),
    0,
  );
  assert.equal(held, made.held, `held ${index}`);
  assert.ok(shown <= held, `shown ${index}: ${shown} > ${held}`);
  const rows = withHeldAfter(
    collectItemMoney('rent', selectBalanceInputs(stateOf(o))),
    held,
    true,
  );
  assert.ok(
    rows.every((row) => row.heldAfterCents >= 0),
    `shuffled history ${index}: ${rows.map((row) => row.heldAfterCents)}`,
  );
  return index;
});

// A pay confirmed days late never sorts above what was spent the day it arrived.
const envelopeRows = withHeldAfter(
  collectItemMoney('food', {
    startDate: start,
    moves: [],
    records: [
      {
        id: 'r',
        dayId: 'day',
        kind: 'confirmed',
        createdAt: d(1, 9),
        payload: {
          arrivedCents: 0,
          lines: [
            {
              lineId: 'day:food',
              itemId: 'food',
              cents: 5_000,
              repaysFree: false,
              costId: null,
            },
          ],
        },
      } as unknown as OpenRecord,
    ],
    arrivedOn: new Map([['day', d(1, 5)]]),
    expectedOn: new Map([['day', d(1, 5)]]),
    purchases: [
      {
        id: 'lunch',
        date: d(1, 5),
        createdAt: d(1, 5),
        lines: [{ envelopeId: 'food', cents: 4_000 }],
      } as unknown as OpenPurchase,
    ],
    closing: null,
  }),
  1_000,
);
assert.deepEqual(
  envelopeRows.map((row) => [row.kind, row.heldAfterCents]),
  [
    ['purchase', 1_000],
    ['pay', 5_000],
  ],
);

// The next one marked paid while an earlier one is late leaves that one late, and says nothing of a later one.
const january = {
  ...lateRent,
  moves: [...lateRent.moves, paid(d(1, 20), d(12, 23))],
};
assert.deepEqual(getLateDueOns(lookaheadFor(january), 'rent', january.today), [
  d(12, 20),
]);
assert.deepEqual(saidOf(d(1, 20)), [
  'Takes 70000 from Dec 20th',
  'Dec 20th stays unpaid, and Free to Spend goes up 70000. The payment comes off when your bank shows it',
]);

const twoLate = splitOf(
  {
    schedule: weekly,
    today: d(1, 9),
    startCents: 180_000,
    moves: [moved(d(1, 9), 180_000)],
  },
  d(1, 15),
)!;
assert.deepEqual(
  [twoLate.count, twoLate.firstDueOn, ...figuresOfSplit(twoLate)],
  [2, d(1, 1), 180_000, 0, 180_000],
);
assert.equal(
  plain(describeLateBill(twoLate)),
  '2 late payments from Jan 1st: $600.00 short',
);

assert.equal(splitOf({ ...lateRent, today: d(12, 19) }, d(12, 20)), null);

// A day's moves read in the order made, each row saying what the bill held right after it.
Array.from({ length: 300 }, (_, index) => {
  const pick = random(17_000 + index * 3_209);
  const made = [0, 1, 2, 3, 4].reduce<{ moves: OpenMove[]; held: number }>(
    ({ moves, held }, n) => {
      const total = pick(n, 26) * 10_000;
      return total === held
        ? { moves, held }
        : { moves: [...moves, change(total - held, n + 1)], held: total };
    },
    { moves: [], held: 110_000 },
  );
  const heldAfter = (count: number) =>
    computeFigures(
      inputOf(written([...lateRent.moves, ...made.moves.slice(0, count)])),
    ).detail.assignedByItem.rent ?? 0;
  const o = written([...lateRent.moves, ...made.moves]);
  const rows = withHeldAfter(
    collectItemMoney('rent', selectBalanceInputs(stateOf(o))),
    heldAfter(made.moves.length),
    true,
  );
  const ids = made.moves.map((entry) => entry.id);
  assert.deepEqual(
    rows
      .filter((row) => ids.includes(row.id))
      .map((row) => [row.id, row.heldAfterCents]),
    made.moves.map((entry, at) => [entry.id, heldAfter(at + 1)]).reverse(),
    `made order ${index}`,
  );
  assert.equal(rows[0].heldAfterCents, made.held, `newest ${index}`);
  return index;
});

// Money from elsewhere into a bill lowers what it is short by the same amount, pay-on days passed or not.
const shortOf = (o: Case) => {
  const facts = factsOf(o);
  return (facts.payments.rent ?? []).map((payment) => ({
    payment,
    isOffered: isFundable(payment, facts.payments.rent, o.today),
    cents: getPaymentShortCents('rent', payment, facts),
  }));
};
const totalShort = (o: Case) =>
  shortOf(o).reduce((sum, row) => sum + row.cents, 0);
const passedPayOn: Case = {
  today: d(1, 28),
  payOnDay: 15,
  moves: [moved(d(1, 7), 50_000)],
};
assert.equal(totalShort(passedPayOn), 0, 'ample money is never short');
const coveredShapes = Array.from({ length: 1_500 }, (_, index) => {
  const pick = random(20_000 + index * 3_571);
  const made = planAt(index);
  // A mark drawn wholly from Free to Spend never overdraws the bill, which new money would repay first.
  const plan = {
    ...made,
    moves: (made.moves ?? []).map((entry) =>
      entry.kind === 'billPaid'
        ? ({
            ...entry,
            payload: {
              ...entry.payload,
              fromFreeCents: (entry.payload as { amountCents: number })
                .amountCents,
            },
          } as OpenMove)
        : entry,
    ),
    startCents: [0, 50_000, 200_000, 400_000][pick(1, 4)],
  };
  const offered = shortOf(plan).find((row) => row.isOffered && row.cents > 0);
  if (offered === undefined) return false;
  const cents = pick(2, 2) === 0 ? offered.cents : Math.ceil(offered.cents / 2);
  const covered = {
    ...plan,
    startCents: plan.startCents + cents,
    moves: [...(plan.moves ?? []), moved(plan.today, cents)],
  };
  if ((plan.moves ?? []).some((move) => move.date === plan.today)) return false;
  assert.equal(totalShort(covered), totalShort(plan) - cents, `cover ${index}`);
  return offered.payment.payOn < plan.today;
});
assert.ok(coveredShapes.filter(Boolean).length > 50, 'pay-on days passed');

// A cost's short share is made up by later pays before its due day, and settling the first pay as the
// walk said leaves the later answer as it was.
{
  const today = d(11, 20);
  const fridays = [d(11, 27), d(12, 4), d(12, 11), d(12, 18)];
  const dueOn = d(12, 19);
  interface Plan {
    pay: number;
    fee: number;
    events: { id: string; cents: number }[];
  }
  const walkState = (o: Plan, settled: ReturnType<typeof confirmedPay>[]) => {
    const base = stateOf({ today, startCents: 0 });
    const items = [
      item('fee', 'bill'),
      item('job', 'source'),
      item('line', 'payLine', 'job'),
      ...o.events.map((event) => item(event.id, 'horizon')),
    ];
    const versions = [
      version('fee', 'bill', {
        name: 'Fee',
        emoji: null,
        priority: 'must',
        orderIndex: 1,
        amount: exact(o.fee),
        timing: {
          kind: 'date',
          schedule: { kind: 'once', anchor: d(11, 28), monthDays: [] },
        },
        ending: never,
        fundedBy: { kind: 'suggested' },
        stanceOverride: null,
        groupId: null,
        payOnDay: null,
      }),
      version('job', 'source', { name: 'Job', pairings: [] }),
      version('line', 'payLine', {
        name: 'Pay',
        accountId: null,
        schedule: { kind: 'weekly', anchor: fridays[0], monthDays: [] },
        amount: exact(o.pay),
        ending: { onDate: fridays[3], afterCount: null },
        stanceOverride: null,
        pairings: [],
      }),
      ...o.events.map((event, index) =>
        version(event.id, 'horizon', {
          name: event.id,
          emoji: null,
          happensOn: dueOn,
          happensUntil: null,
          priority: 'must',
          orderIndex: index + 2,
          rest: { kind: 'pays' },
          note: null,
          costs: [
            {
              id: `cost_${event.id}`,
              name: event.id,
              amount: exact(event.cents),
              schedule: { kind: 'once', anchor: dueOn, monthDays: [] },
              ending: never,
              isOutside: false,
              pricedOn: null,
              endsAfter: null,
              becameBillId: null,
              becameBillOn: null,
              priority: null,
              note: null,
              hasNoDate: false,
            },
          ],
          state: 'open',
          stateOn: null,
          stateMoney: null,
          links: [],
          goalId: null,
        }),
      ),
    ];
    const days = settled.map((entry) => entry.day);
    return {
      runway: {
        ...base.runway,
        items,
        versions,
        days,
        records: settled.map((entry) => entry.record),
        recordsFor: days.map((day) => day.id).join(','),
      },
    } as unknown as RootState;
  };
  const shortsOf = (state: RootState) =>
    asOf(today, () => selectLookahead(state, today)).horizonShort.map(
      ({ itemId, shortCents }) => [itemId, shortCents],
    );
  /** The first pay marked as received, with what the walk had it set aside. */
  const settleFirst = (o: Plan) => {
    const state = walkState(o, []);
    const view = asOf(today, () =>
      computeDraftView(
        state.runway.items,
        state.runway.versions,
        selectStance(state),
        state.runway.days,
        toDayKey('line', fridays[0]),
        today,
        selectDraftHeldByItem(state),
        selectRefillWaitingIds(state),
        selectSettledKey(state),
        selectBillProgress(state),
        { carriesEarlier: true, isCached: false },
      ),
    );
    assert.ok(view);
    const first = confirmedPay(fridays[0], 0);
    return {
      day: {
        ...first.day,
        id: toDayKey('line', fridays[0]),
        payLineId: 'line',
        sourceId: 'job',
      },
      record: {
        ...first.record,
        dayId: toDayKey('line', fridays[0]),
        payload: {
          arrivedCents: o.pay,
          lines: view.draft.lines
            .filter((line) => line.cents > 0)
            .map((line) => ({
              lineId: line.lineId,
              itemId: line.itemId,
              cents: line.cents,
              repaysFree: false,
              costId: line.costId ?? null,
            })),
        },
      },
    } as unknown as ReturnType<typeof confirmedPay>;
  };

  const cases: [string, Plan, [string, number][]][] = [
    [
      'a tight first pay is made up by three roomy ones',
      { pay: 30_000, fee: 25_000, events: [{ id: 'ev', cents: 60_000 }] },
      [],
    ],
    [
      'pays that cannot carry it say what is left short by the due day',
      { pay: 15_000, fee: 10_000, events: [{ id: 'ev', cents: 60_000 }] },
      [['ev', 10_000]],
    ],
    [
      'two events share the same free money once, the first in order first',
      {
        pay: 30_000,
        fee: 30_000,
        events: [
          { id: 'ev', cents: 60_000 },
          { id: 'two', cents: 33_000 },
        ],
      },
      [['two', 3_000]],
    ],
  ];
  cases.forEach(([name, plan, expected]) => {
    assert.deepEqual(shortsOf(walkState(plan, [])), expected, name);
    assert.deepEqual(
      shortsOf(walkState(plan, [settleFirst(plan)])),
      expected,
      `${name}, after the first pay is settled`,
    );
  });

  const random = (seed: number) => () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  const next = random(29);
  const dollars = (most: number) => Math.floor(next() * most) * 1_000;
  Array.from({ length: 60 }, () => ({
    pay: 5_000 + dollars(40),
    fee: 1_000 + dollars(50),
    events: [
      { id: 'ev', cents: 5_000 + dollars(90) },
      { id: 'two', cents: 5_000 + dollars(60) },
    ],
  })).forEach((plan) => {
    assert.deepEqual(
      shortsOf(walkState(plan, [settleFirst(plan)])),
      shortsOf(walkState(plan, [])),
      `the walk says the same once its first pay is settled: ${JSON.stringify(plan)}`,
    );
  });

  // A new bill with money already set aside previews the pays it has once saved.
  const gym = {
    name: 'Gym',
    emoji: null,
    priority: 'must',
    orderIndex: 5,
    amount: exact(60_000),
    timing: {
      kind: 'date',
      schedule: { kind: 'once', anchor: dueOn, monthDays: [] },
    },
    ending: never,
    fundedBy: { kind: 'suggested' },
    stanceOverride: null,
    groupId: null,
    payOnDay: null,
  };
  const before = walkState({ pay: 5_000, fee: 0, events: [] }, []);
  const change = JSON.parse(
    toAddedChange(
      'gym',
      'bill',
      gym as unknown as PreviewVersion['payload'],
      today,
      today,
      45_000,
      start,
    ),
  ) as PreviewChange;
  const saved = {
    runway: {
      ...before.runway,
      items: [...before.runway.items, item('gym', 'bill')],
      versions: [...before.runway.versions, version('gym', 'bill', gym)],
      moves: [
        ...before.runway.moves,
        {
          ...move('aside', 'start', start, {
            amountCents: 45_000,
            holding: 'bill',
          }),
          refId: 'gym',
        },
      ],
    },
  } as unknown as RootState;
  const preview = asOf(today, () =>
    previewChange(getPreviewInputs(before, today), change),
  );
  const savedDraft = (on: number) =>
    asOf(today, () =>
      computeDraftView(
        saved.runway.items,
        saved.runway.versions,
        selectStance(saved),
        saved.runway.days,
        toDayKey('line', on),
        today,
        selectDraftHeldByItem(saved),
        selectRefillWaitingIds(saved),
        selectSettledKey(saved),
        selectBillProgress(saved),
      ),
    );
  // $150 still to save over four pays of $50 leaves $12.50 of each.
  assert.deepEqual(
    fridays.map((on) => savedDraft(on)?.draft.freeToSpend.cents),
    [1_250, 1_250, 1_250, 1_250],
  );
  assert.deepEqual(
    preview.map((day) => day.effect.freeAfterCents),
    [1_250, 1_250, 1_250, 1_250],
    'the preview counts the money already set aside',
  );
  assert.deepEqual(
    asOf(today, () => previewLookahead(before, today, change)).after.problems,
    [],
    'and the walk calls nothing short',
  );
}

// A new item previews every pay the way the saved plan reads it, among events made the same day.
{
  const today = d(11, 20);
  const fridays = [d(11, 27), d(12, 4), d(12, 11), d(12, 18)];
  const dueOn = d(12, 19);
  const tiers = ['must', 'should', 'want'] as const;
  const next = (() => {
    let seed = 7_331;
    return (most: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % most;
    };
  })();
  const eachPay = (cents: number) => ({
    amount: { kind: 'exact', cents },
    cadence: { kind: 'everyIncomeDay' },
  });
  const idle = {
    amount: { kind: 'exact', cents: 0 },
    cadence: { kind: 'none' },
  };
  const madeToday = (id: string, kind: PlanItemDoc['kind'], at: number) => ({
    ...item(id, kind),
    createdAt: today + at,
  });
  const billOf = (
    name: string,
    cents: number,
    priority: string,
    orderIndex: number,
  ) => ({
    name,
    emoji: null,
    priority,
    orderIndex,
    amount: exact(cents),
    timing: {
      kind: 'date',
      schedule: { kind: 'once', anchor: dueOn, monthDays: [] },
    },
    ending: never,
    fundedBy: { kind: 'suggested' },
    stanceOverride: null,
    groupId: null,
    payOnDay: null,
  });
  const potOf = (
    kind: string,
    cents: number,
    priority: string,
    orderIndex: number,
  ) => ({
    name: kind,
    emoji: null,
    priority,
    orderIndex,
    groupId: null,
    funding: eachPay(cents),
    ...(kind === 'goal'
      ? { targetCents: cents * 40, targetDate: null, state: 'active' }
      : { maxCents: null, refillBelow: null, spillTo: [] }),
  });
  const compared = Array.from({ length: 300 }, (_, index) => {
    const base = stateOf({ today, startCents: 0 });
    const tierOf = () => tiers[next(3)];
    const rent = billOf('Rent', (1 + next(40)) * 1_000, tierOf(), 1_000);
    const savings = potOf('envelope', (1 + next(30)) * 1_000, tierOf(), 2_000);
    const rankAfter = (payloads: object[], tier: string) =>
      getNextTierRank(
        payloads.map((payload) => ({ version: { payload } })) as never,
        tier as never,
      );
    const surgeryTier = tierOf();
    const surgery = {
      name: 'Surgery',
      emoji: null,
      happensOn: dueOn,
      happensUntil: null,
      priority: surgeryTier,
      orderIndex: rankAfter([rent, savings], surgeryTier),
      rest: { kind: 'pays' },
      note: null,
      costs: [
        {
          id: 'cost',
          name: 'Surgery',
          amount: exact((1 + next(90)) * 2_000),
          schedule: { kind: 'once', anchor: dueOn, monthDays: [] },
          ending: never,
          isOutside: false,
          pricedOn: null,
          endsAfter: null,
          becameBillId: null,
          becameBillOn: null,
          priority: null,
          note: null,
          hasNoDate: false,
        },
      ],
      state: 'open',
      stateOn: null,
      stateMoney: null,
      links: [],
      goalId: null,
    };
    const kind = (['goal', 'envelope', 'bill'] as const)[next(3)];
    const priority = tierOf();
    // The bill, envelope and goal forms rank among themselves, so a new one can tie with an event.
    const orderIndex = rankAfter([rent, savings], priority);
    const cents = (1 + next(30)) * 1_000;
    const added =
      kind === 'bill'
        ? billOf('New', cents, priority, orderIndex)
        : potOf(kind, cents, priority, orderIndex);
    const from =
      kind !== 'bill' && next(2) === 0 ? fridays[next(3) + 1] : today;
    const heldCents = kind === 'envelope' || next(2) === 0 ? 0 : cents >> 1;
    const payload =
      kind === 'goal' && heldCents > 0
        ? { ...added, startingCents: heldCents }
        : added;
    const holds = kind === 'bill' && heldCents > 0;
    const before = {
      runway: {
        ...base.runway,
        items: [
          madeToday('rent', 'bill', 1),
          madeToday('savings', 'envelope', 2),
          madeToday('surgery', 'horizon', 3),
          item('job', 'source'),
          item('line', 'payLine', 'job'),
        ],
        versions: [
          version('rent', 'bill', rent),
          version('savings', 'envelope', savings),
          version('surgery', 'horizon', surgery),
          version('job', 'source', { name: 'Job', pairings: [] }),
          version('line', 'payLine', {
            name: 'Pay',
            accountId: null,
            schedule: { kind: 'weekly', anchor: fridays[0], monthDays: [] },
            amount: exact((5 + next(60)) * 1_000),
            ending: { onDate: fridays[3], afterCount: null },
            stanceOverride: null,
            pairings: [],
          }),
        ],
      },
    } as unknown as RootState;
    const firstVersion = (effectiveFrom: number, body: object, id: string) =>
      ({
        ...version('new', kind, body),
        id,
        effectiveFrom,
      }) as unknown as OpenVersion;
    const saved = {
      runway: {
        ...before.runway,
        items: [...before.runway.items, madeToday('new', kind, 9)],
        versions: [
          ...before.runway.versions,
          ...(from > today
            ? [
                firstVersion(today, { ...payload, funding: idle }, 'v_idle'),
                {
                  ...firstVersion(from, payload, 'v_from'),
                  createdAt: today + 10,
                },
              ]
            : [firstVersion(today, payload, 'v_new')]),
        ],
        moves: holds
          ? [
              ...before.runway.moves,
              {
                ...move('aside', 'start', today, {
                  amountCents: heldCents,
                  holding: 'bill',
                }),
                refId: 'new',
              },
            ]
          : before.runway.moves,
      },
    } as unknown as RootState;
    const change = JSON.parse(
      toAddedChange(
        'new',
        kind,
        payload as unknown as PreviewVersion['payload'],
        from,
        today,
        heldCents,
        holds ? today : null,
      ),
    ) as PreviewChange;
    const draftOf = (state: RootState, on: number) => {
      const view = computeDraftView(
        state.runway.items,
        state.runway.versions,
        selectStance(state),
        state.runway.days,
        toDayKey('line', on),
        today,
        selectDraftHeldByItem(state),
        selectRefillWaitingIds(state),
        selectSettledKey(state),
        selectBillProgress(state),
      );
      assert.ok(view);
      return view.draft;
    };
    const sum = (lines: { itemId: string; cents: number }[], itemId: string) =>
      lines
        .filter((line) => line.itemId === itemId)
        .reduce((total, line) => total + line.cents, 0);
    const preview = asOf(today, () =>
      previewChange(getPreviewInputs(before, today), change),
    );
    return asOf(today, () =>
      fridays.map((on) => {
        const now = draftOf(before, on);
        const then = draftOf(saved, on);
        const shown = preview.find((day) => day.on === on)?.effect;
        const ids = ['rent', 'savings', 'surgery', 'new'];
        assert.deepEqual(
          [
            ...ids.map(
              (id) =>
                sum(now.lines, id) +
                (shown?.lines ?? [])
                  .filter((line) => line.itemId === id)
                  .reduce(
                    (total, line) => total + line.afterCents - line.beforeCents,
                    0,
                  ),
            ),
            shown?.freeAfterCents ?? now.freeToSpend.cents,
          ],
          [...ids.map((id) => sum(then.lines, id)), then.freeToSpend.cents],
          `plan ${index}: ${kind} ${priority} from ${from} holding ${heldCents} on ${on}`,
        );
        return sum(then.lines, 'new');
      }),
    );
  });
  assert.ok(compared.filter((cents) => cents.some(Boolean)).length > 100);
}

console.log('runway late bill money: ok');
