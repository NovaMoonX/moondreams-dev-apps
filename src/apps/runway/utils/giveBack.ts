import { applyLineEdits, getRemainder } from '@apps/runway/engine/differences';
import type { EffectiveSplit } from '@apps/runway/engine/correct';
import { PRIORITIES } from '@apps/runway/engine/engineConstants';
import type {
  Cents,
  DateOnly,
  OpenMove,
  OpenRecord,
  PlanItemDoc,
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
}

/** What has been put into each item, or paid for it from Free to Spend, since the day was confirmed. */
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
      if (move.kind === 'billPaid' && move.refId !== null) {
        const id = move.refId;
        return {
          ...sums,
          [id]: (sums[id] ?? 0) + move.payload.fromFreeCents,
        };
      }
      return sums;
    }, {});
  return result;
};

/**
 * The amounts that give back what a short pay took, now that more of it came: bills first, then
 * Musts, Shoulds and Wants. Only what the correction would otherwise add to Free to Spend is given,
 * and nothing to an item that is gone or was made up since.
 */
export function getGiveBack({
  base,
  proposed,
  arrivedCents,
  edits,
  items,
  moves,
  today,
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
    }>(
      (acc, line) => {
        const cut = Math.max(0, (planned.get(line.lineId) ?? 0) - line.cents);
        const covered = Math.min(cut, acc.madeUp[line.itemId] ?? 0);
        const give = Math.max(0, Math.min(cut - covered, acc.left));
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
        };
      },
      {
        back: {},
        left: available,
        madeUp: getMadeUp(moves, proposed.createdAt),
      },
    );
  return back;
}
