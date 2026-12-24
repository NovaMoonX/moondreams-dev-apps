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
  type TickedMove,
} from '../../src/apps/runway/engine/movedMoney.ts';
import type { DayMovesInput } from '../../src/apps/runway/engine/moveTick.ts';
import { getMoveWindow } from '../../src/apps/runway/engine/moves.ts';
import {
  toTickRef,
  type PayTransfer,
} from '../../src/apps/runway/engine/payTransfers.ts';
import type {
  OpenAccount,
  OpenCard,
  OpenPurchase,
  OpenVersion,
} from '../../src/apps/runway/types.ts';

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
  const goals = Array.from({ length: 1 + next(3) }, (_, at) => ({
    id: `goal${at}`,
    keptIn: next(3) === 0 ? 'c' : 'b',
    cents: 5_000 * (1 + next(12)),
  }));
  const bill =
    next(2) === 0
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
  const holds = (id: string) =>
    items.filter((item) => item.keptIn === id).map((item) => item.id);
  const cash: Record<string, number> = {
    a: 2_000_000 + charge,
    b: 5_000 * next(8),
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
  let cardAt: Record<string, number> = { a: charge, b: 0, c: 0 };
  const sameDayRetype = new Set<string>();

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
                category: null,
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
      reserveByCard: charge ? { v: charge } : {},
      items: items.map(({ id, kind }) => ({ id, kind, isReleased: false })),
      horizonGoalIds: {},
      cards: charge ? [card] : [],
      purchases: [...charges, ...(shown as unknown as SharePurchase[])],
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
      allCards: charge ? [card] : [],
      reserveByCard: charge ? { v: charge } : {},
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
    if (isPlanning) return { hops, laid: null, plain: null };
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
    const laid = applyMovedMoney(shares, {
      accounts: accounts.map((entry) => ({
        id: entry.id,
        balanceOn: entry.balanceOn,
        isFromBank: isBank[entry.id],
      })),
      purchases: [...(charges as unknown as OpenPurchase[]), ...shown],
      ticked,
      cards: charge ? [{ id: 'v', payFromId: 'b' }] : [],
      today,
    });
    return { hops, laid, plain: shares };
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

  const compare = (day: number, laid: AccountShares, plain: AccountShares) => {
    assert.equal(laid.freeCents, plain.freeCents, `total: ${seed}`);
    const detail = () => ({
      day,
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
        t.hop.parts.map((p) => [p.itemId, p.cents]),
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
    const reasons = ['a', 'b', 'c'].map((id) => whyApart(day, id));
    ['a', 'b', 'c'].forEach((id, index) => {
      const got = laid.accounts.find((entry) => entry.accountId === id)!;
      const placed =
        items
          .filter((item) => item.keptIn === id)
          .reduce((sum, item) => sum + item.cents, 0) + cardAt[id];
      const expected = cash[id] - placed;
      const differs = got.freeCents !== expected;
      const reason = reasons[index];
      if (reason !== null) {
        (totals[reason] as number) += 1;
        totals.windowDiffered += reason === 'window' && differs ? 1 : 0;
        return;
      }
      totals.checks += 1;
      if (!differs) return;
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
    totals.wrongSeeds.add(seed);
    totals.askedAgain += asked > unsent ? 1 : 0;
    totals.notAsked += asked < unsent ? 1 : 0;
    if (isDebug) console.log({ asked, unsent, ...detail() });
  };

  const planned = view(0, true).hops.filter(
    (hop) => hop.fromAccountId !== null && hop.cents > 0,
  );
  ticks = planned.reduce<Tick[]>((list, hop) => {
    const before = list.find(
      (tick) => tick.hop.toAccountId === hop.fromAccountId,
    );
    const day = Math.max(before?.day ?? 1, 1 + next(6));
    const isMade = next(8) > 0;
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
    step(day);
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
    const { laid, plain } = view(day, false);
    compare(day, laid!, plain!);
  });
}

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
  `apart: ${totals.window} in the 3-day window (${totals.windowDiffered} differed), ${totals.notTicked} sent and not ticked yet, ${totals.retypedSameDay} retyped the same day, ${totals.typedBeforeTick} typed between an unseen send and its tick, ${totals.unmadeUnlinked} never sent with neither side linked, ${totals.notCurrent} balances not current, ${totals.unmatchedParts} card money sent in unmatched parts; in ${totals.laterPayday} of the card ask checks a later payday's plan would still list sent money`,
);
assert.equal(
  totals.wrongSeeds.size,
  0,
  `seeds ${[...totals.wrongSeeds].slice(0, 10)}`,
);

console.log('runwayMovedMoney: all checks passed');
