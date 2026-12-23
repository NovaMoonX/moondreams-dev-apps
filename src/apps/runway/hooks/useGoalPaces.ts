import { useMemo } from 'react';

import { useAppSelector } from '@/store';
import { extendComingDays } from '@apps/runway/engine/comingDays';
import { getGoalPaceStretches } from '@apps/runway/engine/goalTimeline';
import { getTimelinePace, getTimelineTrack } from '@apps/runway/engine/pace';
import { effectiveStance, pick } from '@apps/runway/engine/stance';
import {
  getGoalPaceDial,
  getGoalPaceFunding,
  usePriorityDial,
} from '@apps/runway/hooks/usePriorityDial';
import {
  getPriorDays,
  selectComingDays,
  selectDayPairings,
  selectGoals,
  selectHeldByItem,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';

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

  return useMemo(() => {
    const paceStretchesByGoal = goals.map(({ item }) =>
      getGoalPaceStretches(versions, item, today, (goal) =>
        getGoalPaceFunding(goal, dial),
      ),
    );
    const priorDays = getPriorDays(
      items,
      versions,
      today,
      comingDays,
      paceStretchesByGoal.flatMap((stretches) =>
        stretches.map(({ goal }) => goal.funding),
      ),
      dayPairings,
    );
    const toPaceDay = (day: (typeof comingDays)[number]) => ({
      ...day,
      moneyCents: pick(
        effectiveStance(stance, day.stanceOverride),
        day.amount,
        'income',
      ),
    });
    return goals.map(({ item, version }, index) => {
      const paceStretches = paceStretchesByGoal[index];
      const pace = getTimelinePace(
        paceStretches,
        heldByItem[item.id] ?? 0,
        extendComingDays(
          comingDays,
          items,
          versions,
          today,
          [
            version.payload.targetDate,
            ...paceStretches.map(({ goal }) => goal.targetDate),
          ],
          dayPairings,
        ).map(toPaceDay),
        priorDays,
        version.payload,
      );
      return {
        item,
        payload: version.payload,
        paceDial: getGoalPaceDial(version.payload, dial),
        pace,
        isSavingAhead: paceStretches.some((stretch) => stretch.isSaving),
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
  ]);
}
