import { useEffect, useRef, useState } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { store, useAppDispatch, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatCents } from '@/utils/moneyUtils';
import {
  DEPOSIT_WORDS,
  DONE_FOR_YOU_WORDS,
  NEEDS_HOME_WORDS,
  PAIR_WORDS,
  SPEND_WORDS,
} from '@apps/runway/constants';
import { DAY_MS, todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  findEmailJoins,
  isAnsweredEmail,
  findEmailTwins,
  getSplitKey,
} from '@apps/runway/engine/emailTwins';
import { toMerchantKey } from '@apps/runway/engine/rules';
import {
  findAccountPairs,
  findDepositDays,
  findPurchaseMatches,
} from '@apps/runway/engine/matching';
import { recordDone } from '@apps/runway/hooks/useDoneForYou';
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
  joinEmailPurchases,
  mergeEmailSplit,
  PURCHASE_REMOVED_WORDS,
  pairAccountPurchases,
  recordPairTick,
  splitBankPurchase,
  unlinkDeposit,
  unpairAccountPurchases,
  type PairedPurchases,
} from '@apps/runway/store/actions/purchaseActions';
import { giveUpSplit } from '@apps/runway/store/runwaySlice';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectCodeTick,
  selectMoveTick,
} from '@apps/runway/store/selectors/moveSelectors';
import { findCodesIn } from '@apps/runway/engine/transferCodes';
import { readTickRef } from '@apps/runway/engine/payTransfers';
import { toMoveNotes } from '@apps/runway/utils/moveText';
import {
  selectAllCards,
  selectDepositDays,
  selectHistoryDuplicates,
  selectHistoryPurchases,
  selectLinkHistoryRanges,
  selectIsAccountsLoaded,
  selectIsMemoriesLoaded,
  selectPayerMemories,
  selectRouteMemories,
  selectIsDaysLoaded,
  selectIsMovesLoaded,
  selectIsNeedsHomeLoaded,
  selectIsPlanItemsLoaded,
  selectIsRecordsReady,
  selectItemLooks,
  selectIsLinkHistory,
  selectLinkWaiting,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  CardPaymentCovers,
  MergedPurchase,
  MergedSplit,
  OpenPurchase,
  RunwayEncryption,
  PurchaseAssignedBy,
  PurchasePairKind,
} from '@apps/runway/types';
import { getCardNamer } from '@apps/runway/utils/cardText';
import { toPurchaseSubject } from '@apps/runway/utils/doneForYouSubject';
import {
  describeAccountPair,
  describeDepositLinked,
  describeEmailJoin,
  describePayDay,
  describePurchaseMatch,
  describeSplitMatch,
  getPairSideName,
  getPurchaseTitle,
} from '@apps/runway/utils/purchaseText';
import { UNDO_WINDOW_MS } from '@/lib/undo';

interface MatchPair {
  bank: OpenPurchase;
  typed: OpenPurchase;
}

/** An emailed store order and the several charges it posted as. */
interface SplitPair {
  banks: OpenPurchase[];
  typed: OpenPurchase;
}

const EMAIL_MATCH_WORDS = {
  joined: 'Joined two emails about one purchase',
  joinedWhy:
    'The store’s email named no card, and your bank’s email was the only one with the same amount from the same store.',
  one: 'Matched a purchase from your email with your bank',
  split: (count: number) =>
    `Matched an order from your email with its ${count} charges from your bank`,
  many: (count: number) =>
    `Matched ${count} purchases from your email with your bank`,
};

