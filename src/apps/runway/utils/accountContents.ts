import type { SegmentedBarPart } from '@/components/SegmentedBar';
import { formatCents } from '@/utils/moneyUtils';
import { ACCOUNT_WORDS } from '@apps/runway/constants';
import type {
  CardMoneyPart,
  WaitingMove,
} from '@apps/runway/engine/accountShares';
import type { MovedMoney } from '@apps/runway/engine/movedMoney';
import type { Cents, Level } from '@apps/runway/types';

const MAX_PARTS = 6;
export const SMALLER_ID = 'smaller';
export const BELOW_ID = 'below';

export type ContentsKind =
  | 'held'
  | 'counted'
  | 'free'
  | 'unexplained'
  | 'card'
  | 'pending'
  | 'started'
  | 'waiting'
  | 'arriving'
  | 'passing'
  | 'moved';

export interface ContentsRow {
  id: string;
  name: string;
  emoji: string | null;
  cents: number;
  kind: ContentsKind;
  /** A line under the name, for rows that say what their money is for. */
  detail?: string | null;
  /** Why the row's amount is not the payday's, where the two differ. */
  note?: string;
  /** The card a row's money is for. */
  card?: { id: string; issuer: string; linkId: string | null };
  /** What a card's money is made of, here or on its way here, adding up to `cents`. */
  parts?: readonly CardMoneyPart[];
  /** What a transfer not made yet is for; money with no item is the rest of `cents`. */
  items?: readonly WaitingMove['items'][number][];
  chip?: string;
  code?: string | null;
  moved?: {
    fromAccountId: string;
    toAccountId: string;
    on: MovedMoney['movedOn'];
    until: MovedMoney['until'];
    isComing: boolean;
  };
  route?: {
    fromAccountId: string;
    toAccountId: string;
    codes: string[];
  };
  /** What of `cents` is money in the balance, when less: money that has not arrived is a row of the list but no part of the bar. */
  barCents?: number;
  /** Money on its way into this account for this row, already taken off its bar: shown as its own line in a worked sum. */
  comingIn?: { fromAccountId: string; cents: number }[];
  /** Where the transfer is made, one door per payday, card or list it is part of. */
  doors?: readonly WaitingMove['door'][];
}

/** Whether a row opens to what its amount is made of, on the same sheet. */
export const hasBreakdown = (row: ContentsRow) =>
  row.kind === 'card' ||
  row.kind === 'pending' ||
  row.kind === 'started' ||
  row.kind === 'waiting' ||
  row.kind === 'arriving' ||
  row.kind === 'passing' ||
  row.kind === 'moved';

/** What of a row's money is in the balance now. */
export const getBarCents = (row: ContentsRow) => row.barCents ?? row.cents;

/** What of an amount has arrived once what is on its way in is taken off; an amount below zero is all here. */
export const getArrivedCents = (cents: number, arrivingCents: number) =>
  cents < 0 ? cents : Math.max(0, cents - arrivingCents);

/** Items added up by id, in the order they first appear. */
export const mergeItems = (items: readonly WaitingMove['items'][number][]) => [
  ...items
    .reduce(
      (byId, item) =>
        byId.set(item.id, {
          ...item,
          cents: item.cents + (byId.get(item.id)?.cents ?? 0),
        }),
      new Map<string, WaitingMove['items'][number]>(),
    )
    .values(),
];

export const formatSigned = (cents: number) =>
  cents < 0 ? `−${formatCents(-cents)}` : formatCents(cents);

export const byBiggest = (rows: ContentsRow[]) =>
  [...rows].sort(
    (a, b) => getBarCents(b) - getBarCents(a) || b.cents - a.cents,
  );

const getPartLabel = (row: ContentsRow) =>
  row.chip ??
  (row.kind === 'unexplained' ? ACCOUNT_WORDS.notExplainedShort : row.name);

/**
 * Money moved in that the balance does not show yet, set on the card rows it travelled for, then on what else the
 * account holds, so free money is only short of it when nothing else can be.
 */
