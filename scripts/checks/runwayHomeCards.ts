import assert from 'node:assert/strict';

import { DAY_MS, todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  CLOSED_CARD_DAYS,
  CLOSED_CARD_MAX,
  HOME_CARD_CAP,
  buildHomeCards,
  getPaySplit,
  getBillShorts,
  groupShortsByItem,
  splitFixes,
  withClosedCards,
  withoutClosedCards,
  type HomeCardPay,
  type HomeCardsInput,
  isPlanCovered,
  getNextPayOn,
  getWeekSpend,
  isEveryEnvelopeFunded,
  pickThisPay,
} from '@apps/runway/utils/homeCards';
import { selectShortItems } from '@apps/runway/utils/shortItems';
import {
  describeDueBills,
  isAnythingLate,
} from '@apps/runway/utils/lookaheadText';
import { getComingUp, type PaydayDay } from '@apps/runway/utils/paydaySteps';
import type { BillCover } from '@apps/runway/engine/billCover';
import type { BillPayment } from '@apps/runway/engine/demands';
import {
  emptyClosing,
  getLastClosableMonth,
} from '@apps/runway/engine/closings';
import { getListedDays } from '@apps/runway/engine/depositDays';
import { readHistory } from '@apps/runway/store/historyView';
import type {
  OpenDay,
  OpenVersion,
  PlanItemDoc,
  Schedule,
} from '@apps/runway/types';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import { getMoneySentence } from '@apps/runway/utils/balanceText';
import {
  runwayReducer,
  setLastPay,
  type RunwayState,
} from '@apps/runway/store/runwaySlice';
import {
  selectConfirmedEver,
  selectLastPay,
  selectLastPayRead,
  selectListedDays,
  selectNeedsLastPay,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  selectCardNextStep,
  type CardNextStep,
} from '@apps/runway/store/selectors/cardNextStepSelectors';
import { toAssignedSealed } from '@apps/runway/engine/purchases';
import {
  isMarkedMove,
  selectNeedsHomeSections,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getUndoWrite } from '@apps/runway/utils/purchaseUndo';
import type { RootState } from '@/store';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import {
  getCardPendingCents,
  selectPendingByCard,
} from '@apps/runway/store/selectors/cardPendingSelectors';
import { getAllOnItsWayCents } from '@apps/runway/utils/cardOnWay';
import type { OpenPlan, OpenPurchase } from '@apps/runway/types';

const TODAY = Date.UTC(2026, 11, 31);
const utc = (month: number, date: number) => Date.UTC(2026, month, date);
const day = (offset: number) => TODAY + offset * DAY_MS;

const NOTHING: HomeCardsInput = {
  today: TODAY,
  isHidden: false,
  level: 'plan',
  freeCents: 0,
  hasConfirmedPay: true,
  openPays: [],
  skippedPays: [],
  reconnects: [],
  notShared: [],
  problems: [],
  billShorts: [],
  hasSpare: false,
  horizonShort: [],
  undated: [],
  incomeEndsOn: null,
  notices: [],
  dueBills: [],
  dueCosts: [],
  autoChecks: [],
  subscriptionTasks: [],
  dueCards: [],
  halfPay: null,
  comingUp: [],
  payMoves: null,
  cardMoves: [],
  emailConfirm: null,
  overdueEmails: 0,
  toPlace: 0,
  placeable: 0,
  purchasesSince: [],
  doneForYou: null,
  isMainAccountAsked: false,
  isPaySplit: false,
  unheldIds: [],
  ruleIds: [],
  draftKind: null,
  isPrioritiesAsked: false,
  horizonNudge: null,
  isTrackInvited: false,
  isBankBackedNew: false,
  isSettingsMovedNew: false,
  isAskNew: false,
  skippedPicks: [],
  roomGapCents: 0,
  roomSavedAt: null,
  closedIds: [],
};

const pay = (
  offset: number,
  extra: Partial<HomeCardPay> = {},
): HomeCardPay => ({
  dayKey: `pay_${offset}`,
  on: day(offset),
  sourceName: 'Acme',
  amount: { lowCents: 214000, highCents: 214000 },
  isBankShown: false,
  ...extra,
});

const short = (itemId: string, name: string, offset: number) => ({
  kind: 'short' as const,
  on: day(offset),
  dayKey: `pay_${offset}`,
  itemId,
  costId: null,
  name,
  shortBy: 50000,
  isBill: false,
  tier: 'must' as const,
});

assert.equal(
  splitFixes({
    problems: [{ ...short('water', 'Water', 14), isBill: true }],
    billShorts: [],
  }).shorts.length,
  0,
  'a pay giving a bill less is not the bill short',
);

const build = (extra: Partial<HomeCardsInput>) =>
  buildHomeCards({ ...NOTHING, ...extra });
const kinds = (extra: Partial<HomeCardsInput>) =>
  build(extra).cards.map(({ kind }) => kind);
const textOf = (extra: Partial<HomeCardsInput>) =>
  build(extra)
    .cards.map(({ eyebrow, title, line }) => `${eyebrow} ${title} ${line}`)
    .join(' | ');

const nothing = build({});
assert.deepEqual(nothing.cards, []);
assert.ok(nothing.why.length > 20);
assert.ok(nothing.why.every((entry) => !entry.isShown));

const EVERY_ACT: Partial<HomeCardsInput> = {
  level: 'link',
  openPays: [pay(0), pay(-2)],
  dueBills: [{ billId: 'r', name: 'Rent', dueOn: TODAY, isOverdue: false }],
  dueCards: [
    {
      cardId: 'c',
      name: 'Visa',
      dueOn: day(2),
      inDays: 2,
      isPastDue: false,
      nextStep: 'pay' as const,
      isBankHeld: false,
      waitingCents: 4000,
      minimumCents: null,
    },
  ],
  payMoves: {
    dayKey: 'pay_old',
    on: day(-7),
    count: 2,
    cents: 38000,
    names: ['Rent', 'Gym'],
    toName: null,
    isSavings: false,
    lineId: null,
  },
  emailConfirm: { provider: 'Gmail', at: 1 },
  toPlace: 3,
  placeable: 2,
  problems: [short('g', 'Gym', 14)],
  horizonShort: [
    {
      kind: 'later',
      itemId: 'h',
      name: 'Trip',
      dueOn: day(20),
      shortCents: 900,
    },
  ],
};
assert.deepEqual(kinds({ ...EVERY_ACT, payMoves: null, emailConfirm: null }), [
  'paydayToday',
  'payLate',
  'billDue',
  'cardDue',
  'fix',
  'horizonShort',
  'purchasesToPlace',
]);

const capped = build(EVERY_ACT).cards;
assert.equal(capped.length, HOME_CARD_CAP);
assert.equal(capped.at(-1)?.kind, 'more');
const folded = capped.flatMap((card) => card.more);
assert.deepEqual(
  [
    ...capped.filter((card) => card.kind !== 'more').map(({ kind }) => kind),
    ...folded.map(({ kind }) => kind),
  ],
  [
    'paydayToday',
    'payLate',
    'billDue',
    'cardDue',
    'fix',
    'horizonShort',
    'payMoves',
    'emailConfirm',
    'purchasesToPlace',
  ],
);

