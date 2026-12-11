import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight } from 'lucide-react';

import DebugDetails from '@/components/DebugDetails';
import { useNow } from '@/hooks/useNow';
import StayCriteriaSheet from '@apps/waypoint/components/StayCriteriaSheet';
import type { TripSpace } from '@apps/waypoint/types';
import {
  getCriteriaRowMeta,
  getTimePauseLine,
  type DriveTimeSkip,
} from '@apps/waypoint/utils/stayCriteria';

const HOUR_MS = 3_600_000;

interface StayCriteriaRowProps {
  trip: TripSpace;
  currentUserId: string;
  skipped: DriveTimeSkip | null;
  skipDetail: string | null;
}

function StayCriteriaRow({
  trip,
  currentUserId,
  skipped,
  skipDetail,
}: StayCriteriaRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [openCount, setOpenCount] = useState(0);
  const now = useNow(HOUR_MS);
  const criteria = trip.stayCriteria;
  const hasTimeCriteria = criteria.some(
    (criterion) => criterion.kind === 'TIME_TO',
  );

  return (
    <div className='space-y-2'>
      <Button
        type='button'
        variant='tertiary'
        className='border-border bg-card h-12 w-full justify-start gap-3 rounded-xl border px-3 text-left font-normal'
        onClick={() => {
          setOpenCount((count) => count + 1);
          setIsOpen(true);
        }}
      >
        <span className='min-w-0 flex-1'>
          <span className='flex min-w-0 text-sm font-medium'>
            <span className='truncate'>What matters</span>
            {criteria.length > 0 && (
              <span className='shrink-0'>{`\u00A0· ${criteria.length}`}</span>
            )}
          </span>
          <span className='text-muted-foreground block truncate text-xs'>
            {getCriteriaRowMeta(criteria)}
          </span>
        </span>
        <ChevronRight
          className='text-muted-foreground h-5 w-5 shrink-0'
          aria-hidden='true'
        />
      </Button>
      {criteria.length === 0 && (
        <p className='text-muted-foreground text-xs'>
          Add what matters to the group, and the stays line up against it.
        </p>
      )}
      {hasTimeCriteria && skipped !== null && (
        <p className='text-muted-foreground text-xs'>
          {getTimePauseLine(skipped, now)}
        </p>
      )}
      {hasTimeCriteria && skipDetail !== null && (
        <DebugDetails message={skipDetail} />
      )}
      <StayCriteriaSheet
        key={openCount}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        trip={trip}
        currentUserId={currentUserId}
      />
    </div>
  );
}

export default StayCriteriaRow;
