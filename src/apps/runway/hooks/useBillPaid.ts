import { useMemo, useRef, useState } from 'react';

import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { useNow } from '@/hooks/useNow';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  selectBillCover,
  selectSpokenFree,
} from '@apps/runway/store/selectors/billCoverSelectors';
import { store, useAppSelector } from '@/store';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { selectLookahead } from '@apps/runway/store/selectors/lookaheadSelectors';
import {
  getLateDueOns,
  getLateMarked,
  isDueDateNeeded,
} from '@apps/runway/utils/lateBill';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { describePaidEffect, isLeftOver } from '@apps/runway/utils/billFill';
import { readHandMark, readPaidEffect } from '@apps/runway/utils/paidPreview';
import {
  CHECKLIST_R3_WORDS,
  CHECKLIST_WORDS,
  ITEM_SHEET_R2_WORDS,
  LATE_BILL_WORDS,
  PAID_HISTORY_WORDS,
} from '@apps/runway/constants';
import type { BillPayment } from '@apps/runway/engine/demands';
import type { Cents, WrittenPaidMark } from '@apps/runway/types';
import { countMarks } from '@apps/runway/engine/progress';
import { inTurn } from '@apps/runway/hooks/paidQueue';
import { unmatchPurchaseFromBill } from '@apps/runway/hooks/useAutoPay';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { readPurchaseNow } from '@apps/runway/store/actions/purchaseActions';
import {
  markBillPaid,
  undoBillPaid,
} from '@apps/runway/store/actions/moveActions';
import {
  selectBillPayments,
  selectIsMovesLoaded,
  selectIsRecordsReady,
} from '@apps/runway/store/selectors/runwaySelectors';

/** A payment whose bill varies is marked with what it came to, so it never records the planned figure. */
export const needsPaidAmount = (payment: BillPayment | null) =>
  payment !== null && payment.ranged !== null;

/** What marking a payment paid today, in full, does, worked out once per change of the figures; null where there is nothing to mark or the bill varies. */
export function useMarkEffect(billId: string, dueOn: number | null) {
  const today = todayAsUtcDate(useNow(60_000));
  const payments = useAppSelector((state) => selectBillPayments(state, today));
  const freeCents = useAppSelector(selectSpokenFree);
  const cover = useAppSelector(selectBillCover);
  return useMemo(() => {
    const payment = payments[billId]?.find((entry) => entry.dueOn === dueOn);
    if (!payment || payment.paid !== null || needsPaidAmount(payment))
      return null;
    return readPaidEffect(
      store.getState(),
      today,
      [{ billId, payment, amountCents: payment.totalCents }],
      { payments, freeCents, cover },
    );
  }, [billId, dueOn, today, payments, freeCents, cover]);
}

const readIsNamed = (
  billId: string,
  dueOn: number,
  effect: ReturnType<typeof readPaidEffect>,
) => {
  const state = store.getState();
  const today = todayAsUtcDate();
  return (
    effect.uses.length > 0 ||
    effect.unheld.length > 0 ||
    isDueDateNeeded(
      getLateDueOns(selectLookahead(state, today), billId, today),
      getLateMarked(
        selectBillPayments(state, today)[billId] ?? [],
        state.runway.moves,
        today,
      ),
      dueOn,
      today,
    )
  );
};

/** Records a bill's payment paid today, at `amountCents` when given; resolves with what it wrote, or null when the payment was already paid. */
export async function markPaymentPaid(
  uid: string,
  billId: string,
  billName: string,
  payment: BillPayment,
  moves: Parameters<typeof countMarks>[0],
  amountCents: Cents = payment.totalCents,
) {
  const encryption = await getRunwayEncryption(uid);
  const input = readHandMark(
    store.getState(),
    todayAsUtcDate(),
    billId,
    payment,
    amountCents,
    moves,
  );
  const written = await inTurn(() =>
    markBillPaid(uid, encryption, { ...input, billName }),
  );
  return written;
}

/** Takes a payment's paid mark back, and the charge that settled it with it; resolves false when it had already been taken back. */
export async function undoPaymentPaid(
  uid: string,
  billId: string,
  billName: string,
  paid: Omit<WrittenPaidMark, 'billId'>,
) {
  const state = store.getState();
  const move = state.runway.moves.find((entry) => entry.id === paid.moveId);
  const purchaseId =
    move?.kind === 'billPaid' ? (move.payload.auto?.purchaseId ?? null) : null;
  const encryption = await getRunwayEncryption(uid);
  const loaded =
    purchaseId === null
      ? null
      : ([...state.runway.purchases, ...state.runway.needsHome].find(
          (entry) => entry.id === purchaseId,
        ) ?? (await readPurchaseNow(uid, encryption, purchaseId)));
  const purchase =
    loaded?.billRef?.billId === billId && loaded.billRef.dueOn === paid.dueOn
      ? loaded
      : null;
  if (purchase) {
    await unmatchPurchaseFromBill(uid, purchase, billName);
    return true;
  }
  const isWritten = await inTurn(() =>
    undoBillPaid(
      uid,
      encryption,
      {
        moveId: paid.moveId,
        billId,
        dueOn: paid.dueOn,
        amountCents: paid.amountCents,
        paidOn: paid.paidOn,
        fromFreeCents: paid.fromFreeCents,
        cardId: paid.cardId ?? null,
      },
      billName,
    ),
  );
  return isWritten;
}

