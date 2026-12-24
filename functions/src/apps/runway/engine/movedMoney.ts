// Generated from src/apps/runway/engine/movedMoney.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type {
  AccountShare,
  AccountShares,
  CardMoneyHere,
  CardMoneyPart,
} from './accountShares.js';
import { CARD_PAYMENT_CATEGORY } from './cards.js';
import { DAY_MS, todayAsUtcDate } from './dates.js';
import { isOwnMoveKind, PAIR_DAYS } from './matching.js';
import { toTickRef, type PayTransfer } from './payTransfers.js';
import type {
  CardMoveRecord,
  Cents,
  DateOnly,
  OpenPurchase,
} from '../runwayTypes.js';

export type MovedPurchase = Pick<
  OpenPurchase,
  | 'id'
  | 'date'
  | 'status'
  | 'source'
  | 'amountCents'
  | 'accountId'
  | 'pairedWithId'
  | 'pairKind'
  | 'category'
  | 'incomeDayId'
  | 'billRef'
  | 'assignedBy'
  | 'paidByCardId'
  | 'lines'
  | 'createdAt'
  | 'refundOfId'
>;

/** A transfer ticked by hand: what the bank has matched to it, and in `cents` the rest. */
export interface TickedMove {
  id: string;
  fromAccountId: string | null;
  toAccountId: string;
  cents: Cents;
  matchedCents: Cents;
  tickedOn: DateOnly;
  /** The payday it belongs to; money sent before this is not for it. */
  dayOn: DateOnly;
  cardParts: readonly { cardId: string; cents: Cents }[];
  /** Recorded by hand, so it answers only for a matched transfer made about then. */
  isRecord?: boolean;
}

export interface MovedAccount {
  id: string;
  balanceOn: DateOnly | null;
  isFromBank: boolean;
}

export interface MovedMoneyInput {
  accounts: readonly MovedAccount[];
  purchases: readonly MovedPurchase[];
  ticked: readonly TickedMove[];
  cards: readonly { id: string; payFromId: string | null }[];
  /** Card payments the person recorded by hand. */
  recordedPayments: readonly { cardId: string; cents: Cents; on: DateOnly }[];
  holderById: Readonly<Record<string, string>>;
  mainAccountId: string | null;
  today: DateOnly;
}

/** Money already moved that an account's balance does not show yet; negative for money that has left it. */
export interface MovedMoney {
  id: string;
  otherAccountId: string;
  cents: Cents;
  movedOn: DateOnly;
  /** What ends it: the bank showing the transfer, the balance reaching its day, or a later balance typed. */
  until: 'shown' | 'balance' | 'typed';
}

interface Side {
  accountId: string;
  entry: Omit<MovedMoney, 'otherAccountId' | 'cents'> & {
    otherAccountId: string;
    cents: Cents;
  };
}

/** Card money that travelled with a transfer, to be read where it went. */
interface Carried {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  movedOn: DateOnly;
  cents: Cents;
  /** What a ticked transfer asked for each card; null for a matched one, which carries only for cards paid from where it went. */
  byCard: ReadonlyMap<string, Cents> | null;
  /** Moves already made between the two since this day are part of it. */
  since: DateOnly;
  /** The day the money moved; a card paid from then on has used it. */
  paidSince: DateOnly;
}

const UNEXPLAINED_DAYS = 31;

const MAX_SENDS = 3;

const isSideOfPair = (
  into: MovedPurchase,
  byId: ReadonlyMap<string, MovedPurchase>,
) => {
  const out = byId.get(into.pairedWithId ?? '');
  return into.pairKind === 'transfer' &&
    into.amountCents < 0 &&
    out !== undefined &&
    out.pairedWithId === into.id &&
    out.amountCents === -into.amountCents
    ? out
    : null;
};

