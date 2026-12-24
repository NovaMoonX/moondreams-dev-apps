import { useMemo, useSyncExternalStore } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { useNow } from '@/hooks/useNow';
import { store, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { AUTO_PAY_WORDS, ITEM_SHEET_R2_WORDS } from '@apps/runway/constants';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { readCorrectionEffect } from '@apps/runway/utils/paidPreview';
import { describePaidEffect, isLeftOver } from '@apps/runway/utils/billFill';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { selectLookahead } from '@apps/runway/store/selectors/lookaheadSelectors';
import {
  getLateDueOns,
  getLateMarked,
  isDueDateNeeded,
} from '@apps/runway/utils/lateBill';
import {
  readMatchEffect,
  readMatchInput,
} from '@apps/runway/utils/paidPreview';
import { formatCentsShort } from '@/utils/moneyUtils';
import { resolvePayFromAccountId } from '@apps/runway/engine/accounts';
import {
  getMatchedKeys,
  getPaymentKey,
  rankBillPayments,
  rankChargeCandidates,
} from '@apps/runway/engine/autoPay';
import { toWrittenMark } from '@apps/runway/engine/autoPayWrite';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { isOwnMoveKind } from '@apps/runway/engine/matching';
import { inTurn } from '@apps/runway/hooks/paidQueue';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  correctPaidAmount,
  forgetBillMatch,
  matchChargeToBill,
  undoChargeMatch,
  unmatchBillCharge,
} from '@apps/runway/store/actions/autoPayActions';
import {
  selectAutoChecks,
  selectMatchBills,
} from '@apps/runway/store/selectors/autoPaySelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectBillPayments,
  selectIsLinkHistory,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  ChargeMatchResult,
  DateOnly,
  Level,
  OpenPurchase,
} from '@apps/runway/types';
import {
  getChargeSnoozeVersion,
  snoozeCharge,
  subscribeChargeSnoozes,
} from '@apps/runway/utils/chargeSnooze';
import { UNDO_WINDOW_MS } from '@/lib/undo';

const findBillPayment = (billId: string, dueOn: DateOnly) =>
  selectBillPayments(store.getState(), todayAsUtcDate())[billId]?.find(
    (payment) => payment.dueOn === dueOn,
  ) ?? null;

interface ChargeToMatch {
  purchase: OpenPurchase;
  billId: string;
  billName: string;
  dueOn: DateOnly;
  isPicked: boolean;
}

/** Charges a match is writing, so a second tap on one never writes it twice. */
const claimedCharges = new Set<string>();

/** Writes the match unless another is writing the same charge; resolves null then. */
async function writeMatch(uid: string, charge: ChargeToMatch) {
  const id = charge.purchase.id;
  if (claimedCharges.has(id)) return null;
  claimedCharges.add(id);
  try {
    return await writeClaimedMatch(uid, charge);
  } finally {
    claimedCharges.delete(id);
  }
}

async function writeClaimedMatch(uid: string, charge: ChargeToMatch) {
  const encryption = await getRunwayEncryption(uid);
  const { payment, cardId } = readMatchInput(
    store.getState(),
    todayAsUtcDate(),
    charge.purchase,
    charge.billId,
    charge.dueOn,
  );
  const result = await inTurn(() =>
    matchChargeToBill(uid, encryption, {
      purchase: charge.purchase,
      bill: { id: charge.billId, name: charge.billName },
      payment,
      cardId,
      learn: true,
      isPicked: charge.isPicked,
    }),
  );
  return result;
}

/** Says a match was made, with an Undo that takes every match of the toast back. */
function useMatchedToast() {
  const { addToast } = useToast();

  const undo = async (uid: string, results: readonly ChargeMatchResult[]) => {
    try {
      const encryption = await getRunwayEncryption(uid);
      await [...results].reverse().reduce(async (previous, result) => {
        await previous;
        await inTurn(() => undoChargeMatch(uid, encryption, result));
      }, Promise.resolve());
      addToast({ title: AUTO_PAY_WORDS.undone, type: 'success' });
    } catch (undoError) {
      addToast({
        title: AUTO_PAY_WORDS.undoFailed,
        description: getErrorMessage(undoError, ''),
        type: 'error',
      });
    }
  };

  return (
    uid: string,
    results: readonly ChargeMatchResult[],
    title: string,
    description: string = AUTO_PAY_WORDS.matchedSub,
  ) => {
    addToast({
      title,
      description,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: AUTO_PAY_WORDS.undo,
        onClick: () => void undo(uid, results),
      },
    });
  };
}

const NO_CHECKS: ReturnType<typeof selectAutoChecks> = [];

/** The questions bills that pay themselves leave; `isEnabled` false skips it on a screen with no bill. */
export function useAutoChecks(isEnabled = true) {
  const today = todayAsUtcDate(useNow(60_000));
  const snoozes = useSyncExternalStore(
    subscribeChargeSnoozes,
    getChargeSnoozeVersion,
  );
  const checks = useAppSelector((state) =>
    isEnabled ? selectAutoChecks(state, today, snoozes) : NO_CHECKS,
  );
  return { checks };
}