const ALL_KNOW: Partial<HomeCardsInput> = {
  level: 'link',
  isBankBackedNew: true,
  isSettingsMovedNew: true,
  isAskNew: true,
  isPrioritiesAsked: true,
  isTrackInvited: true,
  isMainAccountAsked: true,
  unheldIds: ['a', 'b'],
  ruleIds: ['x'],
  draftKind: 'bill',
  doneForYou: { latestId: 'd1', count: 2 },
  purchasesSince: [{ merchant: 'Shell' }],
};
const know = build(ALL_KNOW);
assert.equal(know.cards.length, HOME_CARD_CAP);
assert.ok(know.cards.every((card) => card.need === 'know'));
assert.ok(know.why.some((entry) => entry.reason.startsWith('Over the cap')));
assert.ok(!kinds(ALL_KNOW).includes('unkept'));

const withAct = kinds({ ...ALL_KNOW, dueBills: EVERY_ACT.dueBills });
assert.equal(withAct[0], 'billDue');
assert.equal(withAct.length, HOME_CARD_CAP);

assert.deepEqual(kinds({ isAskNew: true }), ['askRunway']);
assert.deepEqual(kinds({ isAskNew: true, closedIds: ['askRunway'] }), []);

const rule = build({ level: 'link', ruleIds: ['x', 'y'] }).cards[0];
assert.deepEqual(rule.closeIds, ['rules:x', 'rules:y']);
assert.deepEqual(
  kinds({ level: 'link', ruleIds: ['x', 'y'], closedIds: rule.closeIds }),
  [],
);
assert.deepEqual(
  kinds({
    level: 'link',
    ruleIds: ['x', 'y', 'z'],
    closedIds: rule.closeIds,
  }),
  ['rules'],
);
assert.deepEqual(
  kinds({ purchasesSince: [{ merchant: 'Shell' }], level: 'plan' }),
  [],
);
assert.deepEqual(
  kinds({ purchasesSince: [{ merchant: 'Shell' }], level: 'track' }),
  ['purchasesSince'],
);
assert.deepEqual(kinds({ toPlace: 2 }), []);
assert.deepEqual(kinds({ toPlace: 2, level: 'track' }), ['purchasesToPlace']);
assert.deepEqual(
  [0, 1].map((placeable) => {
    const [card] = build({ toPlace: 2, placeable, level: 'track' }).cards;
    return [card.action.door, card.title];
  }),
  [
    ['needsHome', '2 things to place'],
    ['place', '1 purchase to place'],
  ],
);
assert.deepEqual(kinds({ ruleIds: ['x'], level: 'track' }), []);

assert.deepEqual(kinds({ openPays: [pay(0), pay(0, { dayKey: 'other' })] }), [
  'paydayToday',
  'paydayToday',
]);
assert.match(textOf({ openPays: [pay(0, { isBankShown: true })] }), /is here/);
assert.deepEqual(kinds({ openPays: [pay(2)] }), ['payComing']);
assert.deepEqual(
  kinds({ skippedPays: [{ dayKey: 'a', on: day(-1), shortCents: 0 }] }),
  ['paySkipped'],
);
assert.match(
  textOf({ skippedPays: [{ dayKey: 'a', on: day(-1), shortCents: 500 }] }),
  /Bills are .* short/,
);
assert.deepEqual(kinds({ openPays: [pay(3)] }), []);
assert.deepEqual(kinds({ openPays: [pay(-1, { isBankShown: true })] }), [
  'payToConfirm',
]);

const late = build({ openPays: [pay(-2)] }).cards[0];
assert.equal(late.kind, 'payLate');
assert.deepEqual(kinds({ openPays: [pay(-2)], closedIds: late.closeIds }), []);
assert.deepEqual(
  kinds({ openPays: [pay(-2)], closedIds: late.closeIds, today: day(1) }),
  ['payLate'],
);

const paydayCard = build({ openPays: [pay(0)] }).cards[0];
assert.deepEqual(paydayCard.closeIds, []);
assert.deepEqual(kinds({ openPays: [pay(0)], closedIds: [paydayCard.id] }), [
  'paydayToday',
]);

const manyShort = [0, 1, 2, 3, 4, 5].map((index) =>
  short('r', 'Rent', 2 + index * 14),
);
assert.equal(groupShortsByItem(manyShort).length, 1);
const oneLine = build({ problems: manyShort }).cards;
assert.equal(oneLine.length, 1);
assert.equal(oneLine[0].title, 'Rent is short on 6 paydays');
assert.match(oneLine[0].line, /^First \$500 on Jan/);
assert.equal(
  build({ problems: [...manyShort, short('g', 'Gym', 30)] }).cards[0].title,
  '2 things to fix',
);

const coverable = {
  openPays: [pay(2)],
  problems: [short('r', 'Rent', 2)],
  freeCents: 50000,
};
const cover = build(coverable).cards.find((card) => card.kind === 'fix');
assert.equal(cover?.action.door, 'cover');
assert.equal(cover?.otherAction?.door, 'fixes');
assert.equal(
  build({ ...coverable, freeCents: 49999 }).cards.find(
    (card) => card.kind === 'fix',
  )?.action.door,
  'fixes',
);

assert.equal(
  build({ ...coverable, freeCents: 49999, hasSpare: true }).cards.find(
    (card) => card.kind === 'fix',
  )?.action.door,
  'coverFrom',
);

const electricShort = {
  problems: [
    {
      kind: 'noIncome' as const,
      on: day(3),
      billId: 'e',
      name: 'Electric',
      reason: 'noIncome' as const,
      shortBy: 86000,
    },
  ],
  billShorts: [
    {
      itemId: 'e',
      name: 'Electric',
      dueOn: day(3),
      openDueOn: day(3),
      isUnlisted: false,
      coverCents: 86000,
      late: null,
      shortCents: 86000,
    },
  ],
};
const [billShort, ...others] = build({
  ...electricShort,
  hasSpare: true,
}).cards;
assert.equal(others.length, 0);
assert.equal(billShort.title, 'Electric is $860 short');
assert.equal(billShort.action.door, 'coverFrom');
const [nothingSpare] = build(electricShort).cards;
assert.equal(nothingSpare.title, 'Electric is $860 short');
assert.equal(nothingSpare.action.door, 'fixes');
const [several] = build({
  ...electricShort,
  problems: [...electricShort.problems, short('r', 'Rent', 2)],
  hasSpare: true,
}).cards;
assert.equal(several.title, '2 things to fix');
assert.equal(several.action.door, 'fixes');
assert.equal(several.brief?.line, 'and 1 more');
assert.notEqual(several.brief?.title, several.title);
assert.deepEqual(several.brief?.action, { door: 'fixes' });
const dueElectric = {
  ...electricShort,
  billShorts: [
    {
      itemId: 'e',
      name: 'Electric',
      dueOn: TODAY,
      openDueOn: TODAY,
      isUnlisted: false,
      coverCents: 86000,
      late: null,
      shortCents: 86000,
    },
  ],
  dueBills: [{ billId: 'e', name: 'Electric', dueOn: TODAY, isOverdue: false }],
};
const dueOnly = build({ ...dueElectric, hasSpare: true }).cards;
assert.deepEqual(
  dueOnly.map(({ kind }) => kind),
  ['billDue'],
);
assert.equal(dueOnly[0].line, '$860 short · Paid it? Mark it here');
assert.equal(splitFixes(dueElectric).billShorts.length, 0);
const laterShort = build({
  ...dueElectric,
  billShorts: [
    ...dueElectric.billShorts,
    {
      itemId: 'w',
      name: 'Water',
      dueOn: day(3),
      openDueOn: day(3),
      isUnlisted: false,
      coverCents: 4000,
      late: null,
      shortCents: 4000,
    },
  ],
}).cards;
assert.deepEqual(
  laterShort.map(({ title }) => title),
  ['Electric is due today', 'Water is $40 short'],
);
const twoDue = build({
  ...dueElectric,
  dueBills: [
    ...dueElectric.dueBills,
    { billId: 'r', name: 'Rent', dueOn: TODAY, isOverdue: false },
  ],
}).cards;
assert.equal(twoDue.length, 1);
assert.equal(twoDue[0].line, '1 of them is $860 short');
assert.deepEqual(twoDue[0].brief, {
  title: 'Electric is due today',
  line: 'and 1 more',
  action: { door: 'billsDue' },
});
const hiddenDue = build({ ...dueElectric, isHidden: true }).cards;
assert.doesNotMatch(textOf({ ...dueElectric, isHidden: true }), /\$|short|860/);
assert.deepEqual(hiddenDue.find(({ kind }) => kind === 'fix')?.action, {
  door: 'billsDue',
  reveals: true,
});
const listed = splitFixes({
  ...electricShort,
  problems: [...electricShort.problems, short('r', 'Rent', 2)],
});
assert.deepEqual(
  [
    ...listed.shorts.map(({ name }) => name),
    ...listed.billShorts.map(({ name }) => name),
    ...listed.groups,
  ],
  ['Rent', 'Electric'],
  'Things to fix lists each thing Home counted, once',
);
assert.deepEqual(
  getBillShorts(
    {
      isReady: true,
      today: TODAY,
      lookahead: null,
      payments: {},
      freeToSpendCents: 0,
      sinceByBill: {},
      billCover: {
        payments: [
          ['a', 0, 500],
          ['b', 0, 0],
          ['c', 14, 500],
        ].map(([billId, payOn, shortCents]) => ({
          billId,
          name: billId,
          dueOn: day(5),
          payOn: day(Number(payOn)),
          gapCents: shortCents,
          coveredCents: 0,
          shortCents,
        })),
      } as unknown as BillCover,
    },
    [{ on: day(-7) }, { on: day(7) }],
  ).map(({ itemId }) => itemId),
  ['a'],
);

