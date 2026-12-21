import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { getDayCount } from '@/utils/dateRangeUtils';
import { moveEventsToDay } from '@apps/waypoint/store/actions/eventActions';
import { applyUndo } from '@apps/waypoint/store/actions/undoActions';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { formatEventTitle } from '@apps/waypoint/utils/eventTitle';
import { getEventDayIndex } from '@apps/waypoint/utils/shift';
import {
  checkTimeFit,
  getDayFitStops,
  toFitStop,
} from '@apps/waypoint/utils/timeFit';
import { getEventTime } from '@apps/waypoint/utils/tripTime';
import { toEventsUndoPlan } from '@apps/waypoint/utils/undo';

const DAY_MS = 86_400_000;
const MOVED_FIELDS = ['dayIndex', 'endDayIndex', 'startAt', 'endAt'] as const;

const WEEKDAY_FORMAT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  timeZone: 'UTC',
});

interface MoveToDaySheetProps {
  trip: TripSpace;
  currentUserId: string;
  /** The events to move, or `null` while the sheet is closed. */
  events: TimelineEvent[] | null;
  /** Every event on the trip, for the overlap note after a single move. */
  allEvents: TimelineEvent[];
  onClose: () => void;
}

/** Moves one or several events to another trip day, each keeping its clock time. */
function MoveToDaySheet({
  trip,
  currentUserId,
  events,
  allEvents,
  onClose,
}: MoveToDaySheetProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const [dayIndex, setDayIndex] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  if (events === null || events.length === 0) {
    return null;
  }

  const weekdayOf = (index: number) =>
    WEEKDAY_FORMAT.format(new Date(trip.startDate + index * DAY_MS));
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const currentDays = Array.from(
    new Set(events.map((event) => getEventDayIndex(trip, event))),
  );
  const sharedDay = currentDays.length === 1 ? currentDays[0] : null;
  const options = Array.from({ length: dayCount }, (_, index) => ({
    value: String(index),
    label: `${weekdayOf(index)} · Day ${index + 1}`,
    ...(index === sharedDay ? { detail: 'here' } : {}),
  }));
  const [first] = events;

  const getOverlapNote = (moved: TimelineEvent) => {
    const stop = toFitStop(trip, moved, Object.keys(trip.members));
    if (stop === null) return '';
    const others = getDayFitStops(
      trip,
      allEvents,
      stop.startMs,
      getEventTime(trip, moved).timezone,
      [moved.id],
    );
    const overlap = checkTimeFit({ stop, others, now: null }).find(
      (line) => line.kind === 'OVERLAP',
    );
    return overlap === undefined
      ? ''
      : ` · ${overlap.text.replace(/ \([^()]*\)$/, '').replace('Overlaps', 'overlaps')}`;
  };

  const handleSave = async () => {
    if (dayIndex === null) return;
    setIsSaving(true);
    setFailure(null);
    try {
      const result = await dispatch(
        moveEventsToDay({ uid: currentUserId, trip, events, dayIndex }),
      ).unwrap();
      onClose();
      addToast({
        title:
          result.next.length === 1
            ? `Moved ${result.next[0].title} to ${weekdayOf(dayIndex)}${getOverlapNote(result.next[0])}`
            : `Moved ${result.next.length} things to ${weekdayOf(dayIndex)}`,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            void applyUndo({
              trip,
              uid: currentUserId,
              plan: toEventsUndoPlan(
                result.batchId,
                result.previous,
                result.next,
                MOVED_FIELDS,
              ),
              batchKind: 'UNDO',
              dispatch,
            }).then((outcome) => {
              if (outcome.kind === 'failed') {
                addToast({
                  title: "Couldn't undo that",
                  description: outcome.message,
                  type: 'error',
                });
              }
            });
          },
        },
      });
    } catch (error) {
      setFailure(
        getErrorMessage(error, "That didn't save. Try again in a moment."),
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <FormSheet isOpen onClose={onClose} title='Move to another day'>
      <div className='space-y-5'>
        <p className='text-muted-foreground text-sm text-pretty'>
          {events.length === 1
            ? formatEventTitle(first)
            : `${formatEventTitle(first)} and ${events.length - 1} more`}
        </p>
        <PillGroup
          label='Day'
          wrapsNarrow
          options={options}
          value={dayIndex === null ? null : String(dayIndex)}
          onChange={(value) => {
            const picked = Number(value);
            if (picked !== sharedDay) setDayIndex(picked);
          }}
        />
        <p className='text-muted-foreground -mt-3 text-xs'>
          The time stays the same
        </p>
        {failure !== null && (
          <div className='space-y-1'>
            <p className='text-destructive text-sm'>{failure}</p>
            <DebugDetails message={failure} />
          </div>
        )}
        <ModalFooterActions
          rightActions={
            <Button
              type='button'
              loading={isSaving}
              disabled={isSaving || dayIndex === null}
              onClick={() => void handleSave()}
            >
              {dayIndex === null
                ? 'Choose a day'
                : `Move to ${weekdayOf(dayIndex)}`}
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default MoveToDaySheet;
