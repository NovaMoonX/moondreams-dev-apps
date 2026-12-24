import assert from 'node:assert/strict';

import type { ListedDays } from '../../src/apps/runway/engine/depositDays.ts';
import type { BillPayment } from '../../src/apps/runway/engine/demands.ts';
import {
  getAccountShares,
  type AccountShares,
  type SharePurchase,
} from '../../src/apps/runway/engine/accountShares.ts';
import {
  getMovedByLine,
  getPaydayTransfers,
  type MatchedPair,
  type PaydayMoves,
} from '../../src/apps/runway/engine/moveDone.ts';
import {
  applyMovedMoney,
  getRecordedByLine,
  toRecordedMove,
  type MovedMoneyInput,
  type TickedMove,
} from '../../src/apps/runway/engine/movedMoney.ts';
import type { DayMovesInput } from '../../src/apps/runway/engine/moveTick.ts';
import { getMoveWindow } from '../../src/apps/runway/engine/moves.ts';
import {
  getOpenTransfer,
  toLeftTransfer,
  toTickRef,
  type PayTransfer,
} from '../../src/apps/runway/engine/payTransfers.ts';
import { todayAsUtcDate } from '../../src/apps/runway/engine/dates.ts';
import { runwayReducer } from '../../src/apps/runway/store/runwaySlice.ts';
import { selectCardDueOnByCard } from '../../src/apps/runway/store/selectors/cardMoveSelectors.ts';
import {
  selectHomeMoves,
  selectPayTransfers,
} from '../../src/apps/runway/store/selectors/moveSelectors.ts';
import {
  selectAccountSharesWaiting,
  selectCardMoveRows,
} from '../../src/apps/runway/store/selectors/waitingMoveSelectors.ts';
import type { RootState } from '../../src/store/index.ts';
import type {
  CardMoveRecord,
  MoveNote,
  OpenAccount,
  OpenCard,
  OpenPurchase,
  OpenVersion,
} from '../../src/apps/runway/types.ts';
import {} from '../../src/apps/runway/utils/accountContents.ts';

const DAY = 86_400_000;
const payOn = Date.UTC(2026, 10, 1);
const WINDOW = 3;
const LAST_DAY = 11;

const seeded = (seed: number) => {
  let state = seed;
  return (below: number) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
};

const account = (id: string, isBank: boolean, holds: string[]) => ({
  id,
  createdAt: 1,
  updatedAt: 1,
  archivedAt: null,
  linkId: isBank ? 'l' : null,
  name: id,
  institution: 'Capital One',
  kind: 'checking',
  countedTowardTotal: true,
  isPullAccount: id !== 'a',
  lastFour: null,
  holds,
  apyBps: null,
  interestDay: null,
});

const version = (
  kind: 'payLine' | 'bill',
  itemId: string,
  payload: Record<string, unknown>,
) =>
  ({
    id: `v_${itemId}`,
    itemId,
    createdAt: 1,
    effectiveFrom: 0,
    effectiveUntil: null,
    changeId: `c_${itemId}`,
    kind,
    payload,
  }) as unknown as OpenVersion;

const card = {
  id: 'v',
  issuer: 'Bank',
  name: 'Card',
  dueDay: new Date(payOn + 20 * DAY).getUTCDate(),
  payFromAccountId: 'b',
  createdAt: 1,
  updatedAt: 1,
  archivedAt: null,
  linkId: null,
} as unknown as OpenCard;

interface Sent {
  hop: PayTransfer;
  cents: number;
  outOn: number;
  inOn: number;
  lag: number;
  isPairable: boolean;
}

interface Tick {
  hop: PayTransfer;
  day: number;
  isMade: boolean;
  /** The day the money was sent: the tick day, or up to the days a transfer takes before it. */
  sentOn: number;
}

interface Totals {
  checks: number;
  wrong: number;
  wrongSeeds: Set<number>;
  falseWarnings: number;
  hidden: number;
  askedAgain: number;
  notAsked: number;
  askChecks: number;
  laterPayday: number;
  window: number;
  windowDiffered: number;
  notTicked: number;
  retypedSameDay: number;
  typedBeforeTick: number;
  unmadeUnlinked: number;
  notCurrent: number;
  unmatchedParts: number;
  spareMatched: number;
  spareDiffered: number;
  twinTyped: number;
  twinSwapped: number;
  twinDiffered: number;
  unfiledSameAmount: number;
  sharesOff: number;
  records: number;
  recordOff: number;
  recordMet: number;
  returnWrong: number;
  returnWorse: number;
  returnAsked: number;
  accountRows: number;
  movedRows: number;
  homeReads: number;
  homeOff: number;
}

const noTotals = (): Totals => ({
  checks: 0,
  wrong: 0,
  wrongSeeds: new Set(),
  falseWarnings: 0,
  hidden: 0,
  askedAgain: 0,
  notAsked: 0,
  askChecks: 0,
  laterPayday: 0,
  window: 0,
  windowDiffered: 0,
  notTicked: 0,
  retypedSameDay: 0,
  typedBeforeTick: 0,
  unmadeUnlinked: 0,
  notCurrent: 0,
  unmatchedParts: 0,
  spareMatched: 0,
  spareDiffered: 0,
  twinTyped: 0,
  twinSwapped: 0,
  twinDiffered: 0,
  unfiledSameAmount: 0,
  sharesOff: 0,
  records: 0,
  recordOff: 0,
  recordMet: 0,
  returnWrong: 0,
  returnWorse: 0,
  returnAsked: 0,
  accountRows: 0,
  movedRows: 0,
  homeReads: 0,
  homeOff: 0,
});

/**
 * One payday against a true ledger: transfers ticked, part matched or never made, their sides posting days apart, bank
 * balances read and others typed. Each account's free money is compared with what the ledger says it is.
 */
