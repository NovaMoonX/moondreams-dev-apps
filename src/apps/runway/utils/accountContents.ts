import type { SegmentedBarPart } from '@/components/SegmentedBar';
import { formatCents } from '@/utils/moneyUtils';
import { ACCOUNT_WORDS } from '@apps/runway/constants';
import type { WaitingMove } from '@apps/runway/engine/accountShares';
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
  /** The card a 'card' row stands for, so it leads with its bank's logo and opens its sheet. */
  card?: { id: string; issuer: string; linkId: string | null };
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
  comingIn?: { fromAccountId: string; cents: number }[];
  /** Opens where the transfer is listed, or null when nothing opens it. */
  open?: (() => void) | null;
}

const getBarCents = (row: ContentsRow) => row.barCents ?? row.cents;

export const formatSigned = (cents: number) =>
  cents < 0 ? `−${formatCents(-cents)}` : formatCents(cents);

export const byBiggest = (rows: ContentsRow[]) =>
  [...rows].sort((a, b) => b.cents - a.cents);

const getPartLabel = (row: ContentsRow) =>
  row.kind === 'unexplained'
    ? ACCOUNT_WORDS.notExplainedShort
    : (row.chip ?? row.name);

const isOffBar = (row: ContentsRow) =>
  (row.kind === 'passing' ||
    row.kind === 'waiting' ||
    row.kind === 'arriving') &&
  getBarCents(row) === 0;

export interface PassingThrough {
  fromAccountId: string;
  viaAccountId: string;
  toAccountId: string;
  cents: number;
  names: string[];
  codes: string[];
  door: WaitingMove['door'];
}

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
              names: shared.map((item) => item.name).filter(Boolean),
              codes: [into.move.code, out.move.code].flatMap((code) =>
                code === null ? [] : [code],
              ),
              door: into.move.door,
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
            names: [...new Set([...found.names, ...entry.names])],
            codes: [...new Set([...found.codes, ...entry.codes])],
          },
    );
  }, new Map<string, PassingThrough>());
  return {
    passing: [...groups.values()],
    arriving: rest(state.arriving),
    leaving: rest(state.leaving),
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

/** What still has to come into an account that is below zero or holds less than the plan counts: the larger shortfall, less moves recorded into it that have not arrived. `shortCents` is null when nothing is left to move. */
export function getMoveInNeed({
  level,
  balanceCents,
  gapCents,
  isGapNetted,
  onWayCents,
}: {
  level: Level;
  balanceCents: Cents;
  /** 0 when there is none, or the person said to use the balance. */
  gapCents: Cents;
  /** The gap already has waiting moves taken off (Free to Spend from the bank). */
  isGapNetted: boolean;
  onWayCents: Cents;
}): { shortCents: Cents | null; isCovered: boolean } {
  const belowCents = Math.max(0, -balanceCents);
  const gapLeft = gapCents > 0 ? gapCents - (isGapNetted ? 0 : onWayCents) : 0;
  const belowLeft = belowCents > 0 ? belowCents - onWayCents : 0;
  const leftCents = Math.max(gapLeft, belowLeft, 0);
  // A move recorded at Plan writes nothing, so none is offered there.
  return {
    shortCents: level === 'plan' || leftCents === 0 ? null : leftCents,
    isCovered: (gapCents > 0 || belowCents > 0) && leftCents === 0,
  };
}
