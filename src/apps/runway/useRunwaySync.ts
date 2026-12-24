import { useEffect } from 'react';

import { useNow } from '@/hooks/useNow';
import { clearFallback, reportFallback } from '@/lib/fallbacks/fallbacks';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import {
  EMAIL_PURCHASES_GATE_ID,
  SETTLED_DAYS_PREVIEW,
} from '@apps/runway/constants';
import {
  startEmailEventsListener,
  startEmailFiltersListener,
  startEmailIntakeListener,
} from '@apps/runway/store/listeners/emailListeners';

import {
  useRunwayActiveTab,
  useRunwayUrlState,
} from '@apps/runway/useRunwayUrlState';
import {
  getChangeWindow,
  toChangeWindowKey,
} from '@apps/runway/utils/changeWindow';
import { startChangesListener } from '@apps/runway/store/listeners/changeListeners';
import { useAppDispatch, useAppSelector } from '@/store';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { unlockSealedFormDrafts } from '@lib/app/formDrafts';
import {
  DEFAULT_SPEND_PERIOD,
  FORM_DRAFT_PREFIX,
  SORT_WAIT_MS,
} from '@apps/runway/constants';
import {
  getRunwayEncryption,
  openRunwayEncryption,
  getRunwayServerKey,
  isKeptKey,
} from '@apps/runway/queries/runwayKeyQueries';
import { createDraftSealer } from '@apps/runway/security';
import {
  ensurePlan,
  isPlanCached,
  isPlanStored,
  setPlanTimeZone,
} from '@apps/runway/store/actions/planActions';
import {
  startItemsListener,
  startVersionsListener,
} from '@apps/runway/store/listeners/itemListeners';
import {
  readLastConfirmedDay,
  startDaysListener,
  startRecordsListener,
} from '@apps/runway/store/listeners/dayListeners';
import { startAccountsListener } from '@apps/runway/store/listeners/accountListeners';
import {
  startAccountBalancesListener,
  startBankSharingListener,
  startCardStatementsListener,
  startStartedPaymentsListener,
  startLinksListener,
} from '@apps/runway/store/listeners/linkListeners';
import { startCardsListener } from '@apps/runway/store/listeners/cardListeners';
import { startExpensesListener } from '@apps/runway/store/listeners/expenseListeners';
import { startDoneForYouListener } from '@apps/runway/store/listeners/doneForYouListeners';
import { startMemoriesListener } from '@apps/runway/store/listeners/memoryListeners';
import {
  startAlertsListener,
  startAlertStatesListener,
} from '@apps/runway/store/listeners/alertListeners';
import { startBillRemindersListener } from '@apps/runway/store/listeners/billReminderListeners';
import { startRulesListener } from '@apps/runway/store/listeners/ruleListeners';
import { startMovesListener } from '@apps/runway/store/listeners/moveListeners';
import { getSpendRange } from '@apps/runway/utils/spendPeriod';
import {
  getDayKeyMonth,
  getHistoryRange,
  getTailRange,
} from '@apps/runway/utils/historyWindow';
import { getMonthStart } from '@apps/runway/engine/closings';
import {
  startNeedsHomeListener,
  startPurchasesListener,
} from '@apps/runway/store/listeners/purchaseListeners';
import { startClosingListener } from '@apps/runway/store/listeners/closingListeners';
import { startPlanListener } from '@apps/runway/store/listeners/planListener';
import {
  startFiguresListener,
  startServerRunListener,
} from '@apps/runway/store/listeners/figuresListener';
import { readLastWriteAt } from '@apps/runway/utils/figuresSnapshot';
import {
  selectListenFrom,
  selectRecentFrom,
} from '@apps/runway/store/selectors/historySelectors';
import { guessListenFrom, toClosingKey } from '@apps/runway/store/historyView';
import { selectEmailIntakeAttempt } from '@apps/runway/store/selectors/emailSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAwaitingSortIds,
  selectConfirmedDayIds,
  selectIsDaysLoaded,
  selectIsLedgerReady,
  selectLinkHistoryRanges,
  selectListedDays,
  selectNeedsLastPay,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';
