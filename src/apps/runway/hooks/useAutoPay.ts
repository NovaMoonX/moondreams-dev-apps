import { useMemo, useSyncExternalStore } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { useNow } from '@/hooks/useNow';
import { store, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { AUTO_PAY_WORDS, HOLDS_PROMPT_WORDS } from '@apps/runway/constants';
import { resolvePayFromAccountId } from '@apps/runway/engine/accounts';
import {
  getMatchedKeys,
  getPaymentKey,
  rankBillPayments,
  rankChargeCandidates,
} from '@apps/runway/engine/autoPay';
import {
  getHeldFor,
  getMarkCardId,
  toWrittenMark,
} from '@apps/runway/engine/autoPayWrite';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { isOwnMoveKind } from '@apps/runway/engine/matching';
import { countMarks } from '@apps/runway/engine/progress';
import { inTurn } from '@apps/runway/hooks/paidQueue';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  correctPaidAmount,
  forgetBillMatch,
  matchChargeToBill,
  undoChargeMatch,
  unmatchBillCharge,
} from '@apps/runway/store/actions/autoPayActions';
import { setAccountHolds } from '@apps/runway/store/actions/accountActions';
import {
  buildBillDocs,
  type NewBillDocs,
} from '@apps/runway/store/actions/itemActions';
import {
  selectAutoChecks,
  selectMatchBills,
} from '@apps/runway/store/selectors/autoPaySelectors';
import { selectAllPurchases } from '@apps/runway/store/selectors/emailSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectBillPayments,
  selectIsLinkHistory,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  BillSealed,
  ChargeMatchResult,
  DateOnly,
  GroupSealed,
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
  const state = store.getState();
  const payment = findBillPayment(charge.billId, charge.dueOn);
  const result = await inTurn(() =>
    matchChargeToBill(uid, encryption, {
      purchase: charge.purchase,
      bill: { id: charge.billId, name: charge.billName },
      payment: {
        dueOn: charge.dueOn,
        paid: payment?.paid ? toWrittenMark(charge.billId, payment.paid) : null,
        marks: countMarks(state.runway.moves, charge.billId, charge.dueOn),
        fundedCents: payment
          ? getHeldFor(payment, charge.purchase.amountCents)
          : 0,
      },
      cardId: getMarkCardId(
        selectLevel(state),
        state.runway.versions,
        charge.billId,
        charge.dueOn,
      ),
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

/** Whether a charge is one a bill could be paid with, once it posts: unplaced-to-anything, read from the bank or an email, never one the bank calls a move between accounts. */
export const isBillCharge = (purchase: OpenPurchase, level: Level) =>
  purchase.amountCents > 0 &&
  (purchase.billRef ?? null) === null &&
  (purchase.costRef ?? null) === null &&
  purchase.pairedWithId === null &&
  purchase.incomeDayId === null &&
  (purchase.source === 'link' || purchase.source === 'email') &&
  // A move or card payment the bank named stays out until the person calls it spending.
  !(isOwnMoveKind(purchase) && purchase.assignedBy !== 'person') &&
  isTrackingLevel(level);

/** A bill charge that has posted, so it can be said to pay one now. */
export const canTakeBill = (purchase: OpenPurchase, level: Level) =>
  purchase.status !== 'pending' && isBillCharge(purchase, level);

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

  const pick = async (
    purchase: OpenPurchase,
    billId: string,
    billName: string,
    dueOn: DateOnly,
  ) => {
    if (!user) return false;
    try {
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
        AUTO_PAY_WORDS.pickedOne(chargeName, billName),
        selectLevel(store.getState()) === 'link'
          ? AUTO_PAY_WORDS.pickedRemembers
          : undefined,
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

interface NewBillFromCharge {
  purchase: OpenPurchase;
  billId: string;
  bill: BillSealed;
  dueOn: DateOnly;
  newGroup: GroupSealed | null;
  keptIn: { id: string; name: string } | null;
}

const holdBill = (
  uid: string,
  accountId: string,
  billId: string,
  billName: string,
  isHeld: boolean,
) =>
  getRunwayEncryption(uid).then((encryption) =>
    setAccountHolds(
      uid,
      encryption,
      accountId,
      (current) =>
        isHeld ? [...current, billId] : current.filter((id) => id !== billId),
      selectAccounts(store.getState()),
      (id) => (id === billId ? billName : ''),
    ),
  );

const isBillTouched = (docs: NewBillDocs, result: ChargeMatchResult) => {
  const { versions, moves, purchases, needsHome } = store.getState().runway;
  return (
    versions.some(
      (version) =>
        version.itemId === docs.billId && version.id !== docs.versionId,
    ) ||
    moves.some(
      (move) =>
        move.refId === docs.billId && move.id !== result.written?.moveId,
    ) ||
    [...needsHome, ...purchases].some(
      (purchase) =>
        purchase.id !== result.purchase.id &&
        purchase.billRef?.billId === docs.billId,
    )
  );
};

/** The charge as it is now, since a sync can touch it while the form is open; throws when it is no longer the one the form showed. */
const getLiveCharge = (shown: OpenPurchase) => {
  const state = store.getState();
  const live =
    selectAllPurchases(state).find(({ id }) => id === shown.id) ?? shown;
  if (
    !canTakeBill(live, selectLevel(state)) ||
    live.amountCents !== shown.amountCents ||
    live.date !== shown.date
  )
    throw new Error(AUTO_PAY_WORDS.changedElsewhere);
  return live;
};

/** Adds a bill with a charge as its first payment, in one write, with one Undo for both; throws when neither was written. */
export function useBillFromCharge() {
  const { user } = useAuth();
  const { addToast } = useToast();

  const undo = async (
    uid: string,
    docs: NewBillDocs,
    result: ChargeMatchResult,
    keptInId: string | null,
  ) => {
    try {
      if (isBillTouched(docs, result))
        throw new Error(AUTO_PAY_WORDS.newBillChanged);
      const encryption = await getRunwayEncryption(uid);
      await inTurn(() =>
        undoChargeMatch(uid, encryption, result, {
          itemIds: [docs.billId, ...(docs.groupId ? [docs.groupId] : [])],
          archivedAt: todayAsUtcDate(),
          summary: AUTO_PAY_WORDS.newBillUndoneSummary(
            result.billName,
            formatDateOrdinalUTC(result.dueOn),
          ),
        }),
      );
      if (keptInId !== null)
        await holdBill(
          uid,
          keptInId,
          docs.billId,
          result.billName,
          false,
        ).catch((holdError) => console.error(holdError));
      addToast({
        title: AUTO_PAY_WORDS.newBillUndone(result.billName),
        type: 'success',
      });
    } catch (undoError) {
      addToast({
        title: AUTO_PAY_WORDS.newBillUndoFailed(result.billName),
        description: navigator.onLine
          ? getErrorMessage(undoError, '')
          : AUTO_PAY_WORDS.needsConnection,
        type: 'error',
      });
    }
  };

  const save = async (input: NewBillFromCharge) => {
    if (!user) return;
    const { billId, bill, dueOn, keptIn } = input;
    const purchase = getLiveCharge(input.purchase);
    if (claimedCharges.has(purchase.id))
      throw new Error(AUTO_PAY_WORDS.alreadyMatching);
    claimedCharges.add(purchase.id);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const docs = await buildBillDocs(
        encryption,
        { bill, startDate: todayAsUtcDate(), newGroup: input.newGroup },
        billId,
      );
      const level = selectLevel(store.getState());
      const result = await inTurn(() =>
        matchChargeToBill(user.uid, encryption, {
          purchase,
          bill: { id: billId, name: bill.name },
          payment: { dueOn, paid: null, marks: 0, fundedCents: 0 },
          cardId: isTrackingLevel(level) ? (bill.paidByCardId ?? null) : null,
          learn: true,
          isPicked: true,
          created: docs,
        }),
      );
      const isKept =
        keptIn === null
          ? false
          : await holdBill(user.uid, keptIn.id, billId, bill.name, true)
              .then(() => true)
              .catch((holdError) => {
                console.error(holdError);
                addToast({
                  title: HOLDS_PROMPT_WORDS.formNotSaved(bill.name),
                  type: 'warning',
                });
                return false;
              });
      addToast({
        title: AUTO_PAY_WORDS.newBillAdded(bill.name),
        description: AUTO_PAY_WORDS.newBillAddedSub,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: AUTO_PAY_WORDS.undo,
          onClick: () =>
            void undo(user.uid, docs, result, isKept ? keptIn!.id : null),
        },
      });
    } finally {
      claimedCharges.delete(purchase.id);
    }
  };
  return save;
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
