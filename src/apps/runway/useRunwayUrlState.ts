import {
  parseAsArrayOf,
  parseAsBoolean,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
  useQueryState,
} from 'nuqs';
import { SHARED_PARAM } from '@/lib/sharedFiles';
import { createContext, useContext, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

import {
  isHistoryStep,
  keepEntryFor,
  leaveEntryToReopen,
  markHistoryStep,
  pushAddressStep,
  stepBackFromLayer,
  closeLayerByAddress,
} from '@/hooks/useBackHistory';

import {
  CHANGE_LOG_SPANS,
  DAYS_VIEWS,
  ADD_REQUEST_KINDS,
  DEFAULT_CHANGE_LOG_SPAN,
  DEFAULT_PLAN_SECTION,
  DEFAULT_SPEND_PERIOD,
  SPEND_KINDS,
  SPEND_PERIODS,
  MAX_CHANGE_LOG_PAGE,
  DEFAULT_RUNWAY_TAB,
  MORE_ENTRIES,
  PLAN_SECTIONS,
  RUNWAY_TABS,
  RUNWAY_VIEWS,
  SETTINGS_VIEWS,
} from '@apps/runway/constants';
import type { AskDoorTarget } from '@apps/runway/ask/types';
import { isMonthKey } from '@apps/runway/engine/closings';
import { revealItem } from '@apps/runway/utils/revealItem';
import {
  setOpenItemRequest,
  useOpenItemRequest,
} from '@apps/runway/utils/openItemRequest';
import type { MoreEntry, PlanSection, RunwayTab } from '@apps/runway/types';

/** True inside a view drawn only as a preview (the next Plan view under a swiping finger), which must never act on what the URL asks for. */
export const RunwayPreviewContext = createContext(false);

const DAY_DOOR_STEP = 'runwayDayDoor';

// The router reads the address once Back is answered and drops a write made while answering it, so a
// param that Back's own handlers change is written into the address first.
const writeAddress = (param: string, value: string | null) => {
  const address = new URL(window.location.href);
  if (value === null) address.searchParams.delete(param);
  else address.searchParams.set(param, value);
  window.history.replaceState(window.history.state, '', address);
};

/** Runway's open tab and income day, kept in the URL so a reload and a return from another app land on the same tab. Read once for all of Runway by `RunwayUrlStateProvider`; screens read it through `useRunwayUrlState`. */
export function useRunwayUrlSource() {
  const navigate = useNavigate();
  const [requestedTab, setRequestedTab] = useQueryState(
    'tab',
    parseAsStringLiteral(RUNWAY_TABS),
  );

  const [requestedSection, setRequestedSection] = useQueryState(
    'section',
    parseAsStringLiteral(PLAN_SECTIONS),
  );

  const [requestedAdd, setRequestedAdd] = useQueryState(
    'add',
    parseAsStringLiteral(ADD_REQUEST_KINDS),
  );
  const clearAdd = () => setRequestedAdd(null, { history: 'replace' });

  const [requestedDay, setRequestedDay] = useQueryState('day', parseAsString);

  const [requestedMore, setRequestedMore] = useQueryState(
    'more',
    parseAsStringLiteral(MORE_ENTRIES),
  );

  // Set for a screen opened from Settings, so Settings stays under it and Back returns there.
  const [requestedUnder, setRequestedUnder] = useQueryState(
    'underSettings',
    parseAsBoolean,
  );

  const [requestedView, setRequestedView] = useQueryState(
    'view',
    parseAsStringLiteral(RUNWAY_VIEWS),
  );

  const [requestedSettingsView, setRequestedSettingsView] = useQueryState(
    'settingsView',
    parseAsStringLiteral(SETTINGS_VIEWS),
  );

  const [requestedSpan, setRequestedSpan] = useQueryState(
    'logSpan',
    parseAsStringLiteral(CHANGE_LOG_SPANS),
  );
  const [requestedPage, setRequestedPage] = useQueryState(
    'logPage',
    parseAsInteger,
  );
  const [requestedOpenEnvelope, setRequestedOpenEnvelope] = useQueryState(
    'openEnvelope',
    parseAsString,
  );
  const [requestedOpenCard, setRequestedOpenCard] = useQueryState(
    'openCard',
    parseAsString,
  );
  const [requestedOpenBill, setRequestedOpenBill] = useQueryState(
    'openBill',
    parseAsString,
  );
  const [requestedItem, setRequestedItem] = useQueryState(
    'logItem',
    parseAsString,
  );

  const [requestedSpendEnvelope, setRequestedSpendEnvelope] = useQueryState(
    'spendEnvelope',
    parseAsString,
  );
  const [requestedSpendKind, setRequestedSpendKind] = useQueryState(
    'spendKind',
    parseAsStringLiteral(SPEND_KINDS),
  );
  const [requestedSpendFrom, setRequestedSpendFrom] = useQueryState(
    'spendFrom',
    parseAsArrayOf(parseAsString),
  );
  const [requestedSpendMin, setRequestedSpendMin] = useQueryState(
    'spendMin',
    parseAsInteger,
  );
  const [requestedSpendMax, setRequestedSpendMax] = useQueryState(
    'spendMax',
    parseAsInteger,
  );

  const [requestedPurchase, setRequestedPurchase] = useQueryState(
    'purchase',
    parseAsString,
  );
  const openPurchase = (purchaseId: string) =>
    setRequestedPurchase(purchaseId, { history: 'replace' });
  const closePurchase = () =>
    setRequestedPurchase(null, { history: 'replace' });

  const [requestedShared, setRequestedShared] = useQueryState(
    SHARED_PARAM,
    parseAsString,
  );
  const closeShared = () => setRequestedShared(null, { history: 'replace' });

  const [requestedCheckEnvelope, setRequestedCheckEnvelope] = useQueryState(
    'checkEnvelope',
    parseAsString,
  );
  const [requestedCheckFrom, setRequestedCheckFrom] = useQueryState(
    'checkFrom',
    parseAsBoolean,
  );
  const openCheckAmount = (
    envelopeId: string | null,
    isFromFreeToSpend = false,
  ) => {
    setRequestedCheckEnvelope(envelopeId, { history: 'replace' });
    setRequestedCheckFrom(isFromFreeToSpend ? true : null, {
      history: 'replace',
    });
    setRequestedView('checkAmount', { history: 'replace' });
  };

  const closeCheckAmount = () => {
    setRequestedCheckEnvelope(null, { history: 'replace' });
    setRequestedCheckFrom(null, { history: 'replace' });
    setRequestedView('freeToSpend', { history: 'replace' });
  };

  const openCheckBalance = () =>
    setRequestedView('checkBalance', { history: 'replace' });
  const closeCheckBalance = () =>
    setRequestedView('freeToSpend', { history: 'replace' });
  const openCashPosition = () =>
    setRequestedView('cashPosition', { history: 'replace' });
  const closeCashPosition = () =>
    setRequestedView('freeToSpend', { history: 'replace' });
  const openFreeAlerts = () =>
    setRequestedView('freeToSpendAlerts', { history: 'replace' });
  const closeFreeAlerts = () =>
    setRequestedView('freeToSpend', { history: 'replace' });
  const openHeldView = (
    held:
      'heldBills' | 'heldGoals' | 'heldEnvelopes' | 'heldHorizon' | 'heldCards',
  ) => setRequestedView(held, { history: 'replace' });
  const closeHeldView = () =>
    setRequestedView('freeToSpend', { history: 'replace' });

  const [requestedFixes, setRequestedFixes] = useQueryState(
    'fixes',
    parseAsBoolean,
  );
  const openFixes = () => setRequestedFixes(true, { history: 'replace' });
  const closeFixes = () => setRequestedFixes(null, { history: 'replace' });

  const requestedOpenItem = useOpenItemRequest();
  const openItemAt = (
    itemId: string,
    step: string | null = null,
    returnTo: PlanSection | null = null,
    eventId: string | null = null,
    dayKey: string | null = null,
  ) => {
    setOpenItemRequest({ itemId, step, returnTo, eventId, dayKey });
    return Promise.resolve();
  };
  const openDueBill = (billId: string) => openItemAt(billId, 'due');
  const closeOpenItem = () => setOpenItemRequest(null);

  const [requestedUndatedBills, setRequestedUndatedBills] = useQueryState(
    'undatedBills',
    parseAsBoolean,
  );
  const openUndatedBills = () =>
    setRequestedUndatedBills(true, { history: 'replace' });
  const closeUndatedBills = () =>
    setRequestedUndatedBills(null, { history: 'replace' });

  const [requestedAllDue, setRequestedAllDue] = useQueryState(
    'allDue',
    parseAsBoolean,
  );
  const openAllDue = () => setRequestedAllDue(true, { history: 'replace' });
  const closeAllDue = () => setRequestedAllDue(null, { history: 'replace' });

  const [requestedGroups, setRequestedGroups] = useQueryState(
    'groups',
    parseAsBoolean,
  );
  const openGroups = () => setRequestedGroups(true, { history: 'replace' });
  const closeGroups = () => setRequestedGroups(null, { history: 'replace' });

  const [requestedRoutes, setRequestedRoutes] = useQueryState(
    'routes',
    parseAsBoolean,
  );
  const openRoutes = () => setRequestedRoutes(true, { history: 'replace' });
  const closeRoutes = () => setRequestedRoutes(null, { history: 'replace' });

  const [requestedPeriod, setRequestedPeriod] = useQueryState(
    'period',
    parseAsString,
  );
  const spendPeriod =
    requestedPeriod !== null &&
    (isMonthKey(requestedPeriod) ||
      (SPEND_PERIODS as readonly string[]).includes(requestedPeriod))
      ? requestedPeriod
      : DEFAULT_SPEND_PERIOD;
  const showSpendPeriod = (period: string) =>
    setRequestedPeriod(period === DEFAULT_SPEND_PERIOD ? null : period, {
      history: 'replace',
    });

  const [requestedDaysMonth, setRequestedDaysMonth] = useQueryState(
    'daysMonth',
    parseAsString,
  );
  const daysMonth = isMonthKey(requestedDaysMonth) ? requestedDaysMonth : null;
  const showDaysMonth = (month: string | null) => {
    writeAddress('daysMonth', month);
    return setRequestedDaysMonth(month, { history: 'replace' });
  };
  const monthUnderDayRef = useRef<string | null>(null);
  /** The month's list the open day was opened from, or null when it came from anywhere else. */
  const getMonthUnderDay = () => monthUnderDayRef.current;

  const [requestedDaysView, setRequestedDaysView] = useQueryState(
    'daysView',
    parseAsStringLiteral(DAYS_VIEWS),
  );
  const daysView = requestedDaysView ?? 'list';
  const showDaysView = (view: (typeof DAYS_VIEWS)[number]) =>
    setRequestedDaysView(view === 'list' ? null : view, {
      history: 'replace',
    });

  const logSpan = requestedSpan ?? DEFAULT_CHANGE_LOG_SPAN;
  const logPage = Math.min(
    MAX_CHANGE_LOG_PAGE,
    Math.max(0, requestedPage ?? 0),
  );
  const setLogSpan = (span: (typeof CHANGE_LOG_SPANS)[number]) => {
    setRequestedSpan(span === DEFAULT_CHANGE_LOG_SPAN ? null : span, {
      history: 'replace',
    });
    setRequestedPage(null, { history: 'replace' });
  };
  const setLogPage = (page: number) =>
    setRequestedPage(page <= 0 ? null : page, { history: 'replace' });
  const setLogItem = (itemId: string | null) => {
    setRequestedItem(itemId, { history: 'replace' });
    setRequestedPage(null, { history: 'replace' });
  };

  const activeTab: RunwayTab = requestedTab ?? DEFAULT_RUNWAY_TAB;
  // nuqs writes the URL without telling the router, so the entry Home leaves by carries its own marker
  // and Back from any other tab pops to it; only leaving Home adds an entry.
  const markTabStep = () => {
    const { backLayerKey, backLayerSeq, ...entry } = window.history.state ?? {};
    void backLayerKey;
    void backLayerSeq;
    markHistoryStep('runwayTabStep', entry);
  };
  const showTab = (tab: RunwayTab) => goToTab(tab, null);
  // What a door opens on the tab is written in the tab's own update: a separate update can render the
  // old tab between the two and unmount it as it opens.
  const goToTab = async (tab: RunwayTab, openOnTab: (() => void) | null) => {
    if (tab === activeTab) {
      openOnTab?.();
      return;
    }
    if (requestedFixes !== null) closeFixes();
    if (requestedAdd !== null) clearAdd();
    if (requestedOpenItem !== null) closeOpenItem();
    if (requestedUndatedBills !== null) closeUndatedBills();
    if (requestedAllDue !== null) closeAllDue();
    if (tab === DEFAULT_RUNWAY_TAB) {
      if (isHistoryStep('runwayTabStep')) {
        navigate(-1);
        return;
      }
      await setRequestedTab(null, { history: 'replace' });
      return;
    }
    const entryMode = activeTab === DEFAULT_RUNWAY_TAB ? 'push' : 'replace';
    if (openOnTab === null) {
      await setRequestedTab(tab, { history: entryMode });
      if (entryMode === 'push') markTabStep();
      return;
    }
    // The closes queued above are left off the entry Back returns to.
    if (entryMode === 'push') {
      pushAddressStep(
        { tab, fixes: null, add: null, undatedBills: null, allDue: null },
        'runwayTabStep',
      );
    }
    openOnTab();
    await setRequestedTab(tab, { history: 'replace' });
  };

  /** Opens a new item's form on another tab once the tab's own history entry is written, so the form's entry sits on top and Back asks before it closes. */
  const showAddOnTab = async (
    kind: (typeof ADD_REQUEST_KINDS)[number],
    tab: RunwayTab,
    section?: PlanSection,
  ) => {
    if (section) showPlanSection(section);
    await showTab(tab);
    // A kept entry under the form's own carries the request, so Back lands on it with the form still open for its guard to ask,
    // and it steps itself away once the form closes, leaving the tab's entry clean for a later Back.
    const address = new URL(window.location.href);
    address.searchParams.set('add', kind);
    keepEntryFor('add', address);
    await setRequestedAdd(kind, { history: 'replace' });
  };

  const showSpend = (envelopeId: string | null) => {
    setRequestedSpendEnvelope(envelopeId, { history: 'replace' });
    showTab('spend');
  };
  const showSpendEnvelope = (envelopeId: string | null) =>
    setRequestedSpendEnvelope(envelopeId, { history: 'replace' });
  const showSpendKind = (kind: (typeof SPEND_KINDS)[number] | null) =>
    setRequestedSpendKind(kind, { history: 'replace' });
  const showSpendFrom = (sourceIds: string[]) =>
    setRequestedSpendFrom(sourceIds.length > 0 ? sourceIds : null, {
      history: 'replace',
    });
  const showSpendAmount = (min: number | null, max: number | null) => {
    void setRequestedSpendMin(min, { history: 'replace' });
    void setRequestedSpendMax(max, { history: 'replace' });
  };

  const planSection: PlanSection = requestedSection ?? DEFAULT_PLAN_SECTION;
  const showPlanSection = (section: PlanSection) => {
    if (requestedAdd !== null && section !== requestedSection) clearAdd();
    if (requestedOpenItem !== null) closeOpenItem();
    if (requestedAllDue !== null && section !== 'bills') closeAllDue();
    return setRequestedSection(
      section === DEFAULT_PLAN_SECTION ? null : section,
      { history: 'replace' },
    );
  };

  const isUnderMoreEntry = () =>
    new URLSearchParams(window.location.search).has('more');
  /** Takes a screen opened over the tabs off the address on a pushed entry, so what a door opens shows at once and Back returns to that screen. */
  const leaveMoreEntry = () => {
    const push = { history: 'push' } as const;
    leaveEntryToReopen('more');
    [setRequestedMore, setRequestedUnder, setRequestedSettingsView].forEach(
      (clear) => void clear(null, push),
    );
  };

  /** The tab's history entry is written before the item's, so Back closes the sheet before it leaves the tab. */
  const showOnPlan = async (
    section: PlanSection,
    target:
      | {
          itemId: string;
          step?: string;
          returnTo?: PlanSection;
          eventId?: string;
          dayKey?: string;
        }
      | 'undatedBills',
  ) => {
    const wasCovered = isUnderMoreEntry();
    if (wasCovered) {
      const push = { history: 'push' } as const;
      leaveMoreEntry();
      void setRequestedTab('plan', push);
    }
    // Unconditional: run after a sheet's back steps, this render's `requestedDay` can predate the address.
    await setRequestedDay(null, { history: 'replace' });
    await showPlanSection(section);
    if (target === 'undatedBills') {
      const openUndated = () => {
        void setRequestedUndatedBills(true, { history: 'replace' });
      };
      if (wasCovered) return openUndated();
      await goToTab('plan', openUndated);
      return;
    }
    if (!wasCovered) await showTab('plan');
    revealItem(target.itemId);
    await openItemAt(
      target.itemId,
      target.step ?? null,
      target.returnTo ?? null,
      target.eventId ?? null,
      target.dayKey ?? null,
    );
  };

  const openDay = (dayKey: string) => {
    monthUnderDayRef.current = daysMonth;
    // A day is drawn under those screens, so from one it opens on its own entry with the screen cleared.
    if (isUnderMoreEntry()) return openDayAbove(dayKey);
    return setRequestedDay(dayKey, { history: 'replace' });
  };
  /** Opens a day over the screen a sheet left, on an entry of its own, so Back returns to the screen and the sheet it noted (`markReturn`). */
  const openDayAbove = async (dayKey: string) => {
    const isCovered = isUnderMoreEntry();
    if (isCovered) leaveEntryToReopen('more');
    pushAddressStep(
      {
        day: dayKey,
        ...(isCovered && {
          more: null,
          underSettings: null,
          settingsView: null,
        }),
      },
      DAY_DOOR_STEP,
    );
    // The day's own layer takes this entry, so one Back returns to the screen under it.
    leaveEntryToReopen('day');
    await setRequestedDay(dayKey, { history: 'replace' });
  };
  /** Opens a bill from the open day, keeping the day on the entry under it so Back returns to that page. */
  const showBillOverDay = async (itemId: string, step: string) => {
    leaveEntryToReopen('day');
    pushAddressStep({ day: null, tab: 'plan' }, 'runwayBillStep');
    await setRequestedDay(null, { history: 'replace' });
    await setRequestedTab('plan', { history: 'replace' });
    await showPlanSection('bills');
    revealItem(itemId);
    await openItemAt(itemId, step);
  };
  const closeDay = () => {
    if (isHistoryStep(DAY_DOOR_STEP)) {
      stepBackFromLayer();
      return;
    }
    // Back already took the day off the address; writing it again would bring the stale day back for a moment.
    if (!new URLSearchParams(window.location.search).has('day')) {
      closeLayerByAddress();
      return;
    }
    writeAddress('day', null);
    closeLayerByAddress();
    return setRequestedDay(null, { history: 'replace' });
  };

  const openMoreEntry = (entry: MoreEntry) =>
    setRequestedMore(entry, { history: 'replace' });
  const openFromSettings = (entry: MoreEntry) => {
    setRequestedUnder(true, { history: 'replace' });
    setRequestedMore(entry, { history: 'replace' });
  };
  const backToSettings = () => {
    setRequestedUnder(null, { history: 'replace' });
    setRequestedMore('settings', { history: 'replace' });
  };
  const openSettingsView = (settingsView: (typeof SETTINGS_VIEWS)[number]) =>
    setRequestedSettingsView(settingsView, { history: 'replace' });
  const closeSettingsView = () =>
    setRequestedSettingsView(null, { history: 'replace' });
  const closeMoreEntry = () => {
    setRequestedMore(null, { history: 'replace' });
    setRequestedUnder(null, { history: 'replace' });
    setRequestedSettingsView(null, { history: 'replace' });
    setRequestedSpan(null, { history: 'replace' });
    setRequestedPage(null, { history: 'replace' });
    setRequestedItem(null, { history: 'replace' });
  };

  const openView = (view: (typeof RUNWAY_VIEWS)[number]) =>
    setRequestedView(view, { history: 'replace' });
  const closeView = () => {
    setRequestedView(null, { history: 'replace' });
    setRequestedCheckEnvelope(null, { history: 'replace' });
    setRequestedCheckFrom(null, { history: 'replace' });
  };

  /** Leaves the open full-page view for a tab in one update, pushed over the view's entry so Back reopens the view. */
  const leaveViewForTab = async (
    tab: RunwayTab,
    section?: PlanSection,
    spendKind?: (typeof SPEND_KINDS)[number],
    openOnTab: (() => void) | null = null,
  ) => {
    if (requestedView === null) {
      if (section) showPlanSection(section);
      if (spendKind) showSpendKind(spendKind);
      return goToTab(tab, openOnTab);
    }
    const push = { history: 'push' } as const;
    leaveEntryToReopen('view');
    if (requestedOpenItem !== null) closeOpenItem();
    [
      setRequestedView,
      setRequestedCheckEnvelope,
      setRequestedCheckFrom,
      setRequestedFixes,
      setRequestedAdd,
      setRequestedUndatedBills,
      setRequestedAllDue,
      setRequestedPurchase,
    ].forEach((clear) => void clear(null, push));
    openOnTab?.();
    if (section) {
      void setRequestedSection(
        section === DEFAULT_PLAN_SECTION ? null : section,
        push,
      );
    }
    if (spendKind) {
      void setRequestedSpendKind(spendKind, push);
      void setRequestedPeriod(null, push);
    }
    await setRequestedTab(tab === DEFAULT_RUNWAY_TAB ? null : tab, push);
    // Not a tab step: the Home tab shows Home in place rather than stepping back into the view.
    const { reopenFor, ...entry } = window.history.state ?? {};
    void reopenFor;
    window.history.replaceState(entry, '');
  };

  /** Opens what an Ask answer's door names on an entry of its own, so Back returns to the screen Ask was asked from. */
  const openFromAsk = async (target: AskDoorTarget) => {
    const replace = { history: 'replace' } as const;
    const isOverDay = new URLSearchParams(window.location.search).has('day');
    const getDoor = (): {
      address: Record<string, string | null>;
      layer: string | null;
      open: () => unknown;
    } => {
      if ('tab' in target) {
        const tab = target.tab === DEFAULT_RUNWAY_TAB ? null : target.tab;
        return {
          address: { tab },
          layer: null,
          open: () => setRequestedTab(tab, replace),
        };
      }
      if ('section' in target) {
        return {
          address: { tab: 'plan' },
          layer: null,
          open: async () => {
            await setRequestedTab('plan', replace);
            await showPlanSection(target.section);
            if (target.itemId) await openItemAt(target.itemId);
          },
        };
      }
      if ('more' in target) {
        return {
          address: { more: target.more },
          layer: 'more',
          open: () => setRequestedMore(target.more, replace),
        };
      }
      if (target.view === 'fixes') {
        return {
          address: { tab: null, fixes: 'true' },
          layer: 'fixes',
          open: async () => {
            await setRequestedTab(null, replace);
            await setRequestedFixes(true, replace);
          },
        };
      }
      const view =
        target.view === 'needsHome' ? 'needsHome' : ('freeToSpend' as const);
      return {
        address: { view },
        layer: 'view',
        open: () => setRequestedView(view, replace),
      };
    };
    const door = getDoor();
    if (isOverDay) leaveEntryToReopen('day');
    // The screen's param is on the entry before it mounts, so its Back layer takes this entry.
    pushAddressStep(
      { ...door.address, ...(isOverDay && { day: null }) },
      'runwayAskDoor',
    );
    // Not a tab step: the Home tab must not step back onto the entry that reopens Ask.
    const { runwayTabStep, askReturn, ...entry } = window.history.state ?? {};
    void runwayTabStep;
    void askReturn;
    window.history.replaceState(entry, '');
    if (door.layer !== null) leaveEntryToReopen(door.layer);
    if (isOverDay) await setRequestedDay(null, replace);
    await door.open();
  };

  /** Leaves a Home view for Days with its "Add expected money" form already open. */
  const addExpectedFromView = () =>
    leaveViewForTab('days', undefined, undefined, () => {
      void setRequestedAdd('expectedIncome', { history: 'replace' });
    });

  const state = {
    activeTab,
    addRequest: requestedAdd,
    showAddOnTab,
    clearAdd,
    view: requestedView,
    openView,
    closeView,
    leaveViewForTab,
    addExpectedFromView,
    openFromAsk,
    /** Opens a purchase on Spend from anywhere, in the same update that shows the tab. */
    showPurchaseOnSpend: (purchaseId: string) =>
      leaveViewForTab('spend', undefined, undefined, () => {
        void setRequestedPurchase(purchaseId, { history: 'replace' });
      }),
    showTab,
    showSpend,
    spendEnvelope: requestedSpendEnvelope,
    spendKind: requestedSpendKind,
    spendFrom: requestedSpendFrom ?? [],
    spendMin: requestedSpendMin,
    spendMax: requestedSpendMax,
    purchaseId: requestedPurchase,
    checkEnvelope: requestedCheckEnvelope,
    isCheckFromFreeToSpend: requestedCheckFrom === true,
    openCheckAmount,
    closeCheckAmount,
    openCheckBalance,
    closeCheckBalance,
    openCashPosition,
    closeCashPosition,
    openFreeAlerts,
    closeFreeAlerts,
    openHeldView,
    closeHeldView,
    openPurchase,
    closePurchase,
    sharedId: requestedShared,
    closeShared,
    showSpendEnvelope,
    showSpendKind,
    showSpendFrom,
    showSpendAmount,
    planSection,
    showPlanSection,
    openDayKey: requestedDay,
    openDay,
    openDayAbove,
    showBillOverDay,
    closeDay,
    settingsView: requestedSettingsView,
    openSettingsView,
    closeSettingsView,
    moreEntry: requestedMore,
    openMoreEntry,
    closeMoreEntry,
    isFixesOpen: requestedFixes === true,
    openFixes,
    closeFixes,
    openItem: requestedOpenItem,
    openItemAt,
    openDueBill,
    closeOpenItem,
    showOnPlan,
    openEnvelope: requestedOpenEnvelope,
    clearOpenEnvelope: () =>
      setRequestedOpenEnvelope(null, { history: 'replace' }),
    openCardId: requestedOpenCard,
    clearOpenCard: () => setRequestedOpenCard(null, { history: 'replace' }),
    openBillId: requestedOpenBill,
    clearOpenBill: () => setRequestedOpenBill(null, { history: 'replace' }),
    isUndatedBillsOnly: requestedUndatedBills === true,
    openUndatedBills,
    closeUndatedBills,
    isAllDueOpen: requestedAllDue === true,
    openAllDue,
    closeAllDue,
    isGroupsOpen: requestedGroups === true,
    openGroups,
    closeGroups,
    isRoutesOpen: requestedRoutes === true,
    isUnderSettings: requestedUnder === true,
    openFromSettings,
    backToSettings,
    openRoutes,
    closeRoutes,
    spendPeriod,
    showSpendPeriod,
    daysMonth,
    showDaysMonth,
    getMonthUnderDay,
    daysView,
    showDaysView,
    logSpan,
    logPage,
    logItem: requestedItem,
    setLogSpan,
    setLogPage,
    setLogItem,
  };
  return state;
}

export type RunwayUrlState = Omit<
  ReturnType<typeof useRunwayUrlSource>,
  'activeTab'
>;

export const RunwayUrlStateContext = createContext<RunwayUrlState | null>(null);

export const RunwayActiveTabContext =
  createContext<RunwayTab>(DEFAULT_RUNWAY_TAB);

/** The open tab, apart from the rest of the address so a tab tap re-renders only what draws the tabs. */
export function useRunwayActiveTab(): RunwayTab {
  return useContext(RunwayActiveTabContext);
}

export function useRunwayUrlState(): RunwayUrlState {
  const isPreview = useContext(RunwayPreviewContext);
  const state = useContext(RunwayUrlStateContext);
  if (state === null) {
    throw new Error('useRunwayUrlState needs RunwayUrlStateProvider above it');
  }
  if (!isPreview) return state;
  return {
    ...state,
    addRequest: null,
    view: null,
    spendEnvelope: null,
    spendKind: null,
    spendFrom: [],
    spendMin: null,
    spendMax: null,
    purchaseId: null,
    checkEnvelope: null,
    isCheckFromFreeToSpend: false,
    openDayKey: null,
    settingsView: null,
    moreEntry: null,
    isFixesOpen: false,
    openItem: null,
    openEnvelope: null,
    openCardId: null,
    openBillId: null,
    isUndatedBillsOnly: false,
    isAllDueOpen: false,
    isGroupsOpen: false,
    isRoutesOpen: false,
    isUnderSettings: false,
    logItem: null,
  };
}
