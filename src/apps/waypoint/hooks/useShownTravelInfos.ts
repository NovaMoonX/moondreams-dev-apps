import { useMemo } from 'react';

import { useHiddenDeferredKeys } from '@/lib/undo/deferredUndo';
import { useAppSelector } from '@/store';
import { selectTravelInfos } from '@apps/waypoint/store/selectors';

export const travelDeleteKey = (id: string) => `travel-delete:${id}`;
export const travelLeaveKey = (id: string, uid: string) =>
  `travel-leave:${id}:${uid}`;

/** The trip's journeys, less any removal or stepping off still waiting out its Undo. */
export function useShownTravelInfos() {
  const infos = useAppSelector(selectTravelInfos);
  const hiddenKeys = useHiddenDeferredKeys();
  return useMemo(
    () =>
      infos
        .filter((info) => !hiddenKeys.has(travelDeleteKey(info.id)))
        .map((info) => {
          const travellerIds = info.travellerIds.filter(
            (uid) => !hiddenKeys.has(travelLeaveKey(info.id, uid)),
          );
          return travellerIds.length === info.travellerIds.length
            ? info
            : { ...info, travellerIds };
        }),
    [infos, hiddenKeys],
  );
}
