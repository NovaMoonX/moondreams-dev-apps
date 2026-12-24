import assert from 'node:assert/strict';

import type { ListedDays } from '../../src/apps/runway/engine/depositDays.ts';
import type { BillPayment } from '../../src/apps/runway/engine/demands.ts';
import {
  applyWaitingMoves,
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
  getOpenTransfer,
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
const LAST_DAY = 9;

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
}

interface Totals {
  checks: number;
  wrong: number;
  wrongSeeds: Set<number>;
  addedWarnings: number;
  hidden: number;
  window: number;
  windowDiffered: number;
  retypedSameDay: number;
  unmadeCard: number;
  notCurrent: number;
  unmatchedParts: number;
}

const noTotals = (): Totals => ({
  checks: 0,
  wrong: 0,
  wrongSeeds: new Set(),
  addedWarnings: 0,
  hidden: 0,
  window: 0,
  windowDiffered: 0,
  retypedSameDay: 0,
  unmadeCard: 0,
  notCurrent: 0,
  unmatchedParts: 0,
});

/**
 * One payday against a true ledger: transfers ticked, part matched or never made, their sides posting days apart, bank
 * balances read and others typed. Each account's free money is compared with what the ledger says it is.
 */
function run(seed: number, isChain: boolean, totals: Totals, isFixed: boolean) {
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
  // Card money moved through a middle account is left as before, so it is only drawn on a direct route.
  const charge = !isChain && next(2) === 0 ? 1_000 * (1 + next(40)) : 0;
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

  const view = (day: number, isTicking: boolean) => {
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
    if (isTicking) return { hops, matched, laid: null, waiting: null };
    const done = new Set(ticks.map((tick) => tick.hop.lineId));
    const waiting = applyWaitingMoves(
      shares,
      hops.flatMap((hop) => {
        const open = done.has(hop.lineId)
          ? null
          : getOpenTransfer(hop, matched.get(toTickRef('d1', hop.lineId)) ?? 0);
        return open === null || open.fromAccountId === null
          ? []
          : [
              {
                door: { kind: 'payday' as const, dayKey: 'd1' },
                fromAccountId: open.fromAccountId,
                toAccountId: open.toAccountId,
                code: open.code,
                parts: open.parts,
              },
            ];
      }),
    );
    const ticked = ticks.map((tick): TickedMove => ({
      id: toTickRef('d1', tick.hop.lineId),
      fromAccountId: tick.hop.fromAccountId,
      toAccountId: tick.hop.toAccountId,
      cents:
        tick.hop.cents - (matched.get(toTickRef('d1', tick.hop.lineId)) ?? 0),
      tickedOn: payOn + tick.day * DAY,
    }));
    const laid = isFixed
      ? applyMovedMoney(waiting, {
          accounts: accounts.map((entry) => ({
            id: entry.id,
            balanceOn: entry.balanceOn,
            isFromBank: isBank[entry.id],
          })),
          purchases: shown,
          ticked,
          cards: charge ? [{ id: 'v', payFromId: 'b' }] : [],
          today,
        })
      : waiting;
    return { hops, matched, laid, waiting: { shares, waiting } };
  };

  const compare = (
    day: number,
    laid: AccountShares,
    base: { shares: AccountShares; waiting: AccountShares },
  ) => {
    assert.equal(laid.freeCents, base.shares.freeCents, `total: ${seed}`);
    assert.deepEqual(
      laid.accounts.map((entry) => [entry.waitingIn, entry.waitingOut]),
      base.waiting.accounts.map((entry) => [entry.waitingIn, entry.waitingOut]),
      `to move never changes: ${seed}`,
    );
    assert.deepEqual(laid.cardNeeds, base.shares.cardNeeds, `asks: ${seed}`);
    ['a', 'b', 'c'].forEach((id) => {
      const touching = ticks.filter(
        (tick) => tick.hop.fromAccountId === id || tick.hop.toAccountId === id,
      );
      const movesOf = (tick: Tick) =>
        sent.filter((move) => move.hop.lineId === tick.hop.lineId);
      const sidePostedOn = (move: Sent) =>
        move.hop.fromAccountId === id ? move.outOn : move.inOn;
      // A bank balance read before a side posted and not since, past the days a transfer takes, is a broken link.
      const isStale = isBank[id] && lastPost[id] > read[id].day;
      // What the person's tick says moved, less the parts the bank has matched.
      const isPairShown = (move: Sent) =>
        move.isPairable &&
        isBank[move.hop.fromAccountId!] &&
        isBank[move.hop.toAccountId] &&
        Math.max(move.outOn, move.inOn) + move.lag <= day;
      const unmatchedOf = (tick: Tick) =>
        tick.hop.cents -
        movesOf(tick)
          .filter(
            (move) =>
              move.isPairable &&
              isBank[move.hop.fromAccountId!] &&
              isBank[move.hop.toAccountId] &&
              Math.max(move.outOn, move.inOn) + move.lag <= day,
          )
          .reduce((sum, move) => sum + move.cents, 0);
      // Whether the app can see this part on this side: matched, or one transaction for the whole of what is unmatched.
      const isSeen = (move: Sent, tick: Tick) =>
        isPairShown(move) ||
        (sidePostedOn(move) + move.lag <= day &&
          move.cents === unmatchedOf(tick));
      // Inside the window, a side that shows no such transaction looks the same whether the money (or a part of it) has
      // landed, or was never sent.
      const isUntellable = touching.some(
        (tick) =>
          isBank[id] &&
          day <= tick.day + WINDOW &&
          (!tick.isMade ||
            movesOf(tick).some(
              (move) =>
                sidePostedOn(move) <= read[id].day && !isSeen(move, tick),
            )),
      );
      // A balance older than money the app can't see on it is a link that stopped reading, not a current balance.
      const isNotCurrent =
        isStale &&
        touching.some(
          (tick) =>
            day > tick.day + WINDOW &&
            movesOf(tick).some(
              (move) =>
                sidePostedOn(move) > read[id].day &&
                sidePostedOn(move) <= day &&
                !isSeen(move, tick),
            ),
        );
      if (isNotCurrent) {
        totals.notCurrent += 1;
        return;
      }
      // Card money follows a tick past the window only on a transaction for all of it, so one sent in parts that the
      // bank never matched is left where it was.
      const isUnmatchedParts =
        charge > 0 &&
        ticks.some(
          (tick) =>
            tick.hop.parts.some((part) => part.itemId === 'v') &&
            day > tick.day + WINDOW &&
            movesOf(tick).length > 1 &&
            movesOf(tick).some((move) => !isPairShown(move)),
        );
      // A tick never made on a typed balance not typed since: trusted until the next one, as decided.
      const isTypedUntold =
        !isBank[id] &&
        touching.some((tick) => !tick.isMade && read[id].day <= tick.day);
      // Card money for a tick never made can only be trusted where a typed balance is involved.
      const isUnmadeCard =
        charge > 0 &&
        ticks.some(
          (tick) =>
            !tick.isMade &&
            tick.hop.parts.some((part) => part.itemId === 'v') &&
            (!isBank[tick.hop.fromAccountId!] || !isBank[tick.hop.toAccountId]),
        );
      const got = laid.accounts.find((entry) => entry.accountId === id)!;
      const waited = base.waiting.accounts.find(
        (entry) => entry.accountId === id,
      )!;
      const plain = base.shares.accounts.find(
        (entry) => entry.accountId === id,
      )!;
      const placed =
        items
          .filter((item) => item.keptIn === id)
          .reduce((sum, item) => sum + item.cents, 0) + cardAt[id];
      const expected =
        cash[id] - placed + (waited.freeCents! - plain.freeCents!);
      const differs = got.freeCents !== expected;
      if (sameDayRetype.has(id)) {
        totals.retypedSameDay += 1;
        return;
      }
      if (isUnmadeCard && (id === 'a' || id === 'b')) {
        totals.unmadeCard += 1;
        return;
      }
      if (isUnmatchedParts && (id === 'a' || id === 'b')) {
        totals.unmatchedParts += 1;
        return;
      }
      if (isUntellable || isTypedUntold) {
        totals.window += 1;
        totals.windowDiffered += differs ? 1 : 0;
        return;
      }
      totals.checks += 1;
      if (!differs) return;
      totals.wrong += 1;
      totals.wrongSeeds.add(seed);
      totals.addedWarnings += got.freeCents! < 0 && expected >= 0 ? 1 : 0;
      totals.hidden += got.freeCents! >= 0 && expected < 0 ? 1 : 0;
      if (process.env.DEBUG_SEED === `${seed}${isChain ? 'c' : ''}`) {
        console.log({
          day,
          id,
          got: got.freeCents,
          expected,
          isBank,
          read,
          cash,
          posted,
          cardAt,
          ticks: ticks.map((t) => [t.hop.lineId, t.day, t.isMade, t.hop.cents]),
          sent: sent.map((m) => [
            m.hop.lineId,
            m.cents,
            m.outOn,
            m.inOn,
            m.lag,
            m.isPairable,
          ]),
          moved: got.moved,
        });
      }
    });
  };

  const tickDays = new Set([next(3), next(3), next(6)]);
  Array.from({ length: LAST_DAY + 1 }, (_, day) => day).forEach((day) => {
    step(day);
    if (tickDays.has(day)) {
      const { hops } = view(day, true);
      const done = new Set(ticks.map((tick) => tick.hop.lineId));
      // Asked moves are made in their own order: onward only once the money reached the middle.
      const hop = hops.find(
        (entry) =>
          !done.has(entry.lineId) &&
          entry.fromAccountId !== null &&
          entry.cents > 0 &&
          !sent.some((move) => move.hop.lineId === entry.lineId),
      );
      if (hop) {
        const isMade = next(10) > 0;
        ticks = [...ticks, { hop, day, isMade }];
        ['a', 'b', 'c']
          .filter(
            (id) =>
              !isBank[id] &&
              read[id].day === day &&
              day > 0 &&
              next(4) === 0 &&
              (id === hop.fromAccountId || id === hop.toAccountId),
          )
          .forEach((id) => sameDayRetype.add(id));
        if (isMade) {
          const part =
            next(3) === 0 && hop.cents > 100
              ? Math.round((hop.cents * (1 + next(9))) / 10)
              : hop.cents;
          const made = [part, hop.cents - part]
            .filter((cents) => cents > 0)
            .map((cents): Sent => {
              const outOn = day + 1 + next(2);
              return {
                hop,
                cents,
                outOn,
                inOn: outOn + next(day + WINDOW - outOn + 1),
                lag: next(8) === 0 ? 1 : 0,
                isPairable: next(5) > 0,
              };
            });
          sent = [...sent, ...made];
          const carried = Math.min(
            hop.cents,
            cardAt[hop.fromAccountId!],
            hop.parts
              .filter((entry) => entry.itemId === 'v')
              .reduce((sum, entry) => sum + entry.cents, 0),
          );
          cash[hop.fromAccountId!] -= hop.cents;
          cash[hop.toAccountId] += hop.cents;
          cardAt = {
            ...cardAt,
            [hop.fromAccountId!]: cardAt[hop.fromAccountId!] - carried,
            [hop.toAccountId]: cardAt[hop.toAccountId] + carried,
          };
          ['a', 'b', 'c']
            .filter((id) => sameDayRetype.has(id))
            .forEach((id) => {
              read[id] = { cents: cash[id], day };
            });
        }
      }
    }
    const { laid, waiting } = view(day, false);
    compare(day, laid!, waiting!);
  });
}

const SEEDS = Number(process.env.SEEDS ?? 4000);
const runAll = (isFixed: boolean) => {
  const totals = noTotals();
  Array.from({ length: SEEDS }, (_, at) => at + 1).forEach((seed) => {
    run(seed, false, totals, isFixed);
    run(seed, true, totals, isFixed);
  });
  return totals;
};

const report = (label: string, totals: Totals) =>
  console.log(
    `${label}: ${totals.wrong} of ${totals.checks} account checks wrong (${totals.addedWarnings} false warnings, ${totals.hidden} hidden), ${totals.wrongSeeds.size} of ${SEEDS} seeds; apart: ${totals.window} in the untellable window (${totals.windowDiffered} differed), ${totals.retypedSameDay} retyped the same day, ${totals.unmadeCard} unmade card ticks, ${totals.notCurrent} balances not current, ${totals.unmatchedParts} card money sent in unmatched parts`,
  );

if (!process.env.SEEDS) report('before', runAll(false));
const after = runAll(true);
report('after', after);
assert.equal(after.wrong, 0, `seeds ${[...after.wrongSeeds].slice(0, 10)}`);

console.log('runwayMovedMoney: all checks passed');
