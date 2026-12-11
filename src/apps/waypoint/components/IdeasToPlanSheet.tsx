import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch } from '@/store';
import { getDayCount } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { IDEA_GROUP_LABELS, TIME_BLOCK_LABELS } from '@apps/waypoint/constants';
import { deleteEvent } from '@apps/waypoint/store/actions/eventActions';
import { addIdeasToPlan } from '@apps/waypoint/store/actions/ideaActions';
import type { TimelineEvent, TripIdea, TripSpace } from '@apps/waypoint/types';
import { getIdeaTiming } from '@apps/waypoint/utils/ideaLabels';

const DAY_MS = 86_400_000;

const WEEKDAY_FORMAT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  timeZone: 'UTC',
});

interface IdeasToPlanSheetProps {
  trip: TripSpace;
  currentUserId: string;
  /** The ideas picked, or `null` while the sheet is closed. */
  ideas: TripIdea[] | null;
  onClose: () => void;
  onAdded: () => void;
}

function IdeasToPlanSheet({
  trip,
  currentUserId,
  ideas,
  onClose,
  onAdded,
}: IdeasToPlanSheetProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const [chosenDays, setChosenDays] = useState<Record<string, number>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  if (ideas === null || ideas.length === 0) return null;

  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const dayOptions = Array.from({ length: dayCount }, (_, index) => ({
    value: String(index),
    label: `${WEEKDAY_FORMAT.format(new Date(trip.startDate + index * DAY_MS))} ${new Date(trip.startDate + index * DAY_MS).getUTCDate()}`,
  }));
  const getDay = (idea: TripIdea): number | null =>
    chosenDays[idea.id] ?? getIdeaTiming(trip, idea).days[0] ?? null;
  const getWhen = (idea: TripIdea) => {
    const block = idea.ideaDetails?.suggestedTimeBlocks[0];
    return block === undefined ? 'Not timed yet' : TIME_BLOCK_LABELS[block];
  };
  const title = `Add ${ideas.length} to the plan`;

  const undo = async (events: TimelineEvent[]) => {
    const results = await Promise.allSettled(
      events.map((event) =>
        dispatch(
          deleteEvent({ uid: currentUserId, trip, eventId: event.id, event }),
        ).unwrap(),
      ),
    );
    const failed = results.filter((result) => result.status === 'rejected');
    if (failed.length > 0) {
      addToast({
        title:
          failed.length === events.length
            ? "Couldn't undo that"
            : `Undid ${events.length - failed.length} of ${events.length}`,
        description: getErrorMessage(
          (failed[0] as PromiseRejectedResult).reason,
          'Someone may have changed it already.',
        ),
        type: 'error',
      });
    }
  };

  const handleAdd = async () => {
    const dayless = ideas.filter((idea) => getDay(idea) === null);
    if (dayless.length > 0) {
      setFailure(
        `Pick a day for ${dayless.map((idea) => idea.title).join(', ')}.`,
      );
      return;
    }
    setIsSaving(true);
    setFailure(null);
    try {
      const { events, skipped } = await dispatch(
        addIdeasToPlan({
          uid: currentUserId,
          trip,
          picks: ideas.map((idea) => ({ idea, dayIndex: getDay(idea) ?? 0 })),
        }),
      ).unwrap();
      const skippedNote =
        skipped.length === 0
          ? ''
          : `${skipped.join(', ')} ${skipped.length === 1 ? 'was' : 'were'} already on the plan`;
      onAdded();
      onClose();
      addToast({
        title:
          events.length === 0
            ? skippedNote
            : [`Added ${events.length} to the plan`, skippedNote]
                .filter(Boolean)
                .join(' · '),
        type: events.length === 0 ? 'info' : 'success',
        ...(events.length === 0
          ? {}
          : {
              duration: UNDO_WINDOW_MS,
              action: { label: 'Undo', onClick: () => void undo(events) },
            }),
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
    <FormSheet isOpen onClose={onClose} title={title}>
      <div className='space-y-5'>
        <div className='space-y-4'>
          {ideas.map((idea) => (
            <div
              key={idea.id}
              className='border-border space-y-2 border-b pb-4 last:border-b-0 last:pb-0'
            >
              <div>
                <p className='font-medium'>{idea.title}</p>
                <p className='text-muted-foreground text-xs'>
                  {IDEA_GROUP_LABELS[idea.ideaType]} · {getWhen(idea)}
                </p>
              </div>
              <p className='text-muted-foreground text-xs font-medium'>
                Which day?
              </p>
              <PillGroup
                label='Day'
                wrapsNarrow
                options={dayOptions}
                value={String(getDay(idea) ?? '')}
                onChange={(value) =>
                  setChosenDays((current) => ({
                    ...current,
                    [idea.id]: Number(value),
                  }))
                }
              />
            </div>
          ))}
        </div>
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
              disabled={isSaving}
              onClick={() => void handleAdd()}
            >
              {title}
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default IdeasToPlanSheet;
