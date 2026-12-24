import { FieldValue, type Transaction } from 'firebase-admin/firestore';

import { toTickRef } from '../../engine/payTransfers.js';
import { getDayTransfers, type DayMovesInput } from '../../engine/moveTick.js';
import { toSealedPayload } from '../../engine/purchases.js';
import { openMove, type ReadSealed } from '../../engine/openDocs.js';
import { getUndoCardPaymentMoveId } from '../../engine/pairing.js';
import type {
  CardPaymentSealed,
  MoveDoc,
  OpenPurchase,
  PurchaseSealed,
} from '../../runwayTypes.js';
import { getPlan, getDayWindow } from './moveInput.js';
import { getWholePairs, planTickExits } from './moveCover.js';
import { openFor, planDoc, sealFor, type PassContext } from './passKit.js';

/**
 * Reads, before the transaction's first write, the card payment a purchase leaving its pair carries, and returns the write that takes it back: the move that reverses it, unless that already exists. Resolves with null when the payment it names is gone, for the caller to refuse.
 */
export async function readPairExit(
  transaction: Transaction,
  ctx: PassContext,
  purchase: Pick<OpenPurchase, 'cardPaymentMoveId'>,
  now: number,
): Promise<(() => void) | null> {
  const paymentId = purchase.cardPaymentMoveId;
  if (paymentId === null) return () => undefined;
  const reversalId = getUndoCardPaymentMoveId(paymentId);
  const [payment, reversal] = await Promise.all([
    transaction.get(planDoc(ctx, `moves/${paymentId}`)),
    transaction.get(planDoc(ctx, `moves/${reversalId}`)),
  ]);
  if (!payment.exists) return null;
  if (reversal.exists) return () => undefined;
  const read: ReadSealed = async <T extends object>(sealed: unknown) =>
    openFor<T>(ctx, sealed);
  const taken = await openMove(
    { ...(payment.data() as MoveDoc), id: payment.id },
    read,
  );
  if (taken.kind !== 'cardPayment') return () => undefined;
  const sealed = sealFor(ctx, {
    amountCents: taken.payload.amountCents,
    covers: taken.payload.covers ?? 'full',
  } satisfies CardPaymentSealed);
  return () =>
    transaction.set(planDoc(ctx, `moves/${reversalId}`), {
      id: reversalId,
      kind: 'cardPayment',
      date: taken.date,
      refId: taken.refId,
      reversesMoveId: taken.id,
      createdAt: now,
      sealed,
    } satisfies MoveDoc);
}

export interface PairState {
  moves: DayMovesInput;
  /** Every purchase as it stands in this run, pairs made earlier in it included. */
  purchases: readonly OpenPurchase[];
}

/** Reads, before the first write, what the purchase leaving its pair does to the payday ticks, and returns the writes: each transfer what is still paired no longer covers is unticked, and a tick that still holds moves its record to a pair that stays. */
export async function readTickExit(
  transaction: Transaction,
  ctx: PassContext,
  purchase: OpenPurchase,
  getState: () => Promise<PairState>,
): Promise<{ unticked: string[]; write: (now: number) => void }> {
  const none = { unticked: [], write: () => undefined };
  if (!purchase.pairedWithId && !purchase.tickedDayKey) {
    return none;
  }
  const { moves, purchases } = await getState();
  const partner = purchases.find((other) => other.id === purchase.pairedWithId);
  const isMoneyIn = purchase.amountCents < 0;
  const into = isMoneyIn ? purchase : partner;
  if (into === undefined) return none;
  const ids = [purchase.id, purchase.pairedWithId];
  const rest = getWholePairs(purchases).filter(
    (pair) => !ids.includes(pair.out.id) && !ids.includes(pair.into.id),
  );
  const plan = getPlan(ctx, moves);
  const exits = planTickExits(
    {
      into,
      fromAccountId: (isMoneyIn ? partner : purchase)?.accountId ?? null,
    },
    rest,
    ({ dayKey, lineId }) => {
      const hop = getDayTransfers(moves, plan, dayKey).find(
        (transfer) => transfer.lineId === lineId,
      );
      return hop
        ? { cents: hop.cents, window: getDayWindow(moves, dayKey), hop }
        : null;
    },
  );
  const days = await Promise.all(
    exits.map((exit) =>
      transaction.get(planDoc(ctx, `days/${exit.tick.dayKey}`)),
    ),
  );
  const found = exits.filter((_, index) => days[index].exists);
  return {
    unticked: found
      .filter((exit) => exit.isShort)
      .map((exit) => `${exit.tick.dayKey} ${exit.tick.lineId}`),
    write: (now) =>
      found.forEach(({ tick, isShort, clear, handTo }) => {
        if (isShort) {
          transaction.update(planDoc(ctx, `days/${tick.dayKey}`), {
            doneLineIds: FieldValue.arrayRemove(tick.lineId),
          });
        }
        [
          ...clear.map((holder) => ({ holder, tickedDayKey: null })),
          ...(handTo === null
            ? []
            : [
                {
                  holder: handTo,
                  tickedDayKey: toTickRef(tick.dayKey, tick.lineId),
                },
              ]),
        ].forEach(({ holder, tickedDayKey }) =>
          transaction.update(planDoc(ctx, `purchases/${holder.id}`), {
            updatedAt: Math.max(now, holder.updatedAt + 1),
            sealed: sealFor(ctx, {
              ...toSealedPayload(holder),
              tickedDayKey,
            } satisfies PurchaseSealed),
          }),
        );
      }),
  };
}
