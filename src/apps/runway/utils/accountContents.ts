import type { SegmentedBarPart } from '@/components/SegmentedBar';
import { formatCents } from '@/utils/moneyUtils';
import { ACCOUNT_WORDS } from '@apps/runway/constants';
import type { WaitingMove } from '@apps/runway/engine/accountShares';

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
  /** The transfer a 'waiting', 'arriving' or 'passing' row stands for, drawn as two logos with an arrow (a passing one from where it came to where it ends), and its memo codes. */
  route?: {
    fromAccountId: string;
    toAccountId: string;
    codes: string[];
  };
  /** What of `cents` is money in the balance, when less: money that has not arrived is a row of the list but no part of the bar. */
  barCents?: number;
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

/** Money that arrives in an account and leaves it again for the same thing, taken out of both lists: what comes from one account and goes on to another is one thing passing through, not a "coming from" row and a "waiting" row that add to more than the account holds. What is left of each list is what really arrives or leaves. */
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

/** The bar's parts and the rows each stands for: biggest first with the small ones folded into one and the ones below zero gathered into one part the bar leaves out, or every row in plan order with nothing folded while amounts are hidden, since leaving one out would say it is empty or below zero. */
export const getContentsParts = (rows: ContentsRow[], isHidden: boolean) => {
  const slotOf = new Map(rows.map((row, index) => [row.id, index]));
  const ordered = isHidden
    ? rows
    : [
        ...[...rows.filter((row) => getBarCents(row) > 0)].sort(
          (a, b) => getBarCents(b) - getBarCents(a),
        ),
        ...rows.filter(isOffBar),
      ];
  const isFolded = !isHidden && ordered.length > MAX_PARTS;
  const kept = isFolded ? ordered.slice(0, MAX_PARTS) : ordered;
  const folded = isFolded ? ordered.slice(MAX_PARTS) : [];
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