import {
  setChanges,
  setChangesFailed,
  setCards,
  setLinks,
  setNeedsHome,
  setAccountBalances,
  setBankSharing,
  setCardStatements,
  setStartedPayments,
  setAccounts,
  setExpenses,
  setRules,
  setMemories,
  setDoneForYou,
  setAlerts,
  setAlertStates,
  setBillReminders,
  setEmailIntake,
  setIsEmailIntakeLoaded,
  setIsEmailIntakeFailed,
  setEmailEvents,
  setEmailFilters,
  setClosing,
  setDays,
  setItems,
  setKeyStatus,
  setMatchBrands,
  setMatchKeys,
  setMatchSources,
  setLoadDay,
  setGuessFrom,
  setMoves,
  clearHistory,
  clearPeriodPurchases,
  setHistoryDays,
  setHistoryFailed,
  setLastPay,
  setHistoryRecords,
  setLinkHistoryPurchases,
  setPeriodFailed,
  setPeriodPurchases,
  setPlan,
  endHeadStart,
  setFiguresSnapshot,
  setServerRanAt,
  setSortWaitCutoff,
  forgetServerRun,
  startHeadStart,
  setPurchases,
  setRecords,
  setVersions,
} from '@apps/runway/store/runwaySlice';

const zoneSent = new Set<string>();

const PLAN_CHECK_FALLBACK_KEY = 'runway-plan-check';
const shownFromKey = (uid: string) => `runway.shownFrom.${uid}`;

