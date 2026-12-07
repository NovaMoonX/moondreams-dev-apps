import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useAppDispatch } from '@/store';
import { addMemberByEmail } from '@apps/waypoint/store/actions/emailInviteActions';
import { addMemberByUid } from '@apps/waypoint/store/actions/uidInviteActions';
import type { TripSpace } from '@apps/waypoint/types';
import { useInviteEmails } from '@apps/waypoint/hooks/useInviteEmails';
import { usePeoplePicks } from '@apps/waypoint/hooks/usePeoplePicks';
import InviteEmailsField from './InviteEmailsField';
import PeoplePicker from './PeoplePicker';

interface AddPeopleSheetProps {
  isOpen: boolean;
  trip: TripSpace;
  currentUserId: string;
  email: string | null;
  onClose: () => void;
}

const getInviteLine = (count: number) =>
  `Couldn't send ${count} ${count === 1 ? 'invitation' : 'invitations'}`;

function AddPeopleSheet({
  isOpen,
  trip,
  currentUserId,
  email,
  onClose,
}: AddPeopleSheetProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const invites = useInviteEmails(email);
  const [isSending, setIsSending] = useState(false);
  const picks = usePeoplePicks();
  const pendingCount =
    new Set([...invites.read().list, ...picks.emails]).size + picks.uids.length;

  const requestClose = useDiscardGuard({
    isDirty: invites.isDirty || picks.isDirty,
    isBusy: isSending,
    onClose,
  });

  const sendInvites = async (list: string[], uids: string[]) => {
    const results = await Promise.allSettled([
      ...list.map((address) =>
        dispatch(
          addMemberByEmail({
            trip,
            uid: currentUserId,
            email: address,
            role: 'EDITOR',
          }),
        ).unwrap(),
      ),
      ...uids.map((inviteeUid) =>
        dispatch(
          addMemberByUid({ trip, uid: currentUserId, inviteeUid }),
        ).unwrap(),
      ),
    ]);
    const failedList = list.filter(
      (_, index) => results[index].status === 'rejected',
    );
    const failedUids = uids.filter(
      (_, index) => results[list.length + index].status === 'rejected',
    );
    const failedCount = failedList.length + failedUids.length;
    if (failedCount === 0) return;
    addToast({
      title: getInviteLine(failedCount),
      type: 'error',
      action: {
        label: 'Try again',
        onClick: () => void sendInvites(failedList, failedUids),
      },
    });
  };

  const handleInvite = async () => {
    const { error: problem, list } = invites.read();
    if (problem !== null) {
      invites.setError(problem);
      return;
    }
    setIsSending(true);
    await sendInvites([...new Set([...list, ...picks.emails])], picks.uids);
    setIsSending(false);
    onClose();
  };

  return (
    <FormSheet isOpen={isOpen} onClose={requestClose} title='Add people'>
      <div className='space-y-5'>
        <PeoplePicker uid={currentUserId} tripId={trip.id} picks={picks} />
        <InviteEmailsField invites={invites} />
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
              disabled={isSending || pendingCount === 0}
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