/** The charges a person can pick as one payment's, closest first, with the payment's range. */
export function useChargeCandidates(billId: string, dueOn: DateOnly) {
  const today = todayAsUtcDate(useNow(60_000));
  const bills = useAppSelector((state) => selectMatchBills(state, today));
  const purchases = useAppSelector((state) => state.runway.purchases);
  const needsHome = useAppSelector((state) => state.runway.needsHome);
  const accounts = useAppSelector(selectAccounts);
  const isLinkHistory = useAppSelector(selectIsLinkHistory);
  return useMemo(() => {
    const bill = bills.find((entry) => entry.id === billId);
    const payment = bill?.payments.find((entry) => entry.dueOn === dueOn);
    if (!bill || !payment)
      return {
        payment: null,
        source: null,
        candidates: [],
        rankFor: () => [],
      };
    const rankFor = (cardId: string | null, accountId: string | null) =>
      rankChargeCandidates({
        bill: { ...bill, cardId, accountId },
        payment,
        purchases: [...needsHome, ...purchases],
        pullAccountId: resolvePayFromAccountId(null, accounts),
        isLinkHistory,
      });
    return {
      payment,
      source: { cardId: bill.cardId, accountId: bill.accountId },
      candidates: rankFor(bill.cardId, bill.accountId),
      /** The same charges as they would be if the bill were charged to another card or account. */
      rankFor,
    };
  }, [bills, billId, dueOn, purchases, needsHome, accounts, isLinkHistory]);
}

/** Whether a charge can still be said to pay a bill: a posted, unplaced-to-anything charge read from the bank or an email, never one the bank calls a move between accounts. */
export const canTakeBill = (purchase: OpenPurchase, level: Level) =>
  purchase.amountCents > 0 &&
  purchase.status !== 'pending' &&
  (purchase.billRef ?? null) === null &&
  (purchase.costRef ?? null) === null &&
  purchase.pairedWithId === null &&
  purchase.incomeDayId === null &&
  (purchase.source === 'link' || purchase.source === 'email') &&
  // A move or card payment the bank named stays out until the person calls it spending.
  !(isOwnMoveKind(purchase) && purchase.assignedBy !== 'person') &&
  isTrackingLevel(level);

/** The bill payments a charge could have paid, best fit first; none when the charge can't take a bill. */
export function useBillChoices(purchase: OpenPurchase | null) {
  const today = todayAsUtcDate(useNow(60_000));
  const bills = useAppSelector((state) => selectMatchBills(state, today));
  const level = useAppSelector(selectLevel);
  const purchases = useAppSelector((state) => state.runway.purchases);
  const needsHome = useAppSelector((state) => state.runway.needsHome);
  return useMemo(
    () =>
      purchase === null || !canTakeBill(purchase, level)
        ? []
        : rankBillPayments({
            charge: purchase,
            bills,
            matched: getMatchedKeys([...needsHome, ...purchases]),
          }),
    [purchase, level, bills, needsHome, purchases],
  );
}

/** Matches the charge a person picked to a payment, learning its name, with an Undo toast; resolves true once the charge is matched, by this pick or one already being written. */
export function usePickCharge() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const showMatched = useMatchedToast();
  const maskText = useMaskedText();
  const { isHidden } = useValuesHidden();

  const pick = async (
    purchase: OpenPurchase,
    billId: string,
    billName: string,
    dueOn: DateOnly,
  ) => {
    if (!user) return false;
    try {
      const effect = readMatchEffect(
        store.getState(),
        todayAsUtcDate(),
        purchase,
        billId,
        dueOn,
      );
      const effectText = effect
        ? maskText(
            describePaidEffect(effect, formatCentsShort, {
              isDone: true,
              isHidden,
            }).join(', and '),
          )
        : '';
      const today = todayAsUtcDate();
      const state = store.getState();
      const isNamed =
        (effect?.uses.length ?? 0) > 0 ||
        isDueDateNeeded(
          getLateDueOns(selectLookahead(state, today), billId, today),
          getLateMarked(
            selectBillPayments(state, today)[billId] ?? [],
            state.runway.moves,
            today,
          ),
          dueOn,
          today,
        );
      const result = await writeMatch(user.uid, {
        purchase,
        billId,
        billName,
        dueOn,
        isPicked: true,
      });
      if (result === null) {
        addToast({ title: AUTO_PAY_WORDS.alreadyMatching, type: 'info' });
        return true;
      }
      const chargeName = purchase.label?.trim() || purchase.merchant;
      showMatched(
        user.uid,
        [result],
        AUTO_PAY_WORDS.pickedOne(
          chargeName,
          isNamed
            ? ITEM_SHEET_R2_WORDS.paymentName(
                billName,
                formatDateOrdinalUTC(dueOn),
              )
            : billName,
        ),
        effectText ||
          (selectLevel(store.getState()) === 'link'
            ? AUTO_PAY_WORDS.pickedRemembers
            : AUTO_PAY_WORDS.matchedSub),
      );
      return true;
    } catch (error) {
      addToast({
        title: AUTO_PAY_WORDS.matchFailed,
        description: navigator.onLine
          ? getErrorMessage(error, 'Nothing was changed.')
          : AUTO_PAY_WORDS.needsConnection,
        type: 'error',
      });
      return false;
    }
  };
  return pick;
}