function run(seed: number, isChain: boolean, totals: Totals) {
  const next = seeded(seed * 2 + (isChain ? 1 : 0));
  const isBank: Record<string, boolean> = {
    a: next(3) > 0,
    b: next(3) > 0,
    c: next(3) > 0,
  };
  // Two moves of one amount out of one account, in one plan in four.
  const twin = !isChain && next(4) === 0 ? 5_000 * (1 + next(12)) : null;
  const goals =
    twin === null
      ? Array.from({ length: 1 + next(3) }, (_, at) => ({
          id: `goal${at}`,
          keptIn: next(3) === 0 ? 'c' : 'b',
          cents: 5_000 * (1 + next(12)),
        }))
      : ['b', 'c'].map((keptIn, at) => ({
          id: `goal${at}`,
          keptIn,
          cents: twin,
        }));
  const bill =
    twin === null && next(2) === 0
      ? {
          id: 'rent',
          keptIn: isChain ? 'c' : 'b',
          cents: 5_000 * (1 + next(10)),
        }
      : null;
  const items = [
    ...goals.map((goal) => ({ ...goal, kind: 'goal' as const })),
    ...(bill ? [{ ...bill, kind: 'bill' as const }] : []),
  ];
  const charge = next(2) === 0 ? 1_000 * (1 + next(40)) : 0;
  // Groceries already kept where the card is paid from, older than every other charge so a payment covers them first.
  const kept = next(3) === 0 ? 1_000 * (1 + next(40)) : 0;
  const hasAnyCard = charge + kept > 0;
  const envelopes = [{ id: 'groceries', keptIn: 'b' }];
  const holds = (id: string) =>
    [...items, ...envelopes]
      .filter((item) => item.keptIn === id)
      .map((item) => item.id);
  const cash: Record<string, number> = {
    a: 2_000_000 + charge,
    b: 5_000 * next(8) + kept,
    c: 5_000 * next(8),
  };
  const posted = { ...cash };
  const read: Record<string, { cents: number; day: number }> = {
    a: { cents: cash.a, day: 0 },
    b: { cents: cash.b, day: 0 },
    c: { cents: cash.c, day: 0 },
  };
  const lastPost: Record<string, number> = { a: 0, b: 0, c: 0 };
  const routes = isChain
    ? [
        { fromAccountId: 'a', toAccountId: 'c' },
        { fromAccountId: 'c', toAccountId: 'b' },
      ]
    : [
        { fromAccountId: 'a', toAccountId: 'b' },
        { fromAccountId: 'a', toAccountId: 'c' },
      ];
  const groceries: SharePurchase[] = kept
    ? [
        {
          id: 'groceries',
          date: payOn - 12 * DAY,
          source: 'link',
          status: 'posted',
          amountCents: kept,
          accountId: null,
          paidByCardId: 'v',
          lines: [{ envelopeId: 'groceries', cents: kept, via: 'chosen' }],
          pairedWithId: null,
          pairKind: null,
          createdAt: 1,
        } as unknown as SharePurchase,
      ]
    : [];
  const charges: SharePurchase[] = charge
    ? [
        {
          id: 'charge',
          date: payOn - 10 * DAY,
          source: 'link',
          status: 'posted',
          amountCents: charge,
          accountId: null,
          paidByCardId: 'v',
          lines: [{ envelopeId: null, cents: charge, via: 'chosen' }],
          pairedWithId: null,
          pairKind: null,
          createdAt: 1,
        } as unknown as SharePurchase,
      ]
    : [];
  let sent: Sent[] = [];
  let ticks: Tick[] = [];
  let cardAt: Record<string, number> = { a: charge, b: kept, c: 0 };
  let owed = charge + kept;
  let keptOwed = kept;
  /** Charges made during the month, card payments, and the other money in and out of each account. */
  let ledger: SharePurchase[] = [];
  let recorded: { cardId: string; cents: number; on: number }[] = [];
  let other: {
    id: string;
    on: number;
    accountId: string;
    cents: number;
    kind: string;
  }[] = [];
  const sameDayRetype = new Set<string>();

  const bankLine = (id: string, on: number, fields: Record<string, unknown>) =>
    ({
      id,
      date: payOn + on * DAY,
      source: 'link',
      status: 'posted',
      merchant: null,
      bankName: null,
      tickedDayKey: null,
      lines: [],
      paidByCardId: null,
      pairKind: null,
      pairedWithId: null,
      incomeDayId: null,
      billRef: null,
      assignedBy: null,
      createdAt: 1,
      category: null,
      ...fields,
    }) as unknown as SharePurchase;

  // Its own numbers, so returns don't reshuffle the rest of the month.
  const back = seeded(seed * 7 + (isChain ? 5 : 3));
  const kinds = new Set<string>();
  const cardLine = (
    id: string,
    on: number,
    cents: number,
    envelopeId: string | null | undefined,
    refundOfId: string | null = null,
  ) =>
    bankLine(id, on, {
      amountCents: cents,
      accountId: null,
      paidByCardId: 'v',
      refundOfId,
      lines:
        envelopeId === undefined ? [] : [{ envelopeId, cents, via: 'chosen' }],
    });
  /** A charge kept in either account and returned, in full or (kept at the main account) in part. */
  const giveBack = (day: number) => {
    const isKept = back(2) === 0;
    const own = isKept ? 'groceries' : null;
    const cents = 1_000 * (2 + back(20));
    const isPartial = !isKept && charge > 0 && day > 0 && back(3) === 0;
    const returned = isPartial ? 1_000 * (1 + back(cents / 1_000 - 1)) : cents;
    const boughtOn = isPartial || day < 0 ? day : Math.max(1, day - back(3));
    const filing = ['same', 'other', 'unfiled'][back(3)];
    const envelopeId =
      filing === 'unfiled'
        ? undefined
        : filing === 'same'
          ? own
          : isKept
            ? null
            : 'groceries';
    const isTied = back(2) === 0;
    const id = `back${day}`;
    owed += cents - returned;
    cardAt = { ...cardAt, a: cardAt.a + cents - returned };
    kinds.add(
      `${filing}-${isTied ? 'tied' : 'untied'}-${isKept ? 'kept' : 'main'}${isPartial ? '-part' : ''}`,
    );
    ledger = [
      ...ledger,
      cardLine(id, boughtOn, cents, own),
      cardLine(
        `${id}-r`,
        Math.max(day, boughtOn),
        -returned,
        envelopeId,
        isTied ? id : null,
      ),
    ];
  };
  /** Some or all of the groceries already kept is returned before it is paid for. */
  const giveBackKept = (day: number) => {
    const cents =
      back(2) === 0 ? keptOwed : 1_000 * (1 + back(keptOwed / 1_000));
    const filing = back(2) === 0 ? 'same' : 'unfiled';
    const isTied = back(2) === 0;
    owed -= cents;
    keptOwed -= cents;
    cardAt = { ...cardAt, b: cardAt.b - cents };
    kinds.add(`${filing}-${isTied ? 'tied' : 'untied'}-firstKept`);
    ledger = [
      ...ledger,
      cardLine(
        `kept${day}`,
        day,
        -cents,
        filing === 'same' ? 'groceries' : undefined,
        isTied ? 'groceries' : null,
      ),
    ];
  };
  if (hasAnyCard && back(4) === 0) giveBack(-11 + back(10));

  /** An ordinary month: a new card charge, a purchase or a paycheck, and the card paid from the account that pays it. */
  let paidToday = false;
  const live = (day: number) => {
    if (day === 0) return;
    if (hasAnyCard && back(6) === 0) giveBack(day);
    if (keptOwed > 0 && back(12) === 0) giveBackKept(day);
    if (charge > 0 && next(6) === 0) {
      const cents = 1_000 * (1 + next(20));
      owed += cents;
      cardAt = { ...cardAt, a: cardAt.a + cents };
      ledger = [
        ...ledger,
        bankLine(`charge${day}`, day, {
          amountCents: cents,
          accountId: null,
          paidByCardId: 'v',
          lines: [{ envelopeId: null, cents, via: 'chosen' }],
        }),
      ];
    }
    if (next(3) === 0) {
      // Money on a typed account is only known once its balance is typed again.
      const accountId =
        ['a', 'b', 'c'].filter((id) => isBank[id])[next(3)] ?? 'a';
      const amounts = sent.map((move) => move.cents);
      const cents =
        amounts.length > 0 && next(2) === 0
          ? amounts[next(amounts.length)]
          : 1_000 * (1 + next(30));
      const kinds = ['filed', 'unfiled', 'filed', 'pay', 'paycheck'];
      const kind = kinds[next(kinds.length)];
      const signed = kind === 'pay' || kind === 'paycheck' ? -cents : cents;
      if (isBank[accountId]) {
        cash[accountId] -= signed;
        other = [
          ...other,
          { id: `o${day}`, on: day, accountId, cents: signed, kind },
        ];
      }
    }
    // Sometimes only the groceries are paid, and what was sent waits.
    const due = keptOwed > 0 && next(2) === 0 ? keptOwed : cardAt.b;
    paidToday = false;
    if (due > 0 && next(4) === 0) {
      owed -= due;
      keptOwed = Math.max(0, keptOwed - due);
      cardAt = { ...cardAt, b: cardAt.b - due };
      cash.b -= due;
      posted.b -= due;
      if (isBank.b) {
        ledger = [
          ...ledger,
          bankLine(`pay${day}`, day, {
            amountCents: due,
            accountId: 'b',
            pairKind: 'cardPayment',
            pairedWithId: `credit${day}`,
            category: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT',
          }),
          bankLine(`credit${day}`, day, {
            amountCents: -due,
            accountId: null,
            paidByCardId: 'v',
            pairKind: 'cardPayment',
            pairedWithId: `pay${day}`,
            category: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT',
          }),
        ];
      } else {
        recorded = [
          ...recorded,
          { cardId: 'v', cents: due, on: payOn + day * DAY },
        ];
      }
      // A person paying a card sees the balance it came from.
      paidToday = true;
    }
  };

  const step = (day: number) => {
    // Money posts, then balances are read, then the person ticks.
    sent.forEach((move) => {
      const { fromAccountId, toAccountId } = move.hop;
      if (move.outOn === day) {
        posted[fromAccountId!] -= move.cents;
        lastPost[fromAccountId!] = day;
      }
      if (move.inOn === day) {
        posted[toAccountId] += move.cents;
        lastPost[toAccountId] = day;
      }
    });
    other
      .filter((entry) => entry.on === day)
      .forEach((entry) => {
        posted[entry.accountId] -= entry.cents;
        lastPost[entry.accountId] = day;
      });
    if (day > 0) {
      ['a', 'b', 'c'].forEach((id) => {
        if (isBank[id] ? next(5) < 3 : next(4) === 0) {
          read[id] = { cents: isBank[id] ? posted[id] : cash[id], day };
          sameDayRetype.delete(id);
        }
      });
    }
  };

  const view = (day: number, isPlanning: boolean) => {
    const today = payOn + day * DAY;
    const accounts = ['a', 'b', 'c'].map(
      (id) =>
        ({
          ...account(id, isBank[id], holds(id)),
          balanceCents: read[id].cents,
          balanceOn: payOn + read[id].day * DAY,
        }) as unknown as OpenAccount,
    );
    const shown = sent.flatMap((move, at) => {
      const side = (
        suffix: 'out' | 'in',
        postOn: number,
        accountId: string,
        amountCents: number,
      ) =>
        isBank[accountId] && postOn + move.lag <= day
          ? [
              {
                id: `t${at}-${suffix}`,
                date: payOn + postOn * DAY,
                accountId,
                amountCents,
                merchant: null,
                bankName: null,
                tickedDayKey: null,
                source: 'link',
                status: 'posted',
                lines: [],
                paidByCardId: null,
                pairKind: null,
                pairedWithId: null,
                createdAt: 1,
                category: 'TRANSFER_OUT_ACCOUNT_TRANSFER',
                incomeDayId: null,
                billRef: null,
                assignedBy: null,
              } as unknown as OpenPurchase,
            ]
          : [];
      const out = side('out', move.outOn, move.hop.fromAccountId!, move.cents);
      const into = side('in', move.inOn, move.hop.toAccountId, -move.cents);
      return move.isPairable && out.length > 0 && into.length > 0
        ? [
            { ...out[0], pairKind: 'transfer', pairedWithId: into[0].id },
            { ...into[0], pairKind: 'transfer', pairedWithId: out[0].id },
          ]
        : [...out, ...into];
    }) as OpenPurchase[];
    const byId = new Map(shown.map((entry) => [entry.id, entry]));
    const pairs = shown.flatMap((into): MatchedPair[] => {
      const out = byId.get(into.pairedWithId ?? '');
      return into.amountCents < 0 && out
        ? [{ out, into, kind: 'transfer' }]
        : [];
    });
    const spending = other
      .filter((entry) => entry.on <= day && isBank[entry.accountId])
      .map((entry) =>
        bankLine(entry.id, entry.on, {
          accountId: entry.accountId,
          amountCents: entry.cents,
          ...(entry.kind === 'filed'
            ? {
                assignedBy: 'person',
                category: 'FOOD_AND_DRINK',
                lines: [
                  { envelopeId: null, cents: entry.cents, via: 'chosen' },
                ],
              }
            : entry.kind === 'unfiled'
              ? { category: 'GENERAL_MERCHANDISE' }
              : entry.kind === 'pay'
                ? { incomeDayId: 'other', category: 'INCOME_WAGES' }
                : { category: 'INCOME_WAGES' }),
        }),
      );
    const everything = [
      ...groceries,
      ...charges,
      ...ledger,
      ...spending,
      ...(shown as unknown as SharePurchase[]),
    ];
    const shares = getAccountShares({
      accounts,
      cashAccounts: accounts.map((entry) => ({
        ...entry,
        cents: entry.balanceCents,
      })) as never,
      mainAccountId: 'a',
      assignedByItem: Object.fromEntries(
        items.map((item) => [item.id, item.cents]),
      ),
      reserveByCard: hasAnyCard ? { v: owed } : {},
      items: items.map(({ id, kind }) => ({ id, kind, isReleased: false })),
      horizonGoalIds: {},
      cards: hasAnyCard ? [card] : [],
      purchases: everything,
      today,
    });
    const cardMoves = shares.cardNeeds.flatMap((need) =>
      need.transfers.map((transfer) => ({
        cardId: need.cardId,
        label: 'Card',
        fromAccountId: transfer.fromAccountId,
        toAccountId: transfer.toAccountId,
        cents: transfer.cents,
      })),
    );
    const input = {
      listed: {
        open: [],
        confirmed: [
          {
            dayKey: 'd1',
            payLineId: 'pay',
            sourceId: null,
            on: payOn,
            sourceName: null,
            payLineName: 'Pay',
            amount: { minCents: 200_000, maxCents: 200_000 },
            stanceOverride: null,
            status: 'confirmed',
            isOverdue: false,
            arrivedOn: null,
          },
        ],
      } as unknown as ListedDays,
      billPayments: bill
        ? {
            rent: [
              {
                dueOn: payOn + 12 * DAY,
                payOn: payOn + 12 * DAY,
                totalCents: bill.cents,
                paid: null,
              } as unknown as BillPayment,
            ],
          }
        : {},
      accounts,
      allCards: hasAnyCard ? [card] : [],
      reserveByCard: hasAnyCard ? { v: owed } : {},
      level: 'link',
      versions: [
        version('payLine', 'pay', { name: 'Pay', accountId: 'a' }),
        ...(bill
          ? [
              version('bill', 'rent', {
                name: 'Rent',
                paidByCardId: null,
                accountId: bill.keptIn,
              }),
            ]
          : []),
      ],
      moves: [],
      startDate: payOn - 30 * DAY,
      bankDue: { owed: {}, runway: [] as never, started: [], purchases: [] },
      today,
      cardMoves,
    } as DayMovesInput;
    const hops = getPaydayTransfers(input, {
      dayKey: 'd1',
      window: getMoveWindow(payOn, payOn + 14 * DAY),
      routes,
      mainAccountId: 'a',
      split: {
        lines: goals.map((goal) => ({
          itemId: goal.id,
          name: goal.id,
          cents: goal.cents,
        })),
        freeToSpendCents: 0,
      } as never,
      accountNameById: { a: 'a', b: 'b', c: 'c' },
      pairs,
      claimedIds: new Set(),
      shares: shares.accounts,
    }).transfers;
    const days: PaydayMoves[] = [
      { dayKey: 'd1', ...getMoveWindow(payOn, payOn + 14 * DAY), hops },
    ];
    const matched = getMovedByLine(pairs, days, new Set());
    if (isPlanning) return { hops, laid: null, plain: shares };
    const ticked = ticks
      .filter((tick) => tick.day <= day)
      .map((tick): TickedMove => {
        const matchedCents = matched.get(toTickRef('d1', tick.hop.lineId)) ?? 0;
        return {
          id: toTickRef('d1', tick.hop.lineId),
          fromAccountId: tick.hop.fromAccountId,
          toAccountId: tick.hop.toAccountId,
          cents: Math.max(0, tick.hop.cents - matchedCents),
          matchedCents: Math.min(tick.hop.cents, matchedCents),
          tickedOn: payOn + tick.day * DAY,
          dayOn: payOn,
          cardParts: tick.hop.parts
            .filter((part) => part.itemId === 'v')
            .map((part) => ({ cardId: 'v', cents: part.cents })),
        };
      });
    const input2: MovedMoneyInput = {
      accounts: accounts.map((entry) => ({
        id: entry.id,
        balanceOn: entry.balanceOn,
        isFromBank: isBank[entry.id],
      })),
      purchases: everything as unknown as OpenPurchase[],
      recordedPayments: recorded,
      holderById: Object.fromEntries(
        [...items, ...envelopes].map((item) => [item.id, item.keptIn]),
      ),
      mainAccountId: 'a',
      ticked,
      cards: hasAnyCard ? [{ id: 'v', payFromId: 'b' }] : [],
      today,
    };
    const laid = applyMovedMoney(shares, input2);
    return { hops, laid, plain: shares, moved: input2 };
  };

  const movesOf = (tick: Tick) =>
    sent.filter((move) => move.hop.lineId === tick.hop.lineId);
  const isPairShown = (move: Sent, day: number) =>
    move.isPairable &&
    isBank[move.hop.fromAccountId!] &&
    isBank[move.hop.toAccountId] &&
    Math.max(move.outOn, move.inOn) + move.lag <= day;
  const postedOn = (move: Sent, id: string) =>
    move.hop.fromAccountId === id ? move.outOn : move.inOn;
  const isShown = (move: Sent, id: string, day: number) =>
    isBank[id] && postedOn(move, id) + move.lag <= day;
  const touches = (tick: Tick, id: string) =>
    tick.hop.fromAccountId === id || tick.hop.toAccountId === id;
  const isCurrent = (id: string, tick: Tick) =>
    isBank[id] && read[id].day >= tick.day + WINDOW;
  const hasCard = (tick: Tick) =>
    charge > 0 && tick.hop.parts.some((part) => part.itemId === 'v');

  /** Why an account's figure can't be told from the evidence, or null when it must be exact. */
  const whyApart = (day: number, id: string): keyof Totals | null => {
    const made = ticks.filter((tick) => tick.day <= day);
    // Money sent and not ticked yet, which can also pass for a ticked transfer of the same amount.
    const unticked = ticks.filter((t) => t.sentOn <= day && t.day > day);
    const isUnticked = unticked.some(
      (t) =>
        touches(t, id) ||
        made.some(
          (other) => touches(other, id) && other.hop.cents === t.hop.cents,
        ),
    );
    if (isUnticked) {
      return 'notTicked';
    }
    if (sameDayRetype.has(id)) return 'retypedSameDay';
    const isUntellable = made.some(
      (tick) =>
        (touches(tick, id) || (hasCard(tick) && !tick.isMade && id === 'b')) &&
        day <= tick.day + WINDOW &&
        (!tick.isMade ||
          (isBank[id] &&
            movesOf(tick).some((move) => postedOn(move, id) <= read[id].day) &&
            !movesOf(tick).every(
              (move) => isPairShown(move, day) || isShown(move, id, day),
            ))),
    );
    if (isUntellable) return 'window';
    const isTypedBeforeTick =
      !isBank[id] &&
      made.some((tick) => {
        // The app learns the day money was sent only from a side showing all of it.
        const dates = [tick.hop.fromAccountId!, tick.hop.toAccountId].flatMap(
          (side) =>
            movesOf(tick).every(
              (move) => isShown(move, side, day) && !isPairShown(move, day),
            )
              ? movesOf(tick).map((move) => postedOn(move, side))
              : [],
        );
        return (
          tick.isMade &&
          touches(tick, id) &&
          read[id].day > tick.sentOn &&
          read[id].day <= Math.min(tick.day, ...dates)
        );
      });
    if (isTypedBeforeTick) return 'typedBeforeTick';
    const unmade = made.filter((tick) => !tick.isMade);
    const isUnlinked = (tick: Tick) =>
      !isBank[tick.hop.fromAccountId!] && !isBank[tick.hop.toAccountId];
    const isUnmadeUnlinked = unmade.some(
      (tick) =>
        isUnlinked(tick) &&
        ((touches(tick, id) && read[id].day <= tick.day) ||
          (hasCard(tick) && (id === 'b' || touches(tick, id)))),
    );
    if (isUnmadeUnlinked) return 'unmadeUnlinked';
    const isUnread = unmade.some(
      (tick) =>
        (touches(tick, id) || (hasCard(tick) && id === 'b')) &&
        !isUnlinked(tick) &&
        !isCurrent(tick.hop.fromAccountId!, tick) &&
        !isCurrent(tick.hop.toAccountId, tick),
    );
    // The bank can't say which of two equal transfers out of one account a send was, with neither receiver linked.
    const isTwin = made.some(
      (tick) =>
        !tick.isMade &&
        ticks.some(
          (t) =>
            t !== tick &&
            t.isMade &&
            t.hop.cents === tick.hop.cents &&
            t.hop.fromAccountId === tick.hop.fromAccountId &&
            !isBank[t.hop.toAccountId] &&
            !isBank[tick.hop.toAccountId] &&
            (touches(t, id) || touches(tick, id)),
        ),
    );
    if (isTwin) return 'twinTyped';
    // Two equal transfers out of one account, one unsent or sent in parts: one send can answer for either.
    const isSwappable = made.some(
      (tick) =>
        touches(tick, id) &&
        ticks.some(
          (t) =>
            t !== tick &&
            t.hop.cents === tick.hop.cents &&
            t.hop.fromAccountId === tick.hop.fromAccountId &&
            ([t, tick].some((x) => !x.isMade || movesOf(x).length > 1) ||
              (!isBank[t.hop.toAccountId] && !isBank[tick.hop.toAccountId]) ||
              // The send seen can be the other's until the linked receiver shows its own.
              [
                [t, tick],
                [tick, t],
              ].some(
                ([linked, typed]) =>
                  isBank[linked.hop.toAccountId] &&
                  !isBank[typed.hop.toAccountId] &&
                  !movesOf(linked).every((move) =>
                    isShown(move, move.hop.toAccountId, day),
                  ),
              )),
        ),
    );
    if (isSwappable) return 'twinSwapped';
    // A purchase Runway has not filed, of the very amount, can pass for a transfer never sent.
    const isLookalike = made.some(
      (tick) =>
        touches(tick, id) &&
        other.some(
          (entry) =>
            entry.kind === 'unfiled' &&
            [tick.hop, ...movesOf(tick)].some(
              (move) => Math.abs(entry.cents) === move.cents,
            ) &&
            // It passes first only when it is dated no later than the send itself.
            (!tick.isMade ||
              movesOf(tick).every(
                (move) => entry.on <= postedOn(move, entry.accountId),
              )),
        ),
    );
    if (isLookalike) return 'unfiledSameAmount';
    const isStale =
      isBank[id] &&
      lastPost[id] > read[id].day &&
      made.some(
        (tick) =>
          day > tick.day + WINDOW &&
          movesOf(tick).some(
            (move) =>
              touches(tick, id) &&
              postedOn(move, id) > read[id].day &&
              postedOn(move, id) <= day &&
              !isShown(move, id, day),
          ),
      );
    if (isUnread || isStale) return 'notCurrent';
    // Card money sent in parts the bank never pairs is followed past the window only if the parts add up on a side.
    const isUnmatched = made.some(
      (tick) =>
        hasCard(tick) &&
        tick.isMade &&
        day > tick.day + WINDOW &&
        isBank[tick.hop.fromAccountId!] &&
        isBank[tick.hop.toAccountId] &&
        !movesOf(tick).every(
          (move) =>
            isPairShown(move, day) ||
            isShown(move, move.hop.fromAccountId!, day) ||
            isShown(move, move.hop.toAccountId, day),
        ),
    );
    return isUnmatched ? 'unmatchedParts' : null;
  };

  const sumCharges = (share: AccountShares['accounts'][number]) =>
    share.cardMoney
      .flatMap((money) => money.parts)
      .filter((part) => part.kind !== 'moved')
      .reduce((sum, part) => sum + part.cents, 0);

  const isOff = (shares: AccountShares) =>
    shares.accounts.some(
      (entry) =>
        sumCharges(entry) !==
        (entry.accountId === 'a'
          ? owed - keptOwed
          : entry.accountId === 'b'
            ? keptOwed
            : 0),
    );

  const compare = (
    day: number,
    laid: AccountShares,
    plain: AccountShares,
    hops: readonly PayTransfer[],
  ) => {
    assert.equal(laid.freeCents, plain.freeCents, `total: ${seed}`);
    const detail = () => ({
      day,
      charge,
      isChain,
      isBank,
      read,
      cash,
      cardAt,
      ticks: ticks.map((t) => [
        t.hop.lineId,
        t.sentOn,
        t.day,
        t.isMade,
        t.hop.cents,
        JSON.stringify(t.hop.parts.map((p) => [p.itemId, p.cents])),
      ]),
      sent: sent.map((m) => [
        m.hop.lineId,
        m.cents,
        m.outOn,
        m.inOn,
        m.lag,
        m.isPairable,
      ]),
    });
    const isDebug = process.env.DEBUG_SEED === `${seed}${isChain ? 'c' : ''}`;
    // The shares themselves hand a matched transfer's spare money to the card, whatever it was sent for.
    const isSpare =
      plain.accounts.some((entry) =>
        entry.cardMoney.some((money) =>
          money.parts.some((part) => part.kind === 'moved'),
        ),
      ) &&
      plain.accounts.some(
        (entry) =>
          entry.cardMoney.reduce((sum, money) => sum + money.cents, 0) <
          cardAt[entry.accountId],
      );
    // Where the shares put each account's charges before any money moved; a return can throw that off by itself.
    const isSharesOff = isPlanOff || isOff(plain);
    const reasons = ['a', 'b', 'c'].map((id) =>
      isSharesOff
        ? 'sharesOff'
        : (whyApart(day, id) ?? (isSpare ? 'spareMatched' : null)),
    );
    const made = ticks.filter((tick) => tick.day <= day);
    const tags = [
      made.some((t) => !hops.some((h) => h.lineId === t.hop.lineId))
        ? 'gone'
        : '',
      ledger.some((l) => l.id.startsWith('pay')) || recorded.length > 0
        ? 'paid'
        : '',
      made.some((t) => !t.isMade) ? 'unmade' : '',
      made.some((t) => hasCard(t)) ? 'card' : '',
      made.some((t) => movesOf(t).length > 1) ? 'parts' : '',
      made.some((t) => t.sentOn < t.day) ? 'early' : '',
      made.some((t) => day <= t.day + WINDOW) ? 'recent' : '',
      other.some((o) => o.kind === 'unfiled') ? 'unfiled' : '',
    ].filter(Boolean);
    ['a', 'b', 'c'].forEach((id, index) => {
      const got = laid.accounts.find((entry) => entry.accountId === id)!;
      const placed =
        items
          .filter((item) => item.keptIn === id)
          .reduce((sum, item) => sum + item.cents, 0) + cardAt[id];
      // A balance read before a purchase still holds its money.
      const unread = isBank[id]
        ? other
            .filter(
              (entry) =>
                entry.accountId === id &&
                entry.on > read[id].day &&
                entry.on <= day,
            )
            .reduce((sum, entry) => sum + entry.cents, 0)
        : 0;
      const expected = cash[id] + unread - placed;
      const differs = got.freeCents !== expected;
      const reason = reasons[index];
      if (reason !== null) {
        (totals[reason] as number) += 1;
        totals.windowDiffered += reason === 'window' && differs ? 1 : 0;
        totals.twinDiffered += reason === 'twinSwapped' && differs ? 1 : 0;
        totals.spareDiffered += reason === 'spareMatched' && differs ? 1 : 0;
        return;
      }
      totals.checks += 1;
      if (!differs) return;
      if (process.env.FAILS) {
        const was = plain.accounts.find((entry) => entry.accountId === id)!;
        console.log(
          `${Math.abs(got.freeCents! - expected) > Math.abs(was.freeCents! - expected) ? 'WORSE ' : ''}FAIL ${[...kinds].join(',')} ${seed}${isChain ? 'c' : ''} ${day} ${id} ${tags.join('+')} d=${got.freeCents! - expected}`,
        );
      }
      // A return nothing places can only be checked for never asking too little, below.
      if (kinds.size > 0) {
        totals.returnWrong += 1;
        const main = plain.accounts.find((entry) => entry.accountId === id)!;
        totals.returnWorse +=
          Math.abs(got.freeCents! - expected) >
          Math.abs(main.freeCents! - expected)
            ? 1
            : 0;
        return;
      }
      totals.wrong += 1;
      totals.wrongSeeds.add(seed);
      totals.falseWarnings += got.freeCents! < 0 && expected >= 0 ? 1 : 0;
      totals.hidden += got.freeCents! >= 0 && expected < 0 ? 1 : 0;
      if (isDebug) {
        console.log({
          id,
          got: got.freeCents,
          expected,
          moved: got.moved,
          card: got.cardMoney,
          all: JSON.stringify(
            laid.accounts.map((x) => [
              x.accountId,
              x.cardMoney.map((m) => [m.cents, m.parts]),
            ]),
          ),
          ledger: JSON.stringify([
            ledger.map((l) => [l.id, l.amountCents, (l.date - payOn) / DAY]),
            other.map((o) => [o.kind, o.accountId, o.cents, o.on]),
            owed,
          ]),
          ...detail(),
        });
      }
    });
    // Once everything asked is ticked, a card asks only for money that has not been sent to the account that pays it.
    const everyTicked =
      charge > 0 && ticks.length > 0 && ticks.every((tick) => tick.day <= day);
    if (!everyTicked || reasons.some((reason) => reason !== null)) return;
    totals.askChecks += 1;
    const sumAsked = (of: AccountShares) =>
      of.cardNeeds
        .flatMap((need) => need.transfers)
        .reduce((sum, transfer) => sum + transfer.cents, 0);
    const asked = sumAsked(laid);
    const unsent = cardAt.a + cardAt.c;
    // A later payday is still planned from the shares that can't see ticks.
    totals.laterPayday += sumAsked(plain) > unsent ? 1 : 0;
    if (asked === unsent) return;
    if (process.env.FAILS) {
      console.log(
        `${Math.abs(asked - unsent) > Math.abs(sumAsked(plain) - unsent) ? 'WORSE ' : ''}ASK ${[...kinds].join(',')} ${seed}${isChain ? 'c' : ''} ${day} d=${asked - unsent}`,
      );
    }
    if (kinds.size > 0 && asked > unsent) {
      totals.returnAsked += 1;
      return;
    }
    totals.wrongSeeds.add(seed);
    totals.askedAgain += asked > unsent ? 1 : 0;
    totals.notAsked += asked < unsent ? 1 : 0;
    if (isDebug) console.log({ asked, unsent, ...detail() });
  };

  const routeCents = (of: AccountShares, fromId: string, toId: string) =>
    of.cardNeeds
      .flatMap((need) => need.transfers)
      .filter(
        (transfer) =>
          transfer.fromAccountId === fromId && transfer.toAccountId === toId,
      )
      .reduce((sum, transfer) => sum + transfer.cents, 0);

  /** A move recorded by hand today comes off the card's ask by what was recorded, and off the payday's line once. */
  const recordOne = (
    day: number,
    laid: AccountShares,
    plain: AccountShares,
    hops: readonly PayTransfer[],
    input: MovedMoneyInput,
  ) => {
    const [asked] = laid.cardNeeds.flatMap((need) => need.transfers);
    if (asked === undefined) return;
    const today = payOn + day * DAY;
    const record = {
      id: 'r',
      cardId: 'v',
      dueOn: payOn + 20 * DAY,
      fromAccountId: asked.fromAccountId,
      toAccountId: asked.toAccountId,
      cents: day % 2 === 0 ? asked.cents : Math.ceil(asked.cents / 2),
      movedOn: today,
      createdAt: today,
    };
    const recorded = applyMovedMoney(plain, {
      ...input,
      ticked: [...input.ticked, toRecordedMove(record, today)],
    });
    assert.equal(recorded.freeCents, laid.freeCents, `record total: ${seed}`);
    totals.records += 1;
    const left = routeCents(recorded, record.fromAccountId, record.toAccountId);
    // A payment or a bank transfer made that day may already be that money, so the ask differs by design.
    const isMet =
      input.recordedPayments.some((entry) => entry.on >= today) ||
      input.purchases.some(
        (entry) =>
          (entry.pairKind === 'transfer' || entry.pairKind === 'cardPayment') &&
          entry.date >= today,
      );
    totals.recordMet += isMet ? 1 : 0;
    totals.recordOff += !isMet && left !== asked.cents - record.cents ? 1 : 0;
    const byLine = getRecordedByLine([record], [{ dayKey: 'd1', hops }]);
    hops.forEach((hop) => {
      const cards = byLine.get(toTickRef('d1', hop.lineId));
      const taken = cards?.get('v') ?? 0;
      const open = getOpenTransfer(hop, taken, cards);
      assert.equal(open?.cents ?? 0, hop.cents - taken, `record hop: ${seed}`);
      assert.ok(taken <= record.cents, `record once: ${seed}`);
    });
  };

  /** The account sheet's rows lead with all they hold, so they add to the balance with what is moved and not in it yet. */
  const markOne = (laid: AccountShares) => {
    const sum = (list: readonly { cents: number }[]) =>
      list.reduce((total, entry) => total + entry.cents, 0);
    laid.accounts.forEach((share) => {
      if (share.freeCents === null || share.balanceCents === null) return;
      const rows =
        sum(share.held) +
        sum(share.counted) +
        sum(share.cardMoney) +
        sum(share.startedOut) +
        share.pendingCents +
        share.freeCents;
      assert.equal(
        rows - sum(share.moved),
        share.balanceCents,
        `rows add up: ${seed}`,
      );
      totals.accountRows += 1;
      totals.movedRows += share.moved.length > 0 ? 1 : 0;
    });
    if (laid.freeCents === null) return;
    // One balance showing a transfer the other doesn't leaves it in neither sum: the rows count it, Home does not yet.
    const inFlight = sum(laid.accounts.flatMap((share) => share.moved));
    assert.equal(
      sum(laid.accounts.map((share) => ({ cents: share.freeCents ?? 0 }))) -
        laid.unplaced.cents -
        inFlight,
      laid.freeCents,
      `free rows against Home: ${seed}`,
    );
    totals.homeReads += 1;
    totals.homeOff += inFlight === 0 ? 0 : 1;
  };

  const planning = view(0, true);
  // A plan worked from a misplaced return asks for the wrong amounts before anything is ticked.
  const isPlanOff = isOff(planning.plain!);
  const planned = planning.hops.filter(
    (hop) => hop.fromAccountId !== null && hop.cents > 0,
  );
  ticks = planned.reduce<Tick[]>((list, hop) => {
    const before = list.find(
      (tick) => tick.hop.toAccountId === hop.fromAccountId,
    );
    const day = Math.max(before?.day ?? 1, 1 + next(6));
    // Money is sent onward only once it has reached the middle.
    const isMade = next(8) > 0 && (before?.isMade ?? true);
    if (!isMade) return [...list, { hop, day, isMade, sentOn: LAST_DAY + 1 }];
    // Asked moves are made in their own order: onward only once the money reached the middle.
    const arrived = Math.max(
      1,
      ...(before ? movesOf(before).map((m) => m.inOn) : []),
    );
    const earliest = Math.max(arrived, day - WINDOW);
    const outOn = Math.min(
      day + WINDOW,
      earliest + next(Math.max(1, day + 2 - earliest)),
    );
    const count = hop.cents > 100 && next(3) === 0 ? 2 + next(2) : 1;
    const piece = Math.round(hop.cents / count) - next(7);
    const amounts = Array.from({ length: count }, (_, at) =>
      at === count - 1 ? hop.cents - piece * (count - 1) : piece,
    );
    const isPairable = next(5) > 0;
    sent = [
      ...sent,
      ...amounts.map((cents, at): Sent => {
        const out = Math.min(day + WINDOW, outOn + (at === 0 ? 0 : next(2)));
        return {
          hop,
          cents,
          outOn: out,
          inOn: out + next(day + WINDOW - out + 1),
          lag: next(8) === 0 ? 1 : 0,
          isPairable,
        };
      }),
    ];
    return [...list, { hop, day, isMade, sentOn: Math.min(day, outOn) }];
  }, []);

  Array.from({ length: LAST_DAY + 1 }, (_, day) => day).forEach((day) => {
    live(day);
    step(day);
    if (paidToday) {
      read.b = { cents: isBank.b ? posted.b : cash.b, day };
      sameDayRetype.delete('b');
      paidToday = false;
    }
    ticks
      .filter((tick) => tick.isMade && tick.sentOn === day)
      .forEach(({ hop }) => {
        const from = hop.fromAccountId!;
        const carried = Math.min(
          hop.cents,
          cardAt[from],
          hop.parts
            .filter((entry) => entry.itemId === 'v')
            .reduce((sum, entry) => sum + entry.cents, 0),
        );
        cash[from] -= hop.cents;
        cash[hop.toAccountId] += hop.cents;
        cardAt = {
          ...cardAt,
          [from]: cardAt[from] - carried,
          [hop.toAccountId]: cardAt[hop.toAccountId] + carried,
        };
      });
    ticks
      .filter((tick) => tick.day === day)
      .forEach((tick) => {
        [tick.hop.fromAccountId!, tick.hop.toAccountId]
          .filter(
            (id) =>
              !isBank[id] &&
              read[id].day === day &&
              tick.sentOn === day &&
              next(4) === 0,
          )
          .forEach((id) => {
            sameDayRetype.add(id);
            read[id] = { cents: cash[id], day };
          });
      });
    const { laid, plain, hops, moved } = view(day, false);
    compare(day, laid!, plain!, hops);
    recordOne(day, laid!, plain!, hops, moved!);
    markOne(laid!);
  });
}

