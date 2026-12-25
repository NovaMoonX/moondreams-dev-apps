import { useQuery } from '@tanstack/react-query';
import {
  Fragment,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { History, Loader, LockKeyhole, Settings, WifiOff } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import EmptyCard from '@/components/EmptyCard';
import KeptViews, { KeptView } from '@/components/KeptViews';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useDoneForYouToast } from '@/hooks/useDoneForYouToast';
import { leaveEntryToReopen } from '@/hooks/useBackHistory';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppDispatch, useAppSelector } from '@/store';
import TrustBrowserHint from '@/components/TrustBrowserHint';
import { useAuth } from '@/hooks/useAuth';
import { useTrustBrowserHint } from '@/hooks/useTrustBrowserHint';
import { useLoadFeatureGates } from '@/hooks/useFeatureGates';
import { useTrackAppUsage } from '@/hooks/useTrackAppUsage';
import DoneForYouSheet from '@/components/DoneForYouSheet';
import HeaderIconButton from '@/components/HeaderIconButton';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import ValuesHiddenProvider from '@/components/ValuesHiddenProvider';
import { getValuesHiddenKey, hideValues } from '@/hooks/useValuesHidden';
import { readHidesOnOpen } from '@apps/runway/utils/hideOnOpen';
import Loading from '@/ui/Loading';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { useDoneForYou } from '@apps/runway/hooks/useDoneForYou';
import { useKeepRefillMarks } from '@apps/runway/hooks/useKeepRefillMarks';
import {
  pruneDoneForYou,
  setDoneForYouSeen,
} from '@apps/runway/store/actions/doneForYouActions';
import { clearAskVisit } from '@apps/runway/ask/visit';
import AskButton from '@apps/runway/components/ask/AskButton';
import RecapHost from '@apps/runway/components/recap/RecapHost';
import {
  readRecapStatus,
  setRecapStatus,
  subscribeRecapStatus,
} from '@apps/runway/recap/status';
import PriorityDial from '@apps/runway/components/PriorityDial';
import RunwayBottomNav from '@apps/runway/components/RunwayBottomNav';
import IncomeDayScreen from '@apps/runway/screens/days/IncomeDayScreen';
import DaysScreen from '@apps/runway/screens/days/DaysScreen';
import AccountMovesScreen from '@apps/runway/screens/spend/AccountMovesScreen';
import RulesScreen from '@apps/runway/screens/spend/RulesScreen';
import NeedsHomeScreen from '@apps/runway/screens/spend/NeedsHomeScreen';
import FindRoomScreen from '@apps/runway/screens/home/FindRoomScreen';
import FreeToSpendScreen from '@apps/runway/screens/home/FreeToSpendScreen';
import SetupFlow from '@apps/runway/screens/start/SetupFlow';
import SharedReceiptScreen from '@apps/runway/screens/spend/SharedReceiptScreen';
import HomeScreen from '@apps/runway/screens/home/HomeScreen';
import RuleOverCover from '@apps/runway/components/RuleOverCover';
import AccountsScreen from '@apps/runway/screens/plan/AccountsScreen';
import MoneyRoutesScreen from '@apps/runway/screens/plan/MoneyRoutesScreen';
import ChangeLogScreen from '@apps/runway/screens/plan/ChangeLogScreen';
import DeletePlanScreen from '@apps/runway/screens/plan/DeletePlanScreen';
import NotificationsScreen from '@apps/runway/screens/plan/NotificationsScreen';
import WalletCardScreen from '@apps/runway/screens/plan/WalletCardScreen';
import TrackingScreen from '@apps/runway/screens/plan/TrackingScreen';
import SettingsScreen from '@apps/runway/screens/plan/SettingsScreen';
import PrioritiesScreen from '@apps/runway/screens/plan/PrioritiesScreen';
import PlanScreen from '@apps/runway/screens/plan/PlanScreen';
import { useRunwayTheme } from '@apps/runway/useRunwayTheme';
import RunwayUrlStateProvider from '@apps/runway/RunwayUrlStateProvider';
import {
  useRunwayActiveTab,
  useRunwayUrlState,
} from '@apps/runway/useRunwayUrlState';
import { leaveAfterSubviewCloses } from '@apps/runway/utils/leaveAfterClose';
import {
  ALERT_WORDS,
  DONE_FOR_YOU_WORDS,
  HISTORY_WORDS,
  RUNWAY_TAB_LABELS,
  TRUSTED_BROWSER_WORDS,
  EMAIL_PURCHASES_GATE_ID,
  RUNWAY_TABS,
  SETUP_FLOW_WORDS,
} from '@apps/runway/constants';
import { parseSetupAnswers } from '@apps/runway/utils/setupAnswers';
import { dropLeftoverSetup, forgetSetup } from '@apps/runway/utils/setupStore';
import { runwayKeyStore } from '@apps/runway/queries/runwayKeyQueries';
import { canKeepDeviceSecrets } from '@/lib/security';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import SpendScreen from '@apps/runway/screens/spend/SpendScreen';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectIsDaysLoaded,
  selectHistoryListedDays,
  selectIsDayOlderThanRecent,
  selectListedDays,
  selectSpendPurchases,
  selectIsPlanItemsLoaded,
  selectSetupState,
  selectAllCards,
  selectBills,
  selectEnvelopes,
} from '@apps/runway/store/selectors/runwaySelectors';
import { setKeyStatus } from '@apps/runway/store/runwaySlice';
import { useClosings } from '@apps/runway/hooks/useClosings';
import { useClearPriorityDialOnLeave } from '@apps/runway/hooks/usePriorityDial';
import {
  selectHistory,
  selectIsWindowLoaded,
} from '@apps/runway/store/selectors/historySelectors';
import { useSyncOnReturn } from '@apps/runway/hooks/useSyncOnReturn';
import { useFreshListenersOnReturn } from '@/hooks/useFreshListenersOnReturn';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useRunwaySync } from '@apps/runway/useRunwaySync';
import type { RunwayTab } from '@apps/runway/types';
import { setOpenItemRequest } from '@apps/runway/utils/openItemRequest';
import { isRevealPending } from '@apps/runway/utils/revealItem';
import { isTrackingLevel } from '@apps/runway/engine/level';

