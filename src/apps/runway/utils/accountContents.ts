import type { SegmentedBarPart } from '@/components/SegmentedBar';
import { formatCents } from '@/utils/moneyUtils';
import { ACCOUNT_WORDS } from '@apps/runway/constants';
import type {
  CardMoneyPart,
  WaitingMove,
} from '@apps/runway/engine/accountShares';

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
  | 'passing';

export interface ContentsRow {
  id: string;
  name: string;
  emoji: string | null;
  cents: number;
  kind: ContentsKind;
  /** A line under the name, for rows that say what their money is for. */
  detail?: string | null;
  /** Why the row is here, when its kind's own line would be untrue. */
  why?: string;
  /** The card a row's money is for. */
  card?: { id: string; issuer: string; linkId: string | null };
  /** What a card's money is made of, here or on its way here, adding up to `cents`. */
  parts?: readonly CardMoneyPart[];
  /** What a transfer not made yet is for; money with no item is the rest of `cents`. */
  items?: readonly WaitingMove['items'][number][];
  /** The transfer was ticked off and no balance shows it yet. */
  isSent?: boolean;
  chip?: string;
  code?: string | null;
  route?: {
    fromAccountId: string;
    toAccountId: string;
    codes: string[];
  };
  /** What of `cents` is money in the balance, when less: money that has not arrived is a row of the list but no part of the bar. */
  barCents?: number;
  /** Money on its way into this account for this row, already taken off its bar: shown as its own line in a worked sum. */
  comingIn?: { rowId: string; cents: number }[];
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
  row.kind === 'passing';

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

/** Money on its way in, or waiting on money that is: listed apart, so the rows above it add up to the balance. */
export const isOffBar = (row: ContentsRow) =>
  (row.kind === 'passing' ||
    row.kind === 'waiting' ||
    row.kind === 'arriving') &&
  getBarCents(row) === 0;

export interface PassingThrough {
  fromAccountId: string;
  viaAccountId: string;
  toAccountId: string;
  cents: number;
  items: WaitingMove['items'];
  codes: string[];
  doors: WaitingMove['door'][];
}

/** Money that arrives and leaves again for the same thing, taken out of both lists as one passing row, so the two never add to more than the account holds. What a transfer already made brings or takes on stays whole on both sides, as the account it left says it, and `throughCents` is what of it goes on. */
export const splitPassing = (
  arriving: readonly WaitingMove[],
  leaving: readonly WaitingMove[],
  viaAccountId: string,
): {
  passing: PassingThrough[];
  arriving: WaitingMove[];
  /** What arrives less everything that goes on. */
  staying: WaitingMove[];
  leaving: WaitingMove[];
  throughCents: number;
} => {
  const state = {
    arriving: arriving.map((move) => ({
      move,
      items: move.items.map((item) => ({ ...item, throughCents: 0 })),
    })),
    leaving: leaving.map((move) => ({
      move,
      items: move.items.map((item) => ({ ...item, throughCents: 0 })),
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
        if (into.move.isSent || out.move.isSent) {
          item.throughCents += cents;
          other.throughCents += cents;
          return [];
        }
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
  const rest = (
    list: readonly { move: WaitingMove; items: WaitingMove['items'] }[],
  ) =>
    list.flatMap(({ move, items }) => {
      const kept = items
        .filter((item) => item.cents > 0)
        .map(({ id, name, cents }) => ({ id, name, cents }));
      const cents = kept.reduce((sum, item) => sum + item.cents, 0);
      return cents === 0 ? [] : [{ ...move, items: kept, cents }];
    });
  const withThrough = ({ move, items }: (typeof state.arriving)[number]) => ({
    move,
    items: items.map((item) => ({
      ...item,
      cents: item.cents + item.throughCents,
    })),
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
    arriving: rest(state.arriving.map(withThrough)),
    staying: rest(state.arriving),
    leaving: rest(state.leaving.map(withThrough)),
    throughCents: state.leaving
      .flatMap((entry) => entry.items)
      .reduce((sum, item) => sum + item.throughCents, 0),
  };
};

/** The bar's parts and the rows each stands for; while amounts are hidden every row shows, unfolded, so none reads as empty. */
export const getContentsParts = (rows: ContentsRow[], isHidden: boolean) => {
  const slotOf = new Map(rows.map((row, index) => [row.id, index]));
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
  const keptParts = kept.map((row) => ({
    part: {
      id: row.id,
      label: getPartLabel(row),
      value: getBarCents(row),
      colourIndex:
        row.kind === 'unexplained' ? null : (slotOf.get(row.id) ?? null),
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
