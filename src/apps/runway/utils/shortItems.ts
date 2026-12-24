import type { DateOnly, Cents } from '@apps/runway/types';
import type { HorizonShort, Lookahead } from '@apps/runway/engine/lookahead';
import {
  groupShortsByItem,
  type BillShort,
} from '@apps/runway/utils/homeCards';
import {
  dropBillPayShorts,
  getHomeHorizonShort,
} from '@apps/runway/utils/lookaheadText';

export interface ShortRow {
  itemId: string;
  name: string;
  shortCents: Cents;
  on: DateOnly;
  isHorizon: boolean;
  source: 'pay' | 'bill' | 'horizon';
  /** A Horizon payment Free to Spend can't front, which has its own cause to say. */
  fronted?: Extract<HorizonShort, { kind: 'fronted' }>;
}

interface ShortItemsInput {
  today: DateOnly;
  lookahead: Lookahead | null;
  /** From `useBillShorts`, so a bill's figure here is the one Home and Bills say. */
  billShorts: readonly BillShort[];
}

/** Everything Home's cards call short, one row per item, soonest source first; empty until the plan has been walked. */
export function selectShortItems({
  today,
  lookahead,
  billShorts,
}: ShortItemsInput): ShortRow[] {
  if (lookahead === null) return [];
  const fromPays = groupShortsByItem(dropBillPayShorts(lookahead.problems)).map(
    (short): ShortRow => ({
      itemId: short.itemId,
      name: short.name,
      shortCents: short.firstShortBy,
      on: short.firstOn,
      isHorizon: false,
      source: 'pay',
    }),
  );
  const fromBills = billShorts.map((short): ShortRow => ({
    itemId: short.itemId,
    name: short.name,
    shortCents: short.shortCents,
    on: short.openDueOn,
    isHorizon: false,
    source: 'bill',
  }));
  const fromHorizon = getHomeHorizonShort(lookahead, today).map(
    (short): ShortRow => ({
      itemId: short.itemId,
      name: short.name,
      shortCents: short.shortCents,
      on: short.dueOn,
      isHorizon: true,
      source: 'horizon',
      ...(short.kind === 'fronted' && { fronted: short }),
    }),
  );
  const rows = [...fromPays, ...fromBills, ...fromHorizon];
  return rows
    .filter(
      (row, index) =>
        rows.findIndex((other) => other.itemId === row.itemId) === index,
    )
    .map((row) => ({
      ...row,
      isHorizon: rows.some(
        (other) => other.itemId === row.itemId && other.isHorizon,
      ),
    }));
}
