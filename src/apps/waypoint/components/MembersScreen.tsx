import { useState, type ReactNode } from 'react';
import { shallowEqual } from 'react-redux';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { ChevronRight, Mail, Share2, UserPlus } from 'lucide-react';

import CopyTextButton from '@/components/CopyTextButton';
import FormSheet from '@/components/FormSheet';
import LazyMount from '@/components/LazyMount';
import ModalFooterActions from '@/components/ModalFooterActions';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import { useAuth } from '@/hooks/useAuth';
import { useUserInfo } from '@/hooks/useUserInfo';
import { useAppDispatch, useAppSelector } from '@/store';
import UserAvatar from '@/ui/UserAvatar';
import { getErrorMessage } from '@/utils';
import { formatDateShort } from '@/utils/formatUtils';
import {
  LIST_SEARCH_THRESHOLD,
  MEMBER_ROLE_LABELS,
} from '@apps/waypoint/constants';
import { removeEmailInvite } from '@apps/waypoint/store/actions/emailInviteActions';
import { approveJoinRequest } from '@apps/waypoint/store/actions/membershipActions';
import { removeUidInvite } from '@apps/waypoint/store/actions/uidInviteActions';
import type { TripSpace } from '@apps/waypoint/types';
import { getDefaultRequestRole } from '@apps/waypoint/utils/requestRoleUtils';
import {
  canChangeRole,
  canRemoveMembers,
  isTripAdmin,
} from '@apps/waypoint/utils/roleGuards';
import AddPeopleSheet from './AddPeopleSheet';
import JoinRequestSheet from './JoinRequestSheet';
import MemberSheet from './MemberSheet';

interface MembersScreenProps {
  trip: TripSpace;
  currentUserId: string;
}

const ROW_CLASS = 'h-auto w-full justify-between gap-3 px-0! py-3! text-left';
const ROWS_PER_CHUNK = 20;
const ROW_HEIGHT = 64;
const FALLBACK_NAME = 'Trip member';

interface InviteRow {
  key: string;
  email: string | null;
  uid: string | null;
  role: keyof typeof MEMBER_ROLE_LABELS;
  invitedAt: number;
  declinedAt: number | null;
}

interface RowProps {
  lead: ReactNode;
  title: string;
  meta: string;
  onOpen?: () => void;
}

function PersonRow({ lead, title, meta, onOpen }: RowProps) {
  const content = (
    <>
      <span className='flex min-w-0 flex-1 items-center gap-3 text-left'>
        <span className='shrink-0'>{lead}</span>
        <span className='min-w-0'>
          <span className='block truncate font-medium'>{title}</span>
          <span className='text-muted-foreground block text-xs font-normal'>
            {meta}
          </span>
        </span>
      </span>
      {onOpen && (
        <ChevronRight className='text-muted-foreground size-4 shrink-0' />
      )}
    </>
  );
  return onOpen ? (
    <Button
      type='button'
      variant='tertiary'
      className={ROW_CLASS}
      onClick={onOpen}
    >
      {content}
    </Button>
  ) : (
    <div className='flex items-center justify-between gap-3 py-3'>
      {content}
    </div>
  );
}

function DoorRow({
  icon,
  label,
  onOpen,
}: {
  icon: ReactNode;
  label: string;
  onOpen: () => void;
}) {
  return (
    <Button
      type='button'
      variant='tertiary'
      className='h-14 w-full justify-between gap-3 px-0! text-left'
      onClick={onOpen}
    >
      <span className='flex min-w-0 flex-1 items-center gap-3 text-left font-medium'>
        {icon}
        {label}
      </span>
      <ChevronRight className='text-muted-foreground size-4 shrink-0' />
    </Button>
  );
}

const toChunks = <T,>(items: T[]) =>
  items.reduce<T[][]>((chunks, item, index) => {
    if (index % ROWS_PER_CHUNK === 0) return [...chunks, [item]];
    return [...chunks.slice(0, -1), [...chunks[chunks.length - 1], item]];
  }, []);