// A late bill and one past its pay-on day read what is held now, and Home's card says the same.
const shortsOf = (heldNowCents: number, freeToSpendCents: number | null) => {
  const heldBill = (dueOn: number) => ({
    dueOn,
    payOn: day(-2),
    totalCents: 36000,
    parts: [],
    fundedCents: heldNowCents,
    carriedInCents: heldNowCents,
    heldNowCents,
    paid: null,
  });
  return getBillShorts(
    {
      isReady: true,
      today: TODAY,
      lookahead: null,
      billCover: null,
      payments: {
        e: [heldBill(day(-1))],
      } as unknown as Record<string, BillPayment[]>,
      freeToSpendCents,
      sinceByBill: {},
    },
    [{ on: day(7) }],
    [{ billId: 'e', dueOn: day(-1) }],
    { e: 'Electric' },
  );
};
assert.deepEqual(
  shortsOf(10000, 0).map(({ shortCents }) => shortCents),
  [26000],
);
assert.deepEqual(shortsOf(10000, 500000), []);
assert.deepEqual(shortsOf(36000, 0), [], 'after covering it is zero');
assert.deepEqual(
  shortsOf(10000, null).map(({ shortCents }) => shortCents),
  [26000],
  'no money read counts as none',
);
const lateCard = build({
  billShorts: shortsOf(10000, 0),
  dueBills: [
    { billId: 'e', name: 'Electric', dueOn: day(-1), isOverdue: true },
  ],
}).cards[0];
assert.match(lateCard.line, /^Dec\s30th late: \$260 short$/);

const picks = [
  {
    id: 'p1',
    name: 'Rent',
    emoji: null,
    kind: 'bill' as const,
    priority: 'must' as const,
  },
  {
    id: 'p2',
    name: 'Phone',
    emoji: null,
    kind: 'bill' as const,
    priority: 'must' as const,
  },
];
assert.match(
  textOf({ skippedPicks: [picks[0]] }),
  /Rent still needs an amount/,
);
assert.match(textOf({ skippedPicks: picks }), /Rent and Phone still need/);
assert.deepEqual(
  kinds({ skippedPicks: picks, closedIds: ['skipped:p1', 'skipped:p2'] }),
  [],
);
assert.deepEqual(
  kinds({
    skippedPicks: picks,
    problems: [short('g', 'Gym', 30)],
    hasConfirmedPay: false,
  }),
  ['skipped', 'fix'],
);
assert.deepEqual(
  kinds({ skippedPicks: picks, problems: [short('g', 'Gym', 30)] }),
  ['fix', 'skipped'],
);

const hidden = textOf({
  ...EVERY_ACT,
  isHidden: true,
  payMoves: EVERY_ACT.payMoves,
});
assert.doesNotMatch(hidden, /\$|short/);
assert.match(hidden, /Something needs a look/);
assert.doesNotMatch(textOf({ ...coverable, isHidden: true }), /\$|short|Cover/);
assert.equal(
  build({ ...coverable, isHidden: true }).cards.find(
    (card) => card.kind === 'fix',
  )?.action.door,
  'fixes',
);

// What a miss costs the most leads: past due, then short, before anything routine.
const [due] = EVERY_ACT.dueCards ?? [];
assert.ok(due);
const urgent = kinds({
  problems: [short('g', 'Gym', 30)],
  freeCents: -4_000,
  dueCards: [due, { ...due, cardId: 'late', isPastDue: true }],
  dueBills: EVERY_ACT.dueBills,
  payMoves: EVERY_ACT.payMoves,
});
assert.deepEqual(urgent, [
  'cardDue',
  'billDue',
  'cardDue',
  'over',
  'fix',
  'payMoves',
]);
assert.match(textOf({ freeCents: -4_000 }), /\$40 past what’s free/);
const hiddenOver = build({ freeCents: -4_000, isHidden: true }).cards;
assert.deepEqual(
  hiddenOver.map(({ kind, action }) => [kind, action.door]),
  [['fix', 'freeToSpend']],
);
assert.doesNotMatch(
  textOf({ freeCents: -4_000, isHidden: true }),
  /\$|short|past/,
);

const NOW = day(0);
const old = { id: 'old', closedAt: NOW - CLOSED_CARD_DAYS * DAY_MS };
const fresh = { id: 'fresh', closedAt: NOW - DAY_MS };
assert.deepEqual(
  withClosedCards([old, fresh], ['new'], NOW, []).map(({ id }) => id),
  ['fresh', 'new'],
);
assert.deepEqual(
  withClosedCards([old, fresh], ['new'], NOW, ['old']).map(({ id }) => id),
  ['old', 'fresh', 'new'],
);
assert.deepEqual(withClosedCards([fresh], ['fresh'], NOW, []), [
  { id: 'fresh', closedAt: NOW },
]);
const full = Array.from({ length: CLOSED_CARD_MAX }, (_, index) => ({
  id: `${index}`,
  closedAt: NOW,
}));
const over = withClosedCards(full, ['new'], NOW, []);
assert.equal(over.length, CLOSED_CARD_MAX);
assert.equal(over.at(-1)?.id, 'new');
assert.equal(over[0].id, '1');
assert.deepEqual(withoutClosedCards([old, fresh], ['old']), [fresh]);