export function markComingIn(
  rows: readonly ContentsRow[],
  moved: readonly (MovedMoney & { cents: Cents })[],
  notInCents: Cents,
): ContentsRow[] {
  const incoming = moved.filter((move) => move.cents > 0);
  const [from] = incoming;
  const incomingIds = new Set(incoming.map((move) => move.id));
  const getCarriedCents = (row: ContentsRow) =>
    (row.parts ?? []).reduce(
      (sum, part) =>
        part.kind === 'moved' && incomingIds.has(`${part.purchaseId}-in`)
          ? sum + part.cents
          : sum,
      0,
    );
  const lines = rows.filter((row) =>
    ['held', 'counted', 'card'].includes(row.kind),
  );
  const claims = [
    ...lines.map((row) => ({ row, cap: getCarriedCents(row) })),
    ...[...lines, ...rows.filter((row) => row.kind === 'free')].map((row) => ({
      row,
      cap: getBarCents(row),
    })),
  ];
  const taken = claims.reduce<{ left: Cents; byId: Map<string, Cents> }>(
    ({ left, byId }, { row, cap }) => {
      const already = byId.get(row.id) ?? 0;
      const cents = Math.max(
        0,
        Math.min(left, cap, getBarCents(row) - already),
      );
      return {
        left: left - cents,
        byId: byId.set(row.id, already + cents),
      };
    },
    { left: notInCents, byId: new Map() },
  ).byId;
  return rows.map((row) => {
    const cents = taken.get(row.id) ?? 0;
    return cents === 0
      ? row
      : {
          ...row,
          barCents: getBarCents(row) - cents,
          comingIn: [
            ...(row.comingIn ?? []),
            { fromAccountId: from.otherAccountId, cents },
          ],
        };
  });
}

/** Money on its way in, or waiting on money that is: listed apart, so the rows above it add up to the balance. */
export const isOffBar = (row: ContentsRow) =>
  (row.kind === 'passing' ||
    row.kind === 'waiting' ||
    row.kind === 'arriving' ||
    row.kind === 'moved' ||
    // Free money wholly on its way in is still listed.
    (row.kind === 'free' && row.cents > 0)) &&
  getBarCents(row) === 0;

/** The sign an amount listed outside the balance leads with: money coming in or going out. */
export const getOffBarSign = (row: ContentsRow) => {
  if (!isOffBar(row)) return '';
  if (row.moved) return row.moved.isComing ? '+' : '−';
  if (row.kind === 'arriving') return '+';
  return row.kind === 'waiting' ? '−' : '';
};

export interface PassingThrough {
  fromAccountId: string;
  viaAccountId: string;
  toAccountId: string;
  cents: number;
  items: WaitingMove['items'];
  codes: string[];
  doors: WaitingMove['door'][];
}

/** An account sheet's "to move": its payday hops' own left, which Home shows, plus what other moves wait to send; with no hop, what its rows list. */
export const getToMoveCents = (
  hops: readonly { cents: number }[],
  waitingOut: readonly WaitingMove[],
  rows: readonly { cents: number }[],
) =>
  (hops.length === 0
    ? rows
    : [...hops, ...waitingOut.filter((move) => move.door.kind !== 'payday')]
  ).reduce((sum, entry) => sum + entry.cents, 0);

/** Money that arrives and leaves again for the same thing, taken out of both lists as one passing row, so the two never add to more than the account holds. */
export const splitPassing = (
  arriving: readonly WaitingMove[],
  leaving: readonly WaitingMove[],
  viaAccountId: string,
): {
  passing: PassingThrough[];
  arriving: WaitingMove[];
  leaving: WaitingMove[];
} => {
  const state = {
    arriving: arriving.map((move) => ({
      move,
      items: move.items.map((item) => ({ ...item })),
    })),
    leaving: leaving.map((move) => ({
      move,
      items: move.items.map((item) => ({ ...item })),
    })),
  };
  const passing = state.leaving.flatMap((out) =>
    state.arriving.flatMap((into) => {
      const shared = out.items.flatMap((item) => {
        const other = into.items.find((entry) => entry.id === item.id);
        const cents = Math.min(item.cents, other?.cents ?? 0);
        if (other === undefined || cents <= 0) return [];
        item.cents -= cents;
        other.cents -= cents;
        return [{ id: item.id, name: item.name, cents }];
      });
      return shared.length === 0
        ? []
        : [
            {
              fromAccountId: into.move.otherAccountId,
              viaAccountId,
              toAccountId: out.move.otherAccountId,
              cents: shared.reduce((sum, item) => sum + item.cents, 0),
              items: shared,
              codes: [into.move.code, out.move.code].flatMap((code) =>
                code === null ? [] : [code],
              ),
              doors: [into.move.door, out.move.door],
            },
          ];
    }),
  );
  const rest = (list: typeof state.arriving) =>
    list.flatMap(({ move, items }) => {
      const kept = items.filter((item) => item.cents > 0);
      const cents = kept.reduce((sum, item) => sum + item.cents, 0);
      return cents === 0 ? [] : [{ ...move, items: kept, cents }];
    });
  const groups = passing.reduce((map, entry) => {
    const key = `${entry.fromAccountId}>${entry.toAccountId}`;
    const found = map.get(key);
    return map.set(
      key,
      found === undefined
        ? entry
        : {
            ...found,
            cents: found.cents + entry.cents,
            items: mergeItems([...found.items, ...entry.items]),
            codes: [...new Set([...found.codes, ...entry.codes])],
            doors: [...found.doors, ...entry.doors],
          },
    );
  }, new Map<string, PassingThrough>());
  return {
    passing: [...groups.values()],
    arriving: rest(state.arriving),
    leaving: rest(state.leaving),
  };
};