function MembersScreen({ trip, currentUserId }: MembersScreenProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [activeMemberId, setActiveMemberId] = useState<string | null>(null);
  const [activeRequestUid, setActiveRequestUid] = useState<string | null>(null);
  const [activeInviteKey, setActiveInviteKey] = useState<string | null>(null);
  const [busyRequestUid, setBusyRequestUid] = useState<string | null>(null);
  const isAdmin = isTripAdmin(trip, currentUserId);

  const emailInvites = useAppSelector(
    (state) =>
      state.waypoint.emailInvites.forTrip.filter(
        (invite) => invite.tripId === trip.id,
      ),
    shallowEqual,
  );
  const uidInvites = useAppSelector(
    (state) =>
      state.waypoint.uidInvites.forTrip.filter(
        (invite) => invite.tripId === trip.id,
      ),
    shallowEqual,
  );
  const invites: InviteRow[] = [
    ...emailInvites.map((invite) => ({
      ...invite,
      key: `e:${invite.email}`,
      uid: null,
    })),
    ...uidInvites.map((invite) => ({
      ...invite,
      key: `u:${invite.uid}`,
      email: null,
    })),
  ].sort((first, second) => second.invitedAt - first.invitedAt);
  const requests = useAppSelector(
    (state) =>
      state.waypoint.pendingRequests.tripRequests
        .filter((request) => request.tripId === trip.id)
        .sort((first, second) => first.requestedAt - second.requestedAt),
    shallowEqual,
  );
  const otherTrips = useAppSelector(
    (state) =>
      state.waypoint.trip.items.filter((other) => other.id !== trip.id),
    shallowEqual,
  );

  const requestUids = isAdmin ? requests.map((request) => request.uid) : [];
  const memberIds = Object.keys(trip.members);
  const inviteUids = invites.flatMap((invite) =>
    invite.uid ? [invite.uid] : [],
  );
  const userInfo = useUserInfo([...memberIds, ...requestUids, ...inviteUids]);
  const people = userInfo?.map ?? {};
  const getName = (uid: string) =>
    people[uid]?.displayName?.trim() || FALLBACK_NAME;
  const getInviteName = (invite: InviteRow) =>
    invite.email ??
    (invite.uid ? people[invite.uid]?.displayName?.trim() : undefined) ??
    'Someone invited';
  const getInviteMeta = (invite: InviteRow) =>
    invite.declinedAt !== null
      ? 'Said not for me'
      : `Invited ${formatDateShort(invite.invitedAt)} · ${MEMBER_ROLE_LABELS[invite.role]}`;
  const waitingInvites = invites.filter((invite) => invite.declinedAt === null);

  const getSharedTripTitle = (uid: string) =>
    otherTrips
      .filter(
        (other) =>
          other.members[uid] !== undefined &&
          other.members[currentUserId] !== undefined,
      )
      .sort((first, second) => second.startDate - first.startDate)[0]?.title ??
    null;

  const orderedMemberIds = [...memberIds].sort((first, second) => {
    const firstIsAdmin = trip.members[first].role === 'ADMIN';
    const secondIsAdmin = trip.members[second].role === 'ADMIN';
    if (firstIsAdmin !== secondIsAdmin) return firstIsAdmin ? -1 : 1;
    return getName(first).localeCompare(getName(second), undefined, {
      sensitivity: 'base',
    });
  });

  const showSearch = memberIds.length + invites.length >= LIST_SEARCH_THRESHOLD;
  const needle = showSearch ? query.trim().toLowerCase() : '';
  const matches = (...texts: string[]) =>
    needle === '' || texts.some((text) => text.toLowerCase().includes(needle));
  const shownMemberIds = orderedMemberIds.filter((uid) =>
    matches(getName(uid)),
  );
  const shownInvites = invites.filter((invite) =>
    matches(getInviteName(invite)),
  );
  const shownRequests = isAdmin
    ? requests.filter((request) => matches(getName(request.uid)))
    : [];
  const hasNoMatch =
    needle !== '' &&
    shownMemberIds.length + shownInvites.length + shownRequests.length === 0;

  const waitingCount = isAdmin ? requests.length : 0;
  const meta = [
    `${memberIds.length} going`,
    waitingCount > 0 ? `${waitingCount} waiting to join` : null,
    waitingInvites.length > 0 ? `${waitingInvites.length} invited` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const activeRequest =
    requests.find((request) => request.uid === activeRequestUid) ?? null;
  const activeInvite =
    invites.find((invite) => invite.key === activeInviteKey) ?? null;
  const activeMemberUid =
    activeMemberId && trip.members[activeMemberId] ? activeMemberId : null;
  const inviteLink = `${window.location.origin}/waypoint?inviteCode=${trip.inviteCode}`;

  const handleLetIn = async (uid: string) => {
    setBusyRequestUid(uid);
    try {
      await dispatch(
        approveJoinRequest({
          tripId: trip.id,
          uid,
          role: getDefaultRequestRole(getSharedTripTitle(uid)),
        }),
      ).unwrap();
    } catch (error) {
      addToast({
        title: 'Unable to approve request',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setBusyRequestUid(null);
    }
  };

  const handleRemoveInvite = async (invite: InviteRow) => {
    const confirmed = await confirm({
      title: 'Remove invitation',
      message: `Take ${getInviteName(invite)} off the trip? They'll need to ask to join instead.`,
      confirmText: 'Remove',
      destructive: true,
    });
    if (!confirmed) return;
    try {
      if (invite.email) {
        await dispatch(
          removeEmailInvite({ tripId: trip.id, email: invite.email }),
        ).unwrap();
      } else if (invite.uid) {
        await dispatch(
          removeUidInvite({ tripId: trip.id, uid: invite.uid }),
        ).unwrap();
      }
      setActiveInviteKey(null);
    } catch (error) {
      addToast({
        title: 'Unable to remove the invitation',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    }
  };

  const renderMemberRow = (uid: string) => {
    const canManage =
      canChangeRole(trip, currentUserId, uid) ||
      canRemoveMembers(trip, currentUserId, uid);
    return (
      <li key={uid}>
        <PersonRow
          lead={<UserAvatar user={people[uid] ?? null} size='md' />}
          title={getName(uid)}
          meta={`${MEMBER_ROLE_LABELS[trip.members[uid].role]}${uid === currentUserId ? ' · you' : ''}`}
          onOpen={canManage ? () => setActiveMemberId(uid) : undefined}
        />
      </li>
    );
  };

  return (
    <div className='space-y-6 pt-2'>
      <div className='space-y-1'>
        <p className='text-muted-foreground text-sm'>{meta}</p>
        {isAdmin && (
          <DoorRow
            icon={<UserPlus className='size-5' aria-hidden='true' />}
            label='Add people'
            onOpen={() => setIsAdding(true)}
          />
        )}
        {isAdmin && trip.inviteCode && (
          <DoorRow
            icon={<Share2 className='size-5' aria-hidden='true' />}
            label='Share invite link'
            onOpen={() => setIsSharing(true)}
          />
        )}
      </div>

      {showSearch && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder='Search members'
        />
      )}
      {hasNoMatch && (
        <p className='text-muted-foreground text-sm'>
          No one matches &ldquo;{query.trim()}&rdquo;.
        </p>
      )}

      {shownRequests.length > 0 && (
        <section className='space-y-3'>
          <SectionDivider label={`Waiting to join · ${shownRequests.length}`} />
          <ul className='space-y-3'>
            {shownRequests.map((request) => {
              const person = people[request.uid] ?? null;
              const sharedTitle = getSharedTripTitle(request.uid);
              return (
                <li
                  key={request.uid}
                  className='border-border flex items-center gap-2 rounded-2xl border py-1 pr-3 pl-3'
                >
                  <Button
                    type='button'
                    variant='tertiary'
                    className='h-auto min-w-0 flex-1 justify-start gap-3 px-0! py-2! text-left'
                    onClick={() => setActiveRequestUid(request.uid)}
                  >
                    <span className='shrink-0'>
                      <UserAvatar user={person} size='md' />
                    </span>
                    <span className='min-w-0'>
                      <span className='block truncate font-medium'>
                        {getName(request.uid)}
                      </span>
                      <span className='text-muted-foreground block truncate text-xs font-normal'>
                        Asked {formatDateShort(request.requestedAt)}
                        {sharedTitle !== null &&
                          ` · was on ${sharedTitle} with you`}
                      </span>
                    </span>
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    className='shrink-0'
                    disabled={busyRequestUid !== null}
                    loading={busyRequestUid === request.uid}
                    onClick={() => void handleLetIn(request.uid)}
                  >
                    Let in
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {shownInvites.length > 0 && (
        <section className='space-y-1'>
          <SectionDivider label='Invited' />
          <ul>
            {shownInvites.map((invite) => (
              <li key={invite.key}>
                <PersonRow
                  lead={
                    invite.uid ? (
                      <UserAvatar user={people[invite.uid] ?? null} size='md' />
                    ) : (
                      <span
                        aria-hidden
                        className='bg-secondary text-secondary-foreground flex size-10 items-center justify-center rounded-full'
                      >
                        <Mail className='size-4' />
                      </span>
                    )
                  }
                  title={getInviteName(invite)}
                  meta={getInviteMeta(invite)}
                  onOpen={
                    isAdmin ? () => setActiveInviteKey(invite.key) : undefined
                  }
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {shownMemberIds.length > 0 && (
        <section className='space-y-1'>
          <SectionDivider label='Going' />
          {toChunks(shownMemberIds).map((chunk, index) => (
            <LazyMount
              key={chunk[0]}
              eager={index === 0}
              estimatedHeight={chunk.length * ROW_HEIGHT}
            >
              <ul>{chunk.map(renderMemberRow)}</ul>
            </LazyMount>
          ))}
        </section>
      )}

      {memberIds.length === 1 && needle === '' && (
        <p className='text-muted-foreground text-center text-sm'>
          Just you so far
        </p>
      )}

      {isAdmin && (
        <AddPeopleSheet
          key={isAdding ? 'open' : 'closed'}
          isOpen={isAdding}
          trip={trip}
          currentUserId={currentUserId}
          email={user?.email ?? null}
          onClose={() => setIsAdding(false)}
        />
      )}

      {isAdmin && trip.inviteCode && (
        <FormSheet
          isOpen={isSharing}
          onClose={() => setIsSharing(false)}
          title='Share invite link'
        >
          <div className='space-y-5'>
            <div className='space-y-2'>
              <p className='text-muted-foreground text-sm'>Invite code</p>
              <div className='flex items-center justify-between gap-3'>
                <span className='font-mono text-lg font-semibold tracking-wider'>
                  {trip.inviteCode}
                </span>
                <CopyTextButton
                  text={trip.inviteCode}
                  label='Copy code'
                  variant='secondary'
                />
              </div>
            </div>
            <div className='space-y-2'>
              <p className='text-muted-foreground text-sm'>
                Anyone with the link can ask to join. You let them in.
              </p>
              <CopyTextButton
                text={inviteLink}
                label='Copy link'
                variant='secondary'
                className='w-full'
              />
            </div>
            <ModalFooterActions
              rightActions={
                <Button
                  type='button'
                  variant='secondary'
                  onClick={() => setIsSharing(false)}
                >
                  Done
                </Button>
              }
            />
          </div>
        </FormSheet>
      )}

      <JoinRequestSheet
        request={activeRequest}
        user={activeRequest ? (people[activeRequest.uid] ?? null) : null}
        name={activeRequest ? getName(activeRequest.uid) : FALLBACK_NAME}
        sharedTripTitle={
          activeRequest ? getSharedTripTitle(activeRequest.uid) : null
        }
        onClose={() => setActiveRequestUid(null)}
      />

      <MemberSheet
        trip={trip}
        currentUserId={currentUserId}
        memberId={activeMemberUid}
        user={activeMemberUid ? (people[activeMemberUid] ?? null) : null}
        name={activeMemberUid ? getName(activeMemberUid) : FALLBACK_NAME}
        onClose={() => setActiveMemberId(null)}
      />

      <FormSheet
        isOpen={activeInvite !== null}
        onClose={() => setActiveInviteKey(null)}
        title='Invitation'
      >
        {activeInvite && (
          <div className='space-y-5'>
            <div>
              <p className='truncate text-lg font-semibold'>
                {getInviteName(activeInvite)}
              </p>
              <p className='text-muted-foreground text-sm'>
                {getInviteMeta(activeInvite)}
              </p>
            </div>
            <ModalFooterActions
              leftActions={
                <Button
                  type='button'
                  variant='secondary'
                  className='text-destructive!'
                  onClick={() => void handleRemoveInvite(activeInvite)}
                >
                  Remove invitation
                </Button>
              }
              rightActions={
                <Button
                  type='button'
                  variant='secondary'
                  onClick={() => setActiveInviteKey(null)}
                >
                  Done
                </Button>
              }
            />
          </div>
        )}
      </FormSheet>
    </div>
  );
}

export default MembersScreen;