const tripCosts = ['flights', 'hotel'].map((costId) => ({
  ...short('trip', costId, 14),
  costId,
}));
assert.equal(groupShortsByItem(tripCosts).length, 2);
const samePay = [short('r', 'Rent', 2), short('r', 'Rent', 2)];
assert.equal(groupShortsByItem(samePay)[0].count, 1);

const kept = [
  'trackInvite',
  'priorities',
  'mainAccount',
  'settingsMoved',
  'horizonNudge:h:1',
].map((id) => ({ id, closedAt: NOW - 2 * CLOSED_CARD_DAYS * DAY_MS }));
const overKept = withClosedCards([...kept, ...full], ['new'], NOW, []);
assert.equal(overKept.length, CLOSED_CARD_MAX + kept.length);
assert.ok(kept.every((mark) => overKept.some(({ id }) => id === mark.id)));

const split = getPaySplit(
  [
    { tier: 'must', cents: 900 },
    { tier: 'want', cents: 300 },
    { tier: 'must', cents: 200, repaysFree: true },
  ],
  -200,
);
assert.equal(split.totalCents, 1000);
assert.equal(split.drawnCents, 1200);
assert.equal(split.shortCents, 200);
assert.equal(split.parts.at(-1)?.cents, 0);

const cardDue = {
  cardId: 'c',
  name: 'Visa',
  dueOn: day(2),
  inDays: 2,
  isPastDue: false,
  nextStep: 'pay' as const,
  isBankHeld: false,
  waitingCents: 19700,
  minimumCents: 2500,
};
assert.match(textOf({ dueCards: [cardDue] }), /\$197 · \$25.minimum · due/);
assert.doesNotMatch(
  textOf({ dueCards: [cardDue], isHidden: true }),
  /\$|minimum/,
);

assert.match(
  textOf({ isMainAccountAsked: true, isPaySplit: true }),
  /more than one account/,
);

const over5 = { kind: 'over' as const, cents: 500 };
const amount = (cents: number) => ({ kind: 'amount' as const, cents });
assert.match(getMoneySentence(over5, 'Jan 2nd', false, false), /\$5/);
// Hidden, one line stands for over, zero and any amount, covered or not.
for (const next of ['Jan 2nd', null]) {
  const hidden = [over5, amount(0), amount(100)].flatMap((figure) =>
    [true, false].map((isCovered) =>
      getMoneySentence(figure, next, true, isCovered),
    ),
  );
  assert.equal(new Set(hidden).size, 1);
}
assert.doesNotMatch(
  getMoneySentence({ kind: 'unknown' }, null, true, false),
  /hidden|\$/,
);
assert.notEqual(
  getMoneySentence(amount(0), 'Jan 2nd', false, true),
  getMoneySentence(amount(100), 'Jan 2nd', false, true),
);
assert.match(
  getMoneySentence(amount(100), 'Jan 2nd', false, true),
  /taken care/,
);
assert.doesNotMatch(
  getMoneySentence(amount(100), 'Jan 2nd', false, false),
  /taken care/,
);
assert.doesNotMatch(
  getMoneySentence(amount(0), 'Jan 2nd', false, false),
  /has a job/,
);
const CLEAR = {
  problems: [],
  due: [],
  dueCosts: [],
  undated: [],
  horizonShort: [],
} as unknown as Lookahead;
assert.equal(isPlanCovered(null), false);
assert.equal(isPlanCovered(CLEAR), true);
for (const key of Object.keys(CLEAR)) {
  assert.equal(isPlanCovered({ ...CLEAR, [key]: [{}] }), false, key);
}

const half = build({
  halfPay: { dayKey: 'pay_-1', step: 2 },
  payMoves: { ...EVERY_ACT.payMoves!, dayKey: 'pay_-1' },
}).cards;
assert.deepEqual(
  half.map((card) => [card.kind, card.eyebrow, card.title, card.line]),
  [
    [
      'paydayHalf',
      'Payday · step 2 of 3',
      'Pick up where you left off',
      'Next: what to do today',
    ],
  ],
);
assert.deepEqual(half[0].action, { door: 'payday', dayKey: 'pay_-1' });

const comingLine = (itemId: string, name: string, cents: number) => ({
  lineId: itemId,
  itemId,
  name,
  cents,
});
const comingWalks = [
  {
    day: {
      dayKey: 'p1',
      on: day(-1),
      lines: [comingLine('phone', 'Phone', 3400)],
    } as unknown as PaydayDay,
    nextPayOn: day(13),
  },
];
const coming = (step: number, at: number, paidOn: number | null = null) =>
  getComingUp(
    comingWalks,
    [{ dayKey: 'p1', step, updatedAt: day(-1) + DAY_MS / 2 }],
    {
      today: at,
      billIds: new Set(['phone']),
      billPayments: {
        phone: [
          {
            dueOn: day(5),
            totalCents: 3400,
            fundedCents: 3400,
            paid: paidOn === null ? null : { paidOn },
          } as unknown as BillPayment,
        ],
      },
      selfPaying: {},
      horizons: [],
      costPayments: {},
      billCover: null,
      lookahead: null,
      freeToSpendCents: 0,
      sinceByBill: {},
    },
  );

assert.deepEqual(coming(3, TODAY), [], 'nothing before Done');
const phone = coming(4, TODAY);
assert.equal(phone.length, 1, 'shown after Done');
assert.equal(phone[0].cents, 3400);
assert.equal(coming(4, day(5)).length, 1, 'still there on its day');
assert.deepEqual(coming(4, TODAY, TODAY), [], 'gone once paid');
assert.deepEqual(coming(4, day(6)), [], 'gone after its day');

const byHand = build({ comingUp: phone }).cards[0];
assert.equal(byHand.kind, 'comingUp');
assert.deepEqual(byHand.closeIds, [], 'a bill paid by hand has no close');
assert.equal(byHand.action.door, 'bill');
const auto = { ...phone[0], isSelfPaying: true };
const closable = build({ comingUp: [auto] }).cards[0];
assert.equal(closable.need, 'know');
assert.equal(closable.closeIds.length, 1);
assert.deepEqual(
  kinds({ comingUp: [auto], closedIds: closable.closeIds }),
  [],
  'a closed card stays closed',
);
const beside = build({
  comingUp: phone,
  dueBills: [
    { billId: 'phone', name: 'Phone', dueOn: day(5), isOverdue: false },
  ],
});
assert.deepEqual(
  beside.cards.map(({ kind }) => kind),
  ['billDue'],
  'no second card beside billDue',
);
assert.ok(
  beside.why.some(
    (entry) =>
      entry.kind === 'comingUp' && entry.reason.includes('billDue card'),
  ),
);
assert.doesNotMatch(textOf({ comingUp: phone, isHidden: true }), /\$/);
assert.deepEqual(kinds({ comingUp: phone, openPays: [pay(0)] }), [
  'paydayToday',
  'comingUp',
]);

const shortRows = (
  extra: Partial<Lookahead>,
  payments: {
    billId: string;
    name: string;
    dueOn: number;
    payOn: number;
    shortCents: number;
  }[] = [],
) =>
  selectShortItems({
    lookahead: {
      problems: [],
      horizonShort: [],
      ...extra,
    } as unknown as Lookahead,
    billShorts: getBillShorts(
      {
        isReady: true,
        today: TODAY,
        lookahead: null,
        payments: {},
        freeToSpendCents: 0,
        sinceByBill: {},
        billCover: {
          payments: payments.map((payment) => ({
            ...payment,
            gapCents: payment.shortCents,
            coveredCents: 0,
          })),
        } as unknown as BillCover,
      },
      [{ on: day(7) }],
    ),
  }).map(({ itemId, isHorizon, source }) => [itemId, isHorizon, source]);
