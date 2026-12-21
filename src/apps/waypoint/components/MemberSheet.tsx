import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';
import { Plane } from 'lucide-react';

import ActionRow from '@/components/ActionRow';

import DebugDetails from '@/components/DebugDetails';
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
import { useShownTravelInfos } from '@apps/waypoint/hooks/useShownTravelInfos';
import {
  changeRole,
  removeMember,
} from '@apps/waypoint/store/actions/membershipActions';
import type { TripSpace, UserRole } from '@apps/waypoint/types';
import {
  canChangeRole,
  canRemoveMembers,
  isTripAdmin,
} from '@apps/waypoint/utils/roleGuards';
import { getMissingTravellers } from '@apps/waypoint/utils/travelInfo';

interface MemberSheetProps {
  trip: TripSpace;
  currentUserId: string;
  memberId: string | null;
  user: UserAvatarData | null;
  name: string;
  onClose: () => void;
  /** An Admin adding travel for this member when they haven't. */
  onAddTravel?: (uid: string, direction: 'THERE' | 'HOME') => void;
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
  onAddTravel,
}: MemberSheetProps) {
  const dispatch = useAppDispatch();
  const { confirm } = useActionModal();
  const [isBusy, setIsBusy] = useState(false);
  const [failure, setFailure] = useState<{
    uid: string;
    message: string;
    raw: string;
  } | null>(null);
  const firstName = name.split(' ')[0] || name;
  const member = memberId ? (trip.members[memberId] ?? null) : null;
  const canRole =
    memberId !== null && canChangeRole(trip, currentUserId, memberId);
  const canRemove =
    memberId !== null && canRemoveMembers(trip, currentUserId, memberId);

  const infos = useShownTravelInfos();
  const missingDirection = (['THERE', 'HOME'] as const).find(
    (direction) =>
      memberId !== null &&
      memberId !== currentUserId &&
      onAddTravel !== undefined &&
      isTripAdmin(trip, currentUserId) &&
      getMissingTravellers(infos, [memberId], direction).length > 0,
  );

  const shownFailure = failure && failure.uid === memberId ? failure : null;
  const fail = (uid: string, error: unknown) =>
    setFailure({
      uid,
      message: getErrorMessage(error, 'Please try again.'),
      raw: error instanceof Error ? error.message : String(error),
    });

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
    setFailure(null);
    setIsBusy(true);
    try {
      await dispatch(
        changeRole({ tripId: trip.id, uid: memberId, role, currentUserId }),
      ).unwrap();
    } catch (error) {
      fail(memberId, error);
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
    setFailure(null);
    setIsBusy(true);
    try {
      await dispatch(
        removeMember({ tripId: trip.id, uid: memberId, currentUserId }),
      ).unwrap();
      onClose();
    } catch (error) {
      fail(memberId, error);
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
              <p className='font-medium'>What can {firstName} do?</p>
              <PillGroup
                label={`What ${firstName} can do`}
                options={ROLE_OPTIONS}
                value={member.role}
                onChange={(role) => void handleRoleChange(role)}
              />
              <p className='text-muted-foreground text-sm'>
                {MEMBER_ROLE_DESCRIPTIONS[member.role]}
              </p>
            </div>
          )}
          {missingDirection !== undefined && memberId !== null && (
            <ActionRow
              icon={<Plane />}
              label={
                missingDirection === 'THERE'
                  ? `Add how ${firstName} gets there`
                  : `Add how ${firstName} gets home`
              }
              subtitle={`${firstName} hasn’t added it yet`}
              hasChevron
              onClick={() => {
                onClose();
                onAddTravel?.(memberId, missingDirection);
              }}
            />
          )}
          {shownFailure && (
            <div className='space-y-2'>
              <p className='text-destructive text-sm' role='alert'>
                {shownFailure.message}
              </p>
              <DebugDetails message={shownFailure.raw} />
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
