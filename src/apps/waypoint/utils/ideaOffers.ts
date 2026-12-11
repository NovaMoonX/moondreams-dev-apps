import { isIdeaOnItinerary } from '@apps/waypoint/store/selectors';
import type { IdeaType, TimeBlock, TripIdea } from '@apps/waypoint/types';

interface IdeaSlot {
  dayIndex: number | null;
  partOfDay: TimeBlock | null;
  ideaType: IdeaType;
}

const MAX_OFFERED = 3;

/** The ideas worth offering for a spot on a day: not on the plan yet, of its kind, with no day or time hint against it, most votes first. */
export function offerIdeasForDay(
  ideas: TripIdea[],
  liveIds: ReadonlySet<string> | null,
  slot: IdeaSlot,
  limit = MAX_OFFERED,
): TripIdea[] {
  const fits = (idea: TripIdea) => {
    const days = idea.ideaDetails?.suggestedDays ?? [];
    const blocks = idea.ideaDetails?.suggestedTimeBlocks ?? [];
    return (
      idea.ideaType === slot.ideaType &&
      !isIdeaOnItinerary(idea, liveIds) &&
      (days.length === 0 || slot.dayIndex === null || days.includes(slot.dayIndex)) &&
      (blocks.length === 0 || slot.partOfDay === null || blocks.includes(slot.partOfDay))
    );
  };
  return ideas
    .filter(fits)
    .sort((a, b) => b.voterUids.length - a.voterUids.length || b.createdAt - a.createdAt)
    .slice(0, limit);
}
