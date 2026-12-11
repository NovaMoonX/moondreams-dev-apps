import { useMemo, useRef, useState } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useNow } from '@/hooks/useNow';
import { useAppDispatch, useAppSelector } from '@/store';
import {
  getDayCount,
  getDayDateLabel,
  getLocalDayIndex,
} from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { useTripWeather } from '@apps/waypoint/hooks/useTripWeather';
import { createChecklistItem } from '@apps/waypoint/store/actions/checklistActions';
import {
  selectPersonalChecklistItems,
  selectSortedTimelineEvents,
} from '@apps/waypoint/store/selectors';
import type { TripSpace } from '@apps/waypoint/types';
import {
  getPackingSuggestions,
  type PackingDay,
} from '@apps/waypoint/utils/packingSuggestions';
import { useWaypointOwnEmoji } from '@apps/waypoint/hooks/useWaypointOwnEmoji';
import { getMarkParts, toMark } from '@apps/waypoint/marks';

interface PackingChoices {
  isDismissed: boolean;
  skipped: string[];
  added: string[];
}

const NO_CHOICES: PackingChoices = {
  isDismissed: false,
  skipped: [],
  added: [],
};

const readChoices = (key: string): PackingChoices => {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? 'null');
    return stored &&
      Array.isArray(stored.skipped) &&
      Array.isArray(stored.added)
      ? {
          isDismissed: stored.isDismissed === true,
          skipped: stored.skipped.filter(
            (title: unknown) => typeof title === 'string',
          ),
          added: stored.added.filter(
            (title: unknown) => typeof title === 'string',
          ),
        }
      : NO_CHOICES;
  } catch {
    return NO_CHOICES;
  }
};

