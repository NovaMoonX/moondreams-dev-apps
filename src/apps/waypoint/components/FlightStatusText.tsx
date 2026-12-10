import { join } from '@moondreamsdev/dreamer-ui/utils';

import { useNow } from '@/hooks/useNow';
import { formatTimeAgo } from '@/utils/formatUtils';
import {
  useBookedFlightStatusLine,
  useFlightStatusLine,
} from '@apps/waypoint/hooks/useFlightStatusLine';
import type { TravelInfo, TripSpace } from '@apps/waypoint/types';
import type { TravelMarker } from '@apps/waypoint/utils/travelInfo';

interface FlightStatusTextProps {
  trip: TripSpace;
  marker?: TravelMarker | null;
  /** A flight booked between two stops, read at its landing, in place of a marker. */
  booking?: TravelInfo | null;
  /** Adds when the flight was last checked. */
  hasCheckedAt?: boolean;
  /** Drawn before the status when there is one, such as " · ". */
  lead?: string;
  className?: string;
}

function CheckedAgo({ checkedAt }: { checkedAt: number }) {
  const now = useNow();
  return (
    <span className='text-muted-foreground'>
      {` · checked ${formatTimeAgo(checkedAt, now, true)}`}
    </span>
  );
}

/** "On time", "35 min late, now 6:45 PM", "Landed 3:38 PM" for a flight checked in the last 90 minutes, or one that finished; nothing otherwise. */
function FlightStatusText({
  trip,
  marker = null,
  booking = null,
  hasCheckedAt = false,
  lead,
  className,
}: FlightStatusTextProps) {
  const markerLine = useFlightStatusLine(trip, marker);
  const bookingLine = useBookedFlightStatusLine(trip, booking);
  const line = markerLine ?? bookingLine;
  if (line === null) return null;
  return (
    <span className={join('text-xs', className)}>
      {lead}
      <span
        className={join(
          'font-medium',
          line.isWarning
            ? 'dark:text-warning text-amber-800'
            : 'text-foreground',
        )}
      >
        {line.text}
      </span>
      {hasCheckedAt && <CheckedAgo checkedAt={line.checkedAt} />}
    </span>
  );
}

export default FlightStatusText;
