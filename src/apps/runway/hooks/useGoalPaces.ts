import { useMemo } from 'react';

import { useAppSelector } from '@/store';
import { getTimelineTrack } from '@apps/runway/engine/pace';
import { usePriorityDial } from '@apps/runway/hooks/usePriorityDial';
import {
  selectComingDays,
  selectDayPairings,
  selectGoals,
  selectHeldByItem,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { readGoalPace } from '@apps/runway/utils/walkedPace';

/** Every goal with the pace the plan's coming income days give it, at the priority dial the person has set. */
export function useGoalPaces(today: number) {
  const goals = useAppSelector((state) => selectGoals(state, today));
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const dayPairings = useAppSelector(selectDayPairings);
  const stance = useAppSelector(selectStance);
  const heldByItem = useAppSelector(selectHeldByItem);
  const items = useAppSelector((state) => state.runway.items);
  const versions = useAppSelector((state) => state.runway.versions);
  const { dial } = usePriorityDial();
  const steps = useDeferredLookahead(today, true)?.steps ?? null;

  return useMemo(() => {
    return goals.map(({ item, version }) => {
      const { pace, paceDial, isSavingAhead } = readGoalPace({
        item,
        payload: version.payload,
        items,
        versions,
        today,
        comingDays,
        dayPairings,
        stance,
        heldCents: heldByItem[item.id] ?? 0,
        dial,
        steps,
      });
      return {
        item,
        payload: version.payload,
        paceDial,
        pace,
        isSavingAhead,
        track: getTimelineTrack(pace),
      };
    });
  }, [
    goals,
    comingDays,
    dayPairings,
    stance,
    heldByItem,
    items,
    versions,
    today,
    dial,
    steps,
  ]);
}
