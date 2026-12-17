import type { SegmentedBarPart } from '@/components/SegmentedBar';
import { formatCents } from '@/utils/moneyUtils';
import { ACCOUNT_WORDS } from '@apps/runway/constants';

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
  | 'arriving';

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
  /** The transfer a 'waiting' or 'arriving' row stands for, drawn as two logos with an arrow, and its memo code when it has one. */
  route?: { fromAccountId: string; toAccountId: string; code: string | null };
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
  row.kind === 'unexplained' ? ACCOUNT_WORDS.notExplainedShort : row.name;

/** The bar's parts and the rows each stands for: biggest first with the small ones folded into one and the ones below zero gathered into one part the bar leaves out, or every row in plan order with nothing folded while amounts are hidden, since leaving one out would say it is empty or below zero. */
export const getContentsParts = (rows: ContentsRow[], isHidden: boolean) => {
  const ordered = isHidden
    ? rows
    : [...rows.filter((row) => getBarCents(row) > 0)].sort(
        (a, b) => getBarCents(b) - getBarCents(a),
      );
  const isFolded = !isHidden && ordered.length > MAX_PARTS;
  const kept = isFolded ? ordered.slice(0, MAX_PARTS) : ordered;
  const folded = isFolded ? ordered.slice(MAX_PARTS) : [];
  const keptParts = kept.map((row, index) => ({
    part: {
      id: row.id,
      label: getPartLabel(row),
      value: getBarCents(row),
      colourIndex: row.kind === 'unexplained' ? null : index,
      isFaint: row.kind === 'unexplained',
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
