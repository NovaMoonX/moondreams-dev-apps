import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight, ListChecks } from 'lucide-react';

import DetailSheet from '@/components/DetailSheet';
import SectionDivider from '@/components/SectionDivider';
import { getLocalDayIndex } from '@/utils/dateRangeUtils';
import { DueTodoRow } from '@apps/waypoint/components/StopTodosSheet';
import { useMemberNames } from '@apps/waypoint/hooks/useMemberNames';
import { useTickTodo } from '@apps/waypoint/hooks/useTickTodo';
import type { DueBeforeEventRow } from '@apps/waypoint/store/dueBeforeEventSelectors';
import type { TripSpace } from '@apps/waypoint/types';
import { getDayMarkTone } from '@apps/waypoint/utils/eventTodoBlock';

const WARNING_INK = 'dark:text-warning text-amber-800';
const DAY_MS = 86_400_000;
const weekdayFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});

interface DayTodoNoticeProps {
  trip: TripSpace;
  dayIndex: number;
  /** The viewer's open due-before rows, any day. */
  rows: DueBeforeEventRow[];
  currentUserId: string;
  now: number;
}

/** The day's one line about what is still to do before its events, quiet or in the warning tone, opening them grouped by event. */
function DayTodoNotice({
  trip,
  dayIndex,
  rows,
  currentUserId,
  now,
}: DayTodoNoticeProps) {
  const [isOpen, setIsOpen] = useState(false);
  const getName = useMemberNames(trip);
  const { tick } = useTickTodo(trip.id, currentUserId);
  const dayRows = rows.filter(
    (row) => row.eventDue.event.dayIndex === dayIndex,
  );
  const tone = getDayMarkTone(
    rows.map((row) => ({
      dayIndex: row.eventDue.event.dayIndex,
      dueAt: row.eventDue.dueAt,
    })),
    dayIndex,
    now,
  );
  const isWarning = tone === 'warning';
  const dayWord =
    dayIndex === getLocalDayIndex(trip.startDate, now)
      ? 'today’s'
      : `${weekdayFormatter.format(trip.startDate + dayIndex * DAY_MS)}’s`;
  const byDue = [...dayRows].sort(
    (a, b) => (a.eventDue.dueAt ?? Infinity) - (b.eventDue.dueAt ?? Infinity),
  );
  const overdueCount = dayRows.filter(
    (row) => row.eventDue.dueAt !== null && row.eventDue.dueAt < now,
  ).length;
  const detail = byDue[0]
    ? overdueCount > 0
      ? `${overdueCount} ${overdueCount === 1 ? 'was' : 'were'} due by ${byDue[0].eventDue.when}`
      : `First by ${byDue[0].eventDue.when}`
    : null;
  const events = dayRows.reduce(
    (groups, row) => {
      const group = groups.find(
        (entry) => entry.event.id === row.eventDue.event.id,
      );
      return group
        ? groups.map((entry) =>
            entry === group ? { ...entry, rows: [...entry.rows, row] } : entry,
          )
        : [...groups, { event: row.eventDue.event, rows: [row] }];
    },
    [] as {
      event: DueBeforeEventRow['eventDue']['event'];
      rows: DueBeforeEventRow[];
    }[],
  );

  const handleTick = (row: DueBeforeEventRow) => {
    const isLast =
      dayRows.filter(
        (entry) => entry.eventDue.event.id === row.eventDue.event.id,
      ).length === 1;
    tick(row.item, row.eventDue.event.title, isLast);
    if (dayRows.length === 1) {
      setIsOpen(false);
    }
  };

  return (
    <>
      {dayRows.length > 0 && (
        <Button
          type='button'
          variant='tertiary'
          onClick={() => setIsOpen(true)}
          className={join(
            'h-auto w-full justify-start gap-3 px-3 py-2 text-left font-normal',
            isWarning
              ? 'min-h-12 rounded-xl bg-(--waypoint-warning-tint) ring-1 ring-(--waypoint-warning-edge) ring-inset'
              : 'min-h-11 rounded-xl',
          )}
        >
          <span
            aria-hidden='true'
            className={join(
              'grid size-7 shrink-0 place-items-center rounded-lg',
              isWarning
                ? `bg-amber-500/15 ${WARNING_INK}`
                : 'bg-muted text-muted-foreground',
            )}
          >
            <ListChecks className='size-4' />
          </span>
          <span className='min-w-0 flex-1'>
            <span
              className={join(
                'block text-sm',
                isWarning
                  ? `font-medium ${WARNING_INK}`
                  : 'text-muted-foreground',
              )}
            >
              {dayRows.length} to do before {dayWord} events
            </span>
            {detail && (
              <span
                className={join(
                  'block truncate text-xs',
                  isWarning ? WARNING_INK : 'text-muted-foreground',
                )}
              >
                {detail}
              </span>
            )}
          </span>
          <ChevronRight
            className={join(
              'size-4 shrink-0',
              isWarning ? WARNING_INK : 'text-muted-foreground',
            )}
            aria-hidden='true'
          />
        </Button>
      )}
      <DetailSheet
        isOpen={isOpen && dayRows.length > 0}
        onClose={() => setIsOpen(false)}
        title={`Before ${dayWord} events`}
      >
        <div className='space-y-3'>
          {detail && (
            <p
              className={join(
                'text-sm',
                isWarning ? WARNING_INK : 'text-muted-foreground',
              )}
            >
              {detail}
            </p>
          )}
          {events.map(({ event, rows: eventRows }) => (
            <div key={event.id}>
              <SectionDivider label={`${event.title} · ${eventRows.length}`} />
              <ul>
                {eventRows.map((row) => (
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
            </div>
          ))}
        </div>
      </DetailSheet>
    </>
  );
}

export default DayTodoNotice;
