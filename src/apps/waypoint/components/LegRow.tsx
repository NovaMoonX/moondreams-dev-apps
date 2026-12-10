import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight } from 'lucide-react';

import FlightStatusText from '@apps/waypoint/components/FlightStatusText';
import { LEG_MODE_ICONS } from '@apps/waypoint/components/legModeIcons';
import type { TripSpace } from '@apps/waypoint/types';
import {
  formatBookedLine,
  formatBookedName,
  formatBookedTimes,
  readBookedLegFit,
} from '@apps/waypoint/utils/bookedLegs';
import {
  formatLegDistance,
  formatLegLabel,
  formatLegMinutes,
  isTightLeg,
  type DayLeg,
} from '@apps/waypoint/utils/legs';

interface LegRowProps {
  trip: TripSpace;
  leg: DayLeg;
  /** `null` when the way there is unknown (Google has not answered, or the call failed). */
  minutes: number | null;
  onOpen: (leg: DayLeg) => void;
}

/** A slim row between two stops saying how the group gets from one to the next. */
function LegRow({ trip, leg, minutes, onOpen }: LegRowProps) {
  const { booking } = leg;
  const fit =
    booking === null
      ? null
      : readBookedLegFit(trip, booking, leg.fromEvent, leg.toEvent);
  const isTight =
    fit !== null || (booking === null && isTightLeg(minutes, leg.gapMinutes));
  const label =
    booking === null
      ? (formatLegLabel(leg.mode, minutes, leg.fromEvent !== null) ??
        formatLegDistance(leg.km))
      : formatBookedLine(trip, booking);
  const times = booking === null ? null : formatBookedTimes(trip, booking);
  const gap = leg.gapMinutes ?? 0;
  const between = gap <= 0 ? 'no gap' : `only a ${formatLegMinutes(gap)} gap`;
  const text =
    fit !== null
      ? `${label}. ${fit.text}`
      : isTight
        ? `${label} · ${between}`
        : label;
  return (
    <Button
      type='button'
      variant='tertiary'
      aria-label={`${text}, from ${leg.from.name} to ${leg.to.name}. Change how you get there`}
      onClick={() => onOpen(leg)}
      className={join(
        "relative h-6 min-h-0 w-full justify-start gap-1.5 px-3 py-0 text-xs font-normal before:absolute before:inset-x-0 before:-inset-y-2 before:content-['']",
        isTight
          ? 'dark:text-warning! text-amber-800!'
          : 'text-muted-foreground!',
      )}
    >
      <span className='shrink-0 [&_svg]:size-3' aria-hidden='true'>
        {LEG_MODE_ICONS[leg.mode]}
      </span>
      {booking === null ? (
        <span className='shrink-0'>{text}</span>
      ) : (
        <span className='flex min-w-0 items-baseline'>
          <span className='max-w-full min-w-20 shrink-0 truncate'>
            {formatBookedName(booking.info)}
          </span>
          {times !== null && fit === null && (
            <span className='shrink-0 whitespace-pre'>{` · ${times}`}</span>
          )}
          {fit === null ? (
            <span className='shrink-0 whitespace-pre max-[359px]:hidden'>
              {` · ${booking.info.travellerIds.length} going`}
            </span>
          ) : (
            <span className='min-w-0 truncate whitespace-pre'>{` · ${fit.short}`}</span>
          )}
        </span>
      )}
      {booking !== null && (
        <FlightStatusText
          trip={trip}
          booking={booking.info}
          lead=' · '
          className='shrink-0'
        />
      )}
      {!isTight && booking === null && (
        <span className='min-w-0 truncate'>from {leg.from.name}</span>
      )}
      <ChevronRight className='ml-auto size-3 shrink-0' aria-hidden='true' />
    </Button>
  );
}

export default LegRow;