/** Joins each store order email with the bank alert email that is clearly the same purchase, one after another, recording each in Done for you with its Undo; a pair another device changed first is skipped. */
function useJoinEmails() {
  const looks = useAppSelector(selectItemLooks);
  const nameOf = (envelopeId: string) =>
    looks.get(envelopeId)?.name ?? 'An envelope';
  return async (
    uid: string,
    joins: readonly { order: OpenPurchase; alert: OpenPurchase; key: string }[],
  ): Promise<string[]> => {
    const failed: string[] = [];
    const isFleeting = (error: unknown) => {
      const message = error instanceof Error ? error.message : '';
      return (
        message !== SPEND_WORDS.changedElsewhere &&
        message !== PURCHASE_REMOVED_WORDS
      );
    };
    try {
      const encryption = await getRunwayEncryption(uid);
      const joined = await joins.reduce(
        async (done, { order, alert, key }) => {
          const list = await done;
          try {
            const entry = await joinEmailPurchases(
              uid,
              encryption,
              order,
              alert,
              isAnsweredEmail(alert) && !isAnsweredEmail(order)
                ? describeEmailJoin(alert, order, nameOf, false)
                : describeEmailJoin(order, alert, nameOf, false),
            );
            return [...list, entry];
          } catch (error) {
            console.error('Two emails were not joined', error);
            if (isFleeting(error)) failed.push(key);
            return list;
          }
        },
        Promise.resolve([] as MergedPurchase[]),
      );
      if (joined.length === 0) return failed;
      recordDone(
        uid,
        joined.map((entry) => {
          const envelopeId =
            entry.bank.lines.find((line) => line.envelopeId !== null)
              ?.envelopeId ?? null;
          const look = envelopeId ? (looks.get(envelopeId) ?? null) : null;
          return {
            kind: 'merge' as const,
            title: EMAIL_MATCH_WORDS.joined,
            detail: getPurchaseTitle(entry.bank, nameOf),
            why: EMAIL_MATCH_WORDS.joinedWhy,
            undo: {
              kind: 'merge' as const,
              merged: entry,
              isEmailJoin: true,
            },
            subject: toPurchaseSubject(entry.bank, {
              merchant: entry.bank.merchant ?? entry.typed.merchant ?? null,
              itemId: envelopeId,
              toName: look?.name ?? null,
              toEmoji: look?.emoji ?? null,
            }),
          };
        }),
      );
      return failed;
    } catch (error) {
      console.error('Emails about one purchase were not joined', error);
      return joins.map(({ key }) => key);
    }
  };
}

/** Merges bank purchases with the ones typed by hand for them, one after another, and says so in one toast with an Undo that splits them all again; an automatic pass records each one in Done for you instead and shows no toast. `splits` are emailed orders that posted as several charges: each is merged the same way and always recorded in Done for you, and `onSplitFailed` hears one that did not merge. Resolves with how many merged; a pair another device changed first is skipped. */
export function useMergeWithUndo() {
  const { addToast } = useToast();
  const looks = useAppSelector(selectItemLooks);
  const nameOf = (envelopeId: string) =>
    looks.get(envelopeId)?.name ?? 'An envelope';
  const getDestinationId = (typed: OpenPurchase) =>
    typed.lines.find((line) => line.envelopeId !== null)?.envelopeId ?? null;
  const getDestination = (typed: OpenPurchase) => {
    const envelopeId = getDestinationId(typed);
    return envelopeId ? (looks.get(envelopeId) ?? null) : null;
  };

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
    isAutomatic = false,
    splits: readonly SplitPair[] = [],
    onSplitFailed: (split: SplitPair, error: unknown) => void = () => {},
  ): Promise<number> => {
    const encryption = await getRunwayEncryption(uid);
    const mergedSplits = await splits.reduce(
      async (done, split) => {
        const list = await done;
        try {
          const entry = await mergeEmailSplit(
            uid,
            encryption,
            split.banks,
            split.typed,
            describeSplitMatch(split, nameOf, false),
          );
          return [...list, entry];
        } catch (error) {
          onSplitFailed(split, error);
          return list;
        }
      },
      Promise.resolve([] as MergedSplit[]),
    );
    if (mergedSplits.length > 0) {
      recordDone(
        uid,
        mergedSplits.map((entry) => ({
          kind: 'merge' as const,
          title: EMAIL_MATCH_WORDS.split(entry.banks.length),
          detail: getPurchaseTitle(entry.typed, nameOf),
          why: null,
          undo: { kind: 'mergeSplit' as const, merged: entry },
          subject: toPurchaseSubject(entry.banks[0], {
            merchant: entry.banks[0].merchant ?? entry.typed.label ?? null,
            itemId: getDestinationId(entry.typed),
            toName: getDestination(entry.typed)?.name ?? null,
            toEmoji: getDestination(entry.typed)?.emoji ?? null,
          }),
        })),
      );
    }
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
    if (merged.length === 0) return mergedSplits.length;
    if (isAutomatic) {
      recordDone(
        uid,
        merged.map((entry) => ({
          kind: 'merge' as const,
          title:
            entry.typed.source === 'email'
              ? EMAIL_MATCH_WORDS.one
              : NEEDS_HOME_WORDS.matchedOne(
                  getPurchaseTitle(entry.typed, nameOf),
                ),
          detail:
            entry.typed.source === 'email'
              ? getPurchaseTitle(entry.typed, nameOf)
              : NEEDS_HOME_WORDS.matchedOneSub,
          why: null,
          undo: { kind: 'merge' as const, merged: entry, isEmailJoin: false },
          subject: toPurchaseSubject(entry.bank, {
            merchant: entry.bank.merchant ?? entry.typed.label ?? null,
            itemId: getDestinationId(entry.typed),
            toName: getDestination(entry.typed)?.name ?? null,
            toEmoji: getDestination(entry.typed)?.emoji ?? null,
          }),
        })),
      );
      return merged.length + mergedSplits.length;
    }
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
      description: isEmail
        ? undefined
        : merged.length === 1
          ? NEEDS_HOME_WORDS.matchedOneSub
          : NEEDS_HOME_WORDS.matchedManySub,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: NEEDS_HOME_WORDS.undo,
        onClick: () => void undo(uid, merged),
      },
    });
    return merged.length + mergedSplits.length;
  };
}

