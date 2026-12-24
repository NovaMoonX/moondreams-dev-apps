import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { store, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatCents } from '@/utils/moneyUtils';
import {
  DEPOSIT_WORDS,
  NEEDS_HOME_WORDS,
  PAIR_WORDS,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { isAwaitedByTodo } from '@apps/runway/engine/holderMoves';
import { selectHolderMoveTodos } from '@apps/runway/store/selectors/holderMoveSelectors';
import { toMerchantKey } from '@apps/runway/engine/rules';
import {
  describePurchaseMatch,
  EMAIL_MATCH_WORDS,
} from '@apps/runway/engine/mergeText';
import {
  describeAccountPair,
  describeDepositLinked,
  describePayDay,
  getCardNamer,
  getCardPaymentCovers,
  getPairSideName,
} from '@apps/runway/engine/pairing';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  rememberPayer,
  forgetMemory,
  rememberRoute,
} from '@apps/runway/store/actions/memoryActions';
import { setLinesDone } from '@apps/runway/store/actions/moveActions';
import {
  linkDepositToDay,
  mergeBankPurchase,
  mergeEmailPurchase,
  pairAccountPurchases,
  recordPairTick,
  splitBankPurchase,
  unlinkDeposit,
  unpairAccountPurchases,
  type PairedPurchases,
} from '@apps/runway/store/actions/purchaseActions';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  getDayWindow,
  selectCodeTick,
  selectMoveTick,
} from '@apps/runway/store/selectors/moveSelectors';
import { getMovedCents } from '@apps/runway/utils/moveCover';
import { findCodesIn } from '@apps/runway/engine/transferCodes';
import { readTickRef } from '@apps/runway/engine/payTransfers';
import { toMoveNotes } from '@apps/runway/utils/moveText';
import {
  selectAccountPairs,
  selectAllCards,
  selectItemLooks,
  selectListedDays,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  MergedPurchase,
  OpenPurchase,
  RunwayEncryption,
  PurchaseAssignedBy,
  PurchasePairKind,
} from '@apps/runway/types';
import { getPurchaseTitle } from '@apps/runway/utils/purchaseText';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { toTakenBack } from '@apps/runway/utils/purchaseUndo';

interface MatchPair {
  bank: OpenPurchase;
  typed: OpenPurchase;
}

/** Merges bank purchases with the ones typed by hand for them, one after another, and says so in one toast with an Undo that splits them all again. Resolves with how many merged; a pair another device changed first is skipped, or throws when `shouldThrow`. */
export function useMergeWithUndo() {
  const { addToast } = useToast();
  const looks = useAppSelector(selectItemLooks);
  const nameOf = (envelopeId: string) =>
    looks.get(envelopeId)?.name ?? 'An envelope';

  const undo = async (uid: string, merged: readonly MergedPurchase[]) => {
    try {
      const encryption = await getRunwayEncryption(uid);
      await merged.reduce(async (previous, entry) => {
        await previous;
        await splitBankPurchase(
          uid,
          encryption,
          entry,
          describePurchaseMatch(entry.bank, entry.typed, nameOf, true),
        );
      }, Promise.resolve());
      addToast({ title: NEEDS_HOME_WORDS.matchUndone, type: 'success' });
    } catch (undoError) {
      addToast({
        title: NEEDS_HOME_WORDS.undoFailed,
        description: getErrorMessage(undoError, ''),
        type: 'error',
      });
    }
  };

  return async (
    uid: string,
    pairs: readonly MatchPair[],
    shouldThrow = false,
  ): Promise<number> => {
    const encryption = await getRunwayEncryption(uid);
    const merged = await pairs.reduce(
      async (done, { bank, typed }) => {
        const list = await done;
        try {
          const merge =
            typed.source === 'email' ? mergeEmailPurchase : mergeBankPurchase;
          const entry = await merge(
            uid,
            encryption,
            bank,
            typed,
            describePurchaseMatch(bank, typed, nameOf, false),
          );
          return [...list, entry];
        } catch (error) {
          if (shouldThrow) throw error;
          console.error('A bank purchase was not matched', error);
          return list;
        }
      },
      Promise.resolve([] as MergedPurchase[]),
    );
    if (merged.length === 0) return 0;
    const isEmail = merged.every((entry) => entry.typed.source === 'email');
    addToast({
      title: isEmail
        ? merged.length === 1
          ? EMAIL_MATCH_WORDS.one
          : EMAIL_MATCH_WORDS.many(merged.length)
        : merged.length === 1
          ? NEEDS_HOME_WORDS.matchedOne(
              getPurchaseTitle(merged[0].typed, nameOf),
            )
          : NEEDS_HOME_WORDS.matchedMany(merged.length),
      description:
        isEmail || merged.length !== 1
          ? undefined
          : NEEDS_HOME_WORDS.matchedOneSub,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: NEEDS_HOME_WORDS.undo,
        onClick: () => void undo(uid, merged),
      },
    });
    return merged.length;
  };
}

