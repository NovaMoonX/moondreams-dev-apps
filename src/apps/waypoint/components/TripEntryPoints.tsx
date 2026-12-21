import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  BedDouble,
  Car,
  Images,
  Lightbulb,
  ListChecks,
  Users,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { useAppSelector } from '@/store';

import {
  selectIdeasForMe,
  selectPersonalChecklistItems,
} from '@apps/waypoint/store/selectors';
import AlbumSheet from '@apps/waypoint/components/AlbumSheet';
import type { TripSpace } from '@apps/waypoint/types';
import { isTripAdmin } from '@apps/waypoint/utils/roleGuards';

export type TripEntryTab =
  'members' | 'checklist' | 'stays' | 'rentals' | 'ideas';

interface TripEntryPointsProps {
  trip: TripSpace;
  currentUserId: string;
  onOpen: (tab: TripEntryTab) => void;
  /** On a live trip where the group sleeps and drives is a glance away, so Stays and Rentals join the row. */
  includeLogistics?: boolean;
  hasAlbumDoor?: boolean;
  hasIdeasDoor?: boolean;
}

function TripEntryPoints({
  trip,
  currentUserId,
  onOpen,
  includeLogistics = false,
  hasAlbumDoor = false,
  hasIdeasDoor = false,
}: TripEntryPointsProps) {
  const [isAlbumOpen, setIsAlbumOpen] = useState(false);
  const incompleteCount = useAppSelector(
    (state) =>
      state.waypoint.checklist.items.filter((item) => !item.isCompleted)
        .length +
      selectPersonalChecklistItems(state).filter(
        (item) => item.tripId === trip.id && !item.isCompleted,
      ).length,
  );
  const pendingCount = useAppSelector((state) =>
    isTripAdmin(trip, currentUserId)
      ? state.waypoint.pendingRequests.tripRequests.filter(
          (request) => request.tripId === trip.id,
        ).length
      : 0,
  );

  const ideasWaitingCount = useAppSelector((state) => {
    const { RESTAURANT, ACTIVITY } = selectIdeasForMe(
      state,
      trip.id,
      currentUserId,
    );
    return hasIdeasDoor
      ? RESTAURANT.waiting.length + ACTIVITY.waiting.length
      : 0;
  });

  const pills: {
    tab: TripEntryTab | 'album';
    label: string;
    icon: ReactNode;
    count: number;
  }[] = [
    {
      tab: 'members',
      label: 'Members',
      icon: <Users className='h-4 w-4' />,
      count: pendingCount,
    },
    {
      tab: 'checklist',
      label: 'Checklist',
      icon: <ListChecks className='h-4 w-4' />,
      count: incompleteCount,
    },
    ...(includeLogistics
      ? [
          {
            tab: 'stays' as const,
            label: 'Stays',
            icon: <BedDouble className='h-4 w-4' />,
            count: 0,
          },
          {
            tab: 'rentals' as const,
            label: 'Rentals',
            icon: <Car className='h-4 w-4' />,
            count: 0,
          },
        ]
      : []),
    ...(hasIdeasDoor
      ? [
          {
            tab: 'ideas' as const,
            label: 'Ideas',
            icon: <Lightbulb className='h-4 w-4' />,
            count: ideasWaitingCount,
          },
        ]
      : []),
    ...(hasAlbumDoor
      ? [
          {
            tab: 'album' as const,
            label: 'Album',
            icon: <Images className='h-4 w-4' />,
            count: 0,
          },
        ]
      : []),
  ];

  return (
    <div
      className={join(
        'flex gap-2',
        hasAlbumDoor
          ? '-mx-4 snap-x scroll-pl-4 overflow-x-auto px-4 [&>button]:shrink-0 [&>button]:snap-start'
          : 'flex-wrap',
      )}
    >
      {pills.map((pill) => (
        <Button
          key={pill.tab}
          type='button'
          variant='tertiary'
          size='sm'
          onClick={() =>
            pill.tab === 'album' ? setIsAlbumOpen(true) : onOpen(pill.tab)
          }
          className='border-primary/30 bg-background! hover:bg-secondary! text-primary h-10 gap-1.5 rounded-full border px-3.5 text-sm font-medium'
        >
          {pill.icon}
          {pill.label}
          {pill.count > 0 && (
            <span className='bg-primary text-primary-foreground flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold'>
              {pill.count}
            </span>
          )}
        </Button>
      ))}
      {hasAlbumDoor && (
        <AlbumSheet
          trip={trip}
          currentUserId={currentUserId}
          isOpen={isAlbumOpen}
          onClose={() => setIsAlbumOpen(false)}
        />
      )}
    </div>
  );
}

export default TripEntryPoints;
