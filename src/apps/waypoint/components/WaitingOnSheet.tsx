import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight } from 'lucide-react';

import BackLink from '@/components/BackLink';
import DetailSheet from '@/components/DetailSheet';
import SearchInput from '@/components/SearchInput';
import { useUserInfo } from '@/hooks/useUserInfo';
import UserAvatar from '@/ui/UserAvatar';
import RemindButton from '@apps/waypoint/components/RemindButton';
import { useRemind } from '@apps/waypoint/hooks/useRemind';
import type { WaitingPerson } from '@apps/waypoint/store/waitingOnSelectors';
import type { TripSpace } from '@apps/waypoint/types';
import { getDueInfo } from '@apps/waypoint/utils/checklistDue';
import {
  getMemberFirstName,
  getMemberName,
} from '@apps/waypoint/utils/memberNames';

const LEG_LABELS = { THERE: 'Way there', HOME: 'Way home' } as const;

const SEARCH_FROM = 8;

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
  const [search, setSearch] = useState('');
  const info = useUserInfo(people.map((person) => person.uid))?.map ?? {};
  const nameOf = (uid: string) => getMemberName(info[uid]?.displayName);
  const firstNameOf = (uid: string) =>
    getMemberFirstName(info[uid]?.displayName);
  const { isReminded } = useRemind(trip, currentUserId, isOpen);
  const isSolo = people.length === 1;
  const person = isSolo
    ? people[0]
    : (people.find((entry) => entry.uid === openUid) ?? null);

  const typed = search.trim().toLowerCase();
  const shown =
    typed === ''
      ? people
      : people.filter((entry) =>
          nameOf(entry.uid).toLowerCase().includes(typed),
        );

  const close = () => {
    setOpenUid(null);
    setSearch('');
    onClose();
  };

  const getSummary = ({ uid, legs, todos }: WaitingPerson) =>
    [
      [
        ...legs.map((leg) => LEG_LABELS[leg]),
        ...(todos.length === 0 ? [] : [plural(todos.length, 'to-do')]),
      ].join(', '),
      ...(isReminded(uid) ? ['Reminded today'] : []),
    ].join(' · ');

  return (
    <DetailSheet
      isOpen={isOpen}
      onClose={close}
      title={person ? nameOf(person.uid) : 'Waiting on'}
      viewKey={person ? `person-${person.uid}` : 'list'}
      footer={
        person && (
          <div className='flex flex-col gap-2'>
            <RemindButton
              trip={trip}
              currentUserId={currentUserId}
              targetUid={person.uid}
              firstName={firstNameOf(person.uid)}
              from='PEOPLE'
              isPrimary
            />
          </div>
        )
      }
    >
      {person ? (
        <div className='space-y-3'>
          {!isSolo && (
            <div>
              <BackLink label='Waiting on' onBack={() => setOpenUid(null)} />
            </div>
          )}
          <ul className='divide-border divide-y'>
            {person.legs.map((leg) => (
              <li key={leg} className='flex min-h-14 flex-col justify-center'>
                <span className='text-sm font-medium'>{LEG_LABELS[leg]}</span>
                <span className='text-muted-foreground text-xs'>
                  Not added yet
                </span>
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
            Things left that are due within a week. Money owed to you is under
            Money.
          </p>
          {people.length >= SEARCH_FROM && (
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder='Search people'
            />
          )}
          {shown.length === 0 && (
            <p className='text-muted-foreground py-4 text-center text-sm'>
              No one by that name
            </p>
          )}
          <ul className='divide-border divide-y'>
            {shown.map((entry) => (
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
                      {nameOf(entry.uid)}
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
        </div>
      )}
    </DetailSheet>
  );
}

export default WaitingOnSheet;