const gas = {
  billId: 'gas',
  name: 'Gas',
  dueOn: TODAY,
  payOn: TODAY,
  shortCents: 500,
};
assert.deepEqual(shortRows({ problems: [short('gym', 'Gym', 14)] }), [
  ['gym', false, 'pay'],
]);
assert.deepEqual(shortRows({}, [gas]), [['gas', false, 'bill']]);
assert.deepEqual(shortRows({}, [{ ...gas, payOn: day(7) }]), []);
assert.deepEqual(
  shortRows({
    horizonShort: [
      {
        kind: 'later',
        itemId: 'trip',
        name: 'Trip',
        dueOn: day(20),
        shortCents: 900,
      },
      {
        kind: 'later',
        itemId: 'far',
        name: 'Far',
        dueOn: day(200),
        shortCents: 900,
      },
    ],
  }),
  [
    ['trip', true, 'horizon'],
    ['far', true, 'horizon'],
  ],
);
// An event is short only by what its pays won't have given by the due day, however far off.
const paysShort = (dueOn: number) => ({
  kind: 'pays' as const,
  itemId: 'trip',
  name: 'Trip',
  dueOn,
  shortCents: 900,
});
assert.deepEqual(shortRows({ horizonShort: [paysShort(day(200))] }), [
  ['trip', true, 'horizon'],
]);
const costLine = {
  ...short('trip', 'Venue', 14),
  costId: 'venue',
};
assert.deepEqual(shortRows({ problems: [costLine] }), []);
assert.deepEqual(shortRows({}), []);
assert.deepEqual(shortRows({}, [{ ...gas, shortCents: 0 }]), []);
assert.deepEqual(
  selectShortItems({
    lookahead: null,
    billShorts: [],
  }),
  [],
);

// A short bill due today turns its card to a warning; hidden amounts give nothing away.
const dueToday = [
  { billId: 'e', name: 'Electric', dueOn: day(0), isOverdue: false },
];
const shortToday = [
  {
    itemId: 'e',
    name: 'Electric',
    dueOn: day(0),
    openDueOn: day(0),
    isUnlisted: false,
    coverCents: 36000,
    late: null,
    shortCents: 36000,
  },
];
const cardOf = (extra: Partial<HomeCardsInput>) => {
  const [card] = build({ dueBills: dueToday, ...extra }).cards;
  return [card.tone, card.icon];
};
assert.deepEqual(cardOf({}), ['plain', 'bill']);
assert.deepEqual(cardOf({ billShorts: shortToday }), ['warning', 'warning']);
assert.deepEqual(cardOf({ billShorts: shortToday, isHidden: true }), [
  'plain',
  'bill',
]);

// Days never says every bill is covered while one due now is short.
const dueEntries = dueToday.map((bill) => ({
  ...bill,
  payOn: day(0),
  laterDueOn: [],
}));
assert.deepEqual(describeDueBills(dueEntries, shortToday, false), {
  isShort: true,
  text: 'Electric is $360 short',
  claimedId: null,
});
assert.equal(describeDueBills(dueEntries, [], false), null);
assert.deepEqual(describeDueBills(dueEntries, shortToday, true), {
  isShort: false,
  text: 'Electric is due today',
  claimedId: null,
});
assert.deepEqual(describeDueBills(dueEntries, [], true), {
  isShort: false,
  text: 'Electric is due today',
  claimedId: null,
});

// A late payment that is short is named on the card with what it lacks.
const lateShort = shortToday.map((short) => ({
  ...short,
  dueOn: day(-4),
  openDueOn: day(-4),
  coverCents: 0,
  late: { count: 1, dueOn: day(-4), shortCents: 36000 },
}));
const [lateBillCard] = build({
  dueBills: [{ ...dueToday[0], dueOn: day(-4), isOverdue: true }],
  billShorts: lateShort,
  hasSpare: true,
}).cards;
assert.match(lateBillCard.line, /^\w+\s\d+\w{2} late: \$360 short$/);
// A later payment short as well is counted after it.
const [moreShortCard] = build({
  dueBills: [{ ...dueToday[0], dueOn: day(-4), isOverdue: true }],
  billShorts: lateShort.map((short) => ({ ...short, shortCents: 72000 })),
  hasSpare: true,
}).cards;
assert.match(moreShortCard.line, /late: \$720 short in all$/);

// A short payment no due row claims still keeps the all-clear line away.
assert.equal(
  describeDueBills(dueEntries, [{ ...shortToday[0], dueOn: day(5) }], false)
    ?.text,
  'Electric is $360 short',
);

// This pay keeps the last confirmed pay after its month closes, and says "first pay" only when there never was one.
const START = Date.UTC(2026, 11, 23);
const PAY_ITEMS = [
  {
    id: 'p',
    kind: 'payLine',
    parentId: null,
    createdAt: START,
    endedAt: null,
    archivedAt: null,
  },
] as unknown as PlanItemDoc[];
const PAY_SCHEDULES: Record<string, { schedule: Schedule; paid: number[] }> = {
  monthly: {
    schedule: {
      kind: 'monthly',
      anchor: Date.UTC(2026, 11, 31),
      monthDays: [31],
    },
    paid: [Date.UTC(2026, 11, 31)],
  },
  biweekly: {
    schedule: {
      kind: 'everyOtherWeek',
      anchor: Date.UTC(2026, 11, 31),
      monthDays: [],
    },
    paid: [Date.UTC(2026, 11, 31), Date.UTC(2027, 0, 14)],
  },
};
for (const [name, { schedule, paid }] of Object.entries(PAY_SCHEDULES)) {
  const versions = [
    {
      id: 'v',
      itemId: 'p',
      kind: 'payLine',
      effectiveFrom: START,
      effectiveUntil: null,
      createdAt: START,
      payload: {
        name: 'Pay',
        schedule,
        amount: { lowCents: 214000, highCents: 214000 },
        ending: { onDate: null, afterCount: null },
        pairings: [],
      },
    },
  ] as unknown as OpenVersion[];
  const confirmed = paid.map(
    (on) =>
      ({
        id: `p_${new Date(on).toISOString().slice(0, 10).replaceAll('-', '')}`,
        payLineId: 'p',
        sourceId: null,
        expectedOn: on,
        arrivedOn: on,
        status: 'confirmed',
      }) as unknown as OpenDay,
  );
  for (const date of [1, 5, 16, 27]) {
    const today = Date.UTC(2027, 0, date);
    const month = getLastClosableMonth(today);
    const history = readHistory({
      isPlanLoaded: true,
      startDate: START,
      dirtyFrom: null,
      closing: month < '2026-12' ? null : emptyClosing(month, START),
      closingFor: 'none',
      loadDay: today,
      failedRebuild: null,
    });
    assert.equal(history.status, 'ready', `${name} ${date}`);
    if (history.status !== 'ready') continue;
    const made = confirmed.filter((day) => day.expectedOn <= today);
    const windowDays = made.filter((day) => day.expectedOn >= history.from);
    const listed = getListedDays(PAY_ITEMS, versions, today, windowDays);
    const older = getListedDays(PAY_ITEMS, versions, today, made).confirmed[0];
    const needsEarlier = windowDays.length === 0 && START < history.from;
    const pick = (earlier: { pay: typeof older; hasFailed: boolean } | null) =>
      pickThisPay({
        today,
        isLoaded: true,
        ...listed,
        needsEarlier,
        earlier: earlier && { ...earlier, isCapped: false },
      });
    const shown = pick({ pay: older, hasFailed: false });
    assert.equal(
      shown.kind === 'pay' && shown.pay.on,
      Math.max(...made.map((day) => day.expectedOn)),
      `${name} ${date}`,
    );
    if (needsEarlier) {
      assert.equal(pick(null).kind, 'loading', `${name} ${date}`);
      assert.equal(pick({ pay: older, hasFailed: true }).kind, 'failed');
    }
  }
}
// The monthly pay really does leave the window, or the loop above proves nothing.
assert.ok(getLastClosableMonth(Date.UTC(2027, 0, 16)) >= '2026-12');
const NEVER = {
  today: TODAY,
  isLoaded: true,
  confirmed: [],
  open: [{ on: day(9), status: 'coming' }],
  needsEarlier: false,
  earlier: null,
};
assert.equal(pickThisPay(NEVER).kind, 'none');
assert.equal(pickThisPay({ ...NEVER, isLoaded: false }).kind, 'loading');

