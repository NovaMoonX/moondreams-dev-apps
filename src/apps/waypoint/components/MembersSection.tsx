import { useState } from 'react';

import { Badge, Button } from '@moondreamsdev/dreamer-ui/components';
import AppSelect from '@/components/AppSelect';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { ChevronRight } from '@moondreamsdev/dreamer-ui/symbols';
import { Mail, X } from 'lucide-react';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import Drawer from '@/components/Drawer';
import { useSheetHistory } from '@/hooks/useBackHistory';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useUserInfo } from '@/hooks/useUserInfo';
import { useAppDispatch, useAppSelector } from '@/store';
import { shallowEqual } from 'react-redux';
import UserAvatar from '@/ui/UserAvatar';
import { getErrorMessage } from '@/utils';
import { formatDateShort } from '@/utils/formatUtils';
import {
  MEMBER_ROLE_DESCRIPTIONS,
  MEMBER_ROLE_LABELS,
  LIST_SEARCH_THRESHOLD,
} from '@apps/waypoint/constants';
import type { TripSpace, UserRole } from '@apps/waypoint/types';
import { removeEmailInvite } from '@apps/waypoint/store/actions/emailInviteActions';
import {
  changeRole,
  removeMember,
} from '@apps/waypoint/store/actions/membershipActions';
import MemberRoleBadge from './MemberRoleBadge';
import SectionHeader from '@/components/SectionHeader';
import SearchInput from '@/components/SearchInput';
import { PillGroup } from '@/components/PillGroup';
import {
  canChangeRole,
  canRemoveMembers,
} from '@apps/waypoint/utils/roleGuards';

import AddMemberByEmailModal from './AddMemberByEmailModal';
import PendingMembersPanel from './PendingMembersPanel';

interface MembersSectionProps {
  trip: TripSpace;
  currentUserId: string;
}

