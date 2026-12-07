import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import { useAppDispatch } from '@/store';
import UserAvatar, { type UserAvatarData } from '@/ui/UserAvatar';
import { getErrorMessage } from '@/utils';
import { formatDateShort } from '@/utils/formatUtils';
import { MEMBER_ROLE_LABELS } from '@apps/waypoint/constants';
import {
  approveJoinRequest,
  declineJoinRequest,
} from '@apps/waypoint/store/actions/membershipActions';
import type { TripJoinRequest, UserRole } from '@apps/waypoint/types';
import { getDefaultRequestRole } from '@apps/waypoint/utils/requestRoleUtils';

type RequestRole = Exclude<UserRole, 'ADMIN'>;

interface JoinRequestSheetProps {
  request: TripJoinRequest | null;
  user: UserAvatarData | null;
  name: string;
  sharedTripTitle: string | null;
  onClose: () => void;
}

const ROLE_ANSWERS: Record<RequestRole, string> = {
  EDITOR: 'Can change the plan',
  COMMENTER: 'Can vote and comment',
  VIEWER: 'Sees the plan',
};

const ROLE_OPTIONS = (Object.keys(ROLE_ANSWERS) as RequestRole[]).map(
  (role) => ({ value: role, label: MEMBER_ROLE_LABELS[role] }),
);

function JoinRequestSheet({
  request,
  user,
  name,
  sharedTripTitle,
  onClose,
}: JoinRequestSheetProps) {
  const dispatch = useAppDispatch();
  const { confirm } = useActionModal();
  const [picked, setPicked] = useState<{
    uid: string;
    role: RequestRole;
  } | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [failure, setFailure] = useState<{
    uid: string;
    message: string;
    raw: string;
  } | null>(null);
  const firstName = name.split(' ')[0] || name;
  const role =
    picked && picked.uid === request?.uid
      ? picked.role
      : getDefaultRequestRole(sharedTripTitle);

  const shownFailure = failure && failure.uid === request?.uid ? failure : null;
  const fail = (uid: string, error: unknown) =>
    setFailure({
      uid,
      message: getErrorMessage(error, 'Please try again.'),
      raw: error instanceof Error ? error.message : String(error),
    });

  const handleApprove = async () => {
    if (!request) return;
    setFailure(null);
    setIsBusy(true);
    try {
      await dispatch(
        approveJoinRequest({ tripId: request.tripId, uid: request.uid, role }),
      ).unwrap();
      onClose();
    } catch (error) {
      fail(request.uid, error);
    } finally {
      setIsBusy(false);
    }
  };

  const handleDecline = async () => {
    if (!request) return;
    const confirmed = await confirm({
      title: `Decline ${name}'s request?`,
      message: 'They can ask again with the invite code.',
      confirmText: 'Decline',
      destructive: true,
    });
    if (!confirmed) return;
    setFailure(null);
    setIsBusy(true);
    try {
      await dispatch(
        declineJoinRequest({ tripId: request.tripId, uid: request.uid }),
      ).unwrap();
      onClose();
    } catch (error) {
      fail(request.uid, error);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <FormSheet isOpen={request !== null} onClose={onClose} title='Join request'>
      {request && (
        <div className='space-y-5'>
          <div className='flex items-center gap-4'>
            <UserAvatar user={user} size='lg' className='size-14 shrink-0' />
            <div className='min-w-0'>
              <p className='truncate text-lg font-semibold'>{name}</p>
              <p className='text-muted-foreground text-sm'>
                Asked {formatDateShort(request.requestedAt)}
              </p>
              {sharedTripTitle !== null && (
                <p className='text-muted-foreground text-sm'>
                  Was on {sharedTripTitle} with you
                </p>
              )}
            </div>
          </div>
          <div className='space-y-3'>
            <p className='font-medium'>What can {firstName} do?</p>
            <PillGroup
              label={`What ${firstName} can do`}
              options={ROLE_OPTIONS}
              value={role}
              onChange={(next) => setPicked({ uid: request.uid, role: next })}
            />
            <p className='text-muted-foreground text-sm'>
              {ROLE_ANSWERS[role]}
            </p>
          </div>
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
              <Button
                type='button'
                variant='secondary'
                disabled={isBusy}
                onClick={() => void handleDecline()}
              >
                Decline
              </Button>
            }
            rightActions={
              <Button
                type='button'
                loading={isBusy}
                disabled={isBusy}
                onClick={() => void handleApprove()}
              >
                Let {firstName} join
              </Button>
            }
          />
        </div>
      )}
    </FormSheet>
  );
}

export default JoinRequestSheet;
