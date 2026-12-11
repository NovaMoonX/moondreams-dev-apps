import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch } from '@/store';
import {
  shiftEvents,
  type ShiftEventsResult,
} from '@apps/waypoint/store/actions/eventActions';
import { applyUndo } from '@apps/waypoint/store/actions/undoActions';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { toEventsUndoPlan } from '@apps/waypoint/utils/undo';

export const SHIFTED_FIELDS = [
  'startTime',
  'endTime',
  'arriveByTime',
  'startAt',
  'endAt',
] as const;

interface ShiftWithUndoInput {
  trip: TripSpace;
  uid: string;
  events: TimelineEvent[];
  minutes: number;
  isSelection?: boolean;
  /** The toast's words, from what was written. */
  getTitle: (result: ShiftEventsResult) => string;
}

/** Shifts events by the same minutes in one batch and shows a toast with an Undo for the whole batch; rejects when the write fails. */
export function useShiftWithUndo() {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();

  return async ({
    trip,
    uid,
    events,
    minutes,
    isSelection = false,
    getTitle,
  }: ShiftWithUndoInput) => {
    const result = await dispatch(
      shiftEvents({ uid, trip, events, minutes, isSelection }),
    ).unwrap();
    addToast({
      title: getTitle(result),
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: 'Undo',
        onClick: () => {
          void applyUndo({
            trip,
            uid,
            plan: toEventsUndoPlan(
              result.batchId,
              result.previous,
              result.next,
              SHIFTED_FIELDS,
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
    return result;
  };
}
