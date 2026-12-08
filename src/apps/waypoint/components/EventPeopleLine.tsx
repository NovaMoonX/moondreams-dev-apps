import { Button } from '@moondreamsdev/dreamer-ui/components';

import { useUserInfo } from '@/hooks/useUserInfo';
import AvatarStack from '@/ui/AvatarStack';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { getEventAttendeeIds } from '@apps/waypoint/utils/attendeeCalculators';

const MAX_VISIBLE_AVATARS = 4;
const MAX_NAMED = 2;

interface EventPeopleLineProps {
  trip: TripSpace;
  event: TimelineEvent;
  currentUserId: string;
  /** Names who is on it beside the faces; a card names only a single person. */
  isDetailed: boolean;
  /** What the person just did here with "I'm in" or "I'm out", so it can be taken back. */
  justSet?: { isIn: boolean; onUndo: () => void } | null;
}

function describePeople(names: string[], isDetailed: boolean): string | null {
  if (names.length === 1) {
    return `Only ${names[0]}`;
  }
  if (!isDetailed || names.length === 0) {
    return null;
  }
  if (names.length <= MAX_NAMED + 1) {
    return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  }
  return `${names.slice(0, MAX_NAMED).join(', ')} and ${names.length - MAX_NAMED} more`;
}

function EventPeopleLine({ trip, event, currentUserId, isDetailed, justSet = null }: EventPeopleLineProps) {
  const memberIds = Object.keys(trip.members);
  const attendeeIds = getEventAttendeeIds(event, memberIds);
  const users = useUserInfo(attendeeIds)?.map ?? {};
  // You come last in a list of names, and first among the faces.
  const ordered = [...attendeeIds.filter((uid) => uid !== currentUserId), ...attendeeIds.filter((uid) => uid === currentUserId)];
  const people = [...ordered].reverse().map((uid) => ({
    id: uid,
    name: users[uid]?.displayName?.trim() || 'Trip member',
    photoURL: users[uid]?.photoURL ?? null,
  }));
  const names = ordered.map((uid) =>
    uid === currentUserId ? 'you' : users[uid]?.displayName?.trim().split(/\s+/)[0] || 'a trip member',
  );
  const words = justSet ? (justSet.isIn ? 'You’re in' : 'You’re out') : describePeople(names, isDetailed);

  if (people.length === 0 && !justSet) {
    return null;
  }

  return (
    <div className='flex min-w-0 items-center gap-2'>
      {people.length > 0 && <AvatarStack people={people} size='xs' direction='horizontal' max={MAX_VISIBLE_AVATARS} />}
      {words && <span className='text-muted-foreground min-w-0 truncate text-sm'>{words}</span>}
      {justSet && (
        <span className='flex shrink-0 items-center gap-2'>
          <span className='text-muted-foreground text-sm' aria-hidden='true'>
            ·
          </span>
          <Button
            type='button'
            variant='link'
            size='sm'
            className='relative h-auto p-0 text-sm after:absolute after:-inset-x-2 after:-inset-y-3'
            onClick={(clickEvent) => {
              clickEvent.stopPropagation();
              justSet.onUndo();
            }}
          >
            Undo
          </Button>
        </span>
      )}
    </div>
  );
}

export default EventPeopleLine;
