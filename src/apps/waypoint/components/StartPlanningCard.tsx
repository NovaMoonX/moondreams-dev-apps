import { useEffect, useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { CalendarRange, ChevronRight } from 'lucide-react';

import { useNow } from '@/hooks/useNow';
import { useAppDispatch, useAppSelector } from '@/store';
import { dismissTimeToPlan } from '@apps/waypoint/store/actions/tripPrefsActions';
import {
  selectLiveItineraryIds,
  selectSortedIdeas,
} from '@apps/waypoint/store/selectors';
import type { TripSpace } from '@apps/waypoint/types';
import {
  countVoters,
  formatTimeToPlanReason,
  getShowingSigns,
  getTimeToPlanSigns,
  getTripStartsAt,
  shouldShowTimeToPlan,
} from '@apps/waypoint/utils/tripPhase';

const FOLD_MS = 240;

function useTimeToPlan(trip: TripSpace) {
  const now = useNow();
  const ideas = useAppSelector((state) => selectSortedIdeas(state, trip.id));
  const liveIds = useAppSelector((state) =>
    selectLiveItineraryIds(state, trip.id),
  );
  const prefs = useAppSelector((state) =>
    state.waypoint.tripPrefs.tripId === trip.id
      ? state.waypoint.tripPrefs.prefs
      : null,
  );
  const signs = getTimeToPlanSigns(
    trip,
    ideas,
    liveIds,
    countVoters(trip),
    now,
  );
  const showing = getShowingSigns(signs);
  return {
    now,
    signs,
    showing,
    isAsking: shouldShowTimeToPlan(showing, prefs),
  };
}

function CardBody({
  trip,
  currentUserId,
  onStart,
}: {
  trip: TripSpace;
  currentUserId: string;
  onStart: () => void;
}) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { now, signs, showing } = useTimeToPlan(trip);
  const [isFolding, setIsFolding] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  if (signs === null) return null;

  const notYet = () => {
    const isReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    const write = () =>
      void dispatch(
        dismissTimeToPlan({
          uid: currentUserId,
          tripId: trip.id,
          signs: showing,
        }),
      )
        .unwrap()
        .then(() =>
          addToast({
            title: "We'll ask again when there's a new reason",
            type: 'info',
          }),
        )
        .catch((error: unknown) => {
          console.error('Not yet on Time to plan? failed', error);
          setIsFolding(false);
          addToast({
            title: "That didn't save",
            description: 'Try again in a moment.',
            type: 'error',
          });
        });
    if (isReduced) {
      write();
      return;
    }
    setIsFolding(true);
    timer.current = window.setTimeout(write, FOLD_MS);
  };

  return (
    <div
      className={join(
        'grid transition-[grid-template-rows,opacity] duration-[240ms] ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none',
        isFolding ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100',
      )}
    >
      <div className='min-h-0 overflow-clip'>
        <div className='bg-card border-border space-y-4 rounded-2xl border p-5'>
          <div className='flex items-center gap-3'>
            <span className='bg-secondary text-secondary-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-xl'>
              <CalendarRange className='h-5 w-5' aria-hidden='true' />
            </span>
            <h3 className='min-w-0 text-[22px] leading-7 font-semibold'>
              Time to plan?
            </h3>
          </div>
          <p className='text-muted-foreground text-pretty'>
            {formatTimeToPlanReason(signs, showing, getTripStartsAt(trip), now)}
          </p>
          <div className='flex items-center gap-3'>
            <Button type='button' onClick={onStart}>
              Start planning
            </Button>
            <Button
              type='button'
              variant='tertiary'
              className="relative before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']"
              onClick={notYet}
            >
              Not yet
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** "Time to plan?" for an Admin while a sign shows that wasn't showing at their last "Not yet". */
export function StartPlanningCard({
  trip,
  currentUserId,
  onStart,
}: {
  trip: TripSpace;
  currentUserId: string;
  onStart: () => void;
}) {
  const { isAsking } = useTimeToPlan(trip);
  return isAsking ? (
    <CardBody trip={trip} currentUserId={currentUserId} onStart={onStart} />
  ) : null;
}

/** The quiet way in at the end of Ideas whenever the card isn't showing. */
export function StartPlanningRow({
  trip,
  onStart,
}: {
  trip: TripSpace;
  onStart: () => void;
}) {
  const { isAsking } = useTimeToPlan(trip);
  if (isAsking) return null;
  return (
    <Button
      type='button'
      variant='tertiary'
      className='h-14 w-full justify-start gap-3 px-0! text-left font-normal'
      onClick={onStart}
    >
      <CalendarRange
        className='text-muted-foreground h-4 w-4 shrink-0'
        aria-hidden='true'
      />
      <span className='min-w-0 flex-1'>
        <span className='block text-sm font-medium'>Start planning</span>
        <span className='text-muted-foreground block truncate text-xs'>
          Put the group&apos;s favorite ideas on days
        </span>
      </span>
      <ChevronRight
        className='text-muted-foreground h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}