const tabScrolls = new Map<RunwayTab, number>();

function getFailedWords(isOffline: boolean, isTrusted: boolean) {
  if (!isOffline) {
    return 'Your plan cannot be opened right now. Nothing has been changed or lost.';
  }
  return isTrusted
    ? TRUSTED_BROWSER_WORDS.offlineNotSaved
    : TRUSTED_BROWSER_WORDS.offlineUntrusted;
}
const RESTORE_FRAMES = 40;
const SETTINGS_LABEL = 'Settings';

const PLAN_LEVEL_TABS = RUNWAY_TABS.filter((tab) => tab !== 'spend');

const getScreen = (tab: RunwayTab, onOpenDoneForYou: () => void) => {
  if (tab === 'days') return <DaysScreen />;
  if (tab === 'spend') return <SpendScreen />;
  if (tab === 'plan') return <PlanScreen />;
  return <HomeScreen onOpenDoneForYou={onOpenDoneForYou} />;
};

interface RunwayTabsProps {
  activeTab: RunwayTab;
  onChange: (tab: RunwayTab) => void;
  onOpenSettings: () => void;
  onOpenDoneForYou: () => void;
}

/** A tab opens where it was left (the top on a first visit), and tapping the open tab again goes to its top. */
function RunwayTabs({
  activeTab,
  onChange,
  onOpenSettings,
  onOpenDoneForYou,
}: RunwayTabsProps) {
  const hasItems = useAppSelector((state) => state.runway.items.length > 0);
  const hasPurchases = useAppSelector(
    (state) => selectSpendPurchases(state).length > 0,
  );
  const isPlanLevel = useAppSelector((state) => selectLevel(state) === 'plan');
  const hasFigures = activeTab === 'spend' ? hasPurchases : hasItems;

  useLayoutEffect(() => {
    const target = tabScrolls.get(activeTab) ?? 0;
    const state = { isRestoring: true, frame: 0, id: 0 };
    const stopRestoring = () => {
      state.isRestoring = false;
    };
    const restore = () => {
      if (!state.isRestoring) return;
      if (isRevealPending()) {
        state.isRestoring = false;
        return;
      }
      if (Math.abs(window.scrollY - target) >= 2) window.scrollTo(0, target);
      state.frame += 1;
      if (state.frame >= RESTORE_FRAMES) {
        state.isRestoring = false;
        return;
      }
      state.id = requestAnimationFrame(restore);
    };
    const save = () => {
      if (!state.isRestoring) tabScrolls.set(activeTab, window.scrollY);
    };
    restore();
    window.addEventListener('scroll', save, { passive: true });
    window.addEventListener('wheel', stopRestoring, { passive: true });
    window.addEventListener('touchstart', stopRestoring, { passive: true });
    return () => {
      cancelAnimationFrame(state.id);
      window.removeEventListener('scroll', save);
      window.removeEventListener('wheel', stopRestoring);
      window.removeEventListener('touchstart', stopRestoring);
    };
  }, [activeTab]);

  const handleChange = (tab: RunwayTab) => {
    if (tab !== activeTab) {
      onChange(tab);
      return;
    }
    tabScrolls.set(tab, 0);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className='page pb-28'>
      <div className='mx-auto max-w-4xl space-y-4 py-6 [@media(max-height:599px)]:py-1'>
        <div className='flex h-10 items-center justify-between gap-3'>
          <h1 className='text-2xl font-semibold'>
            {RUNWAY_TAB_LABELS[activeTab]}
          </h1>
          <div className='flex shrink-0 items-center gap-3'>
            <AskButton screen={activeTab} />
            {activeTab === 'plan' && <PriorityDial />}
            {hasFigures && <ValuesEyeButton />}
            <HeaderIconButton
              label={SETTINGS_LABEL}
              onClick={onOpenSettings}
              icon={<Settings className='size-4' aria-hidden='true' />}
            />
          </div>
        </div>
        <KeptViews
          views={isPlanLevel ? PLAN_LEVEL_TABS : RUNWAY_TABS}
          activeView={activeTab}
          render={(tab) => getScreen(tab, onOpenDoneForYou)}
        />
      </div>
      <RunwayBottomNav value={activeTab} onChange={handleChange} />
    </div>
  );
}