/** One colour for each part drawn, never shared: a part keeps the colour its place gives it, or takes the next free one. */
const giveSlots = (drawn: ContentsRow[], rows: ContentsRow[]) =>
  drawn.reduce((slots, row) => {
    const taken = new Set(slots.values());
    const wanted = rows.indexOf(row) % MAX_PARTS;
    const free = Array.from(
      { length: MAX_PARTS },
      (_, step) => (wanted + step) % MAX_PARTS,
    ).find((slot) => !taken.has(slot));
    return free === undefined ? slots : slots.set(row.id, free);
  }, new Map<string, number>());

/** The bar's parts and the rows each stands for; while amounts are hidden every row shows, unfolded, so none reads as empty. */
export const getContentsParts = (rows: ContentsRow[], isHidden: boolean) => {
  const onBar = rows
    .filter((row) => getBarCents(row) > 0)
    .sort((a, b) => getBarCents(b) - getBarCents(a));
  const isFolded = !isHidden && onBar.length > MAX_PARTS;
  const folded = isFolded ? onBar.slice(MAX_PARTS) : [];
  const kept = isHidden
    ? rows
    : [
        ...(isFolded ? onBar.slice(0, MAX_PARTS) : onBar),
        ...rows.filter(isOffBar),
      ];
  const slotOf = giveSlots(
    rows.filter((row) => kept.includes(row) && getBarCents(row) > 0),
    rows,
  );
  const keptParts = kept.map((row) => ({
    part: {
      id: row.id,
      label: getPartLabel(row),
      value: getBarCents(row),
      colourIndex:
        row.kind === 'unexplained' || isHidden
          ? null
          : (slotOf.get(row.id) ?? null),
      isFaint: row.kind === 'unexplained',
      isOffBar: isOffBar(row),
    } satisfies SegmentedBarPart,
    rows: [row],
  }));
  const foldedParts =
    folded.length === 0
      ? []
      : [
          {
            part: {
              id: SMALLER_ID,
              label: ACCOUNT_WORDS.smaller(folded.length),
              value: folded.reduce((sum, row) => sum + getBarCents(row), 0),
              colourIndex: null,
            } satisfies SegmentedBarPart,
            rows: folded,
          },
        ];
  const below = isHidden ? [] : byBiggest(rows.filter((row) => row.cents < 0));
  const belowParts =
    below.length === 0
      ? []
      : [
          {
            part: {
              id: BELOW_ID,
              label: ACCOUNT_WORDS.belowZero(below.length),
              value: below.reduce((sum, row) => sum + row.cents, 0),
              colourIndex: null,
            } satisfies SegmentedBarPart,
            rows: below,
          },
        ];
  return [...keptParts, ...foldedParts, ...belowParts];
};

/** What still has to come into an account that is below zero or holds less than the plan counts: the larger shortfall, less moves recorded into it that have not arrived. `shortCents` is null when nothing is left to move. */
export function getMoveInNeed({
  level,
  balanceCents,
  gapCents,
  nettedCents,
  onWayCents,
}: {
  level: Level;
  balanceCents: Cents;
  /** 0 when there is none, or the person said to use the balance. */
  gapCents: Cents;
  /** The part of `onWayCents` the gap already counts as arrived; a move of free money is never in it. */
  nettedCents: Cents;
  onWayCents: Cents;
}): { shortCents: Cents | null; isCovered: boolean } {
  const belowCents = Math.max(0, -balanceCents);
  const gapLeft =
    gapCents > 0 ? gapCents - Math.max(0, onWayCents - nettedCents) : 0;
  const belowLeft = belowCents > 0 ? belowCents - onWayCents : 0;
  const leftCents = Math.max(gapLeft, belowLeft, 0);
  // A move recorded at Plan writes nothing, so none is offered there.
  return {
    shortCents: level === 'plan' || leftCents === 0 ? null : leftCents,
    isCovered: (gapCents > 0 || belowCents > 0) && leftCents === 0,
  };
}
