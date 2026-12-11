import { getStayNights } from '@apps/waypoint/utils/stayCandidate';
import type { Stay, TripIdea, TripSpace } from '@apps/waypoint/types';

export interface StayPicks {
  pickedIds: Set<string>;
  notChosenIds: Set<string>;
}

interface NightSpan {
  first: number;
  last: number;
}

/** The trip's stays by id, with the nights each covers (`null` when its days aren't set). */
export const toLiveStayNights = (
  stays: Pick<Stay, 'id' | 'checkInDayIndex' | 'checkOutDayIndex'>[],
): ReadonlyMap<string, NightSpan | null> =>
  new Map(
    stays.map((stay) => [
      stay.id,
      stay.checkInDayIndex === null || stay.checkOutDayIndex === null
        ? null
        : {
            first: stay.checkInDayIndex,
            last: Math.max(stay.checkOutDayIndex - 1, stay.checkInDayIndex),
          },
    ]),
  );

/** A pick whose stay is gone reads as not picked. */
export const isStayIdeaPicked = (
  idea: TripIdea,
  liveStayIds: { has: (id: string) => boolean },
): boolean =>
  idea.stay?.candidate.pickedAt != null &&
  idea.convertedToEntityId !== null &&
  liveStayIds.has(idea.convertedToEntityId);

/** The stay ideas booked, and the unbooked ones whose nights a booked stay already covers (any overlap). A booked stay's own days win over its idea's. */
export function getStayPicks(
  trip: TripSpace,
  stayIdeas: TripIdea[],
  liveStays: ReadonlyMap<string, NightSpan | null>,
): StayPicks {
  const nightsOf = (idea: TripIdea) =>
    idea.stay === null ? null : getStayNights(trip, idea.stay);
  const picked = stayIdeas.filter((idea) => isStayIdeaPicked(idea, liveStays));
  const pickedNights = picked.flatMap(
    (idea) =>
      (idea.convertedToEntityId === null
        ? null
        : liveStays.get(idea.convertedToEntityId)) ??
      nightsOf(idea) ??
      [],
  );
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
          (idea) => !isStayIdeaPicked(idea, liveStays) && overlapsPick(idea),
        )
        .map((idea) => idea.id),
    ),
  };
}
