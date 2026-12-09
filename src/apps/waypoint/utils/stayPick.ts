import { getStayNights } from '@apps/waypoint/utils/stayCandidate';
import type { TripIdea, TripSpace } from '@apps/waypoint/types';

export interface StayPicks {
  pickedIds: Set<string>;
  notChosenIds: Set<string>;
}

/** A pick whose stay is gone reads as not picked. */
export const isStayIdeaPicked = (
  idea: TripIdea,
  liveStayIds: ReadonlySet<string>,
): boolean =>
  idea.stay?.candidate.pickedAt != null &&
  idea.convertedToEntityId !== null &&
  liveStayIds.has(idea.convertedToEntityId);

/** The stay ideas booked, and the unbooked ones whose nights a booked one already covers (any overlap). */
export function getStayPicks(
  trip: TripSpace,
  stayIdeas: TripIdea[],
  liveStayIds: ReadonlySet<string>,
): StayPicks {
  const nightsOf = (idea: TripIdea) =>
    idea.stay === null ? null : getStayNights(trip, idea.stay);
  const picked = stayIdeas.filter((idea) =>
    isStayIdeaPicked(idea, liveStayIds),
  );
  const pickedNights = picked.flatMap((idea) => nightsOf(idea) ?? []);
  const overlapsPick = (idea: TripIdea) => {
    const nights = nightsOf(idea);
    return (
      nights !== null &&
      pickedNights.some(
        (other) => nights.first <= other.last && other.first <= nights.last,
      )
    );
  };
  return {
    pickedIds: new Set(picked.map((idea) => idea.id)),
    notChosenIds: new Set(
      stayIdeas
        .filter(
          (idea) => !isStayIdeaPicked(idea, liveStayIds) && overlapsPick(idea),
        )
        .map((idea) => idea.id),
    ),
  };
}