/** Each matched transfer's sides whose balance is from before it. A pending charge is already set aside where it sits. */
function getPaired(input: Pick<MovedMoneyInput, 'accounts' | 'purchases'>) {
  const byId = new Map(input.purchases.map((entry) => [entry.id, entry]));
  const accounts = new Map(input.accounts.map((entry) => [entry.id, entry]));
  const isOlder = (accountId: string, on: DateOnly) => {
    const balanceOn = accounts.get(accountId)?.balanceOn ?? null;
    return balanceOn !== null && balanceOn < on;
  };
  return input.purchases.flatMap((into) => {
    const out = isSideOfPair(into, byId);
    if (
      out === null ||
      out.accountId === null ||
      into.accountId === null ||
      out.accountId === into.accountId
    ) {
      return [];
    }
    const isComing =
      into.status === 'pending'
        ? (accounts.get(into.accountId)?.balanceOn ?? null) !== null
        : isOlder(into.accountId, into.date);
    const isGoing =
      out.status !== 'pending' && isOlder(out.accountId, out.date);
    return [
      {
        outId: out.id,
        fromAccountId: out.accountId,
        toAccountId: into.accountId,
        cents: out.amountCents,
        movedOn: into.date,
        outOn: out.date,
        isComing,
        isGoing,
      },
    ];
  });
}

type Own = MovedPurchase;

type TickInput = Pick<
  MovedMoneyInput,
  'accounts' | 'purchases' | 'ticked' | 'today'
>;

const pickExact = (
  list: readonly Own[],
  cents: Cents,
  size: number,
): Own[] | null =>
  size === 0
    ? cents === 0
      ? []
      : null
    : list.reduce<Own[] | null>((hit, entry, index) => {
        if (hit !== null) return hit;
        const rest = pickExact(
          list.slice(index + 1),
          cents - Math.abs(entry.amountCents),
          size - 1,
        );
        return rest === null ? null : [entry, ...rest];
      }, null);

/** A pay, a bill, a card payment or a placed purchase is already accounted for, whatever its amount. */
const isSomethingElse = (entry: Own) =>
  entry.incomeDayId !== null ||
  (entry.billRef ?? null) !== null ||
  entry.assignedBy !== null ||
  entry.category === CARD_PAYMENT_CATEGORY ||
  (entry.category ?? '').startsWith('INCOME');

/** The account's own transactions that a ticked transfer was sent as: one, or a few bank transfers that add up to it. */
function findSends(
  own: readonly Own[],
  taken: ReadonlySet<string>,
  move: TickedMove,
  accountId: string,
  amountCents: Cents,
): Own[] {
  const first = Math.max(move.dayOn, move.tickedOn - PAIR_DAYS * DAY_MS);
  const last = move.tickedOn + PAIR_DAYS * DAY_MS;
  const list = own
    .filter(
      (entry) =>
        !taken.has(entry.id) &&
        !isSomethingElse(entry) &&
        entry.accountId === accountId &&
        Math.sign(entry.amountCents) === Math.sign(amountCents) &&
        Math.abs(entry.amountCents) <= Math.abs(amountCents) &&
        entry.date >= first &&
        entry.date <= last,
    )
    .sort((a, b) => a.date - b.date || a.id.localeCompare(b.id));
  const transfers = list.filter(isOwnMoveKind);
  // What the bank calls a transfer comes first; anything else only ever answers alone.
  const tries = [
    ...Array.from({ length: MAX_SENDS }, (_, at) => ({
      from: transfers,
      size: at + 1,
    })),
    { from: list, size: 1 },
  ];
  return tries.reduce<Own[]>(
    (hit, { from, size }) =>
      hit.length > 0
        ? hit
        : (pickExact(from, Math.abs(amountCents), size) ?? []),
    [],
  );
}

const sideKey = (move: TickedMove, accountId: string) =>
  `${move.id}>${accountId}`;

/**
 * Which of an account's own transactions each ticked transfer was sent as, none used twice. The oldest tick takes the
 * oldest, so two transfers of one amount are matched in the order they were asked, unless only one arrived.
 */
function claimSends(input: TickInput) {
  const own = input.purchases.filter(
    (entry) => entry.source === 'link' && entry.pairedWithId === null,
  );
  const linked = new Set(
    input.accounts.flatMap((account) =>
      account.isFromBank && account.balanceOn !== null ? [account.id] : [],
    ),
  );
  // A tick whose linked receiver shows no such money is the likelier one of two equal amounts never to have been sent.
  const lacksArrival = (move: TickedMove) =>
    linked.has(move.toAccountId) &&
    findSends(own, new Set(), move, move.toAccountId, -move.cents).length === 0;
  const sides = input.ticked
    .filter((move) => move.cents > 0)
    .sort(
      (a, b) =>
        Number(lacksArrival(a)) - Number(lacksArrival(b)) ||
        a.tickedOn - b.tickedOn ||
        a.id.localeCompare(b.id),
    )
    .flatMap((move) =>
      [
        { accountId: move.fromAccountId, cents: move.cents },
        { accountId: move.toAccountId, cents: -move.cents },
      ].flatMap(({ accountId, cents }) =>
        accountId !== null && linked.has(accountId)
          ? [{ move, accountId, cents }]
          : [],
      ),
    );
  return sides.reduce<{
    taken: ReadonlySet<string>;
    bySide: ReadonlyMap<string, Own[]>;
  }>(
    ({ taken, bySide }, { move, accountId, cents }) => {
      const sends = findSends(own, taken, move, accountId, cents);
      return {
        taken: new Set([...taken, ...sends.map((entry) => entry.id)]),
        bySide: new Map([...bySide, [sideKey(move, accountId), sends]]),
      };
    },
    { taken: new Set(), bySide: new Map() },
  ).bySide;
}