function RunwayContent() {
  const { user, loading } = useAuth();
  const isTrusted =
    useQuery({
      ...runwayKeyStore.trustedQueryOptions(user?.uid ?? ''),
      enabled: canKeepDeviceSecrets() && user !== null,
    }).data ?? false;
  useClearPriorityDialOnLeave();
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (uid === null || !readHidesOnOpen(uid)) return;
    hideValues(getValuesHiddenKey('runway', uid));
  }, [uid]);
  const requestedTab = useRunwayActiveTab();
  const {
    showTab,
    openDayKey,
    closeDay,
    showDaysMonth,
    getMonthUnderDay,
    moreEntry,
    openMoreEntry,
    closeMoreEntry,
    isRoutesOpen,
    isUnderSettings,
    backToSettings,
    closeRoutes,
    view,
    closeView,
    settingsView,
    closeSettingsView,
    showOnPlan,
    openEnvelope,
    clearOpenEnvelope,
    openCardId,
    clearOpenCard,
    openBillId,
    clearOpenBill,
    showPlanSection,
    sharedId,
    closeShared,
    showPurchaseOnSpend,
  } = useRunwayUrlState();
  const today = todayAsUtcDate(useNow(60_000));
  const isPlanItemsLoaded = useAppSelector(selectIsPlanItemsLoaded);
  const isDaysLoaded = useAppSelector(selectIsDaysLoaded);
  const isItemsLoaded = isPlanItemsLoaded && isDaysLoaded;
  const isLiveOpenEnvelope = useAppSelector((state) =>
    selectEnvelopes(state, today).some(({ item }) => item.id === openEnvelope),
  );
  const { addToast } = useToast();
  const handledEnvelope = useRef<string | null>(null);
  useEffect(() => {
    if (openEnvelope === null) {
      handledEnvelope.current = null;
      return;
    }
    if (!isPlanItemsLoaded) return;
    if (handledEnvelope.current === openEnvelope) return;
    handledEnvelope.current = openEnvelope;
    const itemId = openEnvelope;
    const open = async () => {
      // Cleared on the entry the link landed on before anything is pushed, or Back would land on it and open it again.
      await clearOpenEnvelope();
      if (isLiveOpenEnvelope) {
        await showOnPlan('envelopes', { itemId });
      } else {
        addToast({ title: ALERT_WORDS.envelopeGone, type: 'info' });
      }
    };
    void open();
  }, [openEnvelope, isPlanItemsLoaded, isLiveOpenEnvelope]); // eslint-disable-line react-hooks/exhaustive-deps
  const isLiveOpenCard = useAppSelector((state) =>
    selectAllCards(state).some((card) => card.id === openCardId),
  );
  const isLiveOpenBill = useAppSelector((state) =>
    selectBills(state, today).some(({ item }) => item.id === openBillId),
  );
  const isCardsLoaded = useAppSelector(
    (state) => state.runway.isCardsLoaded && state.runway.isLoaded,
  );
  const isTrackLevel = useAppSelector((state) =>
    isTrackingLevel(selectLevel(state)),
  );
  const handledCard = useRef<string | null>(null);
  // Landing on the list rewrites the address once more, so the effect can see the same stale id twice; say so once.
  const toldGone = useRef<string | null>(null);
  const tellGone = (id: string, title: string) => {
    if (toldGone.current === id) return;
    toldGone.current = id;
    addToast({ title, type: 'info' });
  };
  // A link from outside (the Wallet card) names a card; a stale id lands on the cards list and says so. Waits for the plan, whose level decides.
  useEffect(() => {
    if (openCardId === null) {
      handledCard.current = null;
      return;
    }
    if (!isCardsLoaded || handledCard.current === openCardId) return;
    handledCard.current = openCardId;
    const cardId = openCardId;
    const open = async () => {
      await clearOpenCard();
      if (!isTrackLevel) {
        tellGone(cardId, ALERT_WORDS.cardsFromTrack);
        return;
      }
      if (isLiveOpenCard) {
        await showOnPlan('cards', { itemId: cardId });
      } else {
        await showPlanSection('cards');
        await showTab('plan');
        tellGone(cardId, ALERT_WORDS.cardGone);
      }
    };
    void open();
  }, [openCardId, isCardsLoaded, isLiveOpenCard]); // eslint-disable-line react-hooks/exhaustive-deps
  const handledBill = useRef<string | null>(null);
  useEffect(() => {
    if (openBillId === null) {
      handledBill.current = null;
      return;
    }
    if (!isPlanItemsLoaded || handledBill.current === openBillId) return;
    handledBill.current = openBillId;
    const billId = openBillId;
    const open = async () => {
      await clearOpenBill();
      if (isLiveOpenBill) {
        await showOnPlan('bills', { itemId: billId });
      } else {
        await showPlanSection('bills');
        await showTab('plan');
        tellGone(billId, ALERT_WORDS.billGone);
      }
    };
    void open();
  }, [openBillId, isPlanItemsLoaded, isLiveOpenBill]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasOpenDay = useAppSelector((state) => {
    if (openDayKey === null) return false;
    const { open, confirmed } = selectListedDays(state, today);
    return [
      ...open,
      ...confirmed,
      ...selectHistoryListedDays(state, today),
    ].some((day) => day.dayKey === openDayKey);
  });
  const isOlderDayLoading = useAppSelector(
    (state) =>
      openDayKey !== null &&
      selectIsDayOlderThanRecent(state, openDayKey) &&
      state.runway.historyFor === null,
  );
  // A day opened from a month's list takes that list's place in history, so closing it returns there.
  const closeOpenDay = () => {
    const month = getMonthUnderDay();
    closeDay();
    if (month !== null && activeTab === 'days') showDaysMonth(month);
  };
  const setupState = useAppSelector(selectSetupState);
  const level = useAppSelector(selectLevel);
  const activeTab =
    requestedTab === 'spend' && level === 'plan' ? 'home' : requestedTab;
  const dispatch = useAppDispatch();
  const keyStatus = useAppSelector((state) => state.runway.keyStatus);
  const networkStatus = useNetworkStatus();
  const isOffline =
    networkStatus === 'offline' || networkStatus === 'reconnecting';
  const isPlanLoaded = useAppSelector((state) => state.runway.isLoaded);
  const trustHint = useTrustBrowserHint(
    runwayKeyStore,
    user !== null &&
      !isOffline &&
      keyStatus !== 'failed' &&
      (keyStatus !== 'ready' || !isPlanLoaded || !isPlanItemsLoaded),
  );
  const [attempt, setAttempt] = useState(0);
  const [isInSetup, setIsInSetup] = useState(false);
  const { isScrambled } = useValuesHidden();

  useRunwayTheme();
  useEffect(
    () => () => {
      tabScrolls.clear();
      setOpenItemRequest(null);
      clearAskVisit();
      setRecapStatus('pending');
    },
    [],
  );
  useTrackAppUsage('runway', user?.uid ?? null);
  useLoadFeatureGates('runway', user?.uid ?? null);
  useRunwaySync(user?.uid ?? null, attempt);
  useSyncOnReturn();
  useKeepRefillMarks();
  useFreshListenersOnReturn(useIsGateOpen('runway', EMAIL_PURCHASES_GATE_ID));
  const doneForYou = useDoneForYou();
  const [isDoneForYouOpen, setIsDoneForYouOpen] = useState(false);
  const [returnId, setReturnId] = useState<string | null>(null);
  const closeCover = () => {
    setReturnId(doneForYou.coverEntryId);
    doneForYou.closeCover();
    setIsDoneForYouOpen(true);
  };
  const openDoneForYou = () => {
    setIsDoneForYouOpen(true);
    if (!user) return;
    setDoneForYouSeen(user.uid).catch((error: unknown) =>
      console.error('Done for you was not marked seen', error),
    );
    void pruneDoneForYou(user.uid);
  };
  const closeDoneForYou = () => {
    setIsDoneForYouOpen(false);
    setReturnId(null);
    if (!user) return;
    setDoneForYouSeen(user.uid).catch((error: unknown) =>
      console.error('Done for you was not marked seen', error),
    );
  };
  // What the app sorted is said by the morning recap when it opens, so the toast waits for it.
  const recapStatus = useSyncExternalStore(
    subscribeRecapStatus,
    readRecapStatus,
  );
  const toastedKey = `runway.doneForYouToasted.${user?.uid ?? ''}`;
  useDoneForYouToast({
    items: doneForYou.items,
    isReady:
      recapStatus === 'done' &&
      user !== null &&
      keyStatus === 'ready' &&
      isPlanLoaded &&
      doneForYou.isReady,
    storageKey: toastedKey,
    buildTitle: DONE_FOR_YOU_WORDS.summary,
    viewLabel: DONE_FOR_YOU_WORDS.view,
    onView: openDoneForYou,
  });
  const isDeletingPlan = moreEntry === 'settings' && settingsView === 'delete';
  const { retry: retryHistory } = useClosings(
    isDeletingPlan ? null : (user?.uid ?? null),
  );
  const historyStatus = useAppSelector((state) => selectHistory(state).status);
  const isHistoryShown = useAppSelector(selectIsWindowLoaded);

  const tryAgain = () => {
    dispatch(setKeyStatus('loading'));
    setAttempt((current) => current + 1);
  };

  const isSettingsShown = moreEntry === 'settings';
  const settingsScroll = useRef(0);
  useLayoutEffect(() => {
    if (!isSettingsShown) return;
    window.scrollTo(0, settingsScroll.current);
    const keep = () => {
      settingsScroll.current = window.scrollY;
    };
    window.addEventListener('scroll', keep, { passive: true });
    return () => window.removeEventListener('scroll', keep);
  }, [isSettingsShown]);
  useEffect(() => {
    if (!isSettingsShown && !isUnderSettings) settingsScroll.current = 0;
  }, [isSettingsShown, isUnderSettings]);

  // Hidden rather than unmounted under a page it opened: its own Back entry stays, and it shows again where it was.
  const settings = (
    <div className={isUnderSettings ? 'hidden' : undefined}>
      <SettingsScreen
        onClose={closeMoreEntry}
        onOpenDoneForYou={openDoneForYou}
      />
    </div>
  );
  const closeEntry = isUnderSettings ? backToSettings : closeMoreEntry;

  // Made-up amounts are worked out as each figure is formatted, so the screens mount afresh when they start or stop.
  const getView = () => {
    if (loading) {
      return <Loading />;
    }

    if (!user) {
      return <SetupFlow onHold={() => {}} onDone={() => {}} />;
    }

    if (isDeletingPlan && keyStatus === 'ready') {
      return (
        <div>
          {settings}
          <DeletePlanScreen
            onClose={closeSettingsView}
            onDeleted={() => {
              setAttempt((current) => current + 1);
              leaveAfterSubviewCloses(() => {
                showTab('home');
                closeMoreEntry();
              });
            }}
          />
        </div>
      );
    }

    if (keyStatus === 'failed') {
      return (
        <div className='page'>
          <div className='mx-auto max-w-4xl py-6'>
            <EmptyCard
              icon={
                isOffline ? (
                  <WifiOff className='h-5 w-5' />
                ) : (
                  <LockKeyhole className='h-5 w-5' />
                )
              }
              action={
                <Button variant='secondary' size='sm' onClick={tryAgain}>
                  Try again
                </Button>
              }
            >
              {getFailedWords(isOffline, isTrusted)}
            </EmptyCard>
          </div>
        </div>
      );
    }

    if (
      keyStatus === 'ready' &&
      isPlanLoaded &&
      ((historyStatus === 'building' && !isHistoryShown) ||
        historyStatus === 'failed')
    ) {
      return (
        <div className='page'>
          <div className='mx-auto max-w-4xl py-6'>
            {historyStatus === 'building' ? (
              <EmptyCard icon={<Loader className='h-5 w-5 animate-spin' />}>
                <span className='block font-medium'>
                  {HISTORY_WORDS.updating}
                </span>
                <span className='block'>{HISTORY_WORDS.updatingBody}</span>
              </EmptyCard>
            ) : (
              <EmptyCard
                icon={<History className='h-5 w-5' />}
                action={
                  <Button variant='secondary' size='sm' onClick={retryHistory}>
                    {HISTORY_WORDS.tryAgain}
                  </Button>
                }
              >
                {HISTORY_WORDS.failed}
              </EmptyCard>
            )}
          </div>
        </div>
      );
    }

    if (keyStatus !== 'ready' || !isPlanLoaded || trustHint.isHolding) {
      return (
        <div className='page'>
          <div className='mx-auto max-w-4xl py-6'>
            <div className='space-y-3'>
              <EmptyCard icon={<Loader className='h-5 w-5 animate-spin' />}>
                Getting your plan ready.
              </EmptyCard>
              <TrustBrowserHint isShown={trustHint.isHintShown} />
            </div>
          </div>
        </div>
      );
    }

    if (view === 'accountMoves' && isTrackingLevel(level)) {
      return (
        <div>
          <AccountMovesScreen onClose={closeView} />
        </div>
      );
    }

    if (view === 'rules' && isTrackingLevel(level)) {
      return (
        <div>
          <RulesScreen onClose={closeView} />
        </div>
      );
    }

    if (view === 'needsHome' && isTrackingLevel(level)) {
      return (
        <div>
          <NeedsHomeScreen onClose={closeView} />
        </div>
      );
    }

    if (
      view === 'freeToSpend' ||
      (typeof view === 'string' && view.startsWith('held')) ||
      ((view === 'checkAmount' ||
        view === 'checkBalance' ||
        view === 'freeToSpendAlerts') &&
        isTrackingLevel(level)) ||
      (view === 'cashPosition' && level === 'link')
    ) {
      return (
        <div>
          <FreeToSpendScreen onClose={closeView} />
        </div>
      );
    }

    if (view === 'findRoom') {
      return (
        <div>
          <FindRoomScreen onClose={closeView} />
        </div>
      );
    }

    if (isRoutesOpen) {
      return (
        <div>
          <MoneyRoutesScreen onClose={closeRoutes} />
        </div>
      );
    }

    if (moreEntry === 'priorities') {
      return (
        <div>
          {isUnderSettings && settings}
          <PrioritiesScreen onClose={closeEntry} />
        </div>
      );
    }

    if (moreEntry === 'accounts') {
      return (
        <div>
          {isUnderSettings && settings}
          <AccountsScreen onClose={closeEntry} />
        </div>
      );
    }

    if (moreEntry === 'changeLog') {
      return (
        <div>
          {isUnderSettings && settings}
          <ChangeLogScreen onClose={closeEntry} />
        </div>
      );
    }

    if (moreEntry === 'settings') {
      return (
        <div>
          {settings}
          {settingsView === 'tracking' && (
            <TrackingScreen onClose={closeSettingsView} />
          )}
          {settingsView === 'notifications' && (
            <NotificationsScreen onClose={closeSettingsView} />
          )}
          {settingsView === 'wallet' && (
            <WalletCardScreen onClose={closeSettingsView} />
          )}
        </div>
      );
    }

    // Screens opened from an income day sit above it, so the day is checked last.
    if (
      openDayKey !== null &&
      (hasOpenDay || !isItemsLoaded || isOlderDayLoading)
    ) {
      return (
        <div>
          <IncomeDayScreen dayKey={openDayKey} onClose={closeOpenDay} />
        </div>
      );
    }

    if (!isPlanItemsLoaded || trustHint.isHolding) {
      return (
        <div className='page'>
          <div className='mx-auto max-w-4xl py-6'>
            <div className='space-y-3'>
              <EmptyCard icon={<Loader className='h-5 w-5 animate-spin' />}>
                Getting your plan ready.
              </EmptyCard>
              <TrustBrowserHint isShown={trustHint.isHintShown} />
            </div>
          </div>
        </div>
      );
    }

    if (isInSetup || setupState !== 'ready') {
      return (
        <SetupFlow
          onHold={() => setIsInSetup(true)}
          onDone={() => setIsInSetup(false)}
        />
      );
    }

    if (sharedId !== null) {
      return (
        <SharedReceiptScreen
          sharedId={sharedId}
          onClose={closeShared}
          onAttached={async (purchaseId) => {
            await closeShared();
            await showPurchaseOnSpend(purchaseId);
          }}
        />
      );
    }

    return null;
  };
  const shownView = getView();
  // The tabs stay built under a screen opened over them, so closing it shows the tab at once instead of rebuilding it.
  const canKeepTabs =
    !loading &&
    user !== null &&
    keyStatus === 'ready' &&
    isPlanLoaded &&
    isPlanItemsLoaded &&
    !trustHint.isHolding &&
    historyStatus !== 'failed' &&
    !(historyStatus === 'building' && !isHistoryShown) &&
    !isInSetup &&
    setupState === 'ready';
  const planSetup = useAppSelector((state) => state.runway.plan?.setup ?? null);
  const tellLeftover = useEffectEvent(() => {
    if (dropLeftoverSetup(planSetup))
      addToast({ title: SETUP_FLOW_WORDS.leftOver, type: 'info' });
  });
  useEffect(() => {
    if (canKeepTabs) tellLeftover();
  }, [canKeepTabs]);
  const setupUid = user?.uid ?? null;
  const isSetupSaved =
    canKeepTabs && parseSetupAnswers(planSetup, null)?.committedAt != null;
  useEffect(() => {
    if (setupUid !== null && isSetupSaved) forgetSetup(setupUid);
  }, [setupUid, isSetupSaved]);

  return (
    <>
      <Fragment key={isScrambled ? 'made-up' : 'real'}>
        {canKeepTabs && (
          <KeptView isShown={shownView === null}>
            <RunwayTabs
              activeTab={activeTab}
              onChange={showTab}
              onOpenSettings={() => openMoreEntry('settings')}
              onOpenDoneForYou={openDoneForYou}
            />
          </KeptView>
        )}
        {shownView}
      </Fragment>
      <DoneForYouSheet
        key={returnId ?? 'list'}
        startId={returnId}
        isOpen={isDoneForYouOpen}
        onClose={closeDoneForYou}
        title={DONE_FOR_YOU_WORDS.title}
        items={doneForYou.items}
        onUndo={doneForYou.undo}
        words={DONE_FOR_YOU_WORDS}
        renderText={(text) => <MaskedText>{text}</MaskedText>}
        titleTrailing={<ValuesEyeButton />}
      />
      {doneForYou.coverId !== null && recapStatus !== 'open' && (
        <RuleOverCover purchaseId={doneForYou.coverId} onClose={closeCover} />
      )}
      {user !== null &&
        keyStatus === 'ready' &&
        isPlanLoaded &&
        isPlanItemsLoaded &&
        setupState === 'ready' &&
        !isInSetup && (
          <RecapHost
            key={user.uid}
            isClear={
              view === null &&
              moreEntry === null &&
              openDayKey === null &&
              sharedId === null &&
              !isRoutesOpen &&
              !isDoneForYouOpen
            }
            toastedKey={toastedKey}
            onOpenDoneForYou={openDoneForYou}
          />
        )}
    </>
  );
}

const isReloadOnDay = () => {
  const [load] = performance.getEntriesByType(
    'navigation',
  ) as PerformanceNavigationTiming[];
  return (
    load?.type === 'reload' &&
    new URL(load.name).searchParams.has('day') &&
    new URLSearchParams(window.location.search).has('day')
  );
};

function RunwayPage() {
  // A reload strips the open day's mark from its entry, so its layer would push a second one and Back would do nothing once.
  useLayoutEffect(() => {
    if (isReloadOnDay()) leaveEntryToReopen('day');
  }, []);
  return (
    <ValuesHiddenProvider scopeId='runway'>
      <RunwayUrlStateProvider>
        <RunwayContent />
      </RunwayUrlStateProvider>
    </ValuesHiddenProvider>
  );
}

export default RunwayPage;
