import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight } from 'lucide-react';

import TravelMarkerIcon from '@apps/waypoint/components/TravelMarkerIcon';
import { formatMarkerTime } from '@apps/waypoint/utils/travelInfo';
import {
  getGroupLine,
  isFoldedGroup,
  type TravelRowGroup,
} from '@apps/waypoint/utils/travelRows';

interface TravelMarkerRowProps {
  group: TravelRowGroup;
  nameOf: (uid: string) => string;
  onOpen: (group: TravelRowGroup) => void;
}

function TravelMarkerRow({ group, nameOf, onOpen }: TravelMarkerRowProps) {
  const isFold = isFoldedGroup(group);
  const [first] = group.markers;
  const label = getGroupLine(group, nameOf);
  const detail = isFold
    ? null
    : [formatMarkerTime(first), first.place].filter(Boolean).join(' · ');
  return (
    <Button
      type='button'
      variant='tertiary'
      aria-label={`Open arrivals and departures: ${label}`}
      onClick={() => onOpen(group)}
      className='bg-muted/60 border-border/60 text-foreground! h-auto min-h-11 w-full justify-start gap-3 rounded-lg border px-3 py-2 text-left text-sm font-normal'
    >
      <span className='w-5 shrink-0 text-center' aria-hidden='true'>
        <TravelMarkerIcon
          marker={isFold ? null : first}
          className='mx-auto h-4 w-4'
        />
      </span>
      <span className='line-clamp-2 min-w-0 flex-1 font-medium'>{label}</span>
      {detail && (
        <span className='text-muted-foreground shrink-0 text-xs whitespace-nowrap'>
          {detail}
        </span>
      )}
      <ChevronRight
        className='text-muted-foreground h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

export default TravelMarkerRow;