interface Judged {
  until: MovedMoney['until'] | null;
  cents: Cents;
}

const IN_BALANCE: Judged = { until: null, cents: 0 };

/**
 * What of a ticked transfer each side's balance does not show yet. A bank side is judged by its own transactions, else
 * trusted after the days a transfer can take; a typed side once typed on a day after the money moved. A current bank
 * side with no transaction by then means the money never moved, whatever the other side is.
 */
function judge(
  move: TickedMove,
  input: TickInput,
  bySide: ReadonlyMap<string, Own[]>,
) {
  const accounts = new Map(input.accounts.map((entry) => [entry.id, entry]));
  const windowEnd = move.tickedOn + PAIR_DAYS * DAY_MS;
  const isRecent = input.today <= windowEnd;
  const sides = [
    { accountId: move.fromAccountId, cents: move.cents },
    { accountId: move.toAccountId, cents: -move.cents },
  ].map(({ accountId, cents }) => {
    const account = accountId === null ? undefined : accounts.get(accountId);
    const balanceOn = account?.balanceOn ?? null;
    const sends = account ? (bySide.get(sideKey(move, account.id)) ?? []) : [];
    return { account, balanceOn, cents, sends };
  });
  const found = sides.flatMap((side) => side.sends);
  // Money is sent by the tick at the latest, and earlier when a transaction says so.
  const movedOn = Math.min(move.tickedOn, ...found.map((entry) => entry.date));
  const isDisproved =
    move.cents > 0 &&
    found.length === 0 &&
    !isRecent &&
    sides.some(
      (side) =>
        side.account?.isFromBank === true &&
        side.balanceOn !== null &&
        side.balanceOn >= windowEnd,
    );
  const [from, to] = sides.map(
    ({ account, balanceOn, cents, sends }): Judged => {
      if (isDisproved || balanceOn === null || move.cents === 0) {
        return IN_BALANCE;
      }
      if (!account?.isFromBank) {
        return balanceOn <= movedOn
          ? { until: 'typed', cents: move.cents }
          : IN_BALANCE;
      }
      if (sends.length === 0) {
        return isRecent ? { until: 'shown', cents: move.cents } : IN_BALANCE;
      }
      const missing = sumCents(
        sends
          .filter((entry) =>
            entry.status === 'pending' ? cents < 0 : balanceOn < entry.date,
          )
          .map((entry) => ({ cents: Math.abs(entry.amountCents) })),
      );
      return missing === 0 ? IN_BALANCE : { until: 'balance', cents: missing };
    },
  );
  const hasTyped = sides.some(
    (side) => side.balanceOn !== null && !side.account?.isFromBank,
  );
  return {
    move,
    isDisproved,
    from,
    to,
    movedOn,
    leftOn:
      sides[0].sends.length === 0
        ? null
        : Math.min(...sides[0].sends.map((entry) => entry.date)),
    sentCents:
      move.matchedCents +
      (!isDisproved && (isRecent || found.length > 0 || hasTyped)
        ? move.cents
        : 0),
  };
}

