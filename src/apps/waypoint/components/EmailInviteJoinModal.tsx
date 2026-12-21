import { useState } from 'react';

import { Button, Modal } from '@moondreamsdev/dreamer-ui/components';
import { useQuery } from '@tanstack/react-query';

import { useSheetHistory } from '@/hooks/useBackHistory';
import { useUserInfo } from '@/hooks/useUserInfo';

import ModalFooterActions from '@/components/ModalFooterActions';
import { useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { MEMBER_ROLE_DESCRIPTIONS, MEMBER_ROLE_LABELS } from '@apps/waypoint/constants';
import { tripTitleQueryOptions } from '@apps/waypoint/queries/tripTitleQueries';
import { acceptEmailInvite } from '@apps/waypoint/store/actions/emailInviteActions';
import { acceptUidInvite } from '@apps/waypoint/store/actions/uidInviteActions';
import type { TripEmailInvite, TripUidInvite } from '@apps/waypoint/types';

interface EmailInviteJoinModalProps {
  /** What was sent to the person's email, and what was sent to them by name; one trip can have both. */
  emailInvite?: TripEmailInvite | null;
  uidInvite?: TripUidInvite | null;
  uid: string;
  /** Called as they join, for a parent whose own state changes under the welcome once the invitation is used up. */
  onJoined?: () => void;
  /** Lets them turn the invitation down; leave out where that isn't offered. */
  onDecline?: () => void;
  onViewTrip: (tripId: string) => void;
  onClose: () => void;
}

/** What someone sees when an Admin already invited them, by email or by name: nothing to request, just a way in. */
function EmailInviteJoinModal({
  emailInvite = null,
  uidInvite = null,
  uid,
  onJoined,
  onDecline,
  onViewTrip,
  onClose,
}: EmailInviteJoinModalProps) {
  const dispatch = useAppDispatch();
  const invite = (emailInvite ?? uidInvite) as TripEmailInvite | TripUidInvite;
  const { data: title } = useQuery(tripTitleQueryOptions(invite.tripId));
  const inviter = useUserInfo([invite.invitedBy])?.map[invite.invitedBy];
  const inviterName = inviter?.displayName?.trim() || 'An Admin';
  const [isJoining, setIsJoining] = useState(false);
  const [hasJoined, setHasJoined] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { dialogId, onDialogClose } = useSheetHistory(true, onClose);
  const tripName = <span className='font-semibold'>{title ?? 'this trip'}</span>;

  const handleJoin = async () => {
    setIsJoining(true);
    setError(null);
    onJoined?.();
    try {
      if (emailInvite) {
        await dispatch(acceptEmailInvite({ uid, invite: emailInvite, uidInvite })).unwrap();
      } else if (uidInvite) {
        await dispatch(acceptUidInvite({ uid, invite: uidInvite })).unwrap();
      }
      setHasJoined(true);
    } catch (joinError) {
      setError(getErrorMessage(joinError, 'Unable to join this trip.'));
    } finally {
      setIsJoining(false);
    }
  };

  if (hasJoined) {
    return (
      <Modal id={dialogId} isOpen onClose={onDialogClose} title='Joined'>
        <div className='space-y-6 pt-1'>
          <p className='text-muted-foreground text-sm'>
            You&apos;re now on {tripName} as {MEMBER_ROLE_LABELS[invite.role]}.
          </p>
          <ModalFooterActions
            cancelAction={
              <Button type='button' variant='secondary' onClick={onClose}>
                Close
              </Button>
            }
            rightActions={
              <Button type='button' onClick={() => onViewTrip(invite.tripId)}>
                Open trip
              </Button>
            }
          />
        </div>
      </Modal>
    );
  }

  return (
    <Modal id={dialogId} isOpen onClose={onDialogClose} title='Trip invitation'>
      <div className='space-y-4 pt-1'>
        <p className='text-sm'>
          {inviterName} added you to {tripName}, so you can join without asking.
        </p>
        <div className='bg-muted/60 rounded-xl p-3 text-sm'>
          <p className='font-medium'>Joining as {MEMBER_ROLE_LABELS[invite.role]}</p>
          <p className='text-muted-foreground mt-0.5'>{MEMBER_ROLE_DESCRIPTIONS[invite.role]}</p>
        </div>
        {error && <p className='text-destructive text-sm'>{error}</p>}
        <ModalFooterActions
          cancelAction={
            onDecline ? (
              <Button type='button' variant='secondary' className='whitespace-nowrap' disabled={isJoining} onClick={onDecline}>
                Not for me
              </Button>
            ) : (
              <Button type='button' variant='secondary' disabled={isJoining} onClick={onClose}>
                Close
              </Button>
            )
          }
          rightActions={
            <Button type='button' loading={isJoining} disabled={isJoining} onClick={() => void handleJoin()}>
              {isJoining ? 'Joining…' : 'Join'}
            </Button>
          }
        />
      </div>
    </Modal>
  );
}

export default EmailInviteJoinModal;