interface UseBillPaidOptions {
  billId: string;
  billName: string;
  payment: BillPayment | null;
  /** Runs after a mark, so a checklist can tick the line it came from. */
  onMarked?: () => void;
  /** Runs as the write begins, before the lists can move on to the next payment. */
  onMarking?: () => void;
  /** Runs after an undo, so a checklist can untick the line it marked. */
  onUndone?: () => void;
  /** A tick that an Undo toast can take back, so it asks no confirm unless it takes Free to Spend below zero. */
  isQuick?: boolean;
  /** The confirm's title, in place of "Mark … paid". */
  confirmTitle?: string;
  /** Confirms even when the mark changes nothing else, for a payment picked over another. */
  isAlwaysAsked?: boolean;
}

/** Marks a bill's payment paid, ahead of its due date or not, or takes the mark back; `isReady` is false until the ledger has loaded. */
export function useBillPaid({
  billId,
  billName,
  payment,
  onMarked,
  onMarking,
  onUndone,
  isQuick = false,
  confirmTitle,
  isAlwaysAsked = false,
}: UseBillPaidOptions) {
  const { user } = useAuth();
  const { confirm } = useActionModal();
  const mask = useMaskedText();
  const { isHidden } = useValuesHidden();
  const { addToast } = useToast();
  const moves = useAppSelector((state) => state.runway.moves);
  const isLedgerReady = useAppSelector(
    (state) => selectIsMovesLoaded(state) && selectIsRecordsReady(state),
  );
  const [isBusy, setIsBusy] = useState(false);
  const isBusyRef = useRef(false);

  const run = async <T>(
    task: (uid: string) => Promise<T>,
    failure: string,
  ): Promise<{ value: T } | null> => {
    if (!user || isBusyRef.current) return null;
    if (!navigator.onLine) {
      addToast({
        title: failure,
        description: CHECKLIST_R3_WORDS.needsConnection,
        type: 'error',
      });
      return null;
    }
    isBusyRef.current = true;
    setIsBusy(true);
    try {
      const value = await task(user.uid);
      return { value };
    } catch (error) {
      addToast({
        title: failure,
        description:
          !navigator.onLine ||
          /offline|unavailable/i.test(
            error instanceof Error ? error.message : '',
          )
            ? CHECKLIST_R3_WORDS.needsConnection
            : getErrorMessage(error, 'Nothing was changed.'),
        type: 'error',
      });
      return null;
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
    }
  };

  /** Resolves with what was written (null when the payment was already paid), or null when nothing was done. A bill that varies writes only with what it came to, which the person gave in a sheet that already said what comes out of Free to Spend. */
  const markWritten = async (
    amountCents?: Cents,
  ): Promise<{
    mark: WrittenPaidMark | null;
    effect: ReturnType<typeof readPaidEffect>;
    isNamed: boolean;
  } | null> => {
    if (!payment || payment.paid) return null;
    if (amountCents === undefined && needsPaidAmount(payment)) return null;
    const effect = readPaidEffect(store.getState(), todayAsUtcDate(), [
      { billId, payment, amountCents: amountCents ?? payment.totalCents },
    ]);
    const isNamed = readIsNamed(billId, payment.dueOn, effect);
    const lines = describePaidEffect(
      effect,
      (cents) => mask(formatCentsShort(cents)),
      { isDone: false, isHidden },
    );
    if (
      (isAlwaysAsked || lines.length > 0) &&
      // A one-tap mark asks only before it would take Free to Spend below zero.
      (!isQuick || isLeftOver(effect, false)) &&
      amountCents === undefined
    ) {
      const isConfirmed = await confirm({
        title: confirmTitle ?? `Mark ${billName} paid`,
        message:
          lines.map((line) => `${line}.`).join(' ') ||
          ITEM_SHEET_R2_WORDS.nothingElse,
        confirmText: isNamed
          ? LATE_BILL_WORDS.markPaid(formatDateOrdinalUTC(payment.dueOn))
          : CHECKLIST_WORDS.markPaid,
      });
      if (!isConfirmed) return null;
    }
    onMarking?.();
    const done = await run(async (uid) => {
      const written = await markPaymentPaid(
        uid,
        billId,
        billName,
        payment,
        moves,
        amountCents,
      );
      onMarked?.();
      return written;
    }, `${billName} was not marked paid`);
    return done === null ? null : { mark: done.value, effect, isNamed };
  };

  const mark = async (amountCents?: Cents) =>
    (await markWritten(amountCents)) !== null;

  const undo = async () => {
    const done = await run(async (uid) => {
      const paid = payment?.paid ?? null;
      if (!paid) return false;
      const isWritten = await undoPaymentPaid(uid, billId, billName, paid);
      if (isWritten) onUndone?.();
      return isWritten;
    }, `${billName} was not changed`);
    if (done !== null && !done.value)
      addToast({
        title: PAID_HISTORY_WORDS.alreadyTakenBack(billName),
        type: 'info',
      });
    return done !== null && done.value;
  };

  const result = {
    isReady: isLedgerReady && payment !== null,
    isPaid: payment?.paid != null,
    needsAmount: needsPaidAmount(payment),
    isBusy,
    mark,
    markWritten,
    undo,
    getEffect: (amountCents?: Cents) =>
      readPaidEffect(
        store.getState(),
        todayAsUtcDate(),
        payment
          ? [
              {
                billId,
                payment,
                amountCents: amountCents ?? payment.totalCents,
              },
            ]
          : [],
      ),
  };
  return result;
}