/** A matched transfer between a tick's two accounts is its money, even once the plan's line can't be matched to it. */
function takeMatched(
  ticked: readonly TickedMove[],
  paired: ReturnType<typeof getPaired>,
) {
  return [...ticked]
    .sort(
      (a, b) =>
        Number(a.isRecord ?? false) - Number(b.isRecord ?? false) ||
        a.tickedOn - b.tickedOn ||
        a.id.localeCompare(b.id),
    )
    .reduce<{
      used: ReadonlySet<string>;
      moves: (TickedMove & { sentOn: DateOnly | null })[];
    }>(
      ({ used, moves }, move) => {
        const found = paired.filter(
          (pair) =>
            !used.has(pair.outId) &&
            pair.fromAccountId === move.fromAccountId &&
            pair.toAccountId === move.toAccountId &&
            pair.outOn >=
              Math.max(move.dayOn, move.tickedOn - PAIR_DAYS * DAY_MS) &&
            pair.outOn <= move.tickedOn + PAIR_DAYS * DAY_MS,
        );
        const more = Math.max(
          0,
          Math.min(move.cents, sumCents(found) - move.matchedCents),
        );
        return {
          used: new Set([...used, ...found.map((pair) => pair.outId)]),
          moves: [
            ...moves,
            {
              ...move,
              cents: move.cents - more,
              matchedCents: move.matchedCents + more,
              sentOn:
                found.length === 0
                  ? null
                  : Math.min(...found.map((pair) => pair.outOn)),
            },
          ],
        };
      },
      { used: new Set(), moves: [] },
    ).moves;
}

function getTicked(input: TickInput, paired: ReturnType<typeof getPaired>) {
  const moves = takeMatched(input.ticked, paired);
  const bySide = claimSends({ ...input, ticked: moves });
  return moves.map((move) => ({
    ...judge(move, input, bySide),
    matchedOn: move.sentOn,
  }));
}

const RECORD_ID = 'record-';

/** A recorded card move not yet at the bank, read as a ticked transfer so it moves the same money. */
export const toRecordedMove = (
  record: CardMoveRecord,
  recordedOn: DateOnly,
): TickedMove => ({
  id: `${RECORD_ID}${record.id}`,
  fromAccountId: record.fromAccountId,
  toAccountId: record.toAccountId,
  cents: record.cents,
  matchedCents: 0,
  // A backdated day must not leave out charges the person was looking at.
  tickedOn: Math.max(record.movedOn, recordedOn),
  dayOn: record.movedOn,
  cardParts: [{ cardId: record.cardId, cents: record.cents }],
  isRecord: true,
});

/** The records nothing has confirmed in the days a transfer takes: read as never moved, as a tick's money is. */
export function getExpiredRecordIds(
  records: readonly CardMoveRecord[],
  input: Pick<MovedMoneyInput, 'accounts' | 'purchases' | 'today'> & {
    /** What was ticked, so a transfer of its own never answers for a record. */
    ticked: readonly TickedMove[];
  },
): ReadonlySet<string> {
  if (records.length === 0) return new Set();
  const ticked = [
    ...input.ticked,
    ...records.map((record) =>
      toRecordedMove(record, todayAsUtcDate(record.createdAt)),
    ),
  ];
  return new Set(
    getTicked({ ...input, ticked }, getPaired(input)).flatMap(
      ({ move, isDisproved }) =>
        move.isRecord && isDisproved && move.matchedCents === 0
          ? [move.id.slice(RECORD_ID.length)]
          : [],
    ),
  );
}

/**
 * What of each payday transfer's card money has been recorded as moved, by `toTickRef` and card, newest payday first.
 * A line ticked before a record was made already had its money, so that record is for something newer.
 */
export function getRecordedByLine(
  records: readonly CardMoveRecord[],
  days: readonly {
    dayKey: string;
    /** When each ticked line was ticked. */
    tickedAt?: Readonly<Record<string, number>>;
    hops: readonly Pick<
      PayTransfer,
      'lineId' | 'fromAccountId' | 'toAccountId' | 'parts'
    >[];
  }[],
): ReadonlyMap<string, ReadonlyMap<string, Cents>> {
  const newest = [...days].sort((a, b) => b.dayKey.localeCompare(a.dayKey));
  return records.reduce((byLine, record) => {
    const lines = newest.flatMap((day) =>
      day.hops
        .filter(
          (hop) =>
            record.createdAt <= (day.tickedAt?.[hop.lineId] ?? Infinity) &&
            hop.fromAccountId === record.fromAccountId &&
            hop.toAccountId === record.toAccountId,
        )
        .map((hop) => ({
          ref: toTickRef(day.dayKey, hop.lineId),
          asked: sumCents(
            hop.parts.filter((part) => part.itemId === record.cardId),
          ),
        })),
    );
    lines.reduce((left, { ref, asked }) => {
      const cards = byLine.get(ref) ?? new Map<string, Cents>();
      const already = cards.get(record.cardId) ?? 0;
      const cents = Math.max(0, Math.min(left, asked - already));
      if (cents > 0) {
        byLine.set(ref, new Map([...cards, [record.cardId, already + cents]]));
      }
      return left - cents;
    }, record.cents);
    return byLine;
  }, new Map<string, ReadonlyMap<string, Cents>>());
}

