import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { store } from '@/store';
import { generateUuid } from '@/utils/idUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import {
  PLAN_ROOM_WORDS as WORDS,
  ROOM_BACK_PREFIX,
  ROOM_CHANGE_PREFIX,
  ROOM_UNDO_PREFIX,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { isSameValue } from '@apps/runway/engine/resolve';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { writePlanRoomChange } from '@apps/runway/store/actions/itemActions';
import {
  isRoomFound,
  type RoomOption,
} from '@apps/runway/store/selectors/planRoomSelectors';
import {
  getRoomWrites,
  getStartWrite,
  readRoomStretches,
  type RoomWrite,
} from '@apps/runway/utils/roomWrites';

/** Puts a room write back, unless one of its items changed since. */
function useUndoRoomWrites() {
  const uid = useAuth().user?.uid ?? null;
  const { addToast } = useToast();

  return async (
    writes: RoomWrite[],
    { prefix, summary }: { prefix: string; summary: string },
  ) => {
    if (uid === null) return;
    const today = todayAsUtcDate();
    const { versions } = store.getState().runway;
    const isUntouched = writes.every(({ itemId, kind, stretches }) =>
      isSameValue(
        readRoomStretches(versions, kind, itemId, today),
        stretches.filter(
          ({ effectiveUntil }) =>
            effectiveUntil === null || effectiveUntil > today,
        ),
      ),
    );
    if (!isUntouched) {
      addToast({ title: WORDS.undoRefused, type: 'error' });
      return;
    }
    const encryption = await getRunwayEncryption(uid);
    writePlanRoomChange(uid, encryption, {
      changeId: `${prefix}${generateUuid()}`,
      writes: writes.map(({ itemId, kind, back }) => ({
        itemId,
        kind,
        stretches: back.flatMap((stretch) =>
          stretch.effectiveUntil === null || stretch.effectiveUntil > today
            ? [
                {
                  ...stretch,
                  effectiveFrom: Math.max(stretch.effectiveFrom, today),
                },
              ]
            : [],
        ),
      })),
      summary,
      effectiveFrom: today,
    }).catch((error: unknown) => {
      console.error('Undoing the room write failed', error);
      addToast({ title: WORDS.failed, type: 'error' });
    });
    addToast({ title: WORDS.undone, type: 'success' });
  };
}

/** Saves every pick in one write with one Undo; the toast does not wait for the server, so it works offline. */
export function useSaveRoom() {
  const uid = useAuth().user?.uid ?? null;
  const { addToast } = useToast();

  const fail = (error: unknown) => {
    console.error('Saving the room picks failed', error);
    addToast({ title: WORDS.failed, type: 'error' });
  };
  const undo = useUndoRoomWrites();

  /** True once the write is on its way; `leftCents` is what stays to be found afterwards. */
  return async (picks: RoomOption[], leftCents: number) => {
    if (uid === null) return false;
    try {
      const today = todayAsUtcDate();
      const writes = getRoomWrites(
        store.getState().runway.versions,
        picks,
        today,
      );
      const names = picks.map(({ name }) => name).join(', ');
      const encryption = await getRunwayEncryption(uid);
      writePlanRoomChange(uid, encryption, {
        changeId: `${ROOM_CHANGE_PREFIX}${generateUuid()}`,
        writes,
        summary: WORDS.summary(names),
        effectiveFrom: today,
      }).catch(fail);
      addToast({
        title: isRoomFound(leftCents)
          ? WORDS.saved
          : WORDS.savedShort(formatCentsShort(leftCents)),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: WORDS.undo,
          onClick: () =>
            void undo(writes, {
              prefix: ROOM_UNDO_PREFIX,
              summary: WORDS.undoSummary(names),
            }).catch(fail),
        },
      });
      return true;
    } catch (error) {
      fail(error);
      return false;
    }
  };
}

export function useStartAgain() {
  const uid = useAuth().user?.uid ?? null;
  const { addToast } = useToast();
  const undo = useUndoRoomWrites();

  return async (itemId: string) => {
    if (uid === null) return;
    const fail = (error: unknown) => {
      console.error('Starting again failed', error);
      addToast({ title: WORDS.failed, type: 'error' });
    };
    try {
      const encryption = await getRunwayEncryption(uid);
      const today = todayAsUtcDate();
      const { items, versions } = store.getState().runway;
      const write = getStartWrite(items, versions, itemId, today);
      if (write === null) return;
      writePlanRoomChange(uid, encryption, {
        changeId: `${ROOM_BACK_PREFIX}${generateUuid()}`,
        writes: [write],
        summary: WORDS.startSummary(write.name),
        effectiveFrom: today,
      }).catch(fail);
      addToast({
        title: WORDS.startedAgain(write.name),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: WORDS.undo,
          onClick: () =>
            void undo([write], {
              // Taken back, a pick from the room page is that page's pause again.
              prefix: write.isFromRoom ? ROOM_CHANGE_PREFIX : ROOM_BACK_PREFIX,
              summary: WORDS.undoSummary(write.name),
            }).catch(fail),
        },
      });
    } catch (error) {
      fail(error);
    }
  };
}
