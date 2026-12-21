import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import DetailSheet from '@/components/DetailSheet';
import { formatDateTime } from '@/utils/formatUtils';
import type { TripSpace } from '@apps/waypoint/types';
import {
  describeFieldChanges,
  describeRow,
  type HistoryRow,
} from '@apps/waypoint/utils/historyRows';

interface HistoryRowSheetProps {
  row: HistoryRow;
  trip: TripSpace;
  nameOf: (uid: string) => string;
  onClose: () => void;
}

const SHOWN_AT_FIRST = 8;

function HistoryRowSheet({ row, trip, nameOf, onClose }: HistoryRowSheetProps) {
  const isBatch = row.entries.length > 1;
  const [isShowingAll, setIsShowingAll] = useState(false);
  const shown = isShowingAll ? row.entries : row.entries.slice(0, SHOWN_AT_FIRST);
  const hiddenCount = row.entries.length - shown.length;

  return (
    <DetailSheet
      isOpen
      onClose={onClose}
      title={describeRow(row, nameOf, trip)}
    >
      <div className='space-y-4 pb-2'>
        <p className='text-muted-foreground text-sm'>
          {nameOf(row.by)} · {formatDateTime(row.at)}
        </p>
        <div className='space-y-2'>
          <h3 className='text-sm font-semibold'>What changed</h3>
          <ul className='space-y-2'>
            {shown.map((entry) => (
              <li key={entry.id} className='text-sm [overflow-wrap:anywhere]'>
                {isBatch && (
                  <span className='font-medium'>{entry.itemTitle}: </span>
                )}
                {describeFieldChanges(entry, trip).join('. ')}
              </li>
            ))}
          </ul>
          {hiddenCount > 0 && (
            <Button
              type='button'
              variant='tertiary'
              size='sm'
              className='px-0!'
              onClick={() => setIsShowingAll(true)}
            >
              Show {hiddenCount} more
            </Button>
          )}
        </div>
      </div>
    </DetailSheet>
  );
}

export default HistoryRowSheet;