function MembersSection({ trip, currentUserId }: MembersSectionProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [activeMemberId, setActiveMemberId] = useState<string | null>(null);
  const [isAddingByEmail, setIsAddingByEmail] = useState(false);
  const [query, setQuery] = useState('');
  const tripInvites = useAppSelector(
    (state) =>
      state.waypoint.emailInvites.forTrip
        .filter((invite) => invite.tripId === trip.id)
        .sort((first, second) => first.email.localeCompare(second.email)),
    shallowEqual,
  );
  const addedInvites = tripInvites.filter(
    (invite) => invite.declinedAt === null,
  );
  const declinedEmails = tripInvites
    .filter((invite) => invite.declinedAt !== null)
    .map((invite) => invite.email.toLowerCase());
  const isSmallScreen = useMediaQuery().isBelow('sm');
  const allMemberIds = Object.keys(trip.members);
  const userInfo = useUserInfo(allMemberIds);
  const members = userInfo?.map ?? {};
  const isAdmin = trip.members[currentUserId]?.role === 'ADMIN';
  const activeMemberUid =
    activeMemberId && trip.members[activeMemberId] ? activeMemberId : null;
  const { dialogId, onDialogClose } = useSheetHistory(
    activeMemberUid !== null,
    () => setActiveMemberId(null),
  );
  const getDisplayName = (memberId: string) =>
    members[memberId]?.displayName?.trim() || 'Trip member';
  const memberIds = [...allMemberIds].sort((first, second) => {
    if (first === trip.createdBy || second === trip.createdBy) {
      return first === trip.createdBy ? -1 : 1;
    }
    return getDisplayName(first).localeCompare(
      getDisplayName(second),
      undefined,
      {
        sensitivity: 'base',
      },
    );
  });
  const roleOptions = Object.entries(MEMBER_ROLE_LABELS).map(
    ([value, text]) => ({ value, text }),
  );
  const showSearch =
    memberIds.length + tripInvites.length >= LIST_SEARCH_THRESHOLD;
  const needle = showSearch ? query.trim().toLowerCase() : '';
  const matchesNeedle = (...texts: (string | undefined)[]) =>
    needle === '' || texts.some((text) => text?.toLowerCase().includes(needle));
  const shownMemberIds = memberIds.filter((memberId) =>
    matchesNeedle(getDisplayName(memberId)),
  );
  const shownWaitingEmails = tripInvites.filter((invite) =>
    matchesNeedle(invite.email),
  );

  const handleRoleChange = async (
    memberId: string,
    role: UserRole,
    displayName: string,
  ) => {
    const currentRole = trip.members[memberId].role;
    if (role === currentRole) {
      return;
    }

    const confirmed = await confirm({
      title: 'Change role',
      message: (
        <div className='space-y-2'>
          <p>
            Change {displayName}&apos;s role to {MEMBER_ROLE_LABELS[role]}?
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
    if (!confirmed) {
      return;
    }

    setBusyMemberId(memberId);
    try {
      await dispatch(
        changeRole({
          tripId: trip.id,
          uid: memberId,
          role,
          currentUserId,
        }),
      ).unwrap();
    } catch (error) {
      addToast({
        title: 'Unable to change role',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleRemove = async (memberId: string, displayName: string) => {
    const confirmed = await confirm({
      title: 'Remove member',
      message: `Are you sure you want to remove ${displayName} from this trip?`,
      destructive: true,
    });
    if (!confirmed) {
      return;
    }

    setBusyMemberId(memberId);
    try {
      await dispatch(
        removeMember({ tripId: trip.id, uid: memberId, currentUserId }),
      ).unwrap();
    } catch (error) {
      addToast({
        title: 'Unable to remove member',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleRemoveWaiting = async (email: string, isDeclined: boolean) => {
    const confirmed = await confirm({
      title: isDeclined ? 'Remove invitation' : 'Remove from trip',
      message: isDeclined
        ? `Remove ${email}'s invitation? Once it's gone, you can add them again.`
        : `Take ${email} off the trip? They'll need to ask to join instead.`,
      confirmText: 'Remove',
      destructive: true,
    });
    if (!confirmed) {
      return;
    }

    try {
      await dispatch(removeEmailInvite({ tripId: trip.id, email })).unwrap();
    } catch (error) {
      addToast({
        title: 'Unable to remove them',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    }
  };

  const subtitle = [
    `${memberIds.length} ${memberIds.length === 1 ? 'member' : 'members'}`,
    addedInvites.length > 0 ? `${addedInvites.length} yet to join` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className='space-y-6 pt-4'>
      <section className='space-y-3'>
        <SectionHeader
          title='Members'
          subtitle={subtitle}
          action={
            isAdmin ? (
              <Button type='button' onClick={() => setIsAddingByEmail(true)}>
                Add
              </Button>
            ) : undefined
          }
        />
        {showSearch && (
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder='Search members'
          />
        )}
        {showSearch &&
          needle !== '' &&
          shownMemberIds.length + shownWaitingEmails.length === 0 && (
            <p className='text-muted-foreground text-sm'>
              No one matches &ldquo;{query.trim()}&rdquo;.
            </p>
          )}
        <ul className={join('divide-border', !isSmallScreen && 'divide-y')}>
          {shownMemberIds.map((memberId) => {
            const member = members[memberId];
            const displayName = member?.displayName?.trim() || 'Trip member';

            if (isSmallScreen) {
              const canManage =
                canChangeRole(trip, currentUserId, memberId) ||
                canRemoveMembers(trip, currentUserId, memberId);
              const roleLine = [
                MEMBER_ROLE_LABELS[trip.members[memberId].role],
                memberId === trip.createdBy ? 'Trip creator' : null,
              ]
                .filter(Boolean)
                .join(' · ');
              const content = (
                <>
                  <span className='flex min-w-0 flex-1 items-center gap-3 text-left'>
                    <span className='shrink-0'>
                      <UserAvatar user={member ?? null} size='md' />
                    </span>
                    <span className='min-w-0'>
                      <span className='block truncate font-medium'>
                        {displayName}
                      </span>
                      <span className='text-muted-foreground block text-xs font-normal'>
                        {roleLine}
                      </span>
                    </span>
                  </span>
                  {canManage && (
                    <ChevronRight className='text-muted-foreground h-4 w-4 shrink-0' />
                  )}
                </>
              );

              return (
                <li key={memberId}>
                  {canManage ? (
                    <Button
                      type='button'
                      variant='tertiary'
                      className='h-auto w-full justify-between gap-3 px-0! py-3!'
                      onClick={() => setActiveMemberId(memberId)}
                    >
                      {content}
                    </Button>
                  ) : (
                    <div className='flex items-center justify-between gap-3 py-3'>
                      {content}
                    </div>
                  )}
                </li>
              );
            }

            return (
              <li
                key={memberId}
                className='flex items-center justify-between gap-3 py-3'
              >
                <div className='flex items-center gap-3'>
                  <UserAvatar user={member ?? null} size='md' />
                  <span className='font-medium'>{displayName}</span>
                  {memberId === trip.createdBy && (
                    <Badge variant='muted' outline size='xs'>
                      Trip creator
                    </Badge>
                  )}
                </div>
                <div className='flex items-center gap-2'>
                  {canChangeRole(trip, currentUserId, memberId) ? (
                    <AppSelect
                      size='sm'
                      options={roleOptions}
                      value={trip.members[memberId].role}
                      disabled={busyMemberId !== null}
                      onChange={(value) =>
                        void handleRoleChange(
                          memberId,
                          value as UserRole,
                          displayName,
                        )
                      }
                      aria-label={`Role for ${displayName}`}
                    />
                  ) : (
                    <MemberRoleBadge role={trip.members[memberId].role} />
                  )}
                  {canRemoveMembers(trip, currentUserId, memberId) && (
                    <Button
                      type='button'
                      variant='link'
                      size='sm'
                      disabled={busyMemberId !== null}
                      onClick={() => handleRemove(memberId, displayName)}
                    >
                      Remove
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
          {shownWaitingEmails.map((invite) => (
            <li
              key={invite.email}
              className='flex items-center justify-between gap-3 py-3'
            >
              <span className='flex min-w-0 items-center gap-3'>
                <span
                  aria-hidden
                  className='bg-secondary text-secondary-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-full'
                >
                  <Mail className='h-4 w-4' />
                </span>
                <span className='min-w-0'>
                  <span className='block truncate font-medium'>
                    {invite.email}
                  </span>
                  <span className='text-muted-foreground block text-xs'>
                    {invite.declinedAt !== null
                      ? `Said not for me · ${formatDateShort(invite.declinedAt)}`
                      : `${MEMBER_ROLE_LABELS[invite.role]} · yet to join`}
                  </span>
                </span>
              </span>
              {isAdmin && (
                <Button
                  type='button'
                  variant='tertiary'
                  size='icon'
                  aria-label={`Remove ${invite.email}`}
                  onClick={() =>
                    void handleRemoveWaiting(
                      invite.email,
                      invite.declinedAt !== null,
                    )
                  }
                >
                  <X className='h-4 w-4' />
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {isAdmin && <PendingMembersPanel tripId={trip.id} />}
      {isAdmin && (
        <AddMemberByEmailModal
          key={isAddingByEmail ? 'open' : 'closed'}
          isOpen={isAddingByEmail}
          trip={trip}
          currentUserId={currentUserId}
          declinedEmails={declinedEmails}
          onClose={() => setIsAddingByEmail(false)}
        />
      )}

      <Drawer
        id={dialogId}
        isOpen={activeMemberUid !== null}
        onClose={onDialogClose}
        title={activeMemberUid ? getDisplayName(activeMemberUid) : 'Member'}
        showCloseButton
        footer={
          activeMemberUid &&
          canRemoveMembers(trip, currentUserId, activeMemberUid) && (
            <div className='flex flex-col gap-2'>
              <Button
                type='button'
                size='lg'
                variant='secondary'
                className='text-destructive!'
                disabled={busyMemberId !== null}
                onClick={() =>
                  handleRemove(activeMemberUid, getDisplayName(activeMemberUid))
                }
              >
                Remove from trip
              </Button>
            </div>
          )
        }
      >
        {activeMemberUid &&
          canChangeRole(trip, currentUserId, activeMemberUid) && (
            <div className='space-y-3 pb-2'>
              <p className='text-muted-foreground text-sm'>
                Pick what they can do on this trip.
              </p>
              <PillGroup
                label='Role'
                options={roleOptions.map((option) => ({
                  value: option.value as UserRole,
                  label: option.text,
                }))}
                value={trip.members[activeMemberUid].role}
                onChange={(value) =>
                  void handleRoleChange(
                    activeMemberUid,
                    value,
                    getDisplayName(activeMemberUid),
                  )
                }
              />
              <p className='text-muted-foreground text-sm'>
                {MEMBER_ROLE_DESCRIPTIONS[trip.members[activeMemberUid].role]}
              </p>
            </div>
          )}
      </Drawer>
    </div>
  );
}

export default MembersSection;