/** How many times an emailed order that posted as several charges is tried again after a failure other than another device changing it. */
const MAX_SPLIT_ATTEMPTS = 3;
const SPLIT_RETRY_MS = 30_000;

/** Older charges are left to the offer on their own sheet, so a first link never merges weeks of purchases at once. */
export const AUTO_MATCH_DAYS = 14;

/** Once both lists are read, merges each recent bank charge waiting in Needs a home with the one purchase typed by hand that it clearly is. Each pair is tried once per version of the two, so a refusal is not retried in a loop. */
export function useMatchBankPurchases(uid: string | null) {
  const waiting = useAppSelector(selectLinkWaiting);
  const isWaitingLoaded = useAppSelector(selectIsNeedsHomeLoaded);
  const purchases = useAppSelector((state) => state.runway.purchases);
  const isPurchasesLoaded = useAppSelector(
    (state) => state.runway.purchasesFrom !== null,
  );
  const merge = useMergeWithUndo();
  const mergeRef = useRef(merge);
  const tried = useRef(new Set<string>());
  const isRunning = useRef(false);
  const isWaitingToRun = useRef(false);
  const [runs, setRuns] = useState(0);

  useEffect(() => {
    mergeRef.current = merge;
  });

  useEffect(() => {
    if (uid === null || !isWaitingLoaded || !isPurchasesLoaded) return;
    if (isRunning.current) {
      isWaitingToRun.current = true;
      return;
    }
    const since = todayAsUtcDate() - AUTO_MATCH_DAYS * DAY_MS;
    const byId = new Map(
      [...waiting, ...purchases].map((purchase) => [purchase.id, purchase]),
    );
    const pairs = [...findPurchaseMatches(waiting, purchases).clear].flatMap(
      ([bankId, typedId]) => {
        const bank = byId.get(bankId);
        const typed = byId.get(typedId);
        if (!bank || !typed || bank.date < since) return [];
        const key = `${bank.id}:${bank.updatedAt}:${typed.id}:${typed.updatedAt}`;
        return tried.current.has(key) ? [] : [{ bank, typed, key }];
      },
    );
    if (pairs.length === 0) return;
    pairs.forEach(({ key }) => tried.current.add(key));
    isRunning.current = true;
    const run = async () => {
      try {
        await mergeRef.current(uid, pairs, false, true);
      } catch (error) {
        // The vault or the network failed before any pair was tried, so they may be tried again.
        pairs.forEach(({ key }) => tried.current.delete(key));
        console.error('Bank purchases were not matched', error);
      } finally {
        isRunning.current = false;
        if (isWaitingToRun.current) {
          isWaitingToRun.current = false;
          setRuns((count) => count + 1);
        }
      }
    };
    void run();
  }, [uid, waiting, purchases, isWaitingLoaded, isPurchasesLoaded, runs]);
}