// The same money through the selectors the screens read, over a tick and a record made in either order.
const realToday = todayAsUtcDate();

type Step =
  | { kind: 'tick' }
  | { kind: 'record'; cardId: string; cents: number }
  | { kind: 'payment'; cardId: string; cents: number }
  | { kind: 'charge'; cardId: string };

function playScreens(
  days: number,
  isLinked: boolean,
  cardIds: string[],
  steps: Step[],
) {
  const madeAt = Date.now() - days * DAY;
  const paidOn = realToday - days * DAY;
  const dayKey = `pay_${new Date(paidOn).toISOString().slice(0, 10).replaceAll('-', '')}`;
  const version = (id: string, itemId: string, kind: string, payload: object) =>
    ({
      id,
      itemId,
      kind,
      createdAt: 1,
      effectiveFrom: realToday - 60 * DAY,
      effectiveUntil: null,
      changeId: 'c',
      payload,
    }) as unknown as OpenVersion;
  const item = (id: string, kind: string, parentId: string | null = null) => ({
    id,
    kind,
    parentId,
    createdAt: 1,
    endedAt: null,
    archivedAt: null,
  });
  const ofAccount = (id: string, cents: number) => ({
    ...account(id, isLinked, []),
    name: id,
    institution: 'Bank',
    kind: 'checking',
    isPullAccount: id === 'b',
    countedTowardTotal: true,
    linkId: isLinked ? 'l' : null,
    balanceCents: cents,
    // A bank that has not shown the move yet, or past the wait one read since.
    balanceOn: !isLinked || days <= WINDOW ? paidOn - DAY : realToday,
    archivedAt: null,
  });
  const balance = (id: string, cents: number) => ({
    id,
    asOf: days > WINDOW ? Date.now() : madeAt - DAY,
    cents,
    availableCents: cents,
    limitCents: null,
    hasInstantBalance: null,
  });
  const charge = (cardId: string, id: string, date: number) => ({
    id,
    amountCents: 20_000,
    date,
    createdAt: 1,
    accountId: cardId,
    cardId,
    source: 'bank',
    status: 'posted',
    needsHome: false,
    lines: [{ envelopeId: null, amountCents: 20_000 }],
    tipCents: 0,
    note: null,
    merchant: 'Shop',
    bankName: null,
    pairedWithId: null,
    pairKind: null,
    emailWaiting: null,
    emailEventId: null,
    expenseId: null,
  });
  const initial = runwayReducer(undefined, { type: '@@check' });
  const build = (
    charges: ReturnType<typeof charge>[],
    records: CardMoveRecord[],
    notes: Record<string, MoveNote>,
    payments: { cardId: string; cents: number }[],
  ) => {
    const owed = (cardId: string) =>
      charges
        .filter((entry) => entry.cardId === cardId)
        .reduce((sum, entry) => sum + entry.amountCents, 0) -
      payments
        .filter((entry) => entry.cardId === cardId)
        .reduce((sum, entry) => sum + entry.cents, 0);
    return {
      runway: {
        ...initial,
        moves: payments.map((entry, at) => ({
          id: `paid${at}`,
          kind: 'cardPayment',
          refId: entry.cardId,
          reversesMoveId: null,
          date: paidOn,
          createdAt: paidOn,
          payload: { amountCents: entry.cents, covers: null },
        })),
        items: [
          item('src', 'source'),
          item('pay', 'payLine', 'src'),
          item('rent', 'bill'),
        ],
        versions: [
          version('vs', 'src', 'source', { name: 'Acme', pairings: [] }),
          version('vp', 'pay', 'payLine', {
            name: 'Paycheck',
            accountId: 'a',
            schedule: { kind: 'biweekly', anchor: paidOn, everyDays: 14 },
            amount: { lowCents: 300_000, highCents: 300_000 },
            ending: { onDate: null, afterCount: null },
            stanceOverride: null,
            pairings: [],
          }),
          version('vr', 'rent', 'bill', {
            name: 'Rent',
            emoji: null,
            priority: 'must',
            orderIndex: 1,
            accountId: 'b',
            amount: { lowCents: 30_000, highCents: 30_000 },
            timing: {
              kind: 'date',
              schedule: {
                kind: 'monthly',
                anchor: realToday + 2 * DAY,
                monthDays: [new Date(realToday + 2 * DAY).getUTCDate()],
              },
            },
            ending: { onDate: null, afterCount: null },
            fundedBy: { kind: 'lastBefore' },
            groupId: null,
            stanceOverride: null,
          }),
        ],
        plan: {
          startDate: realToday - 30 * DAY,
          mainAccountId: 'a',
          trackingPeriods: [
            {
              from: realToday - 30 * DAY,
              to: null,
              linkedFrom: realToday - 30 * DAY,
            },
          ],
          cardMoves: { records, done: [] },
        },
        accounts: [ofAccount('a', 500_000), ofAccount('b', 0)],
        accountBalances: [
          ...(isLinked ? [balance('a', 500_000), balance('b', 0)] : []),
          ...cardIds.map((id) => balance(id, owed(id))),
        ],
        links: [{ id: 'l', status: 'active', cardDetails: null }],
        cards: cardIds.map((id, at) => ({
          id,
          issuer: `Card${at}`,
          name: null,
          dueDay: new Date(realToday + 2 * DAY).getUTCDate(),
          payFromAccountId: 'b',
          linkId: 'l',
          archivedAt: null,
          createdAt: at + 1,
          updatedAt: 1,
        })),
        cardStatements: cardIds.map((id) => ({
          id,
          asOf: Date.now(),
          minimumCents: 3_500,
          statementCents: owed(id),
          statementOn: realToday - 9 * DAY,
          dueOn: realToday + 2 * DAY,
          lastPaymentCents: null,
          lastPaymentOn: null,
        })),
        days: [
          {
            id: dayKey,
            payLineId: 'pay',
            sourceId: 'src',
            expectedOn: paidOn,
            arrivedOn: paidOn,
            confirmedAt: paidOn,
            status: 'confirmed',
            doneLineIds: Object.keys(notes),
            handDoneLineIds: Object.keys(notes),
            handUndoneLineIds: [],
            moveNotes: notes,
            override: {},
          },
        ],
        recordsFor: dayKey,
        shown: { from: realToday - 30 * DAY, closing: null },
        daysFrom: realToday - 30 * DAY,
        isCardsLoaded: true,
        purchases: charges,
      },
    } as unknown as RootState;
  };
  const start = {
    charges: cardIds.map((id) => charge(id, `old-${id}`, paidOn - DAY)),
    records: [] as CardMoveRecord[],
    notes: {} as Record<string, MoveNote>,
    payments: [] as { cardId: string; cents: number }[],
  };
  const end = steps.reduce((held, step, at) => {
    if (step.kind === 'charge') {
      return {
        ...held,
        charges: [
          ...held.charges,
          charge(step.cardId, `new-${step.cardId}`, paidOn),
        ],
      };
    }
    if (step.kind === 'payment') {
      return {
        ...held,
        payments: [
          ...held.payments,
          { cardId: step.cardId, cents: step.cents },
        ],
      };
    }
    const state = build(held.charges, held.records, held.notes, held.payments);
    if (step.kind === 'record') {
      const dueOn = selectCardDueOnByCard(state)[step.cardId];
      assert.ok(dueOn, 'the card is due');
      return {
        ...held,
        records: [
          ...held.records,
          {
            id: `r${at}`,
            cardId: step.cardId,
            dueOn,
            fromAccountId: 'a',
            toAccountId: 'b',
            cents: step.cents,
            movedOn: paidOn,
            createdAt: madeAt + at,
          },
        ],
      };
    }
    const hop = selectPayTransfers(state, realToday, dayKey).transfers[0];
    assert.ok(hop, 'the payday asks for a transfer');
    return {
      ...held,
      notes: {
        [hop.lineId]: {
          code: hop.code,
          fromAccountId: hop.fromAccountId,
          toAccountId: hop.toAccountId,
          fromName: 'a',
          toName: 'b',
          cents: hop.cents,
          parts: hop.parts.map((part) => ({
            name: part.name,
            cents: part.cents,
            finalName: 'b',
          })),
          tickedAt: madeAt + at,
        },
      },
    };
  }, start);
  const state = build(end.charges, end.records, end.notes, end.payments);
  const accounts = selectAccountSharesWaiting(state, realToday).accounts;
  const into = accounts.find((entry) => entry.accountId === 'b');
  assert.ok(into);
  const rows = selectCardMoveRows(state);
  const total = (list: readonly { cents: number }[]) =>
    list.reduce((sum, entry) => sum + entry.cents, 0);
  return {
    home: total(selectHomeMoves(state, realToday)?.moves ?? []),
    cards: cardIds.map((id) => total(rows.filter((row) => row.cardId === id))),
    coming: total(into.moved),
    asked: total(into.waitingIn),
  };
}