/** The weather and attire ideas for the days ahead, what the person already decided about them, and the sheet's open state. */
export function usePackingSuggestions(trip: TripSpace, currentUserId: string) {
  const hasEmoji = useWaypointOwnEmoji();
  const now = useNow();
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const storageKey = `waypoint:${currentUserId}:packing:${trip.id}`;
  const [choices, setChoices] = useState(() => readChoices(storageKey));
  const latestChoices = useRef(choices);
  const [isOpen, setIsOpen] = useState(false);
  const [showSkipped, setShowSkipped] = useState(false);
  const [pending, setPending] = useState<string[]>([]);
  const inFlight = useRef(new Set<string>());
  const events = useAppSelector(selectSortedTimelineEvents);
  const sharedItems = useAppSelector((state) => state.waypoint.checklist.items);
  const personalItems = useAppSelector(selectPersonalChecklistItems);
  const isLoaded = useAppSelector(
    (state) =>
      state.waypoint.checklist.tripId === trip.id &&
      state.waypoint.personalChecklist.tripId === trip.id,
  );
  const weather = useTripWeather(trip, events, now);

  const updateChoices = (
    change: (current: PackingChoices) => PackingChoices,
  ) => {
    const next = change(latestChoices.current);
    latestChoices.current = next;
    setChoices(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // The choice still holds for this visit.
    }
  };

  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const todayIndex = Math.max(0, getLocalDayIndex(trip.startDate, now));
  const days = Array.from(
    { length: Math.max(0, dayCount - todayIndex) },
    (_, offset) => todayIndex + offset,
  ).flatMap((dayIndex): PackingDay[] => {
    const forecast = weather.getDay(dayIndex);
    return forecast ? [{ dayIndex, forecast }] : [];
  });
  const suggestions = getPackingSuggestions(days, (dayIndex) =>
    getDayDateLabel(trip.startDate, dayIndex, false),
  );

  const listed = useMemo(
    () =>
      new Set(
        [...sharedItems, ...personalItems]
          .filter((item) => item.tripId === trip.id)
          .map((item) => item.title.trim().toLowerCase()),
      ),
    [sharedItems, personalItems, trip.id],
  );
  const isListed = (title: string) => listed.has(title.toLowerCase());
  const isPending = (title: string) => pending.includes(title);
  // An item the person added and later took off their list is a "no" too, once both lists have loaded.
  const isSkipped = (title: string) =>
    choices.skipped.includes(title) ||
    (isLoaded &&
      choices.added.includes(title) &&
      !isListed(title) &&
      !isPending(title));

  const groups = suggestions.map((suggestion) => ({
    ...suggestion,
    active: suggestion.items.filter((title) => !isSkipped(title)),
    skippedItems: suggestion.items.filter(
      (title) => isSkipped(title) && !isListed(title),
    ),
  }));
  const skippedAll = groups.flatMap(({ skippedItems }) => skippedItems);
  const missing = groups.flatMap(({ active, title: kind }) =>
    active
      .filter((title) => !isListed(title) && !isPending(title))
      .map((title) => ({ title, kind })),
  );
  const activeTotal = groups.reduce(
    (sum, { active }) => sum + active.length,
    0,
  );

  const isOffTrip =
    trip.isArchived || !isLoaded || getLocalDayIndex(trip.startDate, now) >= 0;
  const isHidden =
    isOffTrip || (missing.length === 0 && skippedAll.length === 0 && !isOpen);

  const firstReason =
    groups.find(({ active }) => active.some((title) => !isListed(title)))
      ?.reason ?? '';
  const kinds = groups
    .filter(({ active }) => active.some((title) => !isListed(title)))
    .map(({ id, title }) =>
      hasEmoji
        ? `${getMarkParts(toMark('packing', id)).emoji} ${title}`
        : title,
    )
    .join(' · ');

  const add = async (requested: { title: string; kind: string }[]) => {
    const entries = requested.filter(
      ({ title }) =>
        !inFlight.current.has(title) && !listed.has(title.toLowerCase()),
    );
    if (entries.length === 0) {
      return;
    }
    entries.forEach(({ title }) => inFlight.current.add(title));
    setPending((current) => [...current, ...entries.map(({ title }) => title)]);
    const results = await Promise.allSettled(
      entries.map(({ title, kind }) =>
        dispatch(
          createChecklistItem({
            tripId: trip.id,
            uid: currentUserId,
            title,
            category: 'PACKING',
            customCategoryLabel: null,
            note: `Suggested for ${kind.toLowerCase()}`,
            completeByDayIndex: null,
            assignedToUids: [],
            isPrivate: true,
          }),
        ).unwrap(),
      ),
    );
    const added = entries
      .filter((_, index) => results[index].status === 'fulfilled')
      .map(({ title }) => title);
    updateChoices((current) => ({
      ...current,
      added: [...new Set([...current.added, ...added])],
    }));
    entries.forEach(({ title }) => inFlight.current.delete(title));
    setPending((current) =>
      current.filter(
        (title) => !entries.some((entry) => entry.title === title),
      ),
    );
    const failures = results.filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    if (failures.length > 0) {
      addToast({
        title: `${failures.length} of ${entries.length} couldn't be added`,
        description: getErrorMessage(failures[0].reason, 'Please try again.'),
        type: 'error',
      });
    }
  };

  const skip = (title: string) =>
    updateChoices((current) => ({
      ...current,
      skipped: [...new Set([...current.skipped, title])],
    }));
  const bringBack = (title: string) =>
    updateChoices((current) => ({
      ...current,
      skipped: current.skipped.filter((entry) => entry !== title),
      added: current.added.filter((entry) => entry !== title),
    }));

  return {
    choices,
    updateChoices,
    isOpen,
    setIsOpen,
    showSkipped,
    setShowSkipped,
    groups,
    missing,
    skippedAll,
    activeTotal,
    firstReason,
    kinds,
    isHidden,
    openIdeaCount: isOffTrip ? 0 : missing.length,
    ideaKinds: groups
      .filter(({ active }) => active.some((title) => !isListed(title)))
      .map(({ title }) => title),
    isListed,
    isPending,
    add,
    skip,
    bringBack,
  };
}

export type PackingState = ReturnType<typeof usePackingSuggestions>;
