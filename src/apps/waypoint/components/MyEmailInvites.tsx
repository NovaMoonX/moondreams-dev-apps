import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { useQuery } from '@tanstack/react-query';
import { Mail } from 'lucide-react';

import { useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import EmailInviteJoinModal from '@apps/waypoint/components/EmailInviteJoinModal';
import { tripTitleQueryOptions } from '@apps/waypoint/queries/tripTitleQueries';
import { declineEmailInvite } from '@apps/waypoint/store/actions/emailInviteActions';
import { declineUidInvite } from '@apps/waypoint/store/actions/uidInviteActions';
import type { TripEmailInvite, TripUidInvite } from '@apps/waypoint/types';

interface MyEmailInvitesProps {
  uid: string;
  invites: TripEmailInvite[];
  uidInvites: TripUidInvite[];
  onViewTrip: (tripId: string) => void;
  /** Another prompt owns the screen (a join link), so this one doesn't open by itself while it is up. */
  isQuiet?: boolean;
  /** The trip the page is trying to open: an invitation to it is shown even if it was put away before. */
  focusTripId?: string | null;
}

/** One trip's invitation, whichever ways it was sent. */
interface TripInvite {
  tripId: string;
  emailInvite: TripEmailInvite | null;
  uidInvite: TripUidInvite | null;
}

const dismissedKey = (uid: string) => `waypoint.invitesDismissed.${uid}`;

const readDismissed = (uid: string): string[] => {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(dismissedKey(uid)) ?? '[]',
    );
    return Array.isArray(stored)
      ? stored.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
};

const writeDismissed = (uid: string, tripIds: string[]) => {
  try {
    localStorage.setItem(dismissedKey(uid), JSON.stringify(tripIds));
  } catch {
    // The choice still holds for this visit without storage.
  }
};

/** Trips whose Admin already invited the signed-in person, by email or by name. Each opens once as a prompt to join (remembered per person), then stays one tap away behind an icon button. */
function MyEmailInvites({
  uid,
  invites: emailInvites,
  uidInvites,
  onViewTrip,
  isQuiet = false,
  focusTripId = null,
}: MyEmailInvitesProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const [dismissed, setDismissed] = useState(() => readDismissed(uid));
  const [pinned, setPinned] = useState<TripInvite | null>(null);
  const invites = Array.from(
    new Set([...emailInvites, ...uidInvites].map((invite) => invite.tripId)),
  ).map((tripId): TripInvite => ({
    tripId,
    emailInvite:
      emailInvites.find((invite) => invite.tripId === tripId) ?? null,
    uidInvite: uidInvites.find((invite) => invite.tripId === tripId) ?? null,
  }));
  const [skippedFocus, setSkippedFocus] = useState<string | null>(null);
  const focused = invites.find(
    (invite) => invite.tripId === focusTripId && invite.tripId !== skippedFocus,
  );
  const unseen = isQuiet
    ? undefined
    : invites.find((invite) => !dismissed.includes(invite.tripId));
  const shown = pinned ?? focused ?? unseen ?? null;
  const { data: title } = useQuery({
    ...tripTitleQueryOptions(shown?.tripId ?? ''),
    enabled: shown !== null,
  });

  const close = () => {
    const next = shown
      ? Array.from(new Set([...dismissed, shown.tripId]))
      : dismissed;
    setPinned(null);
    setSkippedFocus(shown?.tripId ?? null);
    setDismissed(next);
    writeDismissed(uid, next);
  };

  const handleDecline = async (invite: TripInvite) => {
    const confirmed = await confirm({
      title: 'Not for me?',
      message: `${title ?? 'This trip'} leaves your list, and whoever added you will see you said no.`,
      confirmText: 'Not for me',
    });
    if (!confirmed) {
      return;
    }

    try {
      await Promise.all([
        ...(invite.emailInvite
          ? [
              dispatch(
                declineEmailInvite({
                  tripId: invite.tripId,
                  email: invite.emailInvite.email,
                }),
              ).unwrap(),
            ]
          : []),
        ...(invite.uidInvite
          ? [
              dispatch(
                declineUidInvite({ tripId: invite.tripId, uid }),
              ).unwrap(),
            ]
          : []),
      ]);
    } catch (error) {
      addToast({
        title: 'Unable to turn this down',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    }
  };

  return (
    <>
      {invites.length > 0 && (
        <Button
          type='button'
          variant='secondary'
          size='icon'
          aria-label={`Trip invitations (${invites.length})`}
          title='Trip invitations'
          className='relative size-10 min-w-10 shrink-0 p-0'
          onClick={() => {
            setDismissed([]);
            writeDismissed(uid, []);
          }}
        >
          <Mail className='h-4 w-4' />
          <span className='bg-primary text-primary-foreground absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold'>
            {invites.length}
          </span>
        </Button>
      )}
      {shown && (
        <EmailInviteJoinModal
          key={shown.tripId}
          emailInvite={shown.emailInvite}
          uidInvite={shown.uidInvite}
          uid={uid}
          onJoined={() => setPinned(shown)}
          onDecline={() => void handleDecline(shown)}
          onViewTrip={onViewTrip}
          onClose={close}
        />
      )}
    </>
  );
}

export default MyEmailInvites;
