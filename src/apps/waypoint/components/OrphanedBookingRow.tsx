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
  isKept: boolean;
  canFix: boolean;
  stopNames: { from: string | null; to: string | null };
  onOpen: (info: TravelInfo) => void;
  onFix: (info: TravelInfo) => void;
}

const getStatus = ({
  from,
  to,
}: {
  from: string | null;
  to: string | null;
}) => {
  if (from !== null && to !== null) return `was between ${from} and ${to}`;
  if (from !== null) return `was after ${from}`;
  if (to !== null) return `was before ${to}`;
  return 'not between your stops any more';
};

function OrphanedBookingRow({
  trip,
  info,
  isKept,
  canFix,
  stopNames,
  onOpen,
  onFix,
}: OrphanedBookingRowProps) {
  const name = formatBookedName(info);
  const times = formatBookedTimes(trip, readBookedLeg(trip, info));
  const going = `${info.travellerIds.length} going`;
  const status = isKept ? null : getStatus(stopNames);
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
            <span className='whitespace-nowrap'>{name}</span>
            {status !== null && ` · ${status}`}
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
          aria-label={`Fix ${name}`}
          onClick={() => onFix(info)}
          className="relative before:absolute before:-inset-x-1 before:-inset-y-1.5 before:content-['']"
        >
          Fix
        </Button>
      )}
    </div>
  );
}

export default OrphanedBookingRow;
