import { useEffect, useRef } from 'react';

import { useNow } from '@/hooks/useNow';
import { useAppDispatch, useAppSelector } from '@/store';
import { getLocalDayIndex } from '@/utils/dateRangeUtils';
import type { useTravelAsk } from '@apps/waypoint/hooks/useTravelAsk';
import { closeWelcome } from '@apps/waypoint/store/actions/tripPrefsActions';
import { selectSortedIdeas } from '@apps/waypoint/store/selectors';
import type { TripSpace } from '@apps/waypoint/types';
import { canAddIdea } from '@apps/waypoint/utils/roleGuards';

const WELCOME_DAYS = 14;
const DAY_MS = 86_400_000;
const IDEA_TITLES_SHOWN = 2;

export type WelcomeStepKey = 'travel' | 'idea';

export interface WelcomeStep {
  key: WelcomeStepKey;
  title: string;
  meta: string;
  buttonLabel: string;
  isDone: boolean;
}

type TravelAsk = Pick<
  ReturnType<typeof useTravelAsk>,
  'isVisible' | 'missing' | 'isDismissed' | 'isNeverAsk'
>;

function getIdeaMeta(titles: string[]) {
  return titles.length === 0
    ? 'None yet, be the first'
    : `${titles.length} so far · ${titles.slice(0, IDEA_TITLES_SHOWN).join(', ')}`;
}

/** A member's first-landing steps, worked out from what they have already done; null when the card is not theirs to see. */
export function useWelcome(
  trip: TripSpace,
  currentUserId: string,
  travel: TravelAsk,
) {
  const now = useNow();
  const dispatch = useAppDispatch();
  const ideas = useAppSelector((state) => selectSortedIdeas(state, trip.id));
  const areIdeasLoaded = useAppSelector(
    (state) =>
      state.waypoint.ideas.loaded && state.waypoint.ideas.tripId === trip.id,
  );
  const arePrefsLoaded = useAppSelector(
    (state) =>
      state.waypoint.tripPrefs.loaded &&
      state.waypoint.tripPrefs.tripId === trip.id,
  );
  const welcomeClosedAt = useAppSelector((state) =>
    state.waypoint.tripPrefs.tripId === trip.id
      ? (state.waypoint.tripPrefs.prefs?.welcomeClosedAt ?? null)
      : null,
  );
  const hasAutoClosed = useRef(false);

  const joinedAt = trip.members[currentUserId]?.joinedAt ?? null;
  const isNewMember =
    trip.createdBy !== currentUserId &&
    joinedAt !== null &&
    now - joinedAt < WELCOME_DAYS * DAY_MS;
  const isBeforeTrip = getLocalDayIndex(trip.startDate, now) < 0;
  const hasIdeaStep = isBeforeTrip && canAddIdea(trip, currentUserId);
  const isReady =
    isNewMember &&
    arePrefsLoaded &&
    welcomeClosedAt === null &&
    (!hasIdeaStep || areIdeasLoaded);

  const travelLeg = isBeforeTrip ? 'arrival' : 'departure';
  const travelStep: WelcomeStep[] = !travel.isVisible
    ? []
    : [
        {
          key: 'travel',
          title: isBeforeTrip
            ? 'How are you getting there?'
            : 'How are you getting home?',
          meta: isBeforeTrip
            ? 'So we know when you land'
            : 'So we know when you leave',
          buttonLabel: isBeforeTrip
            ? 'Add how I’m getting there'
            : 'Add how I’m getting home',
          isDone:
            travel.isDismissed ||
            travel.isNeverAsk ||
            !travel.missing.includes(travelLeg),
        },
      ];
  const ideaStep: WelcomeStep[] = !hasIdeaStep
    ? []
    : [
        {
          key: 'idea',
          title: 'Drop an idea',
          meta: getIdeaMeta(
            ideas
              .filter((idea) => idea.convertedToEntityId === null)
              .map((idea) => idea.title),
          ),
          buttonLabel: 'Drop an idea',
          isDone: ideas.some(
            (idea) =>
              idea.addedByUid === currentUserId ||
              idea.voterUids.includes(currentUserId),
          ),
        },
      ];
  const steps = [...travelStep, ...ideaStep];
  const doneCount = steps.filter((step) => step.isDone).length;
  const isAllDone = isReady && steps.length > 0 && doneCount === steps.length;

  const close = () =>
    dispatch(closeWelcome({ uid: currentUserId, tripId: trip.id })).unwrap();

  useEffect(() => {
    if (!isAllDone || hasAutoClosed.current) {
      return;
    }
    hasAutoClosed.current = true;
    void dispatch(closeWelcome({ uid: currentUserId, tripId: trip.id }))
      .unwrap()
      .catch((error) =>
        console.error('Unable to close the welcome card', error),
      );
  }, [dispatch, isAllDone, currentUserId, trip.id]);

  if (!isReady || steps.length === 0 || doneCount === steps.length) {
    return null;
  }

  return {
    steps,
    doneCount,
    close,
    isTravelOpen: steps.some((step) => step.key === 'travel' && !step.isDone),
  };
}