interface DepositPair {
  deposit: OpenPurchase;
  dayKey: string;
  dayOn: number;
  /** The day's pay line, given when the person links by hand, so its payer is remembered. */
  payLineId?: string;
}

/** Links deposits to their income days, one after another, and says so in one toast with an Undo that sends them all back to Needs a home; Resolves with how many linked; a deposit another device changed first is skipped, or throws when `shouldThrow`. */
export function useLinkDepositsWithUndo() {
  const { addToast } = useToast();

  const undo = async (
    uid: string,
    linked: readonly (DepositPair & { linked: OpenPurchase })[],
    memoryId: string | null,
  ) => {
    try {
      const encryption = await getRunwayEncryption(uid);
      await linked.reduce(async (previous, entry) => {
        await previous;
        await unlinkDeposit(
          uid,
          encryption,
          entry.linked,
          describeDepositLinked(entry.deposit, entry.dayOn, true),
        );
      }, Promise.resolve());
      if (memoryId !== null) {
        await forgetMemory(uid, memoryId).catch((error: unknown) =>
          console.error('A payer was not forgotten', error),
        );
      }
      addToast({ title: DEPOSIT_WORDS.undone, type: 'success' });
    } catch (undoError) {
      addToast({
        title: NEEDS_HOME_WORDS.undoFailed,
        description: getErrorMessage(undoError, ''),
        type: 'error',
      });
    }
  };

  return async (
    uid: string,
    pairs: readonly DepositPair[],
    assignedBy: 'auto' | 'person',
    shouldThrow = false,
  ): Promise<number> => {
    const encryption = await getRunwayEncryption(uid);
    const done = await pairs.reduce(
      async (previous, pair) => {
        const list = await previous;
        try {
          const updatedAt = await linkDepositToDay(
            uid,
            encryption,
            pair.deposit,
            pair.dayKey,
            assignedBy,
            describeDepositLinked(pair.deposit, pair.dayOn, false),
          );
          return [
            ...list,
            {
              ...pair,
              linked: {
                ...pair.deposit,
                lines: [],
                needsHome: false,
                incomeDayId: pair.dayKey,
                assignedBy,
                updatedAt,
              },
            },
          ];
        } catch (error) {
          if (shouldThrow) throw error;
          console.error('A deposit was not linked', error);
          return list;
        }
      },
      Promise.resolve([] as (DepositPair & { linked: OpenPurchase })[]),
    );
    if (done.length === 0) return 0;
    const handPayLine = done.length === 1 ? (done[0].payLineId ?? null) : null;
    const memoryId =
      assignedBy === 'person' && handPayLine !== null
        ? await rememberHandDeposit(uid, done[0].deposit, handPayLine)
        : null;
    addToast({
      title:
        done.length === 1
          ? DEPOSIT_WORDS.linkedOne(
              formatCents(-done[0].deposit.amountCents),
              describePayDay(done[0].dayOn),
            )
          : DEPOSIT_WORDS.linkedMany(done.length),
      description:
        done.length === 1
          ? DEPOSIT_WORDS.linkedSub
          : DEPOSIT_WORDS.linkedManySub,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: NEEDS_HOME_WORDS.undo,
        onClick: () => void undo(uid, done, memoryId),
      },
    });
    return done.length;
  };
}

export interface AccountPairInput {
  out: OpenPurchase;
  into: OpenPurchase;
  kind: PurchasePairKind;
}

interface DonePair extends AccountPairInput {
  paired: PairedPurchases;
  names: { from: string; to: string };
}

