import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { getEffectiveSplit } from '@apps/runway/engine/correct';
import { toDayKey } from '@apps/runway/engine/dates';
import type {
  OpenDay,
  OpenMove,
  OpenRecord,
  OpenVersion,
} from '@apps/runway/types';

import type { RecapMovement } from './types';

type Effect = Pick<RecapMovement, 'key' | 'cents' | 'kind' | 'action'>;

// A move between two items, or from outside the plan, leaves Free to Spend where it was.
const readMove = (move: OpenMove): Effect | null => {
  if (move.kind === 'billPaid' || move.kind === 'costPaid') {
    const { fromFreeCents, amountCents } = move.payload;
    const isFromItem = move.kind === 'costPaid' && move.payload.mark !== 'item';
    if (!move.refId || isFromItem) return null;
    return {
      key: move.refId,
      cents: -Math.min(Math.max(0, fromFreeCents), amountCents),
      kind: move.kind,
      action: { door: 'bill', itemId: move.refId },
    };
  }
  if (move.kind !== 'transfer' || move.payload.isOutside) return null;
  const { fromId, toId, cents } = move.payload;
  if ((fromId === null) === (toId === null)) return null;
  return {
    key: fromId ?? toId ?? '',
    cents: toId === null ? cents : -cents,
    kind: 'transfer',
    action: { door: 'history' },
  };
};

/** What the person's recorded moves and confirmed pays did to Free to Spend, one entry each. Purchases are read by the recap itself. */
export function toRecapMovements(
  moves: readonly OpenMove[],
  records: readonly OpenRecord[],
  days: readonly OpenDay[],
  versions: readonly OpenVersion[],
): RecapMovement[] {
  const names = new Map(
    [...versions]
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((version) => [version.itemId, version.payload.name]),
  );
  const movesById = new Map(moves.map((move) => [move.id, move]));
  const fromMoves = moves.flatMap((move): RecapMovement[] => {
    const original = move.reversesMoveId
      ? movesById.get(move.reversesMoveId)
      : move;
    const effect = original ? readMove(original) : null;
    if (!effect) return [];
    const name = names.get(effect.key);
    if (name === undefined) return [];
    const cents = move.reversesMoveId ? -effect.cents : effect.cents;
    return [
      {
        ...effect,
        cents,
        name,
        createdAt: move.createdAt,
        moveId: move.id,
        reversesId: move.reversesMoveId,
      },
    ];
  });

  const getStayedFree = (dayRecords: readonly OpenRecord[]) => {
    const split = getEffectiveSplit(dayRecords);
    if (!split) return 0;
    return split.lines.reduce(
      (left, line) => (line.repaysFree ? left : left - line.cents),
      split.arrivedCents,
    );
  };
  const fromPays = days.flatMap((day) => {
    const own = records
      .filter((record) => record.dayId === day.id)
      .sort((a, b) => a.createdAt - b.createdAt);
    return own.map((record, index): RecapMovement => ({
      createdAt: record.createdAt,
      key: day.id,
      cents:
        getStayedFree(own.slice(0, index + 1)) -
        getStayedFree(own.slice(0, index)),
      kind: record.kind === 'correction' ? 'correction' : 'pay',
      name: formatDateOrdinalUTC(day.expectedOn),
      action: { door: 'day', dayKey: toDayKey(day.payLineId, day.expectedOn) },
    }));
  });
  return [...fromMoves, ...fromPays].filter((movement) => movement.cents !== 0);
}
