import { useEffect, useRef, useState } from 'react';
import { Navigation } from 'lucide-react';
import { useLocation, useSearchParams } from 'react-router-dom';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ADMIN_NAME } from '@lib/app/app.constants';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { useIsGateOpen, useLoadFeatureGates } from '@/hooks/useFeatureGates';
import GatesClosedNote from '@/components/GatesClosedNote';
import SettingsGroup from '@/components/SettingsGroup';
import SettingsRow from '@/components/SettingsRow';
import { useNow } from '@/hooks/useNow';
import { useAppDispatch, useAppSelector } from '@/store';
import AppToggle from '@/components/AppToggle';
import LockedButton from '@/components/LockedButton';
import AuthRequiredState from '@/ui/AuthRequiredState';
import Loading from '@/ui/Loading';

import MapsAppSheet from '@apps/waypoint/components/MapsAppSheet';
import CreateTripModal from '@apps/waypoint/components/CreateTripModal';
import StartTripFlow from '@apps/waypoint/components/StartTripFlow';
import JoinWithCodeModal from '@apps/waypoint/components/JoinWithCodeModal';
import JoinTripModal from '@apps/waypoint/components/JoinTripModal';
import MyEmailInvites from '@apps/waypoint/components/MyEmailInvites';
import MyPendingTrips from '@apps/waypoint/components/MyPendingTrips';
import TripCard from '@apps/waypoint/components/TripCard';
import TripDetailPage from '@apps/waypoint/components/TripDetailPage';
import {
  CREATE_TRIPS_GATE_ID,
  MAPS_APP_LABELS,
} from '@apps/waypoint/constants';
import { getMyTripsParams } from '@apps/waypoint/utils/tripsUrl';
import { useTrackAppUsage } from '@/hooks/useTrackAppUsage';
import { useWaypointSync } from '@apps/waypoint/hooks/useWaypointSync';
import { useWaypointTheme } from '@apps/waypoint/hooks/useWaypointTheme';
import { requestToJoinTrip } from '@apps/waypoint/store/actions/membershipActions';
import { createTrip } from '@apps/waypoint/store/actions/tripActions';
import { openMapsSheet } from '@apps/waypoint/store/slices/tripPrefsSlice';
import {
  getTripStatus,
  selectIsTripDataLoaded,
  selectTrips,
  selectSortedTimelineEvents,
} from '@apps/waypoint/store/selectors';
import type { TripCity, TripSpace } from '@apps/waypoint/types';

const getHistoryIndex = () => {
  const index: unknown = window.history.state?.idx;
  return typeof index === 'number' ? index : null;
};

