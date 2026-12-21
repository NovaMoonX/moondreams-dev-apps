import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { useStore } from 'react-redux';

import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch, type RootState } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { swapInOption } from '@apps/waypoint/store/actions/eventOptionActions';
import { selectEventOptionViews } from '@apps/waypoint/store/selectors';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import type { OptionView } from '@apps/waypoint/utils/suggestionToOption';

/** Swaps an option in and offers an Undo that hands the swapped-out event back as it was. */
export function useSwapInWithUndo(trip: TripSpace, event: TimelineEvent, currentUserId: string) {
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const { addToast } = useToast();

  const undoSwap = (view: OptionView, swappedOutId: string) => {
    const state = store.getState();
    const option = selectEventOptionViews(event.id)(state).find((candidate) => candidate.id === swappedOutId);
    const latest = state.waypoint.events.items.find((candidate) => candidate.id === event.id) ?? event;
    if (!option || state.waypoint.events.tripId !== trip.id) return;
    dispatch(
      swapInOption({
        uid: currentUserId,
        trip,
        event: latest,
        option,
        restored: { createdBy: view.createdBy, note: view.note, ideaId: view.ideaId },
      }),
    )
      .unwrap()
      .catch((undoError) => {
        console.error(undoError);
        addToast({
          title: 'Couldn’t undo that',
          description: getErrorMessage(undoError, 'Please try again.'),
          type: 'error',
        });
      });
  };

  return async (view: OptionView, onSwapped?: () => void) => {
    const { swappedOutId } = await dispatch(swapInOption({ uid: currentUserId, trip, event, option: view })).unwrap();
    onSwapped?.();
    addToast({
      title: `Swapped in ${view.title}`,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: swappedOutId === null ? undefined : { label: 'Undo', onClick: () => undoSwap(view, swappedOutId) },
    });
  };
}