const sumCents = (list: readonly { cents: number }[]) =>
  list.reduce((total, entry) => total + entry.cents, 0);

/** What has been paid on a card from an account since a day, by the bank's payments or the person's records, whichever is more. */
function getPaidCents(
  cardId: string,
  accountId: string,
  since: DateOnly,
  input: MovedMoneyInput,
): Cents {
  const payFromId = input.cards.find((card) => card.id === cardId)?.payFromId;
  // Which card a payment went to is known only from that card's own credit for it.
  const isForCard = (payment: MovedPurchase) =>
    input.purchases.some(
      (credit) =>
        (credit.paidByCardId ?? null) === cardId &&
        (credit.id === payment.pairedWithId ||
          (payment.pairedWithId === null &&
            credit.amountCents === -payment.amountCents &&
            Math.abs(credit.date - payment.date) <= PAIR_DAYS * DAY_MS)),
    );
  const seen = input.purchases.filter(
    (entry) =>
      entry.amountCents > 0 &&
      (entry.accountId === accountId || entry.accountId === payFromId) &&
      entry.date >= since &&
      (entry.pairKind === 'cardPayment' ||
        entry.category === CARD_PAYMENT_CATEGORY) &&
      isForCard(entry),
  );
  const recorded = input.recordedPayments.filter(
    (entry) => entry.cardId === cardId && entry.on >= since,
  );
  return Math.max(
    sumCents(seen.map((entry) => ({ cents: entry.amountCents }))),
    sumCents(recorded),
  );
}

/** A card's charge lines no longer waited for, newest first, less what was returned to the card. */
function getSettledRows(
  cardId: string,
  shares: AccountShares,
  purchases: readonly MovedPurchase[],
  isKept: (envelopeId: string | null) => boolean,
) {
  const lineKey = (purchaseId: string, itemId: string | null) =>
    `${purchaseId}>${itemId ?? ''}`;
  const owed = shares.accounts
    .flatMap((share) => share.cardMoney)
    .flatMap((money) => (money.cardId === cardId ? money.parts : []))
    .reduce((byLine, part) => {
      if (part.kind !== 'charge') return byLine;
      const key = lineKey(part.purchaseId, part.itemId);
      return byLine.set(key, (byLine.get(key) ?? 0) + part.cents);
    }, new Map<string, Cents>());
  const rows = purchases
    .filter(
      (entry) =>
        (entry.paidByCardId ?? null) === cardId &&
        entry.source !== 'email' &&
        entry.pairKind !== 'cardPayment' &&
        entry.category !== CARD_PAYMENT_CATEGORY,
    )
    .sort(
      (a, b) =>
        b.date - a.date ||
        (b.createdAt ?? 0) - (a.createdAt ?? 0) ||
        b.id.localeCompare(a.id),
    )
    .flatMap((entry) => {
      // A return not filed yet has no lines.
      const lines =
        entry.lines.length === 0 && entry.amountCents < 0
          ? [{ envelopeId: null, cents: entry.amountCents }]
          : entry.lines;
      return lines.map((line) => ({
        entry,
        envelopeId: line.envelopeId,
        cents: line.cents,
      }));
    });
  // A return nothing identifies comes off a charge kept where it was paid from: asking again is safer than not asking.
  const left = rows.reduceRight(
    (cents, row, at) => {
      if (row.cents >= 0) return cents;
      const rank = (index: number) => {
        const { entry, envelopeId } = rows[index];
        return (
          (entry.id === row.entry.refundOfId ? 8 : 0) +
          (entry.amountCents === -row.entry.amountCents ? 4 : 0) +
          (row.envelopeId !== null && envelopeId === row.envelopeId ? 2 : 0) +
          (isKept(envelopeId) ? 1 : 0)
        );
      };
      return rows
        .map((_, index) => index)
        .filter(
          (index) =>
            cents[index] > 0 && rows[index].entry.date <= row.entry.date,
        )
        .sort((a, b) => rank(b) - rank(a) || a - b)
        .reduce(
          (next, index) => {
            const taken = Math.min(next[index], -next[at]);
            return next.map((value, i) =>
              i === index ? value - taken : i === at ? value + taken : value,
            );
          },
          cents.map((value, index) => (index === at ? row.cents : value)),
        );
    },
    rows.map((row) => row.cents),
  );
  return rows.map((row, at) => {
    const waiting = owed.get(lineKey(row.entry.id, row.envelopeId)) ?? 0;
    return { ...row, cents: Math.max(0, left[at] - Math.max(0, waiting)) };
  });
}

