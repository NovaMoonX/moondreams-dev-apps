import { useState } from 'react';

import { Button, Input, Modal } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useSheetHistory } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import { useAppDispatch } from '@/store';
import { isValidEmail, normalizeEmail } from '@/utils/emailUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  ASSIGNABLE_MEMBER_ROLES,
  MEMBER_ROLE_DESCRIPTIONS,
  MEMBER_ROLE_LABELS,
} from '@apps/waypoint/constants';
import { addMemberByEmail } from '@apps/waypoint/store/actions/emailInviteActions';
import type { TripEmailInvite, TripSpace } from '@apps/waypoint/types';
import { useWaypointOwnEmoji } from '@apps/waypoint/hooks/useWaypointOwnEmoji';
import { getPillMark, toMark } from '@apps/waypoint/marks';

interface AddMemberByEmailModalProps {
  isOpen: boolean;
  trip: TripSpace;
  currentUserId: string;
  /** Lower-cased addresses that turned this trip down: the rules refuse a new invitation over theirs. */
  declinedEmails: string[];
  onClose: () => void;
}

const getRoleOptions = (hasEmoji: boolean) =>
  ASSIGNABLE_MEMBER_ROLES.map((role) => ({
    value: role as TripEmailInvite['role'],
    label: MEMBER_ROLE_LABELS[role],
    ...getPillMark(toMark('role', role), hasEmoji),
  }));

/** Sets someone up ahead of time: no email goes out, and when they sign in with this address and open the trip they are in. */
function AddMemberByEmailModal({
  isOpen,
  trip,
  currentUserId,
  declinedEmails,
  onClose,
}: AddMemberByEmailModalProps) {
  const hasEmoji = useWaypointOwnEmoji();
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TripEmailInvite['role']>('VIEWER');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestClose = useDiscardGuard({
    isDirty: email.trim() !== '' || role !== 'VIEWER',
    onClose,
    isBusy: isSaving,
  });
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, requestClose);

  const normalized = normalizeEmail(email);
  const canSave = isValidEmail(normalized) && !isSaving;

  const handleAdd = async () => {
    if (declinedEmails.includes(normalized)) {
      setError(
        `${normalized} said this trip isn't for them. Remove their invitation under Members to add them again.`,
      );
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await dispatch(
        addMemberByEmail({ trip, uid: currentUserId, email: normalized, role }),
      ).unwrap();
      addToast({
        title: 'Added to the trip',
        description: `${normalized} joins as ${MEMBER_ROLE_LABELS[role]} once they sign in and open the trip.`,
        type: 'success',
      });
      onClose();
    } catch (addError) {
      setError(getErrorMessage(addError, 'Unable to add this person.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal id={dialogId} isOpen={isOpen} onClose={onDialogClose} title='Member'>
      <form
        className='space-y-4'
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave) {
            void handleAdd();
          }
        }}
      >
        <p className='text-muted-foreground text-sm'>
          Add their email and role now. We don&apos;t send anything: when they
          sign in with this address and open the trip, they&apos;re in without
          asking.
        </p>
        <Input
          type='email'
          variant='outline'
          aria-label='Email address'
          placeholder='name@example.com'
          value={email}
          autoFocus
          onChange={(event) => {
            setEmail(event.target.value);
            setError(null);
          }}
        />
        <div className='space-y-2'>
          <PillGroup
            label='Role'
            options={getRoleOptions(hasEmoji)}
            value={role}
            onChange={setRole}
          />
          <p className='text-muted-foreground text-xs'>
            {MEMBER_ROLE_DESCRIPTIONS[role]}
          </p>
        </div>
        {error && <p className='text-destructive text-sm'>{error}</p>}
        <ModalFooterActions
          cancelAction={
            <Button type='button' variant='secondary' onClick={requestClose}>
              Cancel
            </Button>
          }
          rightActions={
            <Button type='submit' loading={isSaving} disabled={!canSave}>
              Add
            </Button>
          }
        />
      </form>
    </Modal>
  );
}

export default AddMemberByEmailModal;
