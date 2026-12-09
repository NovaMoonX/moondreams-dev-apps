import { getDayCount } from '@/utils/dateRangeUtils';
import { MEAL_DEFAULT_TIMES } from '@apps/waypoint/constants';
import { isIdeaOnItinerary } from '@apps/waypoint/store/selectors';
import type { IdeaType, MealType, TimeBlock, TimelineEvent, TripIdea, TripSpace } from '@apps/waypoint/types';
import { getMissingMeals, getWatchedMeals } from '@apps/waypoint/utils/missingMeals';
import { getEventSortTime, getEventTime } from '@apps/waypoint/utils/tripTime';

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

const OFFERS_PER_DAY = 2;
const MEAL_BLOCKS: Record<Exclude<MealType, 'SNACK'>, TimeBlock> = {
  BREAKFAST: 'MORNING',
  LUNCH: 'AFTERNOON',
  DINNER: 'EVENING',
};

/** How an offered idea would land: as a meal at its default time, in the part of day it named, or on the day with no time. */
export interface IdeaOffer {
  idea: TripIdea;
  dayIndex: number;
  mealType: Exclude<MealType, 'SNACK'> | null;
  startTime: string | null;
  partOfDay: TimeBlock | null;
}

export interface PlannedOffers {
  days: { dayIndex: number; offers: IdeaOffer[] }[];
  /** Ideas that found no day, most wanted first. */
  rest: TripIdea[];
}

interface DayPlan {
  dayIndex: number;
  isTravelDay: boolean;
  /** Watched meals with nothing planned, and the earliest and latest times a meal may go around the day's travel. */
  openMeals: Exclude<MealType, 'SNACK'>[];
  mealFrom: string | null;
  mealUntil: string | null;
}

/** Food and activity ideas not on the plan, most votes first, then newest: the order every offer of ideas follows. */
export const rankIdeasToOffer = (ideas: readonly TripIdea[], liveIds: ReadonlySet<string> | null) =>
  ideas
    .filter((idea) => idea.ideaType !== 'STAY' && !isIdeaOnItinerary(idea, liveIds))
    .sort((a, b) => b.voterUids.length - a.voterUids.length || b.createdAt - a.createdAt);

function readDays(trip: TripSpace, events: readonly TimelineEvent[]): DayPlan[] {
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const watched = getWatchedMeals(trip).filter(
    (meal): meal is Exclude<MealType, 'SNACK'> => meal !== 'SNACK',
  );
  const live = events.filter((event) => !event.isArchived);
  return Array.from({ length: dayCount }, (_, dayIndex) => {
    const travelTimes = live
      .filter((event) => event.eventType === 'TRAVEL' && getEventTime(trip, event).dayIndex === dayIndex)
      .map((event) => getEventSortTime(trip, event))
      .filter((time): time is string => time !== null)
      .sort();
    const isFirst = dayIndex === 0;
    const isLast = dayIndex === dayCount - 1;
    return {
      dayIndex,
      isTravelDay: travelTimes.length > 0,
      openMeals: getMissingMeals([...live], dayIndex, watched).filter(
        (meal): meal is Exclude<MealType, 'SNACK'> => meal !== 'SNACK',
      ),
      mealFrom: isFirst && travelTimes.length > 0 ? travelTimes[travelTimes.length - 1] : null,
      mealUntil: isLast && travelTimes.length > 0 ? travelTimes[0] : null,
    };
  });
}

/**
 * Places the group's favourite ideas on the trip's days, at most two a day: an idea that named a day goes there,
 * food to the soonest day with a watched meal still open (after arrivals, before departures, clear of a part of day
 * another offer holds) as that meal,
 * an activity to the soonest day that isn't a travel day while one has room. What finds no day is the rest.
 */
export function planIdeaOffers(
  trip: TripSpace,
  ideas: readonly TripIdea[],
  events: readonly TimelineEvent[],
  liveIds: ReadonlySet<string> | null,
): PlannedOffers {
  const days = readDays(trip, events);
  const placed = new Map<number, IdeaOffer[]>(days.map((day) => [day.dayIndex, []]));
  const hasRoom = (dayIndex: number) => (placed.get(dayIndex)?.length ?? OFFERS_PER_DAY) < OFFERS_PER_DAY;
  const mealFor = (day: DayPlan, idea: TripIdea) => {
    const blocks = idea.ideaDetails?.suggestedTimeBlocks ?? [];
    const offered = placed.get(day.dayIndex) ?? [];
    const takenMeals = offered.map((offer) => offer.mealType);
    const takenBlocks = offered.map((offer) => offer.partOfDay);
    return (
      day.openMeals.find((meal) => {
        const time = MEAL_DEFAULT_TIMES[meal];
        return (
          !takenMeals.includes(meal) &&
          !takenBlocks.includes(MEAL_BLOCKS[meal]) &&
          (blocks.length === 0 || blocks.includes(MEAL_BLOCKS[meal])) &&
          (day.mealFrom === null || time > day.mealFrom) &&
          (day.mealUntil === null || time < day.mealUntil)
        );
      }) ?? null
    );
  };
  const toOffer = (idea: TripIdea, day: DayPlan, mealType: Exclude<MealType, 'SNACK'> | null): IdeaOffer => {
    const blocks = idea.ideaDetails?.suggestedTimeBlocks ?? [];
    return {
      idea,
      dayIndex: day.dayIndex,
      mealType,
      startTime: mealType === null ? null : MEAL_DEFAULT_TIMES[mealType],
      partOfDay: mealType === null && blocks.length === 1 ? blocks[0] : null,
    };
  };
  const pickDay = (idea: TripIdea): IdeaOffer | null => {
    const named = (idea.ideaDetails?.suggestedDays ?? []).filter((dayIndex) => placed.has(dayIndex));
    if (named.length > 0) {
      const day = days.find((candidate) => named.includes(candidate.dayIndex) && hasRoom(candidate.dayIndex));
      if (!day) return null;
      return toOffer(idea, day, idea.ideaType === 'RESTAURANT' ? mealFor(day, idea) : null);
    }
    if (idea.ideaType === 'RESTAURANT') {
      const day = days.find((candidate) => hasRoom(candidate.dayIndex) && mealFor(candidate, idea) !== null);
      return day ? toOffer(idea, day, mealFor(day, idea)) : null;
    }
    const day =
      days.find((candidate) => !candidate.isTravelDay && hasRoom(candidate.dayIndex)) ??
      days.find((candidate) => hasRoom(candidate.dayIndex));
    return day ? toOffer(idea, day, null) : null;
  };
  const rest = rankIdeasToOffer(ideas, liveIds).filter((idea) => {
    const offer = pickDay(idea);
    if (offer === null) return true;
    placed.set(offer.dayIndex, [...(placed.get(offer.dayIndex) ?? []), offer]);
    return false;
  });
  return {
    days: days.map((day) => ({ dayIndex: day.dayIndex, offers: placed.get(day.dayIndex) ?? [] })),
    rest,
  };
}

/** The food idea a "Pencil it in" pairs with this one: the next one by votes that isn't already on the plan. */
export const getPencilPartner = (
  idea: TripIdea,
  ideas: readonly TripIdea[],
  liveIds: ReadonlySet<string> | null,
) =>
  rankIdeasToOffer(ideas, liveIds).find(
    (candidate) => candidate.ideaType === 'RESTAURANT' && candidate.id !== idea.id,
  ) ?? null;
