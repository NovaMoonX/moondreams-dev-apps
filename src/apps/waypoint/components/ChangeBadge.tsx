import { useMemo } from 'react';

import { Badge, Disclosure } from '@moondreamsdev/dreamer-ui/components';

import { useUserInfo } from '@/hooks/useUserInfo';
import { formatClockTime, formatDateTime } from '@/utils/formatUtils';
import { EVENT_FIELD_LABELS } from '@apps/waypoint/constants';
import type {
  EventChangeSnapshot,
  EventFieldChange,
} from '@apps/waypoint/types';

interface ChangeBadgeProps {
  changeHistory: EventChangeSnapshot[];
}

function formatPreviousValue(
  field: EventFieldChange['field'],
  value: number | string | null,
) {
  if (value === null) {
    return field === 'dayIndex' || field === 'endDayIndex'
      ? 'No day'
      : 'not set';
  }
  if (field === 'startAt' || field === 'endAt') {
    return formatDateTime(value as number);
  }
  if (
    field === 'startTime' ||
    field === 'endTime' ||
    field === 'arriveByTime'
  ) {
    return formatClockTime(value as string);
  }
  if (field === 'dayIndex' || field === 'endDayIndex') {
    return `Day ${(value as number) + 1}`;
  }

  return String(value);
}

export function ChangeBadge({ changeHistory }: ChangeBadgeProps) {
  const changedByIds = useMemo(
    () =>
      Array.from(
        new Set(
          changeHistory.flatMap((snapshot) =>
            snapshot.changes.map((change) => change.changedBy),
          ),
        ),
      ),
    [changeHistory],
  );
  const members = useUserInfo(changedByIds)?.map ?? {};
  const getEditorName = (uid: string) => members[uid]?.displayName || 'Someone';

  if (changeHistory.length === 0) {
    return null;
  }

  const latest = changeHistory[changeHistory.length - 1];

  return (
    <Disclosure
      label={
        <Badge variant='muted' className='w-full justify-start py-1! sm:w-auto'>
          Edited by {getEditorName(latest.latestChangedBy)} ·{' '}
          {formatDateTime(latest.latestChangedAt)}
        </Badge>
      }
      className='mt-2 w-full py-1 sm:w-auto'
      buttonClassName='w-full sm:w-auto rounded-full px-0! py-0! hover:bg-transparent'
    >
      <ul className='text-muted-foreground mt-2 space-y-2 px-2 text-xs'>
        {[...changeHistory].reverse().map((snapshot, snapshotIndex) => (
          <li key={snapshotIndex} className='space-y-1'>
            {snapshot.changes.map((change, changeIndex) => (
              <p key={changeIndex}>
                {EVENT_FIELD_LABELS[change.field]} was{' '}
                {formatPreviousValue(change.field, change.previousValue)} —
                changed by {getEditorName(change.changedBy)} on{' '}
                {formatDateTime(change.changedAt)}
              </p>
            ))}
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}

export default ChangeBadge;