/** Takes a matched charge off its bill and the mark it settled with it; the mark goes back to an estimate only below Link. */
export async function unmatchPurchaseFromBill(
  uid: string,
  purchase: OpenPurchase,
  billName: string,
): Promise<void> {
  const ref = purchase.billRef ?? null;
  if (ref === null) return;
  const encryption = await getRunwayEncryption(uid);
  const state = store.getState();
  const level = selectLevel(state);
  const bill = selectMatchBills(state, todayAsUtcDate()).find(
    (entry) => entry.id === ref.billId,
  );
  const slot = bill?.payments.find((entry) => entry.dueOn === ref.dueOn);
  const isMarkedByApp =
    bill !== undefined &&
    isTrackingLevel(level) &&
    level !== 'link' &&
    !bill.undoneDueOn.includes(ref.dueOn);
  const paid = findBillPayment(ref.billId, ref.dueOn)?.paid ?? null;
  await inTurn(() =>
    unmatchBillCharge(uid, encryption, {
      purchase,
      billName,
      mark: paid === null ? null : toWrittenMark(ref.billId, paid),
      restore:
        isMarkedByApp && slot
          ? {
              amountCents: slot.highCents,
              isEstimate: slot.lowCents !== slot.highCents,
            }
          : null,
    }),
  );
}

/** Takes a matched charge off its bill; resolves with whether it was written. */
export function useUnmatchCharge() {
  const { user } = useAuth();
  const { addToast } = useToast();

  const unmatch = async (purchase: OpenPurchase, billName: string) => {
    if (!user || (purchase.billRef ?? null) === null) return false;
    try {
      await unmatchPurchaseFromBill(user.uid, purchase, billName);
      addToast({ title: AUTO_PAY_WORDS.unmatched, type: 'success' });
      return true;
    } catch (error) {
      addToast({
        title: AUTO_PAY_WORDS.unmatchFailed,
        description: navigator.onLine
          ? getErrorMessage(error, 'Nothing was changed.')
          : AUTO_PAY_WORDS.needsConnection,
        type: 'error',
      });
      return false;
    }
  };
  return unmatch;
}

/** Corrects an automatic mark to what the payment really came to; resolves with whether it was written. */
export function useCorrectPaidAmount() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const maskText = useMaskedText();
  const { isHidden } = useValuesHidden();

  const correct = async (input: {
    billId: string;
    billName: string;
    dueOn: DateOnly;
    amountCents: number;
  }) => {
    if (!user) return false;
    try {
      const paid = findBillPayment(input.billId, input.dueOn)?.paid ?? null;
      if (paid === null) throw new Error(AUTO_PAY_WORDS.changedElsewhere);
      const payment = findBillPayment(input.billId, input.dueOn);
      const effect =
        payment &&
        readCorrectionEffect(
          store.getState(),
          todayAsUtcDate(),
          input.billId,
          payment,
          input.amountCents,
        );
      const encryption = await getRunwayEncryption(user.uid);
      await inTurn(() =>
        correctPaidAmount(user.uid, encryption, {
          billId: input.billId,
          billName: input.billName,
          mark: toWrittenMark(input.billId, paid),
          amountCents: input.amountCents,
          purchaseId: null,
        }),
      );
      addToast({
        title: AUTO_PAY_WORDS.amountSaved(input.billName),
        description:
          effect && isLeftOver(effect, isHidden)
            ? maskText(
                describePaidEffect(effect, formatCentsShort, {
                  isDone: true,
                  isHidden,
                }).join(', and '),
              )
            : undefined,
        type: 'success',
      });
      return true;
    } catch (error) {
      addToast({
        title: AUTO_PAY_WORDS.amountFailed(input.billName),
        description: navigator.onLine
          ? getErrorMessage(error, 'Nothing was changed.')
          : AUTO_PAY_WORDS.needsConnection,
        type: 'error',
      });
      return false;
    }
  };
  return correct;
}

/** Makes a bill forget the merchant names it learned; resolves with whether it was written. */
export function useForgetBillMatch() {
  const { user } = useAuth();
  const { addToast } = useToast();

  const forget = async (billId: string, billName: string) => {
    if (!user) return false;
    try {
      await forgetBillMatch(user.uid, billId);
      addToast({ title: AUTO_PAY_WORDS.forgot(billName), type: 'success' });
      return true;
    } catch (error) {
      addToast({
        title: AUTO_PAY_WORDS.forgetFailed(billName),
        description: navigator.onLine
          ? getErrorMessage(error, 'Nothing was changed.')
          : AUTO_PAY_WORDS.needsConnection,
        type: 'error',
      });
      return false;
    }
  };
  return forget;
}

/** Puts a payment's "Which charge was this?" off for a few days, on this device. */
export function useSnoozeCharge() {
  const snooze = (billId: string, dueOn: DateOnly) =>
    snoozeCharge(getPaymentKey(billId, dueOn));
  return snooze;
}