/** How much of a payment went on the card's charges already kept where it was paid from. Payments cover the oldest owed first. */
function getKeptPaidCents(
  cardId: string,
  accountId: string,
  paidCents: Cents,
  shares: AccountShares,
  input: MovedMoneyInput,
): Cents {
  if (paidCents <= 0) return 0;
  // A payment counted on the way through a middle account was made from the card's own pay-from account.
  const payers = new Set([
    accountId,
    input.cards.find((card) => card.id === cardId)?.payFromId,
  ]);
  const isKept = (envelopeId: string | null) =>
    payers.has(input.holderById[envelopeId ?? ''] ?? input.mainAccountId);
  return getSettledRows(cardId, shares, input.purchases, isKept).reduce(
    ({ left, kept }, row) => {
      const cents = Math.min(left, row.cents);
      return {
        left: left - cents,
        kept: kept + (isKept(row.envelopeId) ? cents : 0),
      };
    },
    { left: paidCents, kept: 0 },
  ).kept;
}

/** A transfer less the card money already paid out where it went; `used` is what earlier transfers there answered for. */
function takePaid(
  carried: Carried,
  used: ReadonlyMap<string, Cents>,
  shares: AccountShares,
  input: MovedMoneyInput,
) {
  const { byCard, toAccountId } = carried;
  const cardIds = byCard
    ? [...byCard.keys()]
    : input.cards
        .filter((card) => card.payFromId === toAccountId)
        .map((card) => card.id);
  const answered = cardIds.map((cardId) => {
    const key = `${byCard ? 'ticked' : 'matched'}>${cardId}>${toAccountId}`;
    const total = getPaidCents(cardId, toAccountId, carried.paidSince, input);
    // A payment uses up the card money already kept there before any that was sent.
    const paid =
      total - getKeptPaidCents(cardId, toAccountId, total, shares, input);
    const cents = Math.max(
      0,
      Math.min(
        byCard?.get(cardId) ?? carried.cents,
        paid - (used.get(key) ?? 0),
      ),
    );
    return { cardId, key, cents };
  });
  const paidOf = new Map(answered.map((row) => [row.cardId, row.cents]));
  return {
    carried: {
      ...carried,
      cents: byCard
        ? carried.cents
        : Math.max(0, carried.cents - sumCents(answered)),
      byCard:
        byCard &&
        new Map(
          [...byCard].map(([cardId, cents]) => [
            cardId,
            cents - (paidOf.get(cardId) ?? 0),
          ]),
        ),
    },
    used: new Map([
      ...used,
      ...answered.map((row): [string, Cents] => [
        row.key,
        (used.get(row.key) ?? 0) + row.cents,
      ]),
    ]),
  };
}