// A week's share goes by the real days to the next pay, in whole dollars.
const WEEK = {
  payOn: TODAY,
  nextOn: day(31),
  freeCents: 179000,
  wantCents: 0,
};
assert.equal(getWeekSpend(WEEK), 40400);
assert.equal(getWeekSpend({ ...WEEK, nextOn: day(30) }), 41700);
assert.equal(getWeekSpend({ ...WEEK, nextOn: day(28) }), 44700);
assert.equal(getWeekSpend({ ...WEEK, nextOn: day(27) }), null);
assert.equal(getWeekSpend({ ...WEEK, nextOn: null }), null);
assert.equal(getWeekSpend({ ...WEEK, freeCents: -5 }), null);
// Nothing is "taken care of" before the first pay, over an overspent envelope or one never given money.
const FOOD = [{ id: 'food', takesMoney: true }];
assert.equal(isEveryEnvelopeFunded(FOOD, { food: 1 }, { food: 1 }), true);
assert.equal(isEveryEnvelopeFunded(FOOD, { food: 500 }, { food: 0 }), true);
assert.equal(isEveryEnvelopeFunded(FOOD, { food: 500 }, { food: -1 }), false);
assert.equal(isEveryEnvelopeFunded(FOOD, {}, { food: -100 }), false);
assert.equal(isEveryEnvelopeFunded(FOOD, { food: 0 }, { food: 0 }), false);
assert.equal(isEveryEnvelopeFunded(FOOD, {}, {}), false);
assert.equal(
  isEveryEnvelopeFunded([{ id: 'jar', takesMoney: false }], {}, {}),
  true,
);
assert.equal(
  getMoneySentence(amount(100), 'Dec 31st', false, false, true),
  'Your first pay comes Dec 31st.',
);
assert.equal(
  getMoneySentence(amount(100), 'Dec 31st', false, false, true, true),
  'What your bank holds now, less what’s set aside. Your first pay comes Dec 31st.',
);

type PayLine = {
  id: string;
  kind: Schedule['kind'];
  anchor: number;
};
const paidDay = (id: string, expectedOn: number, arrivedOn = expectedOn) =>
  ({
    id: `${id}_${new Date(expectedOn).toISOString().slice(0, 10).replaceAll('-', '')}`,
    payLineId: id,
    sourceId: null,
    expectedOn,
    arrivedOn,
    status: 'confirmed',
  }) as unknown as OpenDay;

const readThisPay = ({
  lines,
  made,
  today,
  from,
  stopped,
}: {
  lines: PayLine[];
  made: OpenDay[];
  today: number;
  from: number;
  /** Asks for the weekly figure too, over a pay that goes on, ended or was archived. */
  stopped?: { endsOn: number | null; archivedAt: number | null };
}) => {
  const days = made.filter((d) => d.expectedOn >= from);
  const base: RunwayState = {
    ...runwayReducer(undefined, { type: '@@check' }),
    plan: { startDate: START } as unknown as OpenPlan,
    shown: { from, closing: null, startDate: START },
    daysFrom: from,
    days,
    items: lines.map(({ id }) => ({
      ...PAY_ITEMS[0],
      id,
      archivedAt: stopped?.archivedAt ?? null,
    })),
    versions: lines.map(({ id, kind, anchor }) => ({
      id: `v${id}`,
      itemId: id,
      kind: 'payLine',
      effectiveFrom: START,
      effectiveUntil: null,
      createdAt: START,
      payload: {
        name: id,
        schedule: {
          kind,
          anchor,
          monthDays: kind === 'monthly' ? [31] : [],
        },
        amount: { lowCents: 214000, highCents: 214000 },
        ending: { onDate: stopped?.endsOn ?? null, afterCount: null },
        pairings: [],
      },
    })) as unknown as OpenVersion[],
  };
  const older = made
    .filter((d) => d.expectedOn < from)
    .sort((a, b) => b.expectedOn - a.expectedOn)[0];
  const rootOf = (runway: RunwayState) => ({ runway }) as unknown as RootState;
  const needsEarlier = selectNeedsLastPay(rootOf(base));
  const state = rootOf(
    needsEarlier
      ? runwayReducer(
          base,
          setLastPay({
            before: from,
            day: older ?? null,
            records: [],
            isCapped: false,
            error: null,
            isOffline: false,
          }),
        )
      : base,
  );
  const read = selectLastPayRead(state);
  const picked = pickThisPay({
    today,
    isLoaded: true,
    ...selectListedDays(state, today),
    needsEarlier,
    earlier: read && {
      pay: selectLastPay(state, today).pay,
      hasFailed: read.error !== null,
      isCapped: read.isCapped,
    },
  });
  const week =
    stopped && picked.kind === 'pay'
      ? getWeekSpend({
          payOn: picked.pay.on,
          nextOn: getNextPayOn(
            selectListedDays(state, today).open,
            picked.pay.on,
          ),
          freeCents: 179000,
          wantCents: 0,
        })
      : undefined;
  return {
    ...(stopped ? { week } : {}),
    needsEarlier,
    ever: selectConfirmedEver(state),
    shown:
      picked.kind === 'pay'
        ? `${picked.pay.payLineId} ${new Date(picked.pay.on).toISOString().slice(0, 10)}`
        : picked.kind,
  };
};