/** Once both lists are read, joins a store order email with its bank alert email (`findEmailJoins`) first, then merges each bank charge with the purchase read from its email that it clearly is, however old the charge is, unless it is from before the bank was linked. Each pair is tried once per version of the two, so a refusal is not retried in a loop. */
export function useMatchEmailPurchases(uid: string | null) {
  const dispatch = useAppDispatch();
  const attempts = useRef(new Map<string, number>());
  const timers = useRef(new Set<number>());
  const needsHome = useAppSelector((state) => state.runway.needsHome);
  const purchases = useAppSelector((state) => state.runway.purchases);
  const isLinkHistory = useAppSelector(selectIsLinkHistory);
  const isReady = useAppSelector(
    (state) =>
      selectIsNeedsHomeLoaded(state) && state.runway.purchasesFrom !== null,
  );
  const merge = useMergeWithUndo();
  const mergeRef = useRef(merge);
  const join = useJoinEmails();
  const joinRef = useRef(join);
  const tried = useRef(new Set<string>());
  const isRunning = useRef(false);
  const isWaitingToRun = useRef(false);
  const [runs, setRuns] = useState(0);

  useEffect(() => {
    mergeRef.current = merge;
    joinRef.current = join;
  });

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => window.clearTimeout(timer));
  }, []);

  useEffect(() => {
    if (uid === null || !isReady) return;
    if (isRunning.current) {
      isWaitingToRun.current = true;
      return;
    }
    const byId = new Map(
      [...needsHome, ...purchases].map((purchase) => [purchase.id, purchase]),
    );
    const joins = [...findEmailJoins([...byId.values()])].flatMap(
      ([orderId, alertId]) => {
        const order = byId.get(orderId);
        const alert = byId.get(alertId);
        if (!order || !alert) return [];
        const key = `join:${order.id}:${order.updatedAt}:${alert.id}:${alert.updatedAt}`;
        return tried.current.has(key) ? [] : [{ order, alert, key }];
      },
    );
    if (joins.length > 0) {
      joins.forEach(({ key }) => tried.current.add(key));
      isRunning.current = true;
      void joinRef
        .current(uid, joins)
        .then((failed) =>
          failed.forEach((key) => {
            const count = (attempts.current.get(key) ?? 0) + 1;
            attempts.current.set(key, count);
            if (count >= MAX_SPLIT_ATTEMPTS) return;
            timers.current.add(
              window.setTimeout(() => {
                tried.current.delete(key);
                setRuns((runCount) => runCount + 1);
              }, SPLIT_RETRY_MS),
            );
          }),
        )
        .finally(() => {
          isRunning.current = false;
          setRuns((count) => count + 1);
        });
      return;
    }
    const twins = findEmailTwins([...byId.values()]);
    const pairs = [...twins.clear].flatMap(([emailId, bankId]) => {
      const typed = byId.get(emailId);
      const bank = byId.get(bankId);
      if (!bank || !typed || isLinkHistory(bank)) return [];
      const key = `${bank.id}:${bank.updatedAt}:${typed.id}:${typed.updatedAt}`;
      return tried.current.has(key) ? [] : [{ bank, typed, key }];
    });
    const splits = [...twins.split].flatMap(([emailId, bankIds]) => {
      const typed = byId.get(emailId);
      const banks = bankIds.flatMap((id) => byId.get(id) ?? []);
      if (!typed || banks.length !== bankIds.length) return [];
      if (banks.some(isLinkHistory)) return [];
      const key = getSplitKey(banks, typed);
      return tried.current.has(key) ? [] : [{ banks, typed, key }];
    });
    if (pairs.length === 0 && splits.length === 0) return;
    [...pairs, ...splits].forEach(({ key }) => tried.current.add(key));
    isRunning.current = true;
    const onSplitFailed = (key: string, error: unknown) => {
      console.error('An order from email was not matched', error);
      const message = error instanceof Error ? error.message : '';
      if (
        message === SPEND_WORDS.changedElsewhere ||
        message === PURCHASE_REMOVED_WORDS
      ) {
        return;
      }
      const count = (attempts.current.get(key) ?? 0) + 1;
      attempts.current.set(key, count);
      if (count >= MAX_SPLIT_ATTEMPTS) {
        dispatch(giveUpSplit(key));
        return;
      }
      timers.current.add(
        window.setTimeout(() => {
          tried.current.delete(key);
          setRuns((runCount) => runCount + 1);
        }, SPLIT_RETRY_MS),
      );
    };
    const run = async () => {
      try {
        await mergeRef.current(
          uid,
          pairs,
          false,
          true,
          splits,
          (split, error) => {
            const failed = splits.find((entry) => entry === split);
            if (failed) onSplitFailed(failed.key, error);
          },
        );
      } catch (error) {
        // The vault or the network failed before any pair was tried, so they may be tried again.
        [...pairs, ...splits].forEach(({ key }) => tried.current.delete(key));
        console.error('Purchases from email were not matched', error);
      } finally {
        isRunning.current = false;
        if (isWaitingToRun.current) {
          isWaitingToRun.current = false;
          setRuns((count) => count + 1);
        }
      }
    };
    void run();
  }, [uid, needsHome, purchases, isLinkHistory, isReady, runs, dispatch]);
}

