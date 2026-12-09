import { useMemo } from 'react';

import { useHiddenDeferredKeys } from '@/lib/undo/deferredUndo';
import { useAppSelector } from '@/store';
import { selectTravelInfos } from '@apps/waypoint/store/selectors';

export const travelDeleteKey = (id: string) => `travel-delete:${id}`;

/** The trip's journeys, less any whose removal is still waiting out its Undo. */
export function useShownTravelInfos() {
  const infos = useAppSelector(selectTravelInfos);
  const hiddenKeys = useHiddenDeferredKeys();
  return useMemo(
    () => infos.filter((info) => !hiddenKeys.has(travelDeleteKey(info.id))),
    [infos, hiddenKeys],
  );
}
