import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useAppDispatch } from '@/store';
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
  const pendingCount = invites.read().list.length;

  const requestClose = useDiscardGuard({
    isDirty: invites.isDirty,
    isBusy: isSending,
    onClose,
  });

  const sendInvites = async (list: string[]) => {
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
    const failed = list.filter(
      (_, index) => results[index].status === 'rejected',
    );
    if (failed.length === 0) return;
    addToast({
      title: getInviteLine(failed.length),
      type: 'error',
      action: { label: 'Try again', onClick: () => void sendInvites(failed) },
    });
  };

  const handleInvite = async () => {
    const { error: problem, list } = invites.read();
    if (problem !== null) {
      invites.setError(problem);
      return;
    }
    setIsSending(true);
    await sendInvites(list);
    setIsSending(false);
    onClose();
  };

  return (
    <FormSheet isOpen={isOpen} onClose={requestClose} title='Add people'>
      <div className='space-y-5'>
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
