import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';

import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import { useAppDispatch } from '@/store';
import UserAvatar, { type UserAvatarData } from '@/ui/UserAvatar';
import { getErrorMessage } from '@/utils';
import {
  MEMBER_ROLE_DESCRIPTIONS,
  MEMBER_ROLE_LABELS,
} from '@apps/waypoint/constants';
import {
  changeRole,
  removeMember,
} from '@apps/waypoint/store/actions/membershipActions';
import type { TripSpace, UserRole } from '@apps/waypoint/types';
import {
  canChangeRole,
  canRemoveMembers,
} from '@apps/waypoint/utils/roleGuards';

interface MemberSheetProps {
  trip: TripSpace;
  currentUserId: string;
  memberId: string | null;
  user: UserAvatarData | null;
  name: string;
  onClose: () => void;
}

const ROLE_OPTIONS = (Object.keys(MEMBER_ROLE_LABELS) as UserRole[]).map(
  (role) => ({ value: role, label: MEMBER_ROLE_LABELS[role] }),
);

function MemberSheet({
  trip,
  currentUserId,
  memberId,
  user,
  name,
  onClose,
}: MemberSheetProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const [isBusy, setIsBusy] = useState(false);
  const member = memberId ? (trip.members[memberId] ?? null) : null;
  const canRole =
    memberId !== null && canChangeRole(trip, currentUserId, memberId);
  const canRemove =
    memberId !== null && canRemoveMembers(trip, currentUserId, memberId);

  const handleRoleChange = async (role: UserRole) => {
    if (!memberId || !member || role === member.role) return;
    const confirmed = await confirm({
      title: 'Change role',
      message: (
        <div className='space-y-2'>
          <p>
            Change {name}&apos;s role to {MEMBER_ROLE_LABELS[role]}?
          </p>
          <p
            className={
              role === 'ADMIN'
                ? 'text-destructive text-sm'
                : 'text-muted-foreground text-sm'
            }
          >
            {MEMBER_ROLE_DESCRIPTIONS[role]}
          </p>
        </div>
      ),
      destructive: role === 'ADMIN',
    });
    if (!confirmed) return;
    setIsBusy(true);
    try {
      await dispatch(
        changeRole({ tripId: trip.id, uid: memberId, role, currentUserId }),
      ).unwrap();
    } catch (error) {
      addToast({
        title: 'Unable to change role',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleRemove = async () => {
    if (!memberId) return;
    const confirmed = await confirm({
      title: `Remove ${name}?`,
      message: `${name} loses access to this trip. What they added stays on the trip, and they can ask to join again with the invite code.`,
      confirmText: 'Remove',
      destructive: true,
    });
    if (!confirmed) return;
    setIsBusy(true);
    try {
      await dispatch(
        removeMember({ tripId: trip.id, uid: memberId, currentUserId }),
      ).unwrap();
      onClose();
    } catch (error) {
      addToast({
        title: 'Unable to remove member',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <FormSheet isOpen={member !== null} onClose={onClose} title='Member'>
      {member && (
        <div className='space-y-5'>
          <div className='flex items-center gap-3'>
            <UserAvatar user={user} size='lg' />
            <div className='min-w-0'>
              <p className='truncate text-lg font-semibold'>{name}</p>
              <p className='text-muted-foreground text-sm'>
                {MEMBER_ROLE_LABELS[member.role]}
              </p>
            </div>
          </div>
          {canRole && (
            <div className='space-y-3'>
              <PillGroup
                label='Role'
                options={ROLE_OPTIONS}
                value={member.role}
                onChange={(role) => void handleRoleChange(role)}
              />
              <p className='text-muted-foreground text-sm'>
                {MEMBER_ROLE_DESCRIPTIONS[member.role]}
              </p>
            </div>
          )}
          <ModalFooterActions
            leftActions={
              canRemove && (
                <Button
                  type='button'
                  variant='secondary'
                  className='text-destructive!'
                  disabled={isBusy}
                  onClick={() => void handleRemove()}
                >
                  Remove from the trip
                </Button>
              )
            }
            rightActions={
              <Button type='button' variant='secondary' onClick={onClose}>
                Done
              </Button>
            }
          />
        </div>
      )}
    </FormSheet>
  );
}

export default MemberSheet;
