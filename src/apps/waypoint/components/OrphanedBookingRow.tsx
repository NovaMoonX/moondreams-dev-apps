import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight } from 'lucide-react';

import { LEG_MODE_ICONS } from '@apps/waypoint/components/legModeIcons';
import type { TravelInfo, TripSpace } from '@apps/waypoint/types';
import {
  formatBookedName,
  formatBookedTimes,
  getBookedMode,
  readBookedLeg,
} from '@apps/waypoint/utils/bookedLegs';

interface OrphanedBookingRowProps {
  trip: TripSpace;
  info: TravelInfo;
  /** Still between its two stops, but kept as its own row while the leg goes another way. */
  isKept: boolean;
  canFix: boolean;
  onOpen: (info: TravelInfo) => void;
  onFix: (info: TravelInfo) => void;
}

/** A flight or boat booked between two stops that no longer rides the leg between them: kept on purpose, or left behind when the stops moved. */
function OrphanedBookingRow({
  trip,
  info,
  isKept,
  canFix,
  onOpen,
  onFix,
}: OrphanedBookingRowProps) {
  const name = formatBookedName(info);
  const times = formatBookedTimes(trip, readBookedLeg(trip, info));
  const going = `${info.travellerIds.length} going`;
  const status = isKept ? null : 'not between your stops any more';
  const isFixShown = canFix && !isKept;
  return (
    <div className='bg-muted/60 border-border/60 flex min-h-11 items-center gap-1 rounded-lg border pr-2'>
      <Button
        type='button'
        variant='tertiary'
        aria-label={[`Open ${name}`, status, times, going]
          .filter(Boolean)
          .join(', ')}
        onClick={() => onOpen(info)}
        className='text-foreground! h-auto min-h-11 min-w-0 flex-1 justify-start gap-3 px-3 py-2 text-left text-sm font-normal'
      >
        <span
          className='w-5 shrink-0 text-center [&_svg]:mx-auto [&_svg]:size-4'
          aria-hidden='true'
        >
          {LEG_MODE_ICONS[getBookedMode(info)]}
        </span>
        <span className='min-w-0 flex-1'>
          <span className='line-clamp-2 font-medium'>
            {status === null ? name : `${name} · ${status}`}
          </span>
          <span className='text-muted-foreground line-clamp-1 text-xs'>
            {[times, going].filter(Boolean).join(' · ')}
          </span>
        </span>
        {!isFixShown && (
          <ChevronRight
            className='text-muted-foreground size-4 shrink-0'
            aria-hidden='true'
          />
        )}
      </Button>
      {isFixShown && (
        <Button
          type='button'
          variant='secondary'
          size='sm'
          onClick={() => onFix(info)}
        >
          Fix
        </Button>
      )}
    </div>
  );
}

export default OrphanedBookingRow;