const TICK: Step = { kind: 'tick' };
const record = (cents: number, cardId = 'v'): Step => ({
  kind: 'record',
  cardId,
  cents,
});
const newCharge = (cardId = 'v'): Step => ({ kind: 'charge', cardId });
const pay = (cents: number, cardId = 'v'): Step => ({
  kind: 'payment',
  cardId,
  cents,
});
const DOLLARS = 100;

const SCREEN_CASES: {
  name: string;
  cardIds: string[];
  steps: Step[];
  /** Home, each card's rows, B's money coming and B's money asked, in dollars; then the same once nothing was confirmed in time. */
  live: [number, number[], number, number];
  expired: [number, number[], number, number];
}[] = [
  {
    name: 'nothing made',
    cardIds: ['v'],
    steps: [],
    live: [500, [200], 0, 200],
    expired: [500, [200], 0, 200],
  },
  {
    name: 'tick alone',
    cardIds: ['v'],
    steps: [TICK],
    live: [0, [0], 500, 0],
    expired: [0, [200], 0, 200],
  },
  {
    name: 'tick, new charge, record',
    cardIds: ['v'],
    steps: [TICK, newCharge(), record(200 * DOLLARS)],
    live: [0, [0], 700, 0],
    expired: [0, [400], 0, 400],
  },
  {
    name: 'record, tick',
    cardIds: ['v'],
    steps: [record(200 * DOLLARS), TICK],
    live: [0, [0], 500, 0],
    expired: [0, [200], 0, 200],
  },
  {
    name: 'record, no tick',
    cardIds: ['v'],
    steps: [record(200 * DOLLARS)],
    live: [300, [0], 200, 0],
    expired: [500, [200], 0, 200],
  },
  {
    name: 'two records around a tick',
    cardIds: ['v'],
    steps: [record(100 * DOLLARS), TICK, newCharge(), record(100 * DOLLARS)],
    live: [0, [100], 600, 100],
    expired: [0, [400], 0, 400],
  },
  {
    name: 'tick, payment, new charge, record',
    cardIds: ['v'],
    steps: [TICK, pay(200 * DOLLARS), newCharge(), record(200 * DOLLARS)],
    live: [0, [0], 700, 0],
    expired: [0, [200], 0, 200],
  },
  {
    name: 'two cards on a transfer',
    cardIds: ['v', 'w'],
    steps: [
      TICK,
      newCharge('v'),
      newCharge('w'),
      record(200 * DOLLARS, 'v'),
      record(200 * DOLLARS, 'w'),
    ],
    live: [0, [0, 0], 1100, 0],
    expired: [0, [400, 400], 0, 800],
  },
];

