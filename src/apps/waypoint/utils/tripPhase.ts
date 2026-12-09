import { getDayCount } from '@/utils/dateRangeUtils';
import { zonedDateTimeToEpoch } from '@/utils/timezoneUtils';
import { isIdeaOnItinerary } from '@apps/waypoint/store/selectors';
import type {
  TimelineEvent,
  TimeToPlanSign,
  TripIdea,
  TripMemberPrefs,
  TripSpace,
} from '@apps/waypoint/types';

export type TripPhase = 'ideating' | 'planning' | 'live' | 'after';

const PLANNING_FROM_COUNT = 3;
const SOON_DAYS = 21;
const MAX_VOTES_NEEDED = 5;
const DAY_MS = 86_400_000;
const VOTER_ROLES = ['ADMIN', 'EDITOR', 'COMMENTER'];

const toDateKey = (epoch: number) => new Date(epoch).toISOString().slice(0, 10);

const dayStartAt = (trip: Pick<TripSpace, 'timezone'>, dateOnly: number) => {
  if (!trip.timezone) return dateOnly;
  try {
    return zonedDateTimeToEpoch(toDateKey(dateOnly), '00:00', trip.timezone);
  } catch {
    return dateOnly;
  }
};

/** Day 1's start in the trip's zone. */
export const getTripStartsAt = (trip: Pick<TripSpace, 'startDate' | 'timezone'>) =>
  dayStartAt(trip, trip.startDate);

/** Events and pencilled-in spots on the plan: travel and archived events left out, an outing counted once. */
export function countPlanned(events: readonly TimelineEvent[]): number {
  return new Set(
    events
      .filter((event) => !event.isArchived && event.eventType !== 'TRAVEL')
      .map((event) => event.outingId ?? event.id),
  ).size;
}

/** Live from Day 1 in the trip's zone and after once its last day ends; planning once an Admin started it or while the plan holds three things; ideating otherwise. */
export function getTripPhase(
  trip: Pick<TripSpace, 'startDate' | 'endDate' | 'timezone' | 'planningStartedAt'>,
  plannedCount: number,
  now: number,
): TripPhase {
  if (now >= dayStartAt(trip, trip.endDate + DAY_MS)) return 'after';
  if (now >= getTripStartsAt(trip)) return 'live';
  if (trip.planningStartedAt !== null || plannedCount >= PLANNING_FROM_COUNT) return 'planning';
  return 'ideating';
}

/** True before the trip starts while the plan holds fewer than three events or pencilled-in spots and no Admin started planning. */
export const isTripIdeating = (trip: TripSpace, events: readonly TimelineEvent[], now: number) =>
  getTripPhase(trip, countPlanned(events), now) === 'ideating';

/** "Back to collecting ideas" can only reach ideating again while the plan holds fewer than three things. */
export const canStopPlanning = (events: readonly TimelineEvent[]) =>
  countPlanned(events) < PLANNING_FROM_COUNT;

/** Joined members whose role can vote; invitations not yet accepted are not members. */
export const countVoters = (trip: Pick<TripSpace, 'members'>) =>
  Object.values(trip.members).filter((member) => VOTER_ROLES.includes(member.role)).length;

/** Votes an idea needs to count as wanted: half the voters, never more than five. */
export const getStrongVoteCount = (voterCount: number) =>
  Math.max(1, Math.min(MAX_VOTES_NEEDED, Math.ceil(voterCount / 2)));

export interface TimeToPlanSigns {
  isSoon: boolean;
  strongIdeaCount: number;
  dayCount: number;
}

/** What says it may be time to plan; `null` while the dates might change, since days can't be planned yet. */
export function getTimeToPlanSigns(
  trip: Pick<TripSpace, 'startDate' | 'endDate' | 'timezone' | 'areDatesTentative'>,
  ideas: readonly TripIdea[],
  liveIds: ReadonlySet<string> | null,
  voterCount: number,
  now: number,
): TimeToPlanSigns | null {
  if (trip.areDatesTentative === true) return null;
  const startsAt = getTripStartsAt(trip);
  const needed = getStrongVoteCount(voterCount);
  return {
    isSoon: now < startsAt && startsAt - now <= SOON_DAYS * DAY_MS,
    strongIdeaCount: ideas.filter(
      (idea) =>
        idea.ideaType !== 'STAY' &&
        !isIdeaOnItinerary(idea, liveIds) &&
        idea.voterUids.length >= needed,
    ).length,
    dayCount: getDayCount(trip.startDate, trip.endDate),
  };
}

/** The signs holding now: the trip is three weeks out, or as many ideas as days have most of the group's votes. */
export function getShowingSigns(signs: TimeToPlanSigns | null): TimeToPlanSign[] {
  if (signs === null) return [];
  const soon: TimeToPlanSign[] = signs.isSoon ? ['soon'] : [];
  const votes: TimeToPlanSign[] = signs.strongIdeaCount >= signs.dayCount ? ['votes'] : [];
  return [...soon, ...votes];
}

/** Shows "Time to plan?" while some sign holds that wasn't showing at this Admin's "Not yet". */
export function shouldShowTimeToPlan(
  showing: readonly TimeToPlanSign[],
  prefs: Pick<TripMemberPrefs, 'timeToPlanDismissedSigns'> | null,
): boolean {
  const dismissed = prefs?.timeToPlanDismissedSigns ?? [];
  return showing.some((sign) => !dismissed.includes(sign));
}

/** The card's reason, both signs when both hold: "3 weeks away · 4 ideas have votes from most of you". */
export function formatTimeToPlanReason(
  signs: TimeToPlanSigns,
  showing: readonly TimeToPlanSign[],
  startsAt: number,
  now: number,
): string {
  const days = Math.max(1, Math.ceil((startsAt - now) / DAY_MS));
  const weeks = Math.round(days / 7);
  const away =
    days < 7
      ? `${days} ${days === 1 ? 'day' : 'days'} away`
      : `${weeks} ${weeks === 1 ? 'week' : 'weeks'} away`;
  const votes = `${signs.strongIdeaCount} ${signs.strongIdeaCount === 1 ? 'idea has' : 'ideas have'} votes from most of you`;
  return [showing.includes('soon') ? away : null, showing.includes('votes') ? votes : null]
    .filter((part): part is string => part !== null)
    .join(' · ');
}
