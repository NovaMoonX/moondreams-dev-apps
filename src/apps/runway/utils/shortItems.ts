import type { BillCover } from '@apps/runway/engine/billCover';
import type { DateOnly, Cents } from '@apps/runway/types';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import { groupShortsByItem } from '@apps/runway/utils/homeCards';
import { getHomeHorizonShort } from '@apps/runway/utils/lookaheadText';

export interface ShortRow {
  itemId: string;
  name: string;
  shortCents: Cents;
  on: DateOnly;
  isHorizon: boolean;
  source: 'pay' | 'bill' | 'horizon';
}

interface ShortItemsInput {
  today: DateOnly;
  lookahead: Lookahead | null;
  billCover: Pick<BillCover, 'payments'> | null;
  comingDays: readonly { on: DateOnly }[];
}

/** Everything Home's cards call short, one row per item, soonest source first; empty until the plan has been walked. */
export function selectShortItems({
  today,
  lookahead,
  billCover,
  comingDays,
}: ShortItemsInput): ShortRow[] {
  if (lookahead === null) return [];
  const nextPayOn =
    comingDays.find((day) => day.on >= today)?.on ?? Number.POSITIVE_INFINITY;
  const fromPays = groupShortsByItem(lookahead.problems).map(
    (short): ShortRow => ({
      itemId: short.itemId,
      name: short.name,
      shortCents: short.firstShortBy,
      on: short.firstOn,
      isHorizon: short.isCost,
      source: 'pay',
    }),
  );
  const fromBills = (billCover?.payments ?? []).flatMap(
    (payment): ShortRow[] =>
      payment.shortCents > 0 && payment.payOn < nextPayOn
        ? [
            {
              itemId: payment.billId,
              name: payment.name,
              shortCents: payment.shortCents,
              on: payment.dueOn,
              isHorizon: false,
              source: 'bill',
            },
          ]
        : [],
  );
  const fromHorizon = getHomeHorizonShort(lookahead, today).map(
    (short): ShortRow => ({
      itemId: short.itemId,
      name: short.name,
      shortCents: short.shortCents,
      on: short.dueOn,
      isHorizon: true,
      source: 'horizon',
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
