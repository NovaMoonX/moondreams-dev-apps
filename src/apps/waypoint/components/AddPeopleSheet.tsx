import { useState } from 'react';
import { shallowEqual } from 'react-redux';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import DebugDetails from '@/components/DebugDetails';
import { useAppDispatch, useAppSelector } from '@/store';
import { addMemberByEmail } from '@apps/waypoint/store/actions/emailInviteActions';
import { addMemberByUid } from '@apps/waypoint/store/actions/uidInviteActions';
import type { TripSpace } from '@apps/waypoint/types';
import { useInviteEmails } from '@apps/waypoint/hooks/useInviteEmails';
import { usePickerEntries } from '@apps/waypoint/hooks/usePickerEntries';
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
  const tripInvites = useAppSelector(
    (state) =>
      state.waypoint.emailInvites.forTrip.filter(
        (invite) => invite.tripId === trip.id,
      ),
    shallowEqual,
  );
  const invites = useInviteEmails(
    email,
    tripInvites
      .filter((invite) => invite.declinedAt === null)
      .map((invite) => invite.email.toLowerCase()),
    tripInvites
      .filter((invite) => invite.declinedAt !== null)
      .map((invite) => invite.email.toLowerCase()),
  );
  const tripUidInvites = useAppSelector(
    (state) =>
      state.waypoint.uidInvites.forTrip
        .filter((invite) => invite.tripId === trip.id)
        .map((invite) => invite.uid),
    shallowEqual,
  );
  const tripInviteEmails = useAppSelector(
    (state) =>
      state.waypoint.emailInvites.forTrip
        .filter((invite) => invite.tripId === trip.id)
        .map((invite) => invite.email),
    shallowEqual,
  );
  const { entries, failure: pickerFailure } = usePickerEntries(
    currentUserId,
    trip.id,
    isOpen,
    tripUidInvites,
    tripInviteEmails,
  );
  const picks = usePeoplePicks(entries);
  const [isSending, setIsSending] = useState(false);
  const [failure, setFailure] = useState<{
    message: string;
    raw: string;
  } | null>(null);
  const reading = invites.read();
  const typedCount =
    reading.error === null ? reading.list.length : invites.emails.length;
  const pendingCount =
    typedCount +
    picks.emails.filter((address) => !reading.list.includes(address)).length +
    picks.uids.length;

  const requestClose = useDiscardGuard({
    isDirty: invites.isDirty || picks.isDirty,
    isBusy: isSending,
    onClose,
  });

  const handleInvite = async () => {
    setFailure(null);
    const { list: typed } = invites.read();
    if (!invites.add()) return;
    const list = [...new Set([...typed, ...picks.emails])];
    const { uids } = picks;
    setIsSending(true);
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
    setIsSending(false);
    const failedList = list.filter(
      (_, index) => results[index].status === 'rejected',
    );
    const failedUids = uids.filter(
      (_, index) => results[list.length + index].status === 'rejected',
    );
    const failedCount = failedList.length + failedUids.length;
    if (failedCount === 0) {
      onClose();
      return;
    }
    invites.setEmails(failedList.filter((address) => typed.includes(address)));
    picks.keep(
      failedUids,
      failedList.filter((address) => picks.emails.includes(address)),
    );
    setFailure({
      message: getInviteLine(failedCount),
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
        <PeoplePicker entries={entries} failure={pickerFailure} picks={picks} />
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
                (invites.emails.length === 0 &&
                  invites.text.trim() === '' &&
                  !picks.isDirty)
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
