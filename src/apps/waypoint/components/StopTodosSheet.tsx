import { ArrowUpRight } from 'lucide-react';

import ActionRow from '@/components/ActionRow';
import AppCheckbox from '@/components/AppCheckbox';
import DetailSheet from '@/components/DetailSheet';
import { useMemberNames } from '@apps/waypoint/hooks/useMemberNames';
import { useTickTodo } from '@apps/waypoint/hooks/useTickTodo';
import type { DueBeforeEventRow } from '@apps/waypoint/store/dueBeforeEventSelectors';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { getWhoLabel } from '@apps/waypoint/utils/checklistDue';
import { canEditExistingItem } from '@apps/waypoint/utils/roleGuards';

interface DueTodoRowProps {
  row: DueBeforeEventRow;
  trip: TripSpace;
  currentUserId: string;
  getName: (uid: string) => string | null;
  onTick: (row: DueBeforeEventRow) => void;
}

/** One of the viewer's open to-dos due before an event: its box, its words and who it is for. */
export function DueTodoRow({
  row,
  trip,
  currentUserId,
  getName,
  onTick,
}: DueTodoRowProps) {
  const { item } = row;
  const canTick =
    canEditExistingItem(trip, currentUserId) ||
    item.assignedToUids.includes(currentUserId);
  return (
    <li className='flex min-h-16 items-center gap-3 sm:pl-2'>
      <AppCheckbox
        checked={false}
        disabled={!canTick}
        tone={row.isUrgent ? 'warning' : 'primary'}
        aria-label={`Mark ${item.title} done`}
        onCheckedChange={(checked) => checked && onTick(row)}
      />
      <span className='min-w-0 flex-1'>
        <span className='line-clamp-2 text-sm font-medium text-pretty'>
          {item.title}
        </span>
        <span className='text-muted-foreground block truncate text-xs'>
          {getWhoLabel(item, currentUserId, false, getName)}
        </span>
      </span>
    </li>
  );
}

interface StopTodosSheetProps {
  isOpen: boolean;
  onClose: () => void;
  trip: TripSpace;
  event: TimelineEvent;
  rows: DueBeforeEventRow[];
  currentUserId: string;
  /** `null` where the screen has no details to open. */
  onOpenEvent: (() => void) | null;
}

/** What is still to do before one stop, opened from its pill. */
function StopTodosSheet({
  isOpen,
  onClose,
  trip,
  event,
  rows,
  currentUserId,
  onOpenEvent,
}: StopTodosSheetProps) {
  const getName = useMemberNames(trip);
  const { tick } = useTickTodo(trip.id, currentUserId);

  const handleTick = (row: DueBeforeEventRow) => {
    const isLast = rows.length === 1;
    tick(row.item, event.title, isLast);
    if (isLast) {
      onClose();
    }
  };

  return (
    <DetailSheet
      isOpen={isOpen}
      onClose={onClose}
      title={`Before ${event.title}`}
    >
      <div className='space-y-2'>
        {rows[0] && (
          <p className='text-muted-foreground text-sm'>
            Due by {rows[0].eventDue.when}
          </p>
        )}
        <ul>
          {rows.map((row) => (
            <DueTodoRow
              key={row.item.id}
              row={row}
              trip={trip}
              currentUserId={currentUserId}
              getName={getName}
              onTick={handleTick}
            />
          ))}
        </ul>
        {onOpenEvent && (
          <div className='border-border border-t pt-2'>
            <ActionRow
              isRoomy
              hasChevron
              icon={<ArrowUpRight aria-hidden='true' />}
              label={`Open ${event.title}`}
              onClick={onOpenEvent}
            />
          </div>
        )}
      </div>
    </DetailSheet>
  );
}

export default StopTodosSheet;
