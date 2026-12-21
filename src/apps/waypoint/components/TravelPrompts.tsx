import { Button } from '@moondreamsdev/dreamer-ui/components';
import { X } from 'lucide-react';

import { useTravelAsk } from '@apps/waypoint/hooks/useTravelAsk';
import type { TripSpace } from '@apps/waypoint/types';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import { toMark } from '@apps/waypoint/marks';

interface TravelPromptsProps {
  trip: TripSpace;
  currentUserId: string;
}

/** Asks each member for their own way in and way home, so Overview can show them their own travel
 * instead of everyone's. Skippable; once skipped it shrinks to a single quiet line. */
function TravelPrompts({ trip, currentUserId }: TravelPromptsProps) {
  const {
    missing,
    isDismissed,
    setIsDismissed,
    isNeverAsk,
    setIsNeverAsk,
    openLeg,
    modals,
    hasLeg,
  } = useTravelAsk(trip, currentUserId);

  if (missing.length === 0) {
    return hasLeg ? modals : null;
  }

  if (isNeverAsk) {
    return modals;
  }

  if (isDismissed) {
    return (
      <>
        <p className='text-muted-foreground text-sm'>
          <WaypointMark
            mark={toMark('misc', 'PLANE')}
            className='mr-1 inline h-4 w-4 align-text-bottom'
          />{' '}
          <Button
            type='button'
            variant='link'
            size='sm'
            className='h-auto px-0! py-0! align-baseline text-sm'
            onClick={() => setIsDismissed(false)}
          >
            Add my travel
          </Button>{' '}
          so the group knows when you arrive.
        </p>
        {modals}
      </>
    );
  }

  return (
    <section className='bg-secondary/70 space-y-3 rounded-2xl p-4'>
      <div className='flex items-start justify-between gap-3'>
        <div className='min-w-0'>
          <h3 className='font-semibold'>
            <WaypointMark mark={toMark('misc', 'PLANE')}>
              How are you getting there?
            </WaypointMark>
          </h3>
          <p className='text-muted-foreground text-sm'>
            Add your own way{' '}
            {missing.length === 2
              ? 'in and home'
              : missing[0] === 'arrival'
                ? 'in'
                : 'home'}
            , so the group can see who lands when and your Overview shows your
            trip.
          </p>
        </div>
        <Button
          type='button'
          variant='tertiary'
          size='icon'
          aria-label='Not now'
          className='-mt-1 -mr-1 shrink-0'
          onClick={() => setIsDismissed(true)}
        >
          <X className='h-4 w-4' />
        </Button>
      </div>
      <div className='flex flex-wrap gap-2'>
        {missing.includes('arrival') && (
          <Button
            type='button'
            size='sm'
            rounded='full'
            onClick={() => openLeg('arrival')}
          >
            <span>
              <WaypointMark
                mark={toMark('misc', 'ARRIVAL')}
                className='h-3.5 w-3.5'
              >
                My arrival
              </WaypointMark>
            </span>
          </Button>
        )}
        {missing.includes('departure') && (
          <Button
            type='button'
            size='sm'
            rounded='full'
            onClick={() => openLeg('departure')}
          >
            <span>
              <WaypointMark
                mark={toMark('misc', 'HOME')}
                className='h-3.5 w-3.5'
              >
                My trip home
              </WaypointMark>
            </span>
          </Button>
        )}
        <Button
          type='button'
          size='sm'
          rounded='full'
          variant='tertiary'
          className='text-muted-foreground! px-0!'
          onClick={() => setIsNeverAsk(true)}
        >
          Don&apos;t ask again
        </Button>
      </div>
      {modals}
    </section>
  );
}

export default TravelPrompts;