/** Ticks the income day's transfer that a move between two accounts is, unless it was ticked already, and records the tick on the money in so every way out of the pair unticks it; a code in either side's bank text names the transfer (a code no payday names ticks nothing), else it is the hop into the receiving account that the day's window holds. Resolves with the money in as it now stands. A tick that does not save never fails the pairing. */
async function tickMove(
  uid: string,
  encryption: RunwayEncryption,
  out: OpenPurchase,
  into: OpenPurchase,
  /** The tick a lost pair's own had, which its pairing just took back though the store may still show it. */
  untickedRef: string | null,
): Promise<OpenPurchase> {
  const state = store.getState();
  const today = todayAsUtcDate();
  const codes = [out, into].flatMap((side) =>
    findCodesIn(`${side.merchant ?? ''} ${side.bankName ?? ''}`),
  );
  const isHolderMove =
    out.accountId !== null &&
    into.accountId !== null &&
    isAwaitedByTodo(selectHolderMoveTodos(state), {
      fromAccountId: out.accountId,
      toAccountId: into.accountId,
      cents: Math.abs(out.amountCents),
      on: into.date,
    });
  const tick =
    codes.length > 0
      ? selectCodeTick(state, today, codes)
      : into.accountId === null || isHolderMove
        ? null
        : selectMoveTick(
            state,
            today,
            into.accountId,
            into.date,
            out.accountId,
          );
  const unticked =
    untickedRef === null ? null : readTickRef(untickedRef, into.accountId);
  const listed = selectListedDays(state, today);
  if (
    tick === null ||
    getMovedCents(
      selectAccountPairs(state),
      getDayWindow(listed, tick.dayKey),
      tick.transfer,
      tick,
      into.id,
    ) -
      into.amountCents <
      tick.transfer.cents ||
    (tick.isDone &&
      !(unticked?.dayKey === tick.dayKey && unticked.lineId === tick.lineId))
  ) {
    return into;
  }
  try {
    await setLinesDone(
      uid,
      tick.dayKey,
      [tick.lineId],
      true,
      tick.doneIds,
      toMoveNotes([tick.transfer], state.runway.accounts),
    );
  } catch (error) {
    console.error('A move to an account was not ticked', error);
    return into;
  }
  try {
    return await recordPairTick(
      uid,
      encryption,
      into,
      tick.dayKey,
      tick.lineId,
    );
  } catch (error) {
    console.error('A move to an account was ticked but not recorded', error);
    await setLinesDone(uid, tick.dayKey, [tick.lineId], false, []).catch(
      () => undefined,
    );
    return into;
  }
}

const getPairToastId = (outId: string) => `runway-paired-${outId}`;

/** Pairs money out with the money in it is the other side of, one after another, and says so in one toast with an Undo that sends them all back to Needs a home; Resolves with how many paired; a pair another device changed first is skipped, or throws when `shouldThrow`. */
export function usePairAccountsWithUndo() {
  const { addToast } = useToast();
  const mask = useMaskedText();
  const accounts = useAppSelector((state) => state.runway.accounts);
  const cards = useAppSelector(selectAllCards);
  const cardNameOf = getCardNamer(cards);

  const undo = async (
    uid: string,
    done: readonly DonePair[],
    memoryId: string | null,
  ) => {
    try {
      const encryption = await getRunwayEncryption(uid);
      await done.reduce(async (previous, entry) => {
        await previous;
        await unpairAccountPurchases(
          uid,
          encryption,
          entry.paired.out,
          entry.paired.into,
          describeAccountPair(
            entry.out,
            entry.into,
            entry.kind,
            entry.names,
            true,
          ),
          {
            out: toTakenBack(entry.out),
            into: toTakenBack(entry.into),
          },
        );
      }, Promise.resolve());
      if (memoryId !== null) {
        await forgetMemory(uid, memoryId).catch((error: unknown) =>
          console.error('A move was not forgotten', error),
        );
      }
      addToast({ title: PAIR_WORDS.undone, type: 'success' });
    } catch (undoError) {
      addToast({
        title: NEEDS_HOME_WORDS.undoFailed,
        description: getErrorMessage(undoError, ''),
        type: 'error',
      });
    }
  };

  const getTitle = (entry: DonePair) => {
    const amount = formatCents(entry.out.amountCents);
    return entry.kind === 'cardPayment'
      ? PAIR_WORDS.paidCard(amount, entry.names.to, entry.names.from)
      : PAIR_WORDS.transferred(amount, entry.names.from, entry.names.to);
  };

  return async (
    uid: string,
    pairs: readonly AccountPairInput[],
    assignedBy: PurchaseAssignedBy,
    shouldThrow = false,
  ): Promise<number> => {
    const encryption = await getRunwayEncryption(uid);
    const done = await pairs.reduce(
      async (previous, pair) => {
        const list = await previous;
        const names = {
          from: getPairSideName(pair.out, accounts, cardNameOf),
          to: getPairSideName(pair.into, accounts, cardNameOf),
        };
        try {
          const paired = await pairAccountPurchases(
            uid,
            encryption,
            pair.out,
            pair.into,
            pair.kind,
            assignedBy,
            describeAccountPair(pair.out, pair.into, pair.kind, names, false),
            getCardPaymentCovers(
              pair.out.amountCents,
              pair.into.paidByCardId ?? null,
              selectBalances(store.getState()).reserveByCard,
            ),
          );
          const into =
            pair.kind === 'transfer'
              ? await tickMove(
                  uid,
                  encryption,
                  paired.out,
                  paired.into,
                  pair.into.tickedDayKey,
                )
              : paired.into;
          return [...list, { ...pair, paired: { ...paired, into }, names }];
        } catch (error) {
          if (shouldThrow) throw error;
          console.error('Purchases were not paired', error);
          return list;
        }
      },
      Promise.resolve([] as DonePair[]),
    );
    if (done.length === 0) return 0;
    const memoryId =
      assignedBy === 'person' && done.length === 1
        ? await rememberHandPair(uid, done[0].out, done[0].into)
        : null;
    addToast({
      id: getPairToastId(done[0].out.id),
      title: mask(
        done.length === 1
          ? getTitle(done[0])
          : PAIR_WORDS.pairedMany(done.length),
      ),
      description:
        done.length === 1
          ? done[0].kind === 'cardPayment'
            ? PAIR_WORDS.paidCardSub
            : PAIR_WORDS.transferredSub
          : PAIR_WORDS.pairedManySub,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: NEEDS_HOME_WORDS.undo,
        onClick: () => void undo(uid, done, memoryId),
      },
    });
    return done.length;
  };
}