/** Moves a transfer's card money from where it left to where it went, and takes it off what each card still asks for. */
function carryCardMoney(
  shares: AccountShares,
  carried: Carried,
  input: MovedMoneyInput,
): AccountShares {
  const { accounts } = shares;
  const dates = new Map(input.purchases.map((entry) => [entry.id, entry.date]));
  const from = accounts.find(
    (entry) => entry.accountId === carried.fromAccountId,
  );
  const to = accounts.find((entry) => entry.accountId === carried.toAccountId);
  if (!from || !to) return shares;
  const { byCard } = carried;
  const payFrom = new Map(input.cards.map((card) => [card.id, card.payFromId]));
  const placed = sumCents(
    from.cardMoney.flatMap((entry) =>
      entry.parts.filter(
        (part) =>
          part.kind === 'moved' &&
          part.purchaseId === carried.id &&
          part.cents < 0,
      ),
    ),
  );
  // Only money the transfer could have been for: charges made by then, and for a while what no charge explains.
  const movable = (money: CardMoneyHere) =>
    sumCents(
      money.parts.filter((part) => {
        if (part.kind === 'charge') {
          return (dates.get(part.purchaseId) ?? 0) <= carried.movedOn;
        }
        if (byCard === null) return false;
        return (
          part.kind === 'moved' ||
          input.today <= carried.movedOn + UNEXPLAINED_DAYS * DAY_MS
        );
      }),
    );
  const taken = from.cardMoney.reduce<{
    left: Cents;
    list: { money: CardMoneyHere; cents: Cents }[];
  }>(
    ({ left, list }, money) => {
      const room = () => {
        if (byCard === null) {
          return payFrom.get(money.cardId) === carried.toAccountId ? left : 0;
        }
        const already = sumCents(
          money.parts.filter(
            (part) =>
              part.kind === 'moved' &&
              // Another ticked or recorded move's money is not this one's.
              dates.has(part.purchaseId) &&
              part.otherAccountId === carried.toAccountId &&
              part.on >= carried.since,
          ),
        );
        return Math.min(left, (byCard.get(money.cardId) ?? 0) + already);
      };
      const cents = Math.max(0, Math.min(room(), money.cents, movable(money)));
      return cents === 0
        ? { left, list }
        : { left: left - cents, list: [...list, { money, cents }] };
    },
    // What the shares already moved for this transfer is not moved twice.
    { left: carried.cents + (byCard === null ? placed : 0), list: [] },
  ).list;
  if (taken.length === 0) return shares;
  const partOf = (otherAccountId: string, cents: Cents): CardMoneyPart => ({
    kind: 'moved',
    purchaseId: carried.id,
    on: carried.movedOn,
    otherAccountId,
    cents,
  });
  const shift = (
    share: AccountShare,
    otherAccountId: string,
    sign: 1 | -1,
  ): AccountShare => ({
    ...share,
    freeCents:
      share.freeCents === null
        ? null
        : share.freeCents - sign * sumCents(taken),
    cardMoney: [
      ...share.cardMoney,
      ...taken
        .filter(
          ({ money }) =>
            !share.cardMoney.some((entry) => entry.cardId === money.cardId),
        )
        .map(({ money }) => ({ ...money, cents: 0, parts: [] })),
    ].flatMap((entry) => {
      const cents =
        sign * (taken.find((t) => t.money.cardId === entry.cardId)?.cents ?? 0);
      if (cents === 0) return [entry];
      return entry.cents + cents === 0
        ? []
        : [
            {
              ...entry,
              cents: entry.cents + cents,
              parts: [...entry.parts, partOf(otherAccountId, cents)],
            },
          ];
    }),
  });
  return {
    ...shares,
    accounts: accounts.map((share) => {
      if (share.accountId === carried.fromAccountId) {
        return shift(share, carried.toAccountId, -1);
      }
      return share.accountId === carried.toAccountId
        ? shift(share, carried.fromAccountId, 1)
        : share;
    }),
    cardNeeds: shares.cardNeeds.flatMap((need) => {
      const cents = taken.find(
        ({ money }) => money.cardId === need.cardId,
      )?.cents;
      const asked = need.transfers.find(
        (transfer) => transfer.fromAccountId === carried.fromAccountId,
      );
      if (cents === undefined || asked === undefined) return [need];
      const onward = Math.min(cents, asked.cents);
      const rest = [
        ...need.transfers.filter((transfer) => transfer !== asked),
        ...(asked.cents > onward
          ? [{ ...asked, cents: asked.cents - onward }]
          : []),
      ];
      const there = rest.find(
        (transfer) => transfer.fromAccountId === carried.toAccountId,
      );
      // Money part of the way there is still to be sent on.
      const transfers =
        carried.toAccountId === need.payFromAccountId
          ? rest
          : [
              ...rest.filter((transfer) => transfer !== there),
              {
                ...asked,
                fromAccountId: carried.toAccountId,
                cents: onward + (there?.cents ?? 0),
              },
            ];
      return transfers.length === 0 ? [] : [{ ...need, transfers }];
    }),
  };
}

/**
 * Lays money already moved over the shares of the balances that do not show it yet, and stops asking for the card money
 * it carried. It changes each account's free money and where card money is read, never the total.
 */