const MONTHLY: PayLine = { id: 'm', kind: 'monthly', anchor: utc(11, 31) };
const BIWEEKLY: PayLine = {
  id: 'b',
  kind: 'everyOtherWeek',
  anchor: utc(11, 31),
};
const ONCE: PayLine = { id: 'o', kind: 'once', anchor: utc(11, 28) };
const JAN = (date: number) => Date.UTC(2027, 0, date);
for (const date of [5, 16, 27]) {
  assert.deepEqual(
    readThisPay({
      lines: [MONTHLY],
      made: [paidDay('m', utc(11, 31))],
      today: JAN(date),
      from: JAN(1),
    }),
    { needsEarlier: true, ever: 'yes', shown: 'm 2026-12-31' },
    `monthly on Jan ${date}`,
  );
}
assert.deepEqual(
  readThisPay({
    lines: [BIWEEKLY],
    made: [paidDay('b', utc(11, 31)), paidDay('b', JAN(14))],
    today: JAN(16),
    from: JAN(1),
  }),
  { needsEarlier: false, ever: 'yes', shown: 'b 2027-01-14' },
);
assert.deepEqual(
  readThisPay({
    lines: [MONTHLY, BIWEEKLY],
    made: [paidDay('m', utc(11, 31)), paidDay('b', utc(11, 17))],
    today: JAN(5),
    from: JAN(1),
  }),
  { needsEarlier: true, ever: 'yes', shown: 'm 2026-12-31' },
);
assert.deepEqual(
  readThisPay({
    lines: [MONTHLY, ONCE],
    made: [paidDay('o', utc(11, 28)), paidDay('m', utc(11, 31))],
    today: JAN(5),
    from: JAN(1),
  }),
  { needsEarlier: true, ever: 'yes', shown: 'm 2026-12-31' },
);
assert.deepEqual(
  readThisPay({
    lines: [MONTHLY, { ...ONCE, anchor: JAN(10) }],
    made: [paidDay('m', utc(11, 31)), paidDay('o', JAN(10))],
    today: JAN(16),
    from: JAN(1),
  }),
  { needsEarlier: false, ever: 'yes', shown: 'o 2027-01-10' },
);
assert.deepEqual(
  readThisPay({
    lines: [MONTHLY],
    made: [paidDay('m', utc(11, 31), utc(11, 29))],
    today: utc(11, 29),
    from: START,
  }),
  { needsEarlier: false, ever: 'yes', shown: 'm 2026-12-31' },
);
assert.deepEqual(
  readThisPay({
    lines: [BIWEEKLY],
    made: [paidDay('b', utc(11, 31)), paidDay('b', JAN(14), JAN(12))],
    today: JAN(12),
    from: START,
  }),
  { needsEarlier: false, ever: 'yes', shown: 'b 2027-01-14' },
);
assert.deepEqual(
  readThisPay({
    lines: [MONTHLY],
    made: [],
    today: utc(11, 27),
    from: START,
  }),
  { needsEarlier: false, ever: 'no', shown: 'none' },
);

for (const [name, stopped, week] of [
  ['goes on', { endsOn: null, archivedAt: null }, 40400],
  ['ended', { endsOn: utc(11, 31), archivedAt: null }, null],
  ['archived', { endsOn: null, archivedAt: JAN(2) }, null],
] as const) {
  assert.deepEqual(
    readThisPay({
      lines: [MONTHLY],
      made: [paidDay('m', utc(11, 31))],
      today: JAN(5),
      from: JAN(1),
      stopped,
    }),
    { week, needsEarlier: true, ever: 'yes', shown: 'm 2026-12-31' },
    name,
  );
}

const OLD_PLAN: RunwayState = {
  ...runwayReducer(undefined, { type: '@@check' }),
  plan: { startDate: START } as unknown as OpenPlan,
  shown: { from: JAN(1), closing: null, startDate: START },
  daysFrom: JAN(1),
};
const cappedState = {
  runway: runwayReducer(
    OLD_PLAN,
    setLastPay({
      before: JAN(1),
      day: null,
      records: [],
      isCapped: true,
      error: null,
      isOffline: false,
    }),
  ),
} as unknown as RootState;
assert.equal(selectConfirmedEver(cappedState), 'unknown');
assert.equal(
  pickThisPay({
    today: JAN(5),
    isLoaded: true,
    confirmed: [],
    open: [],
    needsEarlier: selectNeedsLastPay(cappedState),
    earlier: { pay: null, hasFailed: false, isCapped: true },
  }).kind,
  'unfound',
);

