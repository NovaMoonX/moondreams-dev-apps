import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronDown, ChevronRight } from 'lucide-react';

import FlightStatusText from '@apps/waypoint/components/FlightStatusText';
import TravelMarkerIcon from '@apps/waypoint/components/TravelMarkerIcon';
import type { TripSpace } from '@apps/waypoint/types';
import { formatMarkerTime } from '@apps/waypoint/utils/travelInfo';
import {
  getGroupLine,
  isFoldedGroup,
  type TravelRowGroup,
} from '@apps/waypoint/utils/travelRows';

interface TravelMarkerRowProps {
  trip: TripSpace;
  group: TravelRowGroup;
  nameOf: (uid: string) => string;
  /** A single way in or out; a fold unfolds in place instead. */
  onOpen: (group: TravelRowGroup) => void;
}

const ROW_CLASS =
  'bg-muted/60 border-border/60 text-foreground! h-auto min-h-11 w-full justify-start gap-3 rounded-lg border px-3 py-2 text-left text-sm font-normal';

function SingleRow({ trip, group, nameOf, onOpen }: TravelMarkerRowProps) {
  const [first] = group.markers;
  const label = getGroupLine(group, nameOf);
  const detail = [formatMarkerTime(first), first.place]
    .filter(Boolean)
    .join(' · ');
  return (
    <Button
      type='button'
      variant='tertiary'
      aria-label={`Open travel: ${[label, detail].filter(Boolean).join(', ')}`}
      onClick={() => onOpen(group)}
      className={ROW_CLASS}
    >
      <span className='w-5 shrink-0 text-center' aria-hidden='true'>
        <TravelMarkerIcon marker={first} className='mx-auto h-4 w-4' />
      </span>
      <span className='min-w-0 flex-1'>
        <span className='line-clamp-2 font-medium'>{label}</span>
        {detail && (
          <span className='text-muted-foreground line-clamp-1 text-xs'>
            {detail}
          </span>
        )}
        <FlightStatusText trip={trip} marker={first} className='block' />
      </span>
      <ChevronRight
        className='text-muted-foreground h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

/** A way in or out on the route, or three or more folded into one row that unfolds in place. */
function TravelMarkerRow({
  trip,
  group,
  nameOf,
  onOpen,
}: TravelMarkerRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  if (!isFoldedGroup(group)) {
    return (
      <SingleRow trip={trip} group={group} nameOf={nameOf} onOpen={onOpen} />
    );
  }
  const Chevron = isOpen ? ChevronDown : ChevronRight;
  return (
    <div className='space-y-1.5'>
      <Button
        type='button'
        variant='tertiary'
        aria-expanded={isOpen}
        onClick={() => setIsOpen((current) => !current)}
        className={ROW_CLASS}
      >
        <span className='w-5 shrink-0 text-center' aria-hidden='true'>
          <TravelMarkerIcon marker={null} className='mx-auto h-4 w-4' />
        </span>
        <span className='min-w-0 flex-1 font-medium text-balance'>
          {getGroupLine(group, nameOf)}
        </span>
        <Chevron
          className='text-muted-foreground h-4 w-4 shrink-0'
          aria-hidden='true'
        />
      </Button>
      {isOpen && (
        <ul className='space-y-1.5 pl-4'>
          {group.markers.map((marker) => (
            <li key={marker.key}>
              <SingleRow
                trip={trip}
                group={{ ...group, key: marker.key, markers: [marker] }}
                nameOf={nameOf}
                onOpen={onOpen}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default TravelMarkerRow;