/** Sends one pair back to Needs a home, with a toast whose Undo pairs it again. Throws when it did not save, for the caller to show. */
export function useUnpairAccounts() {
  const { addToast, removeToast } = useToast();
  const accounts = useAppSelector((state) => state.runway.accounts);
  const cardNameOf = getCardNamer(useAppSelector(selectAllCards));
  const pairAccounts = usePairAccountsWithUndo();

  return async (uid: string, pair: AccountPairInput) => {
    const names = {
      from: getPairSideName(pair.out, accounts, cardNameOf),
      to: getPairSideName(pair.into, accounts, cardNameOf),
    };
    const back = await unpairAccountPurchases(
      uid,
      await getRunwayEncryption(uid),
      pair.out,
      pair.into,
      describeAccountPair(pair.out, pair.into, pair.kind, names, true),
    );
    // The pairing's own toast still offers to undo what was just undone.
    removeToast(getPairToastId(pair.out.id));
    addToast({
      title: PAIR_WORDS.unpaired,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: NEEDS_HOME_WORDS.undo,
        onClick: () =>
          void pairAccounts(
            uid,
            [{ out: back.out, into: back.into, kind: pair.kind }],
            pair.out.assignedBy ?? 'person',
            true,
          ).catch((undoError: unknown) =>
            addToast({
              title: NEEDS_HOME_WORDS.undoFailed,
              description: getErrorMessage(undoError, ''),
              type: 'error',
            }),
          ),
      },
    });
  };
}

/** Remembers the route of a move the person paired by hand, so the same move later pairs on its own when two could fit. Resolves with the new memory's id (for the Undo to forget) or null; never fails the pairing. */
async function rememberHandPair(
  uid: string,
  out: OpenPurchase,
  into: OpenPurchase,
): Promise<string | null> {
  try {
    const cardId = into.paidByCardId ?? null;
    if (
      out.accountId === null ||
      (cardId === null && into.accountId === null)
    ) {
      return null;
    }
    return await rememberRoute(
      uid,
      await getRunwayEncryption(uid),
      store.getState().runway.memories,
      {
        fromAccountId: out.accountId,
        toAccountId: cardId === null ? into.accountId : null,
        toCardId: cardId,
      },
    );
  } catch (error) {
    console.error('A move was not remembered', error);
    return null;
  }
}

/** Remembers the payer of a deposit the person linked to a pay line by hand. Resolves with the new memory's id (for the Undo to forget) or null; never fails the link. */
async function rememberHandDeposit(
  uid: string,
  deposit: OpenPurchase,
  payLineId: string,
): Promise<string | null> {
  const merchantKey = toMerchantKey(deposit.merchant);
  if (merchantKey === null) return null;
  try {
    return await rememberPayer(
      uid,
      await getRunwayEncryption(uid),
      store.getState().runway.memories,
      { merchantKey, merchantName: deposit.merchant ?? merchantKey, payLineId },
    );
  } catch (error) {
    console.error('A payer was not remembered', error);
    return null;
  }
}