// A card whose money still has to move asks for the move first, from either door.
const soon = todayAsUtcDate() + 2 * DAY_MS;
const linkState = (mainAccountId: 'a' | 'b', status = 'good') => {
  const initial = runwayReducer(undefined, { type: '@@check' });
  const account = (id: string, isPullAccount: boolean) => ({
    id,
    name: id,
    institution: 'Bank',
    kind: 'checking',
    holds: [],
    linkId: 'l',
    isPullAccount,
    countedTowardTotal: true,
    balanceCents: null,
    balanceOn: null,
    archivedAt: null,
    createdAt: 1,
    updatedAt: 1,
  });
  const balance = (id: string, cents: number) => ({
    id,
    asOf: Date.now(),
    cents,
    availableCents: cents,
    limitCents: null,
    hasInstantBalance: null,
  });
  return {
    runway: {
      ...initial,
      plan: {
        startDate: START,
        mainAccountId,
        trackingPeriods: [{ from: START, to: null, linkedFrom: START }],
      },
      accounts: [account('a', false), account('b', true)],
      cards: [
        {
          id: 'v',
          issuer: 'Visa',
          name: null,
          dueDay: new Date(soon).getUTCDate(),
          payFromAccountId: 'b',
          linkId: 'l',
          archivedAt: null,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      links: [{ id: 'l', status, cardDetails: null }],
      accountBalances: [
        balance('a', 500000),
        balance('b', 90000),
        balance('v', 20375),
      ],
    },
  } as unknown as RootState;
};
const stepOf = (state: RootState) => selectCardNextStep(state, 'v', soon, true);
assert.equal(stepOf(linkState('a')), 'move');
assert.equal(stepOf(linkState('b')), 'pay');
assert.equal(stepOf(linkState('a', 'needsAttention')), 'reconnect');
// A pending charge is not waiting to be paid: sending the rest leaves nothing to ask for, as the card's sheet says.
const withPending = (sentCents: number) => {
  const state = linkState('b');
  return {
    runway: {
      ...state.runway,
      purchases: [
        {
          id: 'p',
          source: 'link',
          status: 'pending',
          paidByCardId: 'v',
          accountId: null,
          billRef: null,
          refundOfId: null,
          pairedWithId: null,
          createdAt: 1,
          date: todayAsUtcDate(),
          amountCents: 5000,
          lines: [{ envelopeId: null, cents: 5000, via: 'free' }],
        },
      ],
      startedPayments: [
        {
          id: 's',
          cardId: 'v',
          amountCents: sentCents,
          startedOn: todayAsUtcDate(),
          createdAt: Date.now(),
        },
      ],
    },
  } as unknown as RootState;
};
const reserveV = selectBalances(withPending(1)).reserveByCard.v ?? 0;
const pendingV = getCardPendingCents(
  selectPendingByCard(withPending(1)),
  'v',
  reserveV,
);
assert.ok(pendingV > 0 && reserveV > pendingV);
const toPayV = reserveV - pendingV;
for (const [sentCents, step] of [
  [toPayV, null],
  [toPayV - 1, 'pay'],
] as const) {
  const state = withPending(sentCents);
  assert.equal(stepOf(state), step);
  assert.equal(
    getAllOnItsWayCents(
      reserveV,
      pendingV,
      selectBankOwedByCard(state).v?.waiting ?? [],
    ) === null,
    step === 'pay',
  );
}
const doorOf = (nextStep: CardNextStep) =>
  build({ level: 'link', dueCards: [{ ...cardDue, nextStep }] })
    .cards.map(({ action }) => action.door)
    .find((door) => door === 'card' || door === 'cardPay');
assert.equal(doorOf(stepOf(linkState('a'))), 'card');
assert.equal(doorOf(stepOf(linkState('b'))), 'cardPay');

// Both waiting counts are named, so the moves are never hidden behind the purchases.
const waiting = textOf({ level: 'link', toPlace: 28, placeable: 18 });
assert.match(waiting, /Plus 10 transfers and deposits to check/);

// Undoing "kept in Free" or "between my accounts" lands each charge where it was.
const charge = (id: string, extra: Partial<OpenPurchase> = {}) =>
  ({
    id,
    amountCents: 6000,
    date: todayAsUtcDate() - DAY_MS,
    createdAt: 1,
    updatedAt: 1,
    source: 'link',
    status: 'posted',
    needsHome: true,
    assignedBy: null,
    ruleId: null,
    accountId: 'a',
    paidByCardId: null,
    category: null,
    pairedWithId: null,
    pairKind: null,
    incomeDayId: null,
    cardPaymentMoveId: null,
    billRef: null,
    refundOfId: null,
    lines: [{ envelopeId: null, cents: 6000, via: 'free' }],
    ...extra,
  }) as OpenPurchase;
const placedIn = (
  assignedBy: 'person' | 'auto',
  ...ids: string[]
): Partial<OpenPurchase> => ({
  needsHome: false,
  assignedBy,
  ruleId: assignedBy === 'auto' ? 'r' : null,
  lines: ids.map((envelopeId) => ({
    envelopeId,
    cents: 6000 / ids.length,
    via: 'chosen' as const,
  })),
});
for (const [name, start] of [
  ['waiting', charge('w')],
  ['in Free', charge('f', { needsHome: false, assignedBy: 'person' })],
  ['in an envelope', charge('e', placedIn('person', 'g'))],
  ['placed by a rule', charge('r', placedIn('auto', 'g'))],
  ['split', charge('s', placedIn('person', 'g', 'd'))],
] as [string, OpenPurchase][]) {
  const left = {
    ...start,
    needsHome: false,
    lines: [],
    ruleId: null,
  } as OpenPurchase;
  const write = getUndoWrite(left, start, start);
  const sealed = toAssignedSealed(
    left,
    write.lines,
    write.placement.ruleId,
    write.placement.assignedBy,
  );
  assert.deepEqual(
    {
      needsHome: write.needsHome,
      lines: sealed.lines,
      ruleId: sealed.ruleId,
      assignedBy: sealed.assignedBy,
    },
    {
      needsHome: start.needsHome,
      lines: start.lines,
      ruleId: start.ruleId,
      assignedBy: start.assignedBy,
    },
    name,
  );
}

const sectionsOf = (needsHome: OpenPurchase[]) =>
  selectNeedsHomeSections(
    {
      runway: {
        ...runwayReducer(undefined, { type: '@@check' }),
        needsHome,
      },
    } as unknown as RootState,
    todayAsUtcDate(),
  );
const groceries = charge('g', { status: 'pending', paidByCardId: null });
const refund = charge('i', {
  amountCents: -6000,
  accountId: null,
  paidByCardId: 'v',
});
assert.deepEqual(sectionsOf([groceries, refund]).moves, []);
assert.equal(sectionsOf([groceries, refund]).charges.length, 1);
// A flagged charge waits under Account moves; a flagged deposit brings its charge in with the moves.
const flaggedOut = {
  ...groceries,
  category: 'TRANSFER_OUT_ACCOUNT_TRANSFER',
};
assert.equal(sectionsOf([flaggedOut, refund]).charges.length, 0);
const paid = { ...refund, category: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT' };
assert.equal(sectionsOf([groceries, paid]).moves.length, 1);
assert.equal(sectionsOf([groceries, paid]).charges.length, 0);

const many = [
  ...Array.from({ length: 1000 }, (_, index) =>
    charge(`o${index}`, { status: 'pending', amountCents: 1000 + index }),
  ),
  ...Array.from({ length: 300 }, (_, index) =>
    charge(`i${index}`, {
      amountCents: -(1000 + index),
      accountId: 'b',
      category: 'TRANSFER_IN_ACCOUNT_TRANSFER',
    }),
  ),
];
const startedAt = performance.now();
const manySections = sectionsOf(many);
const spent = performance.now() - startedAt;
assert.equal(manySections.moves.length, 300);
assert.equal(manySections.charges.length, 700);
assert.ok(spent < 1_000, `1,000-charge Needs a home took ${spent}ms`);
assert.equal(
  isMarkedMove(charge('m', { needsHome: false, lines: [], source: 'link' })),
  true,
);
assert.equal(isMarkedMove(charge('n', { source: 'link' })), false);

// No card says the bills are covered while a bill or a one-time cost is late.
const withDue = (bill: boolean, cost: boolean) =>
  ({
    due: [{ isOverdue: bill }],
    dueCosts: [{ isOverdue: cost }],
  }) as unknown as Lookahead;
assert.equal(isAnythingLate(null), false);
assert.equal(isAnythingLate(withDue(false, false)), false);
assert.equal(isAnythingLate(withDue(true, false)), true);
assert.equal(isAnythingLate(withDue(false, true)), true);

// Never "yours to enjoy" while a late or due bill counts on the money.
const sentence = (cents: number, drawnCents: number, isHidden = false) =>
  getMoneySentence(
    { kind: 'amount', cents },
    'Jan 2nd',
    isHidden,
    true,
    false,
    false,
    [{ names: ['Vet bill'], cents: drawnCents }],
  );
assert.equal(sentence(30_000, 30_000), 'Vet bill needs all of it.');
assert.equal(sentence(50_000, 30_000), 'Vet bill needs $300.00 of it.');
assert.equal(sentence(50_000, 30_000, true), 'Vet bill needs money from it.');
const taking = (isHidden: boolean) =>
  getMoneySentence(
    { kind: 'amount', cents: 50_000 },
    'Jan 2nd',
    isHidden,
    true,
    false,
    false,
    [
      { names: ['Vet bill'], cents: 30_000 },
      { names: ['Netflix'], cents: 1_600, isSelfPaid: true },
    ],
  );
assert.equal(
  taking(false),
  'Vet bill needs $300.00 of it. Netflix may still take $16.00 of it.',
);
assert.equal(
  taking(true),
  'Vet bill needs money from it. Netflix may still take money from it.',
);

// A card carries its act only where one tap asks nothing and the amount is in view.
const actsOf = (extra: Partial<HomeCardsInput>) =>
  build(extra).cards.flatMap((card) => (card.act ? [card.act] : []));
const oneMove = {
  payMoves: { ...EVERY_ACT.payMoves!, count: 1, lineId: 'line1' },
};
assert.deepEqual(actsOf(oneMove), [
  { kind: 'moveDone', dayKey: 'pay_old', lineId: 'line1' },
]);
assert.deepEqual(actsOf({ ...oneMove, isHidden: true }), []);
assert.deepEqual(actsOf({ payMoves: EVERY_ACT.payMoves }), []);
const toPayCard = { ...EVERY_ACT.dueCards![0], nextStep: 'pay' as const };
assert.deepEqual(actsOf({ dueCards: [toPayCard] }), [
  { kind: 'cardPaid', cardId: toPayCard.cardId, cents: 4000 },
]);
assert.deepEqual(
  actsOf({ dueCards: [{ ...toPayCard, minimumCents: 2500 }] }),
  [],
);
assert.deepEqual(actsOf({ dueCards: [toPayCard], isHidden: true }), []);
assert.deepEqual(
  actsOf({ dueCards: [{ ...toPayCard, nextStep: 'move' as const }] }),
  [],
);
assert.deepEqual(actsOf({ dueCards: [{ ...toPayCard, waitingCents: 0 }] }), []);
assert.deepEqual(
  actsOf({ dueCards: [{ ...toPayCard, isBankHeld: true }] }),
  [],
);

console.log('Runway Home cards checks passed');