const screenFails = SCREEN_CASES.flatMap((entry) =>
  Array.from({ length: 7 }, (_, days) => days).flatMap((days) =>
    [true, false].flatMap((isLinked) => {
      const got = playScreens(days, isLinked, entry.cardIds, entry.steps);
      // Only a bank's balance can show that money never arrived.
      const [home, cards, coming, asked] =
        isLinked && days > WINDOW ? entry.expired : entry.live;
      const want = {
        home: home * DOLLARS,
        cards: cards.map((cents) => cents * DOLLARS),
        coming: coming * DOLLARS,
        asked: asked * DOLLARS,
      };
      return JSON.stringify(got) === JSON.stringify(want)
        ? []
        : [
            `${entry.name}, ${days} days, ${isLinked ? 'linked' : 'typed'}: ${JSON.stringify(got)} not ${JSON.stringify(want)}`,
          ];
    }),
  ),
);

const RETURN_WORSE = 28;
const SEEDS = Number(process.env.SEEDS ?? 4000);
const totals = noTotals();
Array.from({ length: SEEDS }, (_, at) => at + 1).forEach((seed) => {
  run(seed, false, totals);
  run(seed, true, totals);
});
console.log(
  `${totals.wrong} of ${totals.checks} account checks wrong (${totals.falseWarnings} false warnings, ${totals.hidden} hidden); card asks, ${totals.askChecks} checked: ${totals.askedAgain} asked again, ${totals.notAsked} not asked; ${totals.wrongSeeds.size} of ${SEEDS} seeds`,
);
console.log(
  `apart: ${totals.window} in the 3-day window (${totals.windowDiffered} differed), ${totals.notTicked} sent and not ticked yet, ${totals.retypedSameDay} retyped the same day, ${totals.typedBeforeTick} typed between an unseen send and its tick, ${totals.unmadeUnlinked} never sent with neither side linked, ${totals.notCurrent} balances not current, ${totals.unmatchedParts} card money sent in unmatched parts, ${totals.spareMatched} a matched transfer's spare taken for the card by the shares (${totals.spareDiffered} differed), ${totals.twinTyped} one of two equal transfers unsent with both receivers typed, ${totals.twinSwapped} otherwise near two equal transfers, one unsent, in parts or both typed (${totals.twinDiffered} differed), ${totals.unfiledSameAmount} an unfiled purchase of a never-sent amount, ${totals.sharesOff} a return the shares already place in the wrong account; in ${totals.laterPayday} of the card ask checks a later payday's plan would still list sent money`,
);
console.log(
  `recorded moves: ${totals.recordOff} of ${totals.records} left another amount to move; ${totals.recordMet} had a payment or transfer that day`,
);
console.log(
  `plans with a return: ${totals.returnWrong} account checks off and ${totals.returnAsked} cards asking again; ${totals.returnWorse} farther from the truth than with nothing moved; never too little`,
);
console.log(
  `account sheets: ${totals.accountRows} read, ${totals.movedRows} with moved money, rows and the group adding to the balance; Free rows differ from Home by a one-sided transfer in ${totals.homeOff} of ${totals.homeReads}`,
);
// A return tied to no charge leaves which one it paid back unknown until it is filed.
assert.ok(
  SEEDS !== 4000 || totals.returnWorse <= RETURN_WORSE,
  `${totals.returnWorse} return reads farther from the truth than with nothing moved`,
);
assert.equal(totals.recordOff, 0, 'recorded moves');
assert.equal(
  totals.wrongSeeds.size,
  0,
  `seeds ${[...totals.wrongSeeds].slice(0, 10)}`,
);

