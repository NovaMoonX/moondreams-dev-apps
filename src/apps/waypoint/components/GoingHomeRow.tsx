import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight } from 'lucide-react';

import TravelMarkerIcon from '@apps/waypoint/components/TravelMarkerIcon';
import { useMemberNames } from '@apps/waypoint/hooks/useMemberNames';
import type { TripSpace } from '@apps/waypoint/types';
import {
  formatFoldLine,
  formatMarkerTime,
  formatTravellerNames,
  getMarkerLabel,
  type TravelMarker,
} from '@apps/waypoint/utils/travelInfo';

const WEEKDAY_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});

interface GoingHomeRowProps {
  trip: TripSpace;
  dayIndex: number;
  /** The day's departures, in time order. */
  markers: readonly TravelMarker[];
  /** Members who haven't said how they get home. */
  missingIds: readonly string[];
  onOpen: () => void;
}

/** The day before departures, one row that keeps the way home in reach: "Going home · Sun", the first one out and who hasn't added theirs. */
function GoingHomeRow({
  trip,
  dayIndex,
  markers,
  missingIds,
  onOpen,
}: GoingHomeRowProps) {
  const memberName = useMemberNames(trip);
  const nameOf = (uid: string) => memberName(uid) ?? 'Someone';
  const [first] = markers;
  const weekday = WEEKDAY_FORMAT.format(
    new Date(trip.startDate + dayIndex * 86_400_000),
  );
  const time = first === undefined ? null : formatMarkerTime(first);
  const leaving =
    first === undefined
      ? null
      : markers.length > 1
        ? formatFoldLine(markers)
        : first.flightLabel !== null
          ? [first.flightLabel, time && `leaves ${time}`]
              .filter(Boolean)
              .join(' ')
          : [getMarkerLabel(first, nameOf), time].filter(Boolean).join(' ');
  const notAdded =
    missingIds.length === 0
      ? null
      : missingIds.length > 2
        ? `${missingIds.length} not added`.replace(/ /g, '\u00a0')
        : `${formatTravellerNames(missingIds, nameOf)} not added`.replace(
            / /g,
            '\u00a0',
          );
  return (
    <Button
      type='button'
      variant='tertiary'
      onClick={onOpen}
      className='border-border h-auto min-h-14 w-full justify-start gap-3 rounded-xl border px-3 py-2 text-left'
    >
      <span
        aria-hidden
        className='bg-muted flex h-8 w-8 shrink-0 items-center justify-center rounded-full'
      >
        <TravelMarkerIcon marker={first ?? null} className='h-4 w-4' />
      </span>
      <span className='min-w-0 flex-1'>
        <span className='block text-sm font-medium'>
          Going home · {weekday}
        </span>
        <span className='text-muted-foreground line-clamp-2 text-xs'>
          {[leaving, notAdded].filter(Boolean).join('\u00a0· ')}
        </span>
      </span>
      <ChevronRight
        className='text-muted-foreground h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

export default GoingHomeRow;
