import { useRef, useState } from 'react';

import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { store, useAppSelector } from '@/store';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatCents } from '@/utils/moneyUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { describePaidEffect, getPaidEffect } from '@apps/runway/utils/billFill';
import {
  CHECKLIST_R3_WORDS,
  CHECKLIST_WORDS,
  PAID_HISTORY_WORDS,
} from '@apps/runway/constants';
import {
  getHeldFor,
  getMarkCardId,
  toMarkPayload,
} from '@apps/runway/engine/autoPayWrite';
import { stateWithMoves } from '@apps/runway/store/selectors/lateBillSelectors';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import type { BillPayment } from '@apps/runway/engine/demands';
import {
  selectBillCover,
  selectFreeToSpend,
} from '@apps/runway/store/selectors/billCoverSelectors';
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
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectBillPayments,
  selectIsMovesLoaded,
  selectIsRecordsReady,
} from '@apps/runway/store/selectors/runwaySelectors';

/** A payment whose bill varies is marked with what it came to, so it never records the planned figure. */
export const needsPaidAmount = (payment: BillPayment | null) =>
  payment !== null && payment.ranged !== null;

/** What marking these payments paid today would do to the store's figures. */
export const readPaidEffect = (
  marks: Parameters<typeof getPaidEffect>[0]['marks'],
) => {
  const state = store.getState();
  const today = todayAsUtcDate();
  const next = stateWithMoves(
    state,
    marks.map(({ billId, payment, amountCents }) => ({
      id: `paid_preview_${billId}_${payment.dueOn}`,
      kind: 'billPaid' as const,
      date: payment.dueOn,
      refId: billId,
      reversesMoveId: null,
      createdAt: today,
      payload: toMarkPayload({
        amountCents,
        fundedCents: getHeldFor(payment, amountCents),
        paidOn: today,
        cardId: null,
        auto: null,
      }),
    })),
  );
  const toSide = (source: typeof state) => ({
    payments: selectBillPayments(source, today),
    freeCents: selectFreeToSpend(source),
    cover: selectBillCover(source),
  });
  return getPaidEffect({ marks, before: toSide(state), after: toSide(next) });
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
  const state = store.getState();
  const written = await inTurn(() =>
    markBillPaid(uid, encryption, {
      billId,
      billName,
      cardId: getMarkCardId(
        selectLevel(state),
        state.runway.versions,
        billId,
        payment.dueOn,
      ),
      dueOn: payment.dueOn,
      amountCents,
      fundedCents: getHeldFor(payment, amountCents),
      paidOn: todayAsUtcDate(),
      marks: countMarks(moves, billId, payment.dueOn),
    }),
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
  /** Runs after an undo, so a checklist can untick the line it marked. */
  onUndone?: () => void;
  /** A tick that an Undo toast can take back asks no confirm. */
  isQuick?: boolean;
  /** Always confirms, naming the payment's date, for a payment picked over another. */
  isDated?: boolean;
}

/** Marks a bill's payment paid, ahead of its due date or not, or takes the mark back; `isReady` is false until the ledger has loaded. */
export function useBillPaid({
  billId,
  billName,
  payment,
  onMarked,
  onUndone,
  isQuick = false,
  isDated = false,
}: UseBillPaidOptions) {
  const { user } = useAuth();
  const { confirm } = useActionModal();
  const mask = useMaskedText();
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
  } | null> => {
    if (!payment || payment.paid) return null;
    if (amountCents === undefined && needsPaidAmount(payment)) return null;
    const effect = readPaidEffect([
      { billId, payment, amountCents: amountCents ?? payment.totalCents },
    ]);
    const lines = describePaidEffect(
      effect,
      (cents) => mask(formatCents(cents)),
      (cents) =>
        `${mask(formatCents(cents))} of it is not set aside yet and comes out of Free to Spend`,
    );
    const isNamed = isDated || payment.dueOn < todayAsUtcDate();
    if (
      (isNamed || lines.length > 0) &&
      !isQuick &&
      amountCents === undefined
    ) {
      const isConfirmed = await confirm({
        title: isNamed
          ? `Mark ${billName} due ${formatDateOrdinalUTC(payment.dueOn)} paid`
          : `Mark ${billName} paid`,
        message: [
          ...lines.map((line) => `${line}.`),
          'Later income days stop setting this payment aside.',
        ].join(' '),
        confirmText: CHECKLIST_WORDS.markPaid,
      });
      if (!isConfirmed) return null;
    }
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
    return done === null ? null : { mark: done.value, effect };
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
