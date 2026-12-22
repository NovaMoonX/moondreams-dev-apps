import { useLayoutEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { parseAsStringLiteral, useQueryState } from 'nuqs';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import AppEntryFallback from '@/ui/AppEntryFallback';
import AuthRequiredState from '@/ui/AuthRequiredState';
import Loading from '@/ui/Loading';
import AddSubview from '@apps/a-list/components/add/AddSubview';
import CalendarScreen from '@apps/a-list/components/calendar/CalendarScreen';
import DayDrawer from '@apps/a-list/components/calendar/DayDrawer';
import DashboardScreen from '@apps/a-list/components/dashboard/DashboardScreen';
import TicketsList from '@apps/a-list/components/dashboard/TicketsList';
import ShareSubview from '@apps/a-list/components/share/ShareSubview';
import TheatersSubview from '@apps/a-list/components/theaters/TheatersSubview';
import ProjectionSubview from '@apps/a-list/components/dashboard/ProjectionSubview';
import MembershipSettingsSubview from '@apps/a-list/components/dashboard/MembershipSettingsSubview';
import PastMoviesOfferModal from '@apps/a-list/components/setup/PastMoviesOfferModal';
import SetupModal from '@apps/a-list/components/setup/SetupModal';
import BottomNav from '@apps/a-list/components/shell/BottomNav';
import LoadingSkeleton from '@apps/a-list/components/shell/LoadingSkeleton';
import SeenPromptHost from '@apps/a-list/components/viewing/SeenPromptHost';
import ViewingDrawer from '@apps/a-list/components/viewing/ViewingDrawer';
import WatchlistItemDrawer from '@apps/a-list/components/watchlist/WatchlistItemDrawer';
import WatchlistScreen from '@apps/a-list/components/watchlist/WatchlistScreen';
import {
  A_LIST_TABS,
  DEFAULT_A_LIST_TAB,
  EMAIL_TICKETS_GATE_ID,
  LINK_ADD_PARAM,
  LINK_ADD_TRAILERS,
  LINK_WEEK_PARAM,
} from '@apps/a-list/constants';
import { AListOverlayContext } from '@apps/a-list/hooks/useAListOverlay';
import EmailTicketsSubview from '@apps/a-list/components/email/EmailTicketsSubview';
import { useIsGateOpen, useLoadFeatureGates } from '@/hooks/useFeatureGates';
import { useTrackAppUsage } from '@/hooks/useTrackAppUsage';
import { useAListEmailSync } from '@apps/a-list/hooks/useAListEmailSync';
import { useAListSync } from '@apps/a-list/hooks/useAListSync';
import { useAListTheme } from '@apps/a-list/hooks/useAListTheme';
import { useOpeningAlertsZone } from '@apps/a-list/hooks/useOpeningAlertsZone';
import { useRefreshUnreleasedMovies } from '@apps/a-list/hooks/useRefreshUnreleasedMovies';
import {
  selectIsAListLoaded,
  selectMembership,
  selectAListLoadError,
  selectViewingById,
  selectWatchlistItems,
} from '@apps/a-list/store/selectors';
import type { AListOverlay, AListTab } from '@apps/a-list/types';
import { getDayKey } from '@apps/a-list/utils/dayKeys';
import {
  getAddressWithoutLink,
  getLinkedMovieKeys,
} from '@apps/a-list/utils/openingLink';

// Page-sized screens live in the URL so a reload lands on them; drawers and the add flow stay in memory.
const A_LIST_URL_VIEWS = [
  'settings',
  'settings-notifications',
  'email',
  'settings-email',
  'projection',
  'share',
  'theaters',
  'paid-tickets',
  'unpriced-tickets',
] as const;
type AListUrlView = (typeof A_LIST_URL_VIEWS)[number];

const toUrlOverlay = (view: AListUrlView): AListOverlay => {
  if (view === 'settings') return { kind: 'membership' };
  if (view === 'settings-notifications')
    return { kind: 'membership', section: 'notifications' };
  if (view === 'email') return { kind: 'emailTickets' };
  if (view === 'settings-email')
    return { kind: 'emailTickets', returnTo: 'membership' };
  if (view === 'paid-tickets') return { kind: 'tickets', view: 'paid' };
  if (view === 'unpriced-tickets') return { kind: 'tickets', view: 'unpriced' };
  return { kind: view };
};

const toUrlView = (overlay: AListOverlay): AListUrlView | null => {
  if (overlay.kind === 'membership')
    return overlay.section === 'notifications'
      ? 'settings-notifications'
      : 'settings';
  if (overlay.kind === 'emailTickets')
    return overlay.returnTo === 'membership' ? 'settings-email' : 'email';
  if (overlay.kind === 'tickets') return `${overlay.view}-tickets`;
  if (
    overlay.kind === 'projection' ||
    overlay.kind === 'share' ||
    overlay.kind === 'theaters'
  )
    return overlay.kind;
  return null;
};

function getYesterdayKey() {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return getDayKey(yesterday.getTime());
}

/** The movies a several-movie notification narrowed the Watchlist to, held here so the address stays plain. */
interface LinkedList {
  movieKeys: string[];
  week: string | null;
}

function AList() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [heldOverlay, setHeldOverlay] = useState<AListOverlay | null>(null);
  const [urlView, setUrlView] = useQueryState(
    'view',
    parseAsStringLiteral(A_LIST_URL_VIEWS),
  );
  const linkedViewingId = searchParams.get('viewing');
  const linkedMovieKeys = getLinkedMovieKeys(searchParams);
  const onlyLinkedMovieKey =
    linkedMovieKeys.length === 1 ? linkedMovieKeys[0] : null;
  const isLinkedViewingKnown = useAppSelector(
    (state) =>
      linkedViewingId !== null &&
      selectViewingById(state, linkedViewingId) !== null,
  );
  const isLinkedMovieKnown = useAppSelector(
    (state) =>
      onlyLinkedMovieKey !== null &&
      selectWatchlistItems(state).some(
        (item) => item.movieKey === onlyLinkedMovieKey,
      ),
  );
  const isLoaded = useAppSelector(selectIsAListLoaded);
  const isMember = useAppSelector((state) => selectMembership(state) !== null);
  const getLinkedOverlay = (): AListOverlay | null => {
    if (linkedViewingId !== null && isLinkedViewingKnown)
      return { kind: 'viewing', id: linkedViewingId };
    if (onlyLinkedMovieKey !== null && isLinkedMovieKnown)
      return {
        kind: 'watchlistItem',
        movieKey: onlyLinkedMovieKey,
        linkedWeek: searchParams.get(LINK_WEEK_PARAM),
      };
    if (isMember && searchParams.get(LINK_ADD_PARAM) === LINK_ADD_TRAILERS)
      return { kind: 'add', destination: 'watchlist', mode: 'quick' };
    return null;
  };
  const linkedOverlay = getLinkedOverlay();
  const hasLinkedOverlay = linkedOverlay !== null;
  // Keyed by the visit, not the record, so a second tap on the same notification opens it again.
  const { key: visitKey } = useLocation();
  const [takenVisitKey, setTakenVisitKey] = useState<string | null>(null);
  const [heldList, setHeldList] = useState<LinkedList | null>(null);
  const hasLinkedList =
    isMember && isLoaded && !hasLinkedOverlay && linkedMovieKeys.length > 0;
  if ((hasLinkedOverlay || hasLinkedList) && visitKey !== takenVisitKey) {
    setTakenVisitKey(visitKey);
    setHeldOverlay(linkedOverlay);
    setHeldList(
      hasLinkedList
        ? {
            movieKeys: linkedMovieKeys,
            week: searchParams.get(LINK_WEEK_PARAM),
          }
        : null,
    );
  }
  // What a link opens is taken off the address before it opens, so Back from it never lands on an entry that reopens it.
  useLayoutEffect(() => {
    if (!hasLinkedOverlay && !hasLinkedList) return;
    const url = getAddressWithoutLink();
    url.searchParams.delete('viewing');
    window.history.replaceState(window.history.state, '', url);
  }, [visitKey, hasLinkedOverlay, hasLinkedList]);
  // Ephemeral: a reload simply lands on the empty calendar, whose nudge offers the same thing.
  const [isPastOfferOpen, setIsPastOfferOpen] = useState(false);
  const [isSetupDismissed, setIsSetupDismissed] = useState(false);
  const membership = useAppSelector(selectMembership);
  const loadError = useAppSelector(selectAListLoadError);

  useAListTheme();
  useAListSync(user?.uid ?? null);
  useLoadFeatureGates('a-list', user?.uid ?? null);
  const isEmailGateOpen = useIsGateOpen('a-list', EMAIL_TICKETS_GATE_ID);
  useAListEmailSync(
    user?.uid ?? null,
    isEmailGateOpen && isLoaded && !loadError && membership !== null,
  );
  useTrackAppUsage('a-list', user?.uid ?? null);
  useOpeningAlertsZone(membership);
  useRefreshUnreleasedMovies(
    user?.uid ?? null,
    isLoaded && !loadError && membership !== null,
  );

  const requestedTab = searchParams.get('tab');
  const activeTab: AListTab =
    A_LIST_TABS.find((tab) => tab === requestedTab) ?? DEFAULT_A_LIST_TAB;

  const setActiveTab = (tab: AListTab) => {
    setHeldList(null);
    // The router's copy lags the shallow writes that open and close overlays.
    const nextSearchParams = getAddressWithoutLink().searchParams;
    if (tab === DEFAULT_A_LIST_TAB) {
      nextSearchParams.delete('tab');
    } else {
      nextSearchParams.set('tab', tab);
    }
    setSearchParams(nextSearchParams);
  };

  if (loading) {
    return <Loading />;
  }

  if (!user) {
    return (
      <AuthRequiredState message='Please sign in to use A-List Tracker.' />
    );
  }

  if (!isLoaded) {
    return <LoadingSkeleton />;
  }

  if (loadError) {
    return (
      <div className='page flex items-center justify-center'>
        <div className='max-w-sm space-y-3 text-center'>
          <p className='font-medium'>We couldn't load your A-List just now.</p>
          <p className='text-muted-foreground text-sm'>
            Check your connection and give it another try.
          </p>
          <Button type='button' onClick={() => window.location.reload()}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  if (!membership) {
    if (isSetupDismissed) {
      return (
        <AppEntryFallback
          appName='A-List Tracker'
          onEnterApp={() => setIsSetupDismissed(false)}
          onBackHome={() => navigate('/')}
        />
      );
    }

    return (
      <div className='page'>
        <SetupModal
          uid={user.uid}
          onComplete={() => setIsPastOfferOpen(true)}
          onClose={() => setIsSetupDismissed(true)}
        />
      </div>
    );
  }

  const openedOverlay = urlView === null ? heldOverlay : toUrlOverlay(urlView);

  const setOverlay = (next: AListOverlay | null) => {
    const view = next === null ? null : toUrlView(next);
    setHeldOverlay(view === null ? next : null);
    // Cleared at once: a prompt that opens as this closes copies the address into its own entry.
    if (
      view === null &&
      new URLSearchParams(window.location.search).has('view')
    ) {
      const url = new URL(window.location.href);
      url.searchParams.delete('view');
      window.history.replaceState(window.history.state, '', url);
    }
    void setUrlView(view, { history: 'replace' });
  };

  // A link to a showing deleted since it was shared opens nothing rather than an empty sheet.
  const overlay: AListOverlay | null =
    openedOverlay?.kind === 'emailTickets' && !isEmailGateOpen
      ? null
      : openedOverlay;

  const closeOverlay = () => setOverlay(null);

  const shownList = activeTab === 'watchlist' ? heldList : null;

  const getScreen = () => {
    if (activeTab === 'dashboard')
      return <DashboardScreen membership={membership} />;
    if (activeTab === 'watchlist') {
      return (
        <WatchlistScreen
          membership={membership}
          linkedMovieKeys={shownList?.movieKeys ?? []}
          linkedWeek={shownList?.week ?? null}
          onClearLink={() => setHeldList(null)}
        />
      );
    }
    return <CalendarScreen />;
  };

  const overlayContext = {
    overlay,
    openOverlay: setOverlay,
    closeOverlay,
  };

  const isSubviewOpen =
    overlay?.kind === 'add' ||
    overlay?.kind === 'membership' ||
    overlay?.kind === 'emailTickets' ||
    overlay?.kind === 'projection' ||
    overlay?.kind === 'share' ||
    overlay?.kind === 'theaters' ||
    overlay?.kind === 'tickets';

  return (
    <AListOverlayContext.Provider value={overlayContext}>
      {overlay?.kind === 'add' && (
        <AddSubview overlay={overlay} onClose={closeOverlay} />
      )}
      {overlay?.kind === 'tickets' && (
        <TicketsList initialView={overlay.view} onClose={closeOverlay} />
      )}
      {overlay?.kind === 'share' && <ShareSubview onClose={closeOverlay} />}
      {overlay?.kind === 'theaters' && (
        <TheatersSubview onClose={closeOverlay} />
      )}
      {overlay?.kind === 'projection' && (
        <ProjectionSubview membership={membership} onClose={closeOverlay} />
      )}
      {overlay?.kind === 'emailTickets' && (
        <EmailTicketsSubview
          onClose={() =>
            overlay.returnTo === 'membership'
              ? setOverlay({ kind: 'membership' })
              : closeOverlay()
          }
        />
      )}
      {overlay?.kind === 'membership' && (
        <MembershipSettingsSubview
          membership={membership}
          isAtNotifications={overlay.section === 'notifications'}
          onClose={closeOverlay}
        />
      )}
      {/* A subview takes over the app; the screens stay mounted underneath so filters and the selected day survive. */}
      <div className={join(isSubviewOpen && 'hidden')}>
        <div className='page pb-28'>
          <div className='mx-auto max-w-4xl space-y-4 py-6'>{getScreen()}</div>
          <BottomNav value={activeTab} onChange={setActiveTab} />
        </div>
      </div>
      {overlay?.kind === 'day' && (
        <DayDrawer
          key={overlay.dayKey}
          dayKey={overlay.dayKey}
          onClose={closeOverlay}
        />
      )}
      {overlay?.kind === 'viewing' && (
        <ViewingDrawer
          key={overlay.id}
          viewingId={overlay.id}
          onClose={closeOverlay}
        />
      )}
      {overlay?.kind === 'watchlistItem' && (
        <WatchlistItemDrawer
          key={overlay.movieKey}
          movieKey={overlay.movieKey}
          linkedWeek={overlay.linkedWeek}
          onClose={closeOverlay}
        />
      )}
      {isPastOfferOpen && overlay === null && (
        <PastMoviesOfferModal
          onSkip={() => setIsPastOfferOpen(false)}
          onAccept={() => {
            setIsPastOfferOpen(false);
            setOverlay({
              kind: 'add',
              destination: 'calendar',
              date: getYesterdayKey(),
              mode: 'past',
            });
          }}
        />
      )}
      {!isPastOfferOpen && <SeenPromptHost isHeld={shownList !== null} />}
    </AListOverlayContext.Provider>
  );
}

export default AList;
