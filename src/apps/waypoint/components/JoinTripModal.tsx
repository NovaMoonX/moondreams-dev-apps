import { useEffect, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useAppDispatch } from '@/store';
import { isHistoryStep, markHistoryStep } from '@/hooks/useBackHistory';
import { getErrorMessage } from '@/utils/errorUtils';
import { cancelJoinRequest } from '@apps/waypoint/store/actions/membershipActions';
import TripJoinCard from '@apps/waypoint/components/TripJoinCard';
import type {
  TripEmailInvite,
  TripJoinRequest,
  TripSpace,
  TripUidInvite,
} from '@apps/waypoint/types';
import EmailInviteJoinModal from '@apps/waypoint/components/EmailInviteJoinModal';
import { useTripInvite } from '@apps/waypoint/hooks/useTripInvite';

const JOIN_STEP = 'waypointJoinStep';

interface JoinTripModalProps {
  inviteCode: string;
  isEnteredCode: boolean;
  uid: string;
  /** Invitations addressed to the signed-in email: one for this trip means no request is needed. */
  emailInvites: TripEmailInvite[];
  /** Invitations addressed to the signed-in person by uid. */
  uidInvites: TripUidInvite[];
  myTrips: TripSpace[];
  pendingRequests: TripJoinRequest[];
  isSubmitting: boolean;
  onRequestToJoin: () => Promise<unknown>;
  onViewTrip: (tripId: string) => void;
  onClose: () => void;
}

function JoinTripModal({
  inviteCode,
  isEnteredCode,
  uid,
  emailInvites,
  uidInvites,
  myTrips,
  pendingRequests,
  isSubmitting,
  onRequestToJoin,
  onViewTrip,
  onClose,
}: JoinTripModalProps) {
  const [error, setError] = useState<string | null>(null);
  // Joining uses up the invitation and makes them a member, so remember it to keep showing the welcome.
  const [joinedInvites, setJoinedInvites] = useState<{
    emailInvite: TripEmailInvite | null;
    uidInvite: TripUidInvite | null;
  } | null>(null);
  const invite = useTripInvite(inviteCode);

  const membership = invite.tripId
    ? myTrips.find((trip) => trip.id === invite.tripId)
    : undefined;
  const emailInvite = invite.tripId
    ? emailInvites.find((candidate) => candidate.tripId === invite.tripId)
    : undefined;
  const uidInvite = invite.tripId
    ? uidInvites.find((candidate) => candidate.tripId === invite.tripId)
    : undefined;
  const pendingRequest = invite.tripId
    ? pendingRequests.find((request) => request.tripId === invite.tripId)
    : undefined;

  const dispatch = useAppDispatch();
  const [isCancelling, setIsCancelling] = useState(false);

  const handleRequestToJoin = async () => {
    setError(null);
    try {
      await onRequestToJoin();
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Unable to ask to join.'));
    }
  };

  const handleCancelRequest = async (request: TripJoinRequest) => {
    setError(null);
    setIsCancelling(true);
    try {
      await dispatch(
        cancelJoinRequest({ uid: request.uid, tripId: request.tripId }),
      ).unwrap();
    } catch (cancelError) {
      setError(getErrorMessage(cancelError, 'Unable to cancel the request.'));
    } finally {
      setIsCancelling(false);
    }
  };

  // Its own controls step back off the dialog's entry, and the back step lands here again to clear the code.
  const close = () => {
    if (isHistoryStep(JOIN_STEP)) {
      window.history.back();
      return;
    }
    onClose();
  };

  const closeButton = (label: string) => (
    <Button
      type='button'
      variant='secondary'
      disabled={isSubmitting || isCancelling}
      onClick={close}
    >
      {label}
    </Button>
  );

  const getView = (): {
    title: string;
    body: React.ReactNode;
    footer: React.ReactNode;
  } => {
    if (invite.loading) {
      return {
        title: 'Join a trip',
        body: (
          <p className='text-muted-foreground text-sm'>Checking the link…</p>
        ),
        footer: (
          <ModalFooterActions
            rightActions={
              <Button type='button' variant='secondary' onClick={close}>
                Close
              </Button>
            }
          />
        ),
      };
    }

    if (!invite.exists) {
      return {
        title: 'Link not found',
        body: (
          <p className='text-muted-foreground text-sm'>
            This link no longer works. Ask someone on the trip for a new one.
          </p>
        ),
        footer: (
          <ModalFooterActions
            rightActions={
              <Button type='button' variant='secondary' onClick={close}>
                Close
              </Button>
            }
          />
        ),
      };
    }

    const card = <TripJoinCard title={invite.title} />;

    if (membership) {
      return {
        title: 'Join a trip',
        body: (
          <>
            {card}
            <p className='text-sm'>You&apos;re already on this trip.</p>
          </>
        ),
        footer: (
          <ModalFooterActions
            cancelAction={closeButton('Close')}
            rightActions={
              <Button type='button' onClick={() => onViewTrip(membership.id)}>
                Open trip
              </Button>
            }
          />
        ),
      };
    }

    if (pendingRequest) {
      return {
        title: 'Join a trip',
        body: (
          <>
            {card}
            <p className='text-sm'>
              <span className='font-semibold'>Asked</span>
              <span className='text-muted-foreground'>
                {' '}
                · An Admin will let you in
              </span>
            </p>
          </>
        ),
        footer: (
          <ModalFooterActions
            cancelAction={
              <Button
                type='button'
                variant='secondary'
                className='whitespace-nowrap'
                loading={isCancelling}
                disabled={isCancelling}
                onClick={() => void handleCancelRequest(pendingRequest)}
              >
                Cancel request
              </Button>
            }
            rightActions={
              <Button type='button' disabled={isCancelling} onClick={close}>
                Done
              </Button>
            }
          />
        ),
      };
    }

    return {
      title: isEnteredCode ? 'Found your trip' : 'Join a trip',
      body: (
        <>
          {card}
          <p className='text-sm'>An Admin will be asked to let you in.</p>
        </>
      ),
      footer: (
        <ModalFooterActions
          cancelAction={closeButton('Cancel')}
          rightActions={
            <Button
              type='button'
              loading={isSubmitting}
              disabled={isSubmitting}
              onClick={() => void handleRequestToJoin()}
            >
              {isSubmitting ? 'Asking…' : 'Ask to join'}
            </Button>
          }
        />
      ),
    };
  };

  const shownInvites =
    joinedInvites ??
    (!membership && (emailInvite || uidInvite)
      ? { emailInvite: emailInvite ?? null, uidInvite: uidInvite ?? null }
      : null);

  useEffect(() => {
    markHistoryStep(JOIN_STEP);
  }, []);

  if (shownInvites) {
    return (
      <EmailInviteJoinModal
        emailInvite={shownInvites.emailInvite}
        uidInvite={shownInvites.uidInvite}
        uid={uid}
        onJoined={() => setJoinedInvites(shownInvites)}
        onViewTrip={onViewTrip}
        onClose={close}
      />
    );
  }

  const { title, body, footer } = getView();

  return (
    <FormSheet isOpen onClose={close} title={title}>
      <div className='space-y-4'>
        {body}
        {error && <p className='text-destructive text-sm'>{error}</p>}
        {footer}
      </div>
    </FormSheet>
  );
}

export default JoinTripModal;
