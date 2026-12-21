import { useState } from 'react';
import { shallowEqual } from 'react-redux';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import DebugDetails from '@/components/DebugDetails';
import { useAppDispatch, useAppSelector } from '@/store';
import { addMemberByEmail } from '@apps/waypoint/store/actions/emailInviteActions';
import type { TripSpace } from '@apps/waypoint/types';
import { useInviteEmails } from '@apps/waypoint/hooks/useInviteEmails';
import InviteEmailsField from './InviteEmailsField';

interface AddPeopleSheetProps {
  isOpen: boolean;
  trip: TripSpace;
  currentUserId: string;
  email: string | null;
  onClose: () => void;
}

const getInviteLine = (count: number) =>
  `Couldn't send ${count} ${count === 1 ? 'invitation' : 'invitations'}`;

const getReason = (reason: unknown) =>
  reason instanceof Error ? reason.message : String(reason);

function AddPeopleSheet({
  isOpen,
  trip,
  currentUserId,
  email,
  onClose,
}: AddPeopleSheetProps) {
  const dispatch = useAppDispatch();
  const takenEmails = useAppSelector(
    (state) =>
      state.waypoint.emailInvites.forTrip
        .filter((invite) => invite.tripId === trip.id)
        .map((invite) => invite.email.toLowerCase()),
    shallowEqual,
  );
  const invites = useInviteEmails(email, takenEmails);
  const [isSending, setIsSending] = useState(false);
  const [failure, setFailure] = useState<{
    message: string;
    raw: string;
  } | null>(null);
  const reading = invites.read();
  const pendingCount =
    reading.error === null ? reading.list.length : invites.emails.length;

  const requestClose = useDiscardGuard({
    isDirty: invites.isDirty,
    isBusy: isSending,
    onClose,
  });

  const handleInvite = async () => {
    setFailure(null);
    const { list } = invites.read();
    if (!invites.add()) return;
    setIsSending(true);
    const results = await Promise.allSettled(
      list.map((address) =>
        dispatch(
          addMemberByEmail({
            trip,
            uid: currentUserId,
            email: address,
            role: 'EDITOR',
          }),
        ).unwrap(),
      ),
    );
    setIsSending(false);
    const failed = list.filter(
      (_, index) => results[index].status === 'rejected',
    );
    if (failed.length === 0) {
      onClose();
      return;
    }
    invites.setEmails(failed);
    setFailure({
      message: getInviteLine(failed.length),
      raw: results
        .flatMap((result) =>
          result.status === 'rejected' ? [getReason(result.reason)] : [],
        )
        .join('; '),
    });
  };

  return (
    <FormSheet isOpen={isOpen} onClose={requestClose} title='Add people'>
      <div className='space-y-5'>
        <InviteEmailsField invites={invites} />
        {failure && (
          <div className='space-y-2'>
            <p className='text-destructive text-sm' role='alert'>
              {failure.message}
            </p>
            <DebugDetails message={failure.raw} />
          </div>
        )}
        <ModalFooterActions
          cancelAction={
            <Button type='button' variant='secondary' onClick={requestClose}>
              Cancel
            </Button>
          }
          rightActions={
            <Button
              type='button'
              loading={isSending}
              disabled={
                isSending ||
                (invites.emails.length === 0 && invites.text.trim() === '')
              }
              onClick={() => void handleInvite()}
            >
              {pendingCount > 0 ? `Invite ${pendingCount}` : 'Invite'}
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default AddPeopleSheet;