function readShownFrom(uid: string) {
  try {
    const value = Number(window.localStorage.getItem(shownFromKey(uid)));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function saveShownFrom(uid: string, from: number) {
  try {
    window.localStorage.setItem(shownFromKey(uid), String(from));
  } catch {
    // Storage may be blocked; the next visit then reads from the default guess.
  }
}

/**
 * Opens the plan: fetches the data key, creates the plan on first open, then
 * listens to it. `attempt` restarts it after a failure.
 */
export function useRunwaySync(uid: string | null, attempt: number) {
  const dispatch = useAppDispatch();
  const today = todayAsUtcDate(useNow(60_000));
  const keyStatus = useAppSelector((state) => state.runway.keyStatus);
  const confirmedDayIds = useAppSelector(selectConfirmedDayIds);
  const recentFrom = useAppSelector(selectRecentFrom);
  const listenFrom = useAppSelector(selectListenFrom);
  const closingKey = useAppSelector((state) =>
    toClosingKey(state.runway.plan?.dirtyFrom ?? null),
  );
  const isLedgerReady = useAppSelector(selectIsLedgerReady);
  const isHeadStartOver = useAppSelector(
    (state) => state.runway.isHeadStartOver,
  );
  const isPlanOpen = useAppSelector((state) => state.runway.plan !== null);
  const savedZone = useAppSelector(
    (state) => state.runway.plan?.timeZone ?? null,
  );

  useEffect(() => {
    if (!uid) return;
    const run = { isCurrent: true };

    openRunwayEncryption(uid)
      .then(async (encryption) => {
        void unlockSealedFormDrafts(
          uid,
          FORM_DRAFT_PREFIX,
          createDraftSealer(encryption),
        );
        // A plan saved on this device opens at once; creating one needs the server's own key.
        const isKept = isKeptKey(encryption);
        const isCached = !isKept && (await isPlanCached(uid));
        if (isKept) {
          if (!(await isPlanStored(uid))) {
            await ensurePlan(uid, await getRunwayServerKey(uid));
          }
        } else if (!isCached) {
          await ensurePlan(uid, encryption);
        }
        if (!run.isCurrent) return;
        if (isCached) {
          ensurePlan(uid, encryption)
            .then(() => {
              if (run.isCurrent) clearFallback(PLAN_CHECK_FALLBACK_KEY);
            })
            .catch((error: unknown) => {
              if (!run.isCurrent || !navigator.onLine) return;
              reportFallback({
                key: PLAN_CHECK_FALLBACK_KEY,
                feature: 'Runway',
                wanted: 'the plan checked on the server as it opened',
                used: 'the plan saved on this device, unchecked',
                reason: 'checking the plan on the server failed',
                cause: {
                  stage: 'ensurePlan',
                  detail:
                    error instanceof Error ? error.message : String(error),
                },
              });
            });
        }
        const loadDay = todayAsUtcDate();
        dispatch(setLoadDay(loadDay));
        dispatch(setGuessFrom(guessListenFrom(readShownFrom(uid), loadDay)));
        dispatch(setKeyStatus('ready'));
      })
      .catch(() => {
        if (run.isCurrent) dispatch(setKeyStatus('failed'));
      });

    return () => {
      run.isCurrent = false;
    };
  }, [uid, attempt, dispatch]);

  useEffect(() => {
    if (!uid) return;
    dispatch(startHeadStart(readLastWriteAt(uid)));
  }, [uid, dispatch]);

  useEffect(() => {
    if (uid && recentFrom !== null) saveShownFrom(uid, recentFrom);
  }, [uid, recentFrom]);

  useEffect(() => {
    if (isLedgerReady) dispatch(endHeadStart());
  }, [isLedgerReady, dispatch]);

  useEffect(() => {
    if (!uid) return;
    const stop = startServerRunListener(uid, (computedAt) =>
      dispatch(setServerRanAt({ computedAt, heardAt: Date.now() })),
    );
    return () => {
      stop();
      dispatch(forgetServerRun());
    };
  }, [uid, dispatch]);

  const awaitingSort = useAppSelector(selectAwaitingSortIds);
  const waitingList = useAppSelector((state) => state.runway.needsHome);
  useEffect(() => {
    if (awaitingSort.size === 0) return;
    const firstEnd = Math.min(
      ...waitingList
        .filter((purchase) => awaitingSort.has(purchase.id))
        .map((purchase) => purchase.createdAt + SORT_WAIT_MS),
    );
    const timer = window.setTimeout(
      () => dispatch(setSortWaitCutoff(Date.now() - SORT_WAIT_MS)),
      Math.max(0, firstEnd - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [awaitingSort, waitingList, dispatch]);

  useEffect(() => {
    if (!uid || keyStatus !== 'ready' || isLedgerReady || isHeadStartOver)
      return;

    const stop: { current: (() => void) | null } = { current: null };
    const run = { isCurrent: true };

    openRunwayEncryption(uid)
      .then((encryption) => {
        if (!run.isCurrent) return;
        stop.current = startFiguresListener(uid, encryption, (snapshot) =>
          dispatch(setFiguresSnapshot(snapshot)),
        );
      })
      .catch(() => undefined);

    return () => {
      run.isCurrent = false;
      stop.current?.();
    };
  }, [uid, keyStatus, isLedgerReady, isHeadStartOver, dispatch]);

  useEffect(() => {
    if (!uid || keyStatus !== 'ready' || !isPlanOpen) return;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!zone || zone === savedZone || zoneSent.has(uid)) return;
    zoneSent.add(uid);
    getRunwayEncryption(uid)
      .then((encryption) => setPlanTimeZone(uid, encryption, zone))
      .catch(() => {
        zoneSent.delete(uid);
      });
  }, [uid, keyStatus, isPlanOpen, savedZone]);

  useEffect(() => {
    if (!uid || keyStatus !== 'ready') return;

    const stops: { current: (() => void)[] } = { current: [] };
    const run = { isCurrent: true };

    openRunwayEncryption(uid).then((encryption) => {
      if (!run.isCurrent) return;
      const fail = () => dispatch(setKeyStatus('failed'));
      stops.current = [
        startPlanListener(
          uid,
          encryption,
          (plan) => dispatch(setPlan(plan)),
          fail,
        ),
        startItemsListener(
          uid,
          encryption,
          (items) => dispatch(setItems(items)),
          (keys, sources, brands) => {
            // The names mark both lists loaded, so the sources land first.
            dispatch(setMatchSources(sources));
            dispatch(setMatchBrands(brands));
            dispatch(setMatchKeys(keys));
          },
          fail,
        ),
        startVersionsListener(
          uid,
          encryption,
          (versions) => dispatch(setVersions(versions)),
          fail,
        ),
        startCardsListener(
          uid,
          encryption,
          (cards) => dispatch(setCards(cards)),
          fail,
        ),
        startAccountsListener(
          uid,
          encryption,
          (accounts) => dispatch(setAccounts(accounts)),
          fail,
        ),
        startLinksListener(
          uid,
          encryption,
          (links) => dispatch(setLinks(links)),
          fail,
        ),
        startAccountBalancesListener(
          uid,
          encryption,
          (balances) => dispatch(setAccountBalances(balances)),
          fail,
        ),
        startBankSharingListener(
          uid,
          (sharing) => dispatch(setBankSharing(sharing)),
          fail,
        ),
        startCardStatementsListener(
          uid,
          encryption,
          (statements) => dispatch(setCardStatements(statements)),
          fail,
        ),
        startStartedPaymentsListener(
          uid,
          encryption,
          (payments) => dispatch(setStartedPayments(payments)),
          fail,
        ),
        startExpensesListener(
          uid,
          encryption,
          (expenses) => dispatch(setExpenses(expenses)),
          fail,
        ),
        startRulesListener(
          uid,
          encryption,
          (rules) => dispatch(setRules(rules)),
          fail,
        ),
        startMemoriesListener(
          uid,
          encryption,
          (memories) => dispatch(setMemories(memories)),
          fail,
        ),
        startDoneForYouListener(
          uid,
          encryption,
          (entries) => dispatch(setDoneForYou(entries)),
          fail,
        ),
        startAlertsListener(
          uid,
          encryption,
          (alerts) => dispatch(setAlerts(alerts)),
          fail,
        ),
        startAlertStatesListener(
          uid,
          (states) => dispatch(setAlertStates(states)),
          fail,
        ),
        startBillRemindersListener(
          uid,
          (reminders) => dispatch(setBillReminders(reminders)),
          () => {
            dispatch(setBillReminders([]));
            fail();
          },
        ),
        startNeedsHomeListener(
          uid,
          encryption,
          (purchases) => dispatch(setNeedsHome(purchases)),
          fail,
        ),
      ];
    });

    return () => {
      run.isCurrent = false;
      stops.current.forEach((stop) => stop());
    };
  }, [uid, keyStatus, dispatch]);

  const isEmailGateOpen = useIsGateOpen('runway', EMAIL_PURCHASES_GATE_ID);
  const emailLevel = useAppSelector(selectLevel);
  const emailAttempt = useAppSelector(selectEmailIntakeAttempt);
  const isEmailOpen = isEmailGateOpen && emailLevel !== 'plan';

  useEffect(() => {
    if (!uid || keyStatus !== 'ready' || !isEmailOpen) return;

    const stops: { current: (() => void)[] } = { current: [] };
    const run = { isCurrent: true };

    openRunwayEncryption(uid)
      .then((encryption) => {
        if (!run.isCurrent) return;
        // Email is optional, so a failure here never closes the plan.
        const skip = (error: Error) =>
          console.error('Purchases from email did not open', error);
        stops.current = [
          startEmailIntakeListener(
            uid,
            encryption,
            (intake) => {
              dispatch(setEmailIntake(intake));
              dispatch(setIsEmailIntakeLoaded(true));
            },
            (error) => {
              skip(error);
              dispatch(setIsEmailIntakeFailed(true));
            },
          ),
          startEmailEventsListener(
            uid,
            encryption,
            (events) => dispatch(setEmailEvents(events)),
            skip,
          ),
          startEmailFiltersListener(
            uid,
            encryption,
            (filters) => dispatch(setEmailFilters(filters)),
            skip,
          ),
        ];
      })
      .catch((error: unknown) => {
        console.error('Purchases from email did not open', error);
        if (run.isCurrent) dispatch(setIsEmailIntakeFailed(true));
      });

    return () => {
      run.isCurrent = false;
      stops.current.forEach((stop) => stop());
      dispatch(setEmailIntake(null));
      dispatch(setIsEmailIntakeLoaded(false));
      dispatch(setIsEmailIntakeFailed(false));
      dispatch(setEmailEvents(null));
      dispatch(setEmailFilters([]));
    };
  }, [uid, keyStatus, isEmailOpen, emailAttempt, dispatch]);

  useEffect(() => {
    if (!uid || keyStatus !== 'ready') return;

    const stop: { current: (() => void) | null } = { current: null };
    const run = { isCurrent: true };
    const dirtyFrom = closingKey === 'none' ? null : closingKey;

    openRunwayEncryption(uid)
      .then((encryption) => {
        if (!run.isCurrent) return;
        stop.current = startClosingListener(
          uid,
          encryption,
          dirtyFrom,
          (closing) => dispatch(setClosing({ closing, key: closingKey })),
          () => dispatch(setKeyStatus('failed')),
        );
      })
      .catch(() => {
        if (run.isCurrent) dispatch(setKeyStatus('failed'));
      });

    return () => {
      run.isCurrent = false;
      stop.current?.();
    };
  }, [uid, keyStatus, closingKey, dispatch]);

  useEffect(() => {
    if (!uid || keyStatus !== 'ready' || listenFrom === null) return;

    const stops: { current: (() => void)[] } = { current: [] };
    const run = { isCurrent: true };

    openRunwayEncryption(uid)
      .then((encryption) => {
        if (!run.isCurrent) return;
        const fail = () => dispatch(setKeyStatus('failed'));
        stops.current = [
          startDaysListener(
            uid,
            encryption,
            listenFrom,
            (days) => dispatch(setDays({ from: listenFrom, days })),
            fail,
          ),
          startMovesListener(
            uid,
            encryption,
            listenFrom,
            (moves) => dispatch(setMoves({ from: listenFrom, moves })),
            fail,
          ),
          startPurchasesListener(
            uid,
            encryption,
            listenFrom,
            (purchases) =>
              dispatch(setPurchases({ from: listenFrom, purchases })),
            fail,
          ),
        ];
      })
      .catch(() => {
        if (run.isCurrent) dispatch(setKeyStatus('failed'));
      });

    return () => {
      run.isCurrent = false;
      stops.current.forEach((stop) => stop());
    };
  }, [uid, keyStatus, listenFrom, dispatch]);

  const needsLastPay = useAppSelector(selectNeedsLastPay);
  const lastPayAttempt = useAppSelector((state) => state.runway.lastPayAttempt);

  useEffect(() => {
    if (!uid || keyStatus !== 'ready' || !needsLastPay) return;
    if (recentFrom === null) return;

    const run = { isCurrent: true, isAnswered: false };
    const read = () =>
      openRunwayEncryption(uid)
        .then((encryption) => readLastConfirmedDay(uid, encryption, recentFrom))
        .then((found) => {
          if (!run.isCurrent) return;
          run.isAnswered = true;
          dispatch(
            setLastPay({
              ...found,
              before: recentFrom,
              error: null,
              isOffline: false,
            }),
          );
        })
        .catch((error: unknown) => {
          if (!run.isCurrent || run.isAnswered) return;
          console.error('The last pay was not read', error);
          dispatch(
            setLastPay({
              day: null,
              records: [],
              isCapped: false,
              before: recentFrom,
              error: error instanceof Error ? error.message : String(error),
              isOffline: !navigator.onLine,
            }),
          );
        });
    const retry = () => {
      if (!run.isAnswered) void read();
    };
    void read();
    window.addEventListener('online', retry);

    return () => {
      run.isCurrent = false;
      window.removeEventListener('online', retry);
    };
  }, [uid, keyStatus, needsLastPay, recentFrom, lastPayAttempt, dispatch]);

  const level = useAppSelector(selectLevel);
  const linkHistoryRanges = useAppSelector(selectLinkHistoryRanges);

  useEffect(() => {
    if (!uid || keyStatus !== 'ready' || level !== 'link') return;
    if (linkHistoryRanges === '') return;

    const stops: (() => void)[] = [];
    const run = { isCurrent: true };
    const ranges = linkHistoryRanges
      .split(',')
      .map((range) => range.split(':').map(Number));
    const read = new Map<number, OpenPurchase[]>();
    // Only the check for purchases in twice reads this, so a failure skips that check instead of closing the plan.
    const skipHistoryRead = (error: unknown) => {
      if (!run.isCurrent) return;
      console.error('Purchases from before a link were not read', error);
      dispatch(setLinkHistoryPurchases([]));
    };

    openRunwayEncryption(uid)
      .then((encryption) => {
        if (!run.isCurrent) return;
        ranges.forEach(([from, to], index) => {
          stops.push(
            startPurchasesListener(
              uid,
              encryption,
              from,
              (purchases) => {
                read.set(index, purchases);
                if (read.size < ranges.length) return;
                dispatch(setLinkHistoryPurchases([...read.values()].flat()));
              },
              skipHistoryRead,
              to,
            ),
          );
        });
      })
      .catch(skipHistoryRead);

    return () => {
      run.isCurrent = false;
      stops.forEach((stop) => stop());
      dispatch(setLinkHistoryPurchases(null));
    };
  }, [uid, keyStatus, level, linkHistoryRanges, dispatch]);

  useEffect(() => {
    if (!uid || keyStatus !== 'ready' || confirmedDayIds === null) return;

    const stop: { current: (() => void) | null } = { current: null };
    const run = { isCurrent: true };
    const dayIds = confirmedDayIds === '' ? [] : confirmedDayIds.split(',');

    openRunwayEncryption(uid)
      .then((encryption) => {
        if (!run.isCurrent) return;
        stop.current = startRecordsListener(
          uid,
          encryption,
          dayIds,
          (records) =>
            dispatch(setRecords({ dayIds: confirmedDayIds, records })),
          () => dispatch(setKeyStatus('failed')),
        );
      })
      .catch(() => {
        if (run.isCurrent) dispatch(setKeyStatus('failed'));
      });

    return () => {
      run.isCurrent = false;
      stop.current?.();
    };
  }, [uid, keyStatus, confirmedDayIds, dispatch]);

  const {
    moreEntry,
    logSpan,
    logPage,
    logItem,
    spendPeriod,
    daysMonth,
    openDayKey,
  } = useRunwayUrlState();
  const activeTab = useRunwayActiveTab();
  const isSpendOpen = activeTab === 'spend';
  const {
    from: periodFrom,
    to: periodTo,
    key: periodKey,
  } = getSpendRange(spendPeriod, today);
  const isChangeLogOpen = moreEntry === 'changeLog';

  const windowMonth =
    (openDayKey === null ? null : getDayKeyMonth(openDayKey)) ?? daysMonth;
  const isShortOfPays = useAppSelector(
    (state) =>
      selectIsDaysLoaded(state) &&
      selectListedDays(state, today).confirmed.length < SETTLED_DAYS_PREVIEW &&
      recentFrom !== null &&
      (state.runway.plan?.startDate ?? recentFrom) < recentFrom,
  );
  const getOlderRange = () => {
    if (recentFrom === null) return null;
    const tail = isShortOfPays ? getTailRange(recentFrom) : null;
    if (
      tail !== null &&
      daysMonth === null &&
      windowMonth !== null &&
      getMonthStart(windowMonth) >= tail.from
    )
      return tail;
    if (windowMonth !== null && getMonthStart(windowMonth) < recentFrom)
      return getHistoryRange(windowMonth, recentFrom);
    return tail;
  };
  const historyRange = getOlderRange();
  const isHistoryOpen =
    historyRange !== null && (activeTab === 'days' || openDayKey !== null);
  const historyFrom = historyRange?.from ?? 0;
  const historyTo = historyRange?.to ?? 0;
  const historyKey = historyRange?.key ?? '';

  useEffect(() => {
    if (!uid || keyStatus !== 'ready' || !isHistoryOpen) return;

    const stop: { current: (() => void) | null } = { current: null };
    const run = { isCurrent: true };

    openRunwayEncryption(uid)
      .then((encryption) => {
        if (!run.isCurrent) return;
        stop.current = startDaysListener(
          uid,
          encryption,
          historyFrom,
          (days) => dispatch(setHistoryDays({ key: historyKey, days })),
          (error) => {
            console.error('The older days did not open', error);
            dispatch(setHistoryFailed(historyKey));
          },
          historyTo,
        );
      })
      .catch(() => {
        if (run.isCurrent) dispatch(setHistoryFailed(historyKey));
      });

    return () => {
      run.isCurrent = false;
      stop.current?.();
      dispatch(clearHistory());
    };
  }, [
    uid,
    keyStatus,
    isHistoryOpen,
    historyFrom,
    historyTo,
    historyKey,
    dispatch,
  ]);

  const historyDayIds = useAppSelector((state) =>
    isHistoryOpen && state.runway.historyFor === historyKey
      ? state.runway.historyDays
          .filter((day) => day.status === 'confirmed')
          .map((day) => day.id)
          .sort()
          .join(',')
      : null,
  );

  useEffect(() => {
    if (!uid || keyStatus !== 'ready' || historyDayIds === null) return;

    const stop: { current: (() => void) | null } = { current: null };
    const run = { isCurrent: true };
    const dayIds = historyDayIds === '' ? [] : historyDayIds.split(',');

    openRunwayEncryption(uid)
      .then((encryption) => {
        if (!run.isCurrent) return;
        stop.current = startRecordsListener(
          uid,
          encryption,
          dayIds,
          (records) =>
            dispatch(setHistoryRecords({ dayIds: historyDayIds, records })),
          (error) => {
            console.error('The older days did not open', error);
            dispatch(setHistoryFailed(historyKey));
          },
        );
      })
      .catch(() => {
        if (run.isCurrent) dispatch(setHistoryFailed(historyKey));
      });

    return () => {
      run.isCurrent = false;
      stop.current?.();
    };
  }, [uid, keyStatus, historyDayIds, historyKey, dispatch]);

  // This month stays listened to after Spend closes, so returning to Spend (a kept tab) changes no figure.
  // An older period is let go, so what Home reads never depends on a Spend visit.
  const isPeriodRead = useAppSelector(
    (state) => state.runway.periodFor === periodKey,
  );
  const isPeriodHeld = isPeriodRead && spendPeriod === DEFAULT_SPEND_PERIOD;
  const isPeriodWanted = isSpendOpen || isPeriodHeld;

  useEffect(() => {
    if (!uid || keyStatus !== 'ready' || !isPeriodWanted) return;

    const stop: { current: (() => void) | null } = { current: null };
    const run = { isCurrent: true };

    openRunwayEncryption(uid)
      .then((encryption) => {
        if (!run.isCurrent) return;
        stop.current = startPurchasesListener(
          uid,
          encryption,
          periodFrom,
          (purchases) =>
            dispatch(setPeriodPurchases({ key: periodKey, purchases })),
          (error) => {
            console.error('The purchases did not open', error);
            dispatch(setPeriodFailed(periodKey));
          },
          periodTo,
        );
      })
      .catch(() => {
        if (run.isCurrent) dispatch(setPeriodFailed(periodKey));
      });

    return () => {
      run.isCurrent = false;
      stop.current?.();
      dispatch(clearPeriodPurchases());
    };
  }, [
    uid,
    keyStatus,
    isPeriodWanted,
    periodFrom,
    periodTo,
    periodKey,
    dispatch,
  ]);

  useEffect(() => {
    if (!uid || keyStatus !== 'ready' || !isChangeLogOpen) return;

    const stop: { current: (() => void) | null } = { current: null };
    const run = { isCurrent: true };
    const window = getChangeWindow(today, Number(logSpan), logPage);
    const key = toChangeWindowKey(window, logItem);

    openRunwayEncryption(uid)
      .then((encryption) => {
        if (!run.isCurrent) return;
        stop.current = startChangesListener(
          uid,
          encryption,
          { ...window, itemId: logItem },
          (changes) => dispatch(setChanges({ key, changes })),
          (error) => {
            console.error('The change log did not open', error);
            dispatch(setChangesFailed(key));
          },
        );
      })
      .catch(() => {
        if (run.isCurrent) dispatch(setChangesFailed(key));
      });

    return () => {
      run.isCurrent = false;
      stop.current?.();
    };
  }, [
    uid,
    keyStatus,
    isChangeLogOpen,
    logSpan,
    logPage,
    logItem,
    today,
    dispatch,
  ]);
}
