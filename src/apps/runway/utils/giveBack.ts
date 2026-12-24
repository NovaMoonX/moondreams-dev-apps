import type { RootState } from '@/store';
import { applyLineEdits, getRemainder } from '@apps/runway/engine/differences';
import type { EffectiveSplit } from '@apps/runway/engine/correct';
import { PRIORITIES } from '@apps/runway/engine/engineConstants';
import { getHorizonStatus } from '@apps/runway/engine/horizonStatus';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectGoalCovers } from '@apps/runway/store/selectors/overviewSelectors';
import {
  selectBillPayments,
  selectCostPaid,
  selectEnvelopes,
  selectGoals,
  selectHorizonItems,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  Cents,
  DateOnly,
  OpenMove,
  OpenRecord,
  PlanItemDoc,
  RecordLine,
} from '@apps/runway/types';

export interface GiveBackInput {
  base: EffectiveSplit;
  /** What the day planned before the person confirmed it. */
  proposed: Extract<OpenRecord, { kind: 'proposed' }>;
  arrivedCents: Cents;
  /** The amounts the person set themselves; those are never changed. */
  edits: Readonly<Record<string, Cents>>;
  items: readonly PlanItemDoc[];
  moves: readonly OpenMove[];
  today: DateOnly;
  /** The most each line's bill, cost, goal or capped envelope can still take (`readLacks`); one not listed has no such limit. */
  lacks: Readonly<Record<string, Cents>>;
}

const getLackKey = ({
  itemId,
  costId,
}: Pick<RecordLine, 'itemId' | 'costId'>) =>
  costId ? `${itemId}|${costId}` : itemId;

/** What each bill, cost, goal or capped envelope on a confirmed day still lacks now: nothing once it is paid or full. */
export function readLacks(
  state: RootState,
  today: DateOnly,
  day: { dayId: string; on: DateOnly },
  lines: readonly RecordLine[],
): Record<string, Cents> {
  const balances = selectBalances(state);
  const billPayments = selectBillPayments(state, today);
  const goals = selectGoals(state, today);
  const envelopes = selectEnvelopes(state, today);
  const horizons = selectHorizonItems(state, today);
  const held = (itemId: string) => balances.assignedByItem[itemId] ?? 0;
  const getRoomTo = (itemId: string, mostCents: Cents) =>
    Math.max(0, mostCents - held(itemId));
  const readLack = (line: RecordLine): Cents | null => {
    const bill = billPayments[line.itemId];
    if (bill) {
      const next = bill.find((payment) => payment.dueOn >= day.on);
      return bill
        .filter(
          (payment) =>
            payment.paid === null &&
            (payment === next ||
              (payment.funded ?? []).some(
                (entry) => entry.dayKey === day.dayId,
              )),
        )
        .reduce(
          (sum, payment) =>
            sum + Math.max(0, payment.totalCents - payment.fundedCents),
          0,
        );
    }
    const goal = goals.find(({ item }) => item.id === line.itemId);
    if (goal) return getRoomTo(line.itemId, goal.version.payload.targetCents);
    const envelope = envelopes.find(({ item }) => item.id === line.itemId);
    if (envelope) {
      const max = envelope.version.payload.maxCents;
      return max === null || max === undefined
        ? null
        : getRoomTo(line.itemId, max);
    }
    const horizon = horizons.find(({ item }) => item.id === line.itemId);
    if (!horizon || !line.costId) return null;
    return getHorizonStatus(
      horizon.version.payload,
      held(line.itemId),
      today,
      selectStance(state),
      selectCostPaid(state)[line.itemId],
      balances.costPaidByItem[line.itemId] ?? 0,
      balances.costFromFreeByItem[line.itemId] ?? 0,
      selectGoalCovers(state, today)[line.itemId] ?? null,
    )
      .plan.covers.filter((cover) => cover.costId === line.costId)
      .reduce(
        (sum, cover) =>
          sum + Math.max(0, cover.totalCents - cover.coveredCents),
        0,
      );
  };
  return Object.fromEntries(
    lines.flatMap((line) => {
      const lack = readLack(line);
      return lack === null ? [] : [[getLackKey(line), lack] as const];
    }),
  );
}

/** What has been put into each item by hand since the day was confirmed. */
const getMadeUp = (moves: readonly OpenMove[], since: number) => {
  const reversed = new Set(moves.map((move) => move.reversesMoveId));
  const result = moves
    .filter(
      (move) =>
        move.createdAt > since &&
        move.reversesMoveId === null &&
        !reversed.has(move.id),
    )
    .reduce<Record<string, Cents>>((sums, move) => {
      if (move.kind === 'transfer' && move.payload.toId !== null) {
        const id = move.payload.toId;
        return { ...sums, [id]: (sums[id] ?? 0) + move.payload.cents };
      }
      return sums;
    }, {});
  return result;
};

/**
 * The amounts that give back what a short pay took, now that more of it came: bills first, then
 * Musts, Shoulds and Wants. Only what the correction would otherwise add to Free to Spend is given,
 * nothing to an item that is gone, and never more than it still lacks.
 */
export function getGiveBack({
  base,
  proposed,
  arrivedCents,
  edits,
  items,
  moves,
  today,
  lacks,
}: GiveBackInput): Record<string, Cents> {
  if (
    arrivedCents <= base.arrivedCents ||
    base.arrivedCents >= proposed.payload.expectedCents
  )
    return {};
  const available =
    getRemainder(arrivedCents, applyLineEdits(base.lines, edits, base.dayId)) -
    base.freeToSpendCents;
  const planned = new Map(
    proposed.payload.lines.map((line) => [line.lineId, line.cents]),
  );
  const open = new Map(
    items
      .filter(
        (item) =>
          item.archivedAt === null &&
          (item.endedAt === null || item.endedAt >= today),
      )
      .map((item) => [item.id, item.kind]),
  );
  const rank = (line: EffectiveSplit['lines'][number]) =>
    open.get(line.itemId) === 'bill' ? -1 : PRIORITIES.indexOf(line.tier);
  const { back } = base.lines
    .filter(
      (line) =>
        !line.repaysFree &&
        !Object.hasOwn(edits, line.lineId) &&
        open.has(line.itemId),
    )
    .sort((a, b) => rank(a) - rank(b))
    .reduce<{
      back: Record<string, Cents>;
      left: Cents;
      madeUp: Record<string, Cents>;
      lacks: Readonly<Record<string, Cents>>;
    }>(
      (acc, line) => {
        const key = getLackKey(line);
        const cut = Math.max(0, (planned.get(line.lineId) ?? 0) - line.cents);
        // A bill or a cost already counts what was put in by hand in what it lacks.
        const isOwed = open.get(line.itemId) === 'bill' || Boolean(line.costId);
        const covered = isOwed
          ? 0
          : Math.min(cut, acc.madeUp[line.itemId] ?? 0);
        const lack = acc.lacks[key] ?? Infinity;
        const give = Math.max(0, Math.min(cut - covered, lack, acc.left));
        return {
          back:
            give > 0
              ? { ...acc.back, [line.lineId]: line.cents + give }
              : acc.back,
          left: acc.left - give,
          madeUp: {
            ...acc.madeUp,
            [line.itemId]: (acc.madeUp[line.itemId] ?? 0) - covered,
          },
          lacks:
            lack === Infinity
              ? acc.lacks
              : { ...acc.lacks, [key]: lack - give },
        };
      },
      {
        back: {},
        left: available,
        madeUp: getMadeUp(moves, proposed.createdAt),
        lacks,
      },
    );
  return back;
}