/** Once the link-history range is read, merges each history purchase the person placed by hand with the one typed purchase it clearly is, at any age. Each pair is tried once per version of the two, so a refusal is not retried in a loop. */
export function useMatchLinkHistory(uid: string | null) {
  const level = useAppSelector(selectLevel);
  const duplicates = useAppSelector(selectHistoryDuplicates);
  const purchases = useAppSelector(selectHistoryPurchases);
  const isReady = useAppSelector(
    (state) =>
      selectIsNeedsHomeLoaded(state) &&
      state.runway.purchasesFrom !== null &&
      (state.runway.linkHistoryPurchases !== null ||
        selectLinkHistoryRanges(state) === ''),
  );
  const merge = useMergeWithUndo();
  const mergeRef = useRef(merge);
  const tried = useRef(new Set<string>());
  const isRunning = useRef(false);
  const isWaitingToRun = useRef(false);
  const [runs, setRuns] = useState(0);

  useEffect(() => {
    mergeRef.current = merge;
  });

  useEffect(() => {
    if (uid === null || !isReady || level !== 'link') return;
    if (isRunning.current) {
      isWaitingToRun.current = true;
      return;
    }
    const byId = new Map(purchases.map((purchase) => [purchase.id, purchase]));
    const pairs = [...duplicates.clear].flatMap(([bankId, typedId]) => {
      const bank = byId.get(bankId);
      const typed = byId.get(typedId);
      if (!bank || !typed) return [];
      const key = `${bank.id}:${bank.updatedAt}:${typed.id}:${typed.updatedAt}`;
      return tried.current.has(key) ? [] : [{ bank, typed, key }];
    });
    if (pairs.length === 0) return;
    pairs.forEach(({ key }) => tried.current.add(key));
    isRunning.current = true;
    const run = async () => {
      try {
        await mergeRef.current(uid, pairs, false, true);
      } catch (error) {
        // The vault or the network failed before any pair was tried, so they may be tried again.
        pairs.forEach(({ key }) => tried.current.delete(key));
        console.error('Purchases from before a link were not matched', error);
      } finally {
        isRunning.current = false;
        if (isWaitingToRun.current) {
          isWaitingToRun.current = false;
          setRuns((count) => count + 1);
        }
      }
    };
    void run();
  }, [uid, duplicates, purchases, isReady, level, runs]);
}

interface DepositPair {
  deposit: OpenPurchase;
  dayKey: string;
  dayOn: number;
  /** The day's pay line, given when the person links by hand, so its payer is remembered. */
  payLineId?: string;
}