export function applyMovedMoney(
  shares: AccountShares,
  input: MovedMoneyInput,
): AccountShares {
  const paired = getPaired(input);
  const ticked = getTicked(input, paired);
  const toSides = (move: {
    id: string;
    fromAccountId: string | null;
    toAccountId: string;
    movedOn: DateOnly;
    outOn: DateOnly;
    from: Judged;
    to: Judged;
  }): Side[] => [
    ...(move.to.until === null
      ? []
      : [
          {
            accountId: move.toAccountId,
            entry: {
              id: `${move.id}-in`,
              otherAccountId: move.fromAccountId ?? '',
              cents: move.to.cents,
              movedOn: move.movedOn,
              until: move.to.until,
            },
          },
        ]),
    ...(move.from.until === null || move.fromAccountId === null
      ? []
      : [
          {
            accountId: move.fromAccountId,
            entry: {
              id: `${move.id}-out`,
              otherAccountId: move.toAccountId,
              cents: -move.from.cents,
              movedOn: move.outOn,
              until: move.from.until,
            },
          },
        ]),
  ];
  const sides = [
    ...paired.flatMap((pair) =>
      toSides({
        ...pair,
        id: pair.outId,
        from: pair.isGoing
          ? { until: 'balance', cents: pair.cents }
          : IN_BALANCE,
        to: pair.isComing
          ? { until: 'balance', cents: pair.cents }
          : IN_BALANCE,
      }),
    ),
    ...ticked.flatMap(({ move, from, to, movedOn }) =>
      toSides({ ...move, movedOn, outOn: movedOn, from, to }),
    ),
  ];
  // The shares limit what a matched transfer carries by the payer's balance, which may not hold all of it yet. A ticked
  // one carries what its note says, never the rest of the transfer.
  const matched: Carried[] = paired
    .filter(
      (pair) =>
        pair.isComing &&
        // A record answers only for a transfer made about when it says.
        !input.ticked.some(
          (move) =>
            move.fromAccountId === pair.fromAccountId &&
            move.toAccountId === pair.toAccountId &&
            (!move.isRecord ||
              (pair.outOn >=
                Math.max(move.dayOn, move.tickedOn - PAIR_DAYS * DAY_MS) &&
                pair.outOn <= move.tickedOn + PAIR_DAYS * DAY_MS)),
        ),
    )
    .map((pair) => ({
      id: pair.outId,
      fromAccountId: pair.fromAccountId,
      toAccountId: pair.toAccountId,
      movedOn: pair.movedOn,
      cents: pair.cents,
      byCard: null,
      since: pair.movedOn,
      paidSince: pair.movedOn,
    }));
  const isLastHop = (move: TickedMove) =>
    move.cardParts.every((part) =>
      input.cards.some(
        (card) =>
          card.id === part.cardId && card.payFromId === move.toAccountId,
      ),
    );
  const sent: Carried[] = ticked
    .flatMap(({ move, sentCents, leftOn, matchedOn }) => {
      if (
        sentCents === 0 ||
        move.fromAccountId === null ||
        move.cardParts.length === 0
      ) {
        return [];
      }
      const seen = [leftOn, matchedOn].flatMap((on) =>
        on === null ? [] : [on],
      );
      // With nothing showing it leave, it may have been sent any day a transfer takes before the tick.
      const sentOn =
        seen.length > 0
          ? Math.min(move.tickedOn, ...seen)
          : Math.max(move.dayOn, move.tickedOn - PAIR_DAYS * DAY_MS);
      return [{ move, sentCents, sentOn, fromAccountId: move.fromAccountId }];
    })
    // Money reaches a middle account before it leaves it.
    .sort(
      (a, b) =>
        Number(isLastHop(a.move)) - Number(isLastHop(b.move)) ||
        a.move.tickedOn - b.move.tickedOn ||
        a.move.id.localeCompare(b.move.id),
    )
    .map(({ move, sentCents, sentOn, fromAccountId }) => ({
      id: move.id,
      fromAccountId,
      toAccountId: move.toAccountId,
      movedOn: move.tickedOn,
      cents: sentCents,
      byCard: new Map(move.cardParts.map((part) => [part.cardId, part.cents])),
      since: move.dayOn,
      paidSince: sentOn,
    }));
  const laid = [...matched, ...sent].reduce<{
    shares: AccountShares;
    used: ReadonlyMap<string, Cents>;
  }>(
    (next, move) => {
      const { carried, used } = takePaid(move, next.used, shares, input);
      return { shares: carryCardMoney(next.shares, carried, input), used };
    },
    { shares, used: new Map() },
  ).shares;
  return {
    ...laid,
    accounts: laid.accounts.map((share) => {
      const moved = sides.flatMap((side) =>
        side.accountId === share.accountId ? [side.entry] : [],
      );
      return moved.length === 0
        ? share
        : {
            ...share,
            moved,
            freeCents:
              share.freeCents === null
                ? null
                : share.freeCents + sumCents(moved),
          };
    }),
  };
}
