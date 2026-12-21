import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useAppSelector } from '@/store';
import IdeaToEventModal from '@apps/waypoint/components/IdeaToEventModal';
import QuickAdd from '@apps/waypoint/components/QuickAdd';
import { selectSortedTimelineEvents } from '@apps/waypoint/store/selectors';
import { canCreateItem } from '@apps/waypoint/utils/roleGuards';
import type { TripIdea, TripSpace } from '@apps/waypoint/types';

interface IdeaToPlanProps {
  trip: TripSpace;
  idea: TripIdea;
  currentUserId: string;
  /** The day it is being added to, over the idea's own suggestion. */
  dayIndex?: number;
  onClose: () => void;
}

/** One idea onto the plan: quick add's line filled from the idea, or the event form outside easier planning. */
function IdeaToPlan({ trip, idea, currentUserId, dayIndex, onClose }: IdeaToPlanProps) {
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const events = useAppSelector(selectSortedTimelineEvents);
  if (!isEasierPlanning) {
    return (
      <IdeaToEventModal trip={trip} idea={idea} currentUserId={currentUserId} dayIndex={dayIndex} onClose={onClose} />
    );
  }
  return (
    <QuickAdd
      trip={trip}
      events={events}
      currentUserId={currentUserId}
      defaultDayIndex={dayIndex ?? 0}
      todayIndex={null}
      canAddForEveryone={canCreateItem(trip, currentUserId)}
      preset={{ idea, dayIndex: dayIndex ?? null, onClose }}
    />
  );
}

export default IdeaToPlan;