function Waypoint() {
  useWaypointTheme();
  const { user, loading } = useAuth();
  useTrackAppUsage('waypoint', user?.uid ?? null);
  useLoadFeatureGates('waypoint', user?.uid ?? null);
  const canCreateTrips = useIsGateOpen('waypoint', CREATE_TRIPS_GATE_ID);
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const areGatesRead = useAppSelector(
    (state) => state.featureGates.byApp['waypoint'] !== undefined,
  );
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const isResumed = Boolean(
    (useLocation().state as { resumed?: boolean } | null)?.resumed,
  );
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [isJoinCodeModalOpen, setIsJoinCodeModalOpen] = useState(false);
  const [isEnteredCode, setIsEnteredCode] = useState(false);
  const [isInviteSubmitting, setIsInviteSubmitting] = useState(false);
  const mapsApp = useAppSelector(
    (state) => state.waypoint.tripPrefs.personPrefs?.mapsApp ?? null,
  );
  const myTripsIndexRef = useRef<number | null>(null);
  const trips = useAppSelector(selectTrips);
  const timelineEvents = useAppSelector(selectSortedTimelineEvents);
  const tripsLoaded = useAppSelector((state) => state.waypoint.trip.loaded);
  const pendingRequests = useAppSelector(
    (state) => state.waypoint.pendingRequests.myRequests,
  );
  const pendingRequestsLoaded = useAppSelector(
    (state) => state.waypoint.pendingRequests.myRequestsLoaded,
  );
  const emailInvites = useAppSelector(
    (state) => state.waypoint.emailInvites.mine,
  );
  const uidInvites = useAppSelector((state) => state.waypoint.uidInvites.mine);
  const hasInviteDoor = [...emailInvites, ...uidInvites].some(
    (invite) =>
      invite.declinedAt === null &&
      !trips.some((trip) => trip.id === invite.tripId),
  );
  const now = useNow();
  const inviteCode = searchParams.get('inviteCode')?.trim().toUpperCase() ?? '';
  const selectedTripId = searchParams.get('trip');
  const isTripDataLoaded = useAppSelector((state) =>
    selectedTripId ? selectIsTripDataLoaded(state, selectedTripId) : true,
  );
  const selectedTrip = trips.find((trip) => trip.id === selectedTripId) ?? null;
  const isSelectedTripMissing = Boolean(selectedTripId) && !selectedTrip;
  const isSelectedTripAdmin =
    selectedTrip?.members[user?.uid ?? '']?.role === 'ADMIN';

  const isOnMyTrips = tripsLoaded && !selectedTrip;
  // The join dialog waits for the address to be cleaned, since that replace would wipe its history entry.
  const isCleaningAddress =
    (!tripsLoaded || isOnMyTrips) && getMyTripsParams(searchParams) !== null;
  useEffect(() => {
    const cleaned = getMyTripsParams(searchParams);
    if (isOnMyTrips && cleaned) {
      setSearchParams(cleaned, { replace: true });
    }
  }, [isOnMyTrips, searchParams, setSearchParams]);

  // A trip remembered from an earlier visit that no longer resolves is dropped quietly; only a link someone opened gets the "couldn't find it" note.
  useEffect(() => {
    if (isResumed && isOnMyTrips && isSelectedTripMissing) {
      const next = new URLSearchParams(searchParams);
      next.delete('trip');
      next.delete('tab');
      setSearchParams(next, { replace: true });
    }
  }, [
    isResumed,
    isOnMyTrips,
    isSelectedTripMissing,
    searchParams,
    setSearchParams,
  ]);

  useWaypointSync(user?.uid ?? null, {
    tripId: selectedTrip?.id ?? null,
    isTripAdmin: isSelectedTripAdmin,
    email: user?.email ?? null,
  });

  const handleCreateTrip = async (values: {
    title: string;
    startDate: number;
    endDate: number;
    timezone: string;
    city: TripCity | null;
  }) => {
    if (!user?.uid) {
      return;
    }

    setIsSubmitting(true);

    try {
      await dispatch(createTrip({ uid: user.uid, ...values })).unwrap();
      setIsCreateModalOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRequestToJoin = async () => {
    if (!user?.uid || !inviteCode) {
      return;
    }

    setIsInviteSubmitting(true);

    try {
      await dispatch(requestToJoinTrip({ uid: user.uid, inviteCode })).unwrap();
    } finally {
      setIsInviteSubmitting(false);
    }
  };

  // A trip opened from My Trips pops back to it; one reached any other way gives its entry to My Trips.
  const setSelectedTripId = (tripId: string | null) => {
    const historyIndex = getHistoryIndex();
    if (
      tripId === null &&
      historyIndex !== null &&
      myTripsIndexRef.current === historyIndex - 1
    ) {
      window.history.back();
      return;
    }
    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.delete('tab');
    nextSearchParams.delete('inviteCode');
    if (tripId) {
      nextSearchParams.set('trip', tripId);
      myTripsIndexRef.current = historyIndex;
    } else {
      nextSearchParams.delete('trip');
    }
    setSearchParams(nextSearchParams, { replace: tripId === null });
  };

  const handleCloseJoinModal = () => {
    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.delete('inviteCode');
    // Synchronous, so the dialog is gone before the back step it answers would register it again.
    setSearchParams(nextSearchParams, { replace: true, flushSync: true });
    setIsEnteredCode(false);
  };

  const handleViewInvitedTrip = (tripId: string) => {
    afterBackLayersClose(() => {
      setIsEnteredCode(false);
      setSelectedTripId(tripId);
    });
  };

  const handleInviteCopied = (kind: 'code' | 'link') => {
    addToast(
      kind === 'link'
        ? {
            title: 'Invite link copied',
            description: 'Share the link with someone you want to invite.',
          }
        : {
            title: 'Invite code copied',
            description: 'Send it to someone you want on this trip.',
          },
    );
  };

  const handleSubmitJoinCode = (code: string) => {
    afterBackLayersClose(() => {
      const nextSearchParams = new URLSearchParams(searchParams);
      nextSearchParams.set('inviteCode', code);
      setSearchParams(nextSearchParams, { replace: true });
      setIsEnteredCode(true);
    });
  };

  const hasArchivedTrips = trips.some((trip) => trip.isArchived);
  const visibleTrips = trips.filter((trip) => showArchived || !trip.isArchived);
  const activeTrips = visibleTrips.filter(
    (trip) => getTripStatus(trip, now) === 'ACTIVE',
  );
  const upcomingTrips = visibleTrips.filter(
    (trip) => getTripStatus(trip, now) === 'UPCOMING',
  );
  const pastTrips = visibleTrips.filter(
    (trip) => getTripStatus(trip, now) === 'PAST',
  );

  if (loading) {
    return <Loading />;
  }

  if (!user) {
    return <AuthRequiredState message='Please sign in to use Waypoint.' />;
  }

  if (!tripsLoaded || !areGatesRead) {
    return <Loading />;
  }

  const renderCreateButton = (label: string, className: string) =>
    canCreateTrips ? (
      <Button className={className} onClick={() => setIsCreateModalOpen(true)}>
        {label}
      </Button>
    ) : (
      <LockedButton
        label={label}
        title='Creating trips is turned off'
        className={className}
      >
        <p>
          Creating trips is turned off for you right now. You can still join
          trips with a code or an invite, and plan the ones you are in. Ask{' '}
          {ADMIN_NAME} if you&apos;d like it on.
        </p>
      </LockedButton>
    );

  const renderTripSection = (label: string, sectionTrips: TripSpace[]) => {
    if (sectionTrips.length === 0) {
      return null;
    }

    return (
      <section className='space-y-4'>
        <h2 className='text-muted-foreground text-sm font-semibold tracking-wide uppercase'>
          {label}
        </h2>
        <div className='grid grid-cols-1 items-start gap-4 sm:grid-cols-2'>
          {sectionTrips.map((trip) => (
            <TripCard
              key={trip.id}
              trip={trip}
              now={now}
              onOpen={setSelectedTripId}
              onInviteCopied={handleInviteCopied}
            />
          ))}
        </div>
      </section>
    );
  };

  if (selectedTrip && !isTripDataLoaded) {
    return <Loading />;
  }

  if (selectedTrip) {
    return (
      <>
        <TripDetailPage
          key={selectedTrip.id}
          trip={selectedTrip}
          events={timelineEvents}
          currentUserId={user.uid}
          onBack={() => setSelectedTripId(null)}
        />
        {isEasierPlanning && <MapsAppSheet />}
      </>
    );
  }

  return (
    <div className='page'>
      <div className='mx-auto max-w-4xl space-y-6 py-8'>
        <div className='flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between'>
          <div>
            <h1 className='text-3xl font-semibold'>My Trips</h1>
            <p className='text-muted-foreground mt-1'>
              {canCreateTrips
                ? 'Create a trip to start planning together.'
                : 'Join a trip with a code or an invite to start planning together.'}
            </p>
          </div>
          <div className='flex flex-col-reverse gap-3 sm:flex-row sm:items-center'>
            {hasArchivedTrips && (
              <label className='text-muted-foreground flex items-center justify-center gap-2 text-sm'>
                <AppToggle
                  size='sm'
                  checked={showArchived}
                  onCheckedChange={setShowArchived}
                />
                Show archived
              </label>
            )}
            <div className='grid grid-cols-2 gap-3 sm:flex'>
              <div className='flex gap-2'>
                <Button
                  variant='secondary'
                  className='flex-1 whitespace-nowrap'
                  aria-label='Join with code'
                  onClick={() => setIsJoinCodeModalOpen(true)}
                >
                  Join
                  <span
                    className={hasInviteDoor ? 'max-[359px]:hidden' : undefined}
                  >
                    &nbsp;with code
                  </span>
                </Button>
                <MyEmailInvites
                  key={user.uid}
                  uid={user.uid}
                  invites={emailInvites.filter(
                    (invite) =>
                      !trips.some((trip) => trip.id === invite.tripId),
                  )}
                  uidInvites={uidInvites.filter(
                    (invite) =>
                      !trips.some((trip) => trip.id === invite.tripId),
                  )}
                  onViewTrip={handleViewInvitedTrip}
                  isQuiet={Boolean(inviteCode)}
                  focusTripId={selectedTripId}
                />
              </div>
              {renderCreateButton('Create trip', 'whitespace-nowrap')}
            </div>
          </div>
        </div>

        {isSelectedTripMissing && !isResumed && (
          <div className='border-border flex flex-col gap-3 rounded-lg border border-dashed p-4 sm:flex-row sm:items-center sm:justify-between'>
            <p className='text-muted-foreground text-sm'>
              We couldn't find that trip. It may have been removed, or you might
              not be a member yet.
            </p>
            <Button
              size='sm'
              variant='secondary'
              onClick={() => setSelectedTripId(null)}
            >
              Dismiss
            </Button>
          </div>
        )}

        <MyPendingTrips
          requests={pendingRequests}
          loading={!pendingRequestsLoaded}
        />

        {visibleTrips.length === 0 ? (
          <div className='border-border rounded-lg border border-dashed p-8 text-center'>
            <p className='text-muted-foreground text-sm'>
              {showArchived
                ? 'You do not have any trips to show.'
                : 'You do not belong to any active trips yet.'}
            </p>
            {canCreateTrips ? (
              renderCreateButton('Create your first trip', 'mt-4')
            ) : (
              <>
                <p className='text-muted-foreground mt-2 text-sm'>
                  Ask whoever is planning a trip for a join code or an invite.
                </p>
                <Button
                  className='mt-4'
                  onClick={() => setIsJoinCodeModalOpen(true)}
                >
                  Join
                  <span
                    className={hasInviteDoor ? 'max-[359px]:hidden' : undefined}
                  >
                    &nbsp;with code
                  </span>
                </Button>
              </>
            )}
          </div>
        ) : (
          <div className='space-y-8'>
            {renderTripSection('Active', activeTrips)}
            {renderTripSection('Upcoming', upcomingTrips)}
            {renderTripSection('Past', pastTrips)}
          </div>
        )}
        {isEasierPlanning && (
          <SettingsGroup title='Settings'>
            <SettingsRow
              icon={<Navigation className='size-5' />}
              title='Directions open in'
              description={
                mapsApp ? MAPS_APP_LABELS[mapsApp] : 'Asks the first time'
              }
              hasChevron
              onClick={() => dispatch(openMapsSheet(null))}
            />
          </SettingsGroup>
        )}
        <GatesClosedNote appId='waypoint' />
      </div>

      {isEasierPlanning ? (
        <StartTripFlow
          key={isCreateModalOpen ? 'open' : 'closed'}
          isOpen={isCreateModalOpen}
          uid={user.uid}
          email={user.email ?? null}
          onClose={() => setIsCreateModalOpen(false)}
          onStarted={setSelectedTripId}
        />
      ) : (
        <CreateTripModal
          key={isCreateModalOpen ? 'open' : 'closed'}
          isOpen={isCreateModalOpen}
          isSubmitting={isSubmitting}
          onSubmit={handleCreateTrip}
          onClose={() => setIsCreateModalOpen(false)}
        />
      )}
      {isEasierPlanning && <MapsAppSheet />}
      <JoinWithCodeModal
        isOpen={isJoinCodeModalOpen}
        onSubmit={handleSubmitJoinCode}
        onClose={() => setIsJoinCodeModalOpen(false)}
      />
      {inviteCode && !isCleaningAddress && (
        <JoinTripModal
          key={inviteCode}
          inviteCode={inviteCode}
          isEnteredCode={isEnteredCode}
          uid={user.uid}
          emailInvites={emailInvites}
          uidInvites={uidInvites}
          myTrips={trips}
          pendingRequests={pendingRequests}
          isSubmitting={isInviteSubmitting}
          onRequestToJoin={handleRequestToJoin}
          onViewTrip={handleViewInvitedTrip}
          onClose={handleCloseJoinModal}
        />
      )}
    </div>
  );
}

export default Waypoint;
