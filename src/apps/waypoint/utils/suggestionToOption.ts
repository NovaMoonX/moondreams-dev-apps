import type { EventOption, EventSuggestion, TimelineEvent } from '@apps/waypoint/types';

/** An Other option as the screens draw it: a stored option, or a pending suggestion read as one. */
export type OptionView = EventOption & { suggestionId: string | null };

export const SUGGESTION_OPTION_PREFIX = 'suggestion:';

/** Reads a pending suggestion as an option; its upvotes are its votes. */
export function suggestionToOption(suggestion: EventSuggestion): OptionView {
  return {
    id: `${SUGGESTION_OPTION_PREFIX}${suggestion.id}`,
    tripId: suggestion.tripId,
    eventId: suggestion.eventId,
    title: suggestion.suggestedTitle,
    locationName: suggestion.suggestedLocationName,
    address: suggestion.suggestedAddress,
    latitude: suggestion.suggestedLatitude,
    longitude: suggestion.suggestedLongitude,
    place: suggestion.suggestedPlace,
    dayIndex: suggestion.suggestedDayIndex,
    startTime: suggestion.suggestedStartTime,
    endTime: suggestion.suggestedEndTime,
    startAt: suggestion.suggestedStartAt,
    endAt: suggestion.suggestedEndAt,
    note: suggestion.note,
    votes: Object.fromEntries((suggestion.upvotedBy ?? []).map((uid) => [uid, suggestion.createdAt])),
    ideaId: null,
    createdBy: suggestion.createdBy,
    createdAt: suggestion.createdAt,
    lastEditedAt: suggestion.createdAt,
    suggestionId: suggestion.id,
  };
}

/** An event's Other options, stored and pending together, most votes first, then oldest first. */
export function getOptionViews(eventId: string, options: EventOption[], suggestions: EventSuggestion[]): OptionView[] {
  const views = [
    ...options.filter((option) => option.eventId === eventId).map((option) => ({ ...option, suggestionId: null })),
    ...suggestions.filter((suggestion) => suggestion.eventId === eventId).map(suggestionToOption),
  ];
  return views.sort(
    (a, b) => Object.keys(b.votes).length - Object.keys(a.votes).length || a.createdAt - b.createdAt,
  );
}

/** Who has voted to keep the event as it is; a placeholder has nothing to keep. */
export const getKeepVoterUids = (event: Pick<TimelineEvent, 'keepVotes' | 'isPlaceholder'>) =>
  event.isPlaceholder === true ? [] : Object.keys(event.keepVotes ?? {});

/** What the person voted for on this event: `'keep'`, an option's id, or `null`. */
export function getMyVote(
  uid: string,
  event: Pick<TimelineEvent, 'keepVotes' | 'isPlaceholder'>,
  views: OptionView[],
): string | null {
  if (getKeepVoterUids(event).includes(uid)) return 'keep';
  return views.find((view) => uid in view.votes)?.id ?? null;
}
