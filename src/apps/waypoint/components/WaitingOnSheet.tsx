import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight } from 'lucide-react';

import BackLink from '@/components/BackLink';
import DetailSheet from '@/components/DetailSheet';
import { useUserInfo } from '@/hooks/useUserInfo';
import UserAvatar from '@/ui/UserAvatar';
import RemindButton from '@apps/waypoint/components/RemindButton';
import type { WaitingPerson } from '@apps/waypoint/store/waitingOnSelectors';
import type { TripSpace } from '@apps/waypoint/types';
import { getDueInfo } from '@apps/waypoint/utils/checklistDue';

const LEG_LABELS = { THERE: 'Way there', HOME: 'Way home' } as const;

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

interface WaitingOnSheetProps {
  isOpen: boolean;
  onClose: () => void;
  trip: TripSpace;
  currentUserId: string;
  people: WaitingPerson[];
  now: number;
}

function WaitingOnSheet({
  isOpen,
  onClose,
  trip,
  currentUserId,
  people,
  now,
}: WaitingOnSheetProps) {
  const [openUid, setOpenUid] = useState<string | null>(null);
  const info = useUserInfo(people.map((person) => person.uid))?.map ?? {};
  const nameOf = (uid: string) =>
    info[uid]?.displayName?.trim() || 'Trip member';
  const firstNameOf = (uid: string) =>
    nameOf(uid).includes('@') ? 'Trip member' : nameOf(uid).split(/\s+/)[0];
  const person = people.find((entry) => entry.uid === openUid) ?? null;

  const close = () => {
    setOpenUid(null);
    onClose();
  };

  const getSummary = ({ legs, todos }: WaitingPerson) =>
    [
      ...legs.map((leg) => LEG_LABELS[leg]),
      ...(todos.length === 0 ? [] : [plural(todos.length, 'to-do')]),
    ].join(', ');

  return (
    <DetailSheet
      isOpen={isOpen}
      onClose={close}
      title={person ? nameOf(person.uid) : 'Waiting on'}
      viewKey={person ? `person-${person.uid}` : 'list'}
      footer={
        person && (
          <RemindButton
            trip={trip}
            currentUserId={currentUserId}
            targetUid={person.uid}
            firstName={firstNameOf(person.uid)}
            from='PEOPLE'
            isPrimary
          />
        )
      }
    >
      {person ? (
        <div className='space-y-3'>
          <div>
            <BackLink label='Waiting on' onBack={() => setOpenUid(null)} />
          </div>
          <ul className='divide-border divide-y'>
            {person.legs.map((leg) => (
              <li key={leg} className='flex min-h-14 flex-col justify-center'>
                <span className='text-sm font-medium'>{LEG_LABELS[leg]}</span>
                <span className='text-muted-foreground text-xs'>not added</span>
              </li>
            ))}
            {person.todos.map((todo) => (
              <li
                key={todo.id}
                className='flex min-h-14 flex-col justify-center'
              >
                <span className='text-sm font-medium'>{todo.title}</span>
                <span className='text-muted-foreground text-xs'>
                  {
                    getDueInfo(trip.startDate, todo.completeByDayIndex, now)
                      ?.label
                  }
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className='space-y-3'>
          <p className='text-muted-foreground text-sm'>
            Things left that are due within a week
          </p>
          <ul className='divide-border divide-y'>
            {people.map((entry) => (
              <li key={entry.uid}>
                <Button
                  type='button'
                  variant='tertiary'
                  onClick={() => setOpenUid(entry.uid)}
                  className='min-h-16 w-full justify-start gap-3 px-0! py-2 text-left'
                >
                  <UserAvatar user={info[entry.uid] ?? null} size='md' />
                  <span className='min-w-0 flex-1'>
                    <span className='block truncate text-sm font-medium'>
                      {firstNameOf(entry.uid)}
                    </span>
                    <span className='text-muted-foreground block truncate text-xs'>
                      {getSummary(entry)}
                    </span>
                  </span>
                  <ChevronRight
                    className='text-muted-foreground h-4 w-4 shrink-0'
                    aria-hidden='true'
                  />
                </Button>
              </li>
            ))}
          </ul>
          <p className='text-muted-foreground text-xs'>
            Money owed to you is under Money.
          </p>
        </div>
      )}
    </DetailSheet>
  );
}

export default WaitingOnSheet;
