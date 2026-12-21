import { isIdeaOnItinerary } from '@apps/waypoint/store/selectors';
import type { IdeaType, TimeBlock, TripIdea } from '@apps/waypoint/types';

interface IdeaSlot {
  dayIndex: number | null;
  partOfDay: TimeBlock | null;
  /** Null offers either kind. */
  ideaType: IdeaType | null;
}

const MAX_OFFERED = 3;

/** The ideas worth offering for a spot on a day: not on the plan yet, of its kind, with no day or time hint against it; those naming the day first, then most votes. */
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
      idea.ideaType !== 'STAY' &&
      (slot.ideaType === null || idea.ideaType === slot.ideaType) &&
      !isIdeaOnItinerary(idea, liveIds) &&
      (days.length === 0 || slot.dayIndex === null || days.includes(slot.dayIndex)) &&
      (blocks.length === 0 || slot.partOfDay === null || blocks.includes(slot.partOfDay))
    );
  };
  const namesDay = (idea: TripIdea) =>
    slot.dayIndex !== null && (idea.ideaDetails?.suggestedDays ?? []).includes(slot.dayIndex) ? 1 : 0;
  return ideas
    .filter(fits)
    .sort(
      (a, b) =>
        namesDay(b) - namesDay(a) || b.voterUids.length - a.voterUids.length || b.createdAt - a.createdAt,
    )
    .slice(0, limit);
}