// A record made after the newest payday's tick lands on an older line still unticked, never on the ticked one.
const paydayOf = (dayKey: string, tickedAt?: number) => ({
  dayKey,
  tickedAt: (tickedAt === undefined ? {} : { line: tickedAt }) as Record<
    string,
    number
  >,
  hops: [
    {
      lineId: 'line',
      fromAccountId: 'a',
      toAccountId: 'b',
      parts: [{ itemId: 'v', cents: 20_000 }],
    },
  ] as unknown as PayTransfer[],
});
const landedOn = (createdAt: number) => [
  ...getRecordedByLine(
    [
      {
        id: 'r',
        cardId: 'v',
        dueOn: payOn,
        fromAccountId: 'a',
        toAccountId: 'b',
        cents: 20_000,
        movedOn: payOn,
        createdAt,
      },
    ],
    [paydayOf('pay_2', 5), paydayOf('pay_1')],
  ).keys(),
];
assert.deepEqual(landedOn(6), [toTickRef('pay_1', 'line')]);
assert.deepEqual(landedOn(5), [toTickRef('pay_2', 'line')]);

// The checklist's row names the same money as covered as Home's does.
const shared = {
  lineId: 'line',
  fromAccountId: 'a',
  toAccountId: 'b',
  cents: 50_000,
  parts: [
    { itemId: 'rent', name: 'Rent', cents: 30_000, finalAccountId: 'b' },
    { itemId: 'v', name: 'Visa', cents: 20_000, finalAccountId: 'b' },
  ],
} as unknown as PayTransfer;
const forCard = new Map([['v', 20_000]]);
assert.deepEqual(
  toLeftTransfer(shared, 20_000, forCard).covered.map(({ name }) => name),
  ['Visa'],
);
assert.deepEqual(
  getOpenTransfer(shared, 20_000, forCard)?.parts.map(({ itemId }) => itemId),
  ['rent'],
);

console.log(
  `screens: ${screenFails.length} of ${SCREEN_CASES.length * 14} tick and record orders disagree`,
);
assert.deepEqual(screenFails, [], screenFails.slice(0, 12).join('\n'));

console.log('runwayMovedMoney: all checks passed');
