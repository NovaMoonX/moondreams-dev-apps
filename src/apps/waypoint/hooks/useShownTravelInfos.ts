import { useMemo } from 'react';

import { useHiddenDeferredKeys } from '@/lib/undo/deferredUndo';
import { useAppSelector } from '@/store';
import { selectTravelInfos } from '@apps/waypoint/store/selectors';

const DELETE_PREFIX = 'travel-delete:';
export const travelDeleteKey = (...ids: string[]) =>
  `${DELETE_PREFIX}${ids.join('+')}`;
export const travelLeaveKey = (id: string, uid: string) =>
  `travel-leave:${id}:${uid}`;

/** The trip's journeys, less any removal or stepping off still waiting out its Undo. */
export function useShownTravelInfos() {
  const infos = useAppSelector(selectTravelInfos);
  const hiddenKeys = useHiddenDeferredKeys();
  return useMemo(() => {
    const deletedIds = new Set(
      [...hiddenKeys]
        .filter((key) => key.startsWith(DELETE_PREFIX))
        .flatMap((key) => key.slice(DELETE_PREFIX.length).split('+')),
    );
    return infos
      .filter((info) => !deletedIds.has(info.id))
      .map((info) => {
        const travellerIds = info.travellerIds.filter(
          (uid) => !hiddenKeys.has(travelLeaveKey(info.id, uid)),
        );
        return travellerIds.length === info.travellerIds.length
          ? info
          : { ...info, travellerIds };
      });
  }, [infos, hiddenKeys]);
}