/** Links deposits to their income days, one after another, and says so in one toast with an Undo that sends them all back to Needs a home; the automatic pass records each one in Done for you instead and shows no toast. Resolves with how many linked; a deposit another device changed first is skipped, or throws when `shouldThrow`. */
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
    if (assignedBy === 'auto') {
      recordDone(
        uid,
        done.map((entry) => ({
          kind: 'deposit' as const,
          title: DEPOSIT_WORDS.linkedOne(
            formatCents(-entry.deposit.amountCents),
            describePayDay(entry.dayOn),
          ),
          detail: DONE_FOR_YOU_WORDS.depositLinked,
          why: null,
          undo: {
            kind: 'deposit' as const,
            deposit: entry.deposit,
            linked: entry.linked,
            dayOn: entry.dayOn,
          },
          subject: toPurchaseSubject(entry.deposit, {
            toName: describePayDay(entry.dayOn),
          }),
        })),
      );
      return done.length;
    }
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

/** Once the days and Needs a home are read, links each recent posted deposit to the income day it clearly is. Each pair is tried once per version of the deposit, so a refusal is not retried in a loop. */
export function useMatchDeposits(uid: string | null) {
  const waiting = useAppSelector(selectLinkWaiting);
  const purchases = useAppSelector((state) => state.runway.purchases);
  const days = useAppSelector((state) =>
    selectDepositDays(state, todayAsUtcDate()),
  );
  const payers = useAppSelector(selectPayerMemories);
  const isReady = useAppSelector(
    (state) =>
      selectIsMemoriesLoaded(state) &&
      selectIsNeedsHomeLoaded(state) &&
      state.runway.purchasesFrom !== null &&
      selectIsPlanItemsLoaded(state) &&
      selectIsDaysLoaded(state) &&
      selectIsRecordsReady(state),
  );
  const link = useLinkDepositsWithUndo();
  const linkRef = useRef(link);
  const tried = useRef(new Set<string>());
  const isRunning = useRef(false);
  const isWaitingToRun = useRef(false);
  const [runs, setRuns] = useState(0);

  useEffect(() => {
    linkRef.current = link;
  });

  useEffect(() => {
    if (uid === null || !isReady) return;
    if (isRunning.current) {
      isWaitingToRun.current = true;
      return;
    }
    const since = todayAsUtcDate() - AUTO_MATCH_DAYS * DAY_MS;
    const byId = new Map(waiting.map((purchase) => [purchase.id, purchase]));
    const pairs = [
      ...findDepositDays(waiting, days, purchases, payers).clear,
    ].flatMap(([depositId, dayKey]) => {
      const deposit = byId.get(depositId);
      const day = days.find((entry) => entry.dayKey === dayKey);
      if (!deposit || !day || deposit.date < since) return [];
      const key = `${deposit.id}:${deposit.updatedAt}:${dayKey}`;
      return tried.current.has(key)
        ? []
        : [{ deposit, dayKey, dayOn: day.expectedOn, key }];
    });
    if (pairs.length === 0) return;
    pairs.forEach(({ key }) => tried.current.add(key));
    isRunning.current = true;
    const run = async () => {
      try {
        await linkRef.current(uid, pairs, 'auto');
      } catch (error) {
        // The vault or the network failed before any pair was tried, so they may be tried again.
        pairs.forEach(({ key }) => tried.current.delete(key));
        console.error('Deposits were not linked', error);
      } finally {
        isRunning.current = false;
        if (isWaitingToRun.current) {
          isWaitingToRun.current = false;
          setRuns((count) => count + 1);
        }
      }
    };
    void run();
  }, [uid, waiting, purchases, days, payers, isReady, runs]);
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

/** A payment covers the card in full when it is at least what the card owes now. */
const getCovers = (pair: AccountPairInput): CardPaymentCovers =>
  pair.out.amountCents >=
  Math.max(
    0,
    selectBalances(store.getState()).reserveByCard[
      pair.into.paidByCardId ?? ''
    ] ?? 0,
  )
    ? 'full'
    : 'part';

/** Ticks the income day's transfer that a move between two accounts is, unless it was ticked already, and records the tick on the money in so every way out of the pair unticks it; a code in either side's bank text names the transfer, else it is the hop into the receiving account that the day's window holds. Resolves with the money in as it now stands. A tick that does not save never fails the pairing. */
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
  const tick =
    (codes.length > 0 ? selectCodeTick(state, today, codes) : null) ??
    (into.accountId === null
      ? null
      : selectMoveTick(state, today, into.accountId, into.date, out.accountId));
  const unticked =
    untickedRef === null ? null : readTickRef(untickedRef, into.accountId);
  if (
    tick === null ||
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

/** Pairs money out with the money in it is the other side of, one after another, and says so in one toast with an Undo that sends them all back to Needs a home; the automatic pass records each one in Done for you instead and shows no toast. Resolves with how many paired; a pair another device changed first is skipped, or throws when `shouldThrow`. */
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
            getCovers(pair),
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
    if (assignedBy === 'auto') {
      recordDone(
        uid,
        done.map((entry) => ({
          kind: 'pair' as const,
          title: getTitle(entry),
          detail:
            entry.kind === 'cardPayment'
              ? DONE_FOR_YOU_WORDS.cardPaid
              : DONE_FOR_YOU_WORDS.moved,
          why: null,
          undo: {
            kind: 'pair' as const,
            out: entry.out,
            into: entry.into,
            pairKind: entry.kind,
            names: entry.names,
            paired: { out: entry.paired.out, into: entry.paired.into },
          },
          subject: toPurchaseSubject(entry.out, {
            fromName: entry.names.from,
            toName: entry.names.to,
          }),
        })),
      );
      return done.length;
    }
    const memoryId =
      assignedBy === 'person' && done.length === 1
        ? await rememberHandPair(uid, done[0].out, done[0].into)
        : null;
    addToast({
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
  const { addToast } = useToast();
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
            'person',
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

/** Once Needs a home, the accounts, the cards and the days are read, pairs each recent posted money out with the one money in it clearly is the other side of. Each pair is tried once per version of the two, so a refusal is not retried in a loop. */
export function useMatchAccountPairs(uid: string | null) {
  const waiting = useAppSelector((state) => state.runway.needsHome);
  const routes = useAppSelector(selectRouteMemories);
  const isReady = useAppSelector(
    (state) =>
      selectIsMemoriesLoaded(state) &&
      selectIsNeedsHomeLoaded(state) &&
      state.runway.purchasesFrom !== null &&
      state.runway.isCardsLoaded &&
      selectIsAccountsLoaded(state) &&
      selectIsMovesLoaded(state) &&
      selectIsPlanItemsLoaded(state) &&
      selectIsDaysLoaded(state) &&
      selectIsRecordsReady(state),
  );
  const pair = usePairAccountsWithUndo();
  const pairRef = useRef(pair);
  const tried = useRef(new Set<string>());
  const isRunning = useRef(false);
  const isWaitingToRun = useRef(false);
  const [runs, setRuns] = useState(0);

  useEffect(() => {
    pairRef.current = pair;
  });

  useEffect(() => {
    if (uid === null || !isReady) return;
    if (isRunning.current) {
      isWaitingToRun.current = true;
      return;
    }
    const since = todayAsUtcDate() - AUTO_MATCH_DAYS * DAY_MS;
    const byId = new Map(waiting.map((purchase) => [purchase.id, purchase]));
    const pairs = [...findAccountPairs(waiting, false, routes).clear].flatMap(
      ([outId, { inId, kind }]) => {
        const out = byId.get(outId);
        const into = byId.get(inId);
        if (!out || !into || out.date < since || into.date < since) return [];
        const key = `${out.id}:${out.updatedAt}:${into.id}:${into.updatedAt}`;
        return tried.current.has(key) ? [] : [{ out, into, kind, key }];
      },
    );
    if (pairs.length === 0) return;
    pairs.forEach(({ key }) => tried.current.add(key));
    isRunning.current = true;
    const run = async () => {
      try {
        await pairRef.current(uid, pairs, 'auto');
      } catch (error) {
        // The vault or the network failed before any pair was tried, so they may be tried again.
        pairs.forEach(({ key }) => tried.current.delete(key));
        console.error('Purchases were not paired', error);
      } finally {
        isRunning.current = false;
        if (isWaitingToRun.current) {
          isWaitingToRun.current = false;
          setRuns((count) => count + 1);
        }
      }
    };
    void run();
  }, [uid, waiting, routes, isReady, runs]);
}

/** Remembers the route of a move the person paired by hand, so the same move later pairs on its own when two could fit. Resolves with the new memory's id (for the Undo to forget) or null; never fails the pairing. */
export async function rememberHandPair(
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
export async function rememberHandDeposit(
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
