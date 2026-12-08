import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { toggleChecklistItem } from '@apps/waypoint/store/actions/checklistActions';
import type { ChecklistItem } from '@apps/waypoint/types';

/** Ticking and unticking a shared to-do linked to an event, with the toast and Undo every place that lists them gives. */
export function useTickTodo(tripId: string, uid: string) {
  const dispatch = useAppDispatch();
  const { addToast, removeToast } = useToast();

  const setDone = (itemId: string, isCompleted: boolean) =>
    dispatch(toggleChecklistItem({ tripId, itemId, uid, isCompleted, isPrivate: false })).unwrap();

  const untick = (item: ChecklistItem) =>
    setDone(item.id, false).catch((error) => {
      console.error(error);
      addToast({ title: 'Unable to update this to-do', description: getErrorMessage(error, 'Please try again.'), type: 'error' });
    });

  /** `isLast`: this was the viewer's last open to-do for the event. */
  const tick = (item: ChecklistItem, eventTitle: string, isLast: boolean) => {
    const toastId = addToast({
      title: isLast ? `All done for ${eventTitle}` : 'Done',
      description: isLast ? undefined : item.title,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: { label: 'Undo', onClick: () => void untick(item) },
    });
    void setDone(item.id, true).catch((error) => {
      console.error(error);
      removeToast(toastId);
      addToast({ title: 'Unable to update this to-do', description: getErrorMessage(error, 'Please try again.'), type: 'error' });
    });
  };

  return { tick, untick };
}
