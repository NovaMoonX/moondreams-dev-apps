import { createAsyncThunk } from '@reduxjs/toolkit';
import { FirebaseError } from 'firebase/app';
import { arrayRemove, arrayUnion, collection, deleteField, doc, updateDoc, writeBatch } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';

import { db, functions } from '@/lib/firebase/config';
import { getUniqueInviteCode } from '@/lib/firebase/firestore';
import { deleteFile, uploadFile } from '@/lib/firebase/storage';
import { ADMIN_NAME } from '@lib/app/app.constants';
import { getErrorMessage } from '@/utils/errorUtils';
import { isValidHttpUrl } from '@/utils/urlUtils';
import type { RootState } from '@/store';
import { generateUuid } from '@/utils';
import { MEAL_TYPE_LABELS } from '@apps/waypoint/constants';
import { runHeldTransaction } from '@apps/waypoint/store/actions/heldTransaction';
import { buildIdeaEvent } from '@apps/waypoint/store/actions/ideaActions';
import { validateEventTime } from '@apps/waypoint/store/actions/eventActions';
import { isIdeaOnItinerary, selectLiveItineraryIds } from '@apps/waypoint/store/selectors';
import type {
  EventOption,
  MealType,
  RouteSettings,
  TimeBlock,
  TimelineEvent,
  TripCity,
  TripIdea,
  TripSpace,
} from '@apps/waypoint/types';
import { buildPlaceholderEvent } from '@apps/waypoint/utils/placeholders';
import { isTripAdmin } from '@apps/waypoint/utils/roleGuards';
import { isRelativeTrip } from '@apps/waypoint/utils/tripTime';
import { addTripTag } from '@apps/waypoint/utils/tripTags';
import {
  createTripSpace,
  TRIP_COLLECTION_PATH,
  validateTripDates,
} from '@apps/waypoint/security';
import { upsertTrip } from '@apps/waypoint/store/slices/tripSlice';

export const WAYPOINT_CODE_LENGTH = 6;
export const getTripCoverStoragePath = (tripId: string) =>
  `waypoint/trips/${tripId}/cover/cover`;
const INVITE_CODE_COLLECTION = collection(
  db,
  'apps',
  'waypoint',
  'inviteCodes',
);

interface CreateTripInput {
  uid: string;
  title: string;
  startDate: number;
  endDate: number;
  timezone: string;
  city: TripCity | null;
  areDatesTentative?: boolean;
  sharedAlbumUrl?: string | null;
  tags?: string[];
}

export interface EditTripValues {
  title: string;
  startDate: number;
  endDate: number;
  coverImageUrl: string | null;
  coverImageFile: File | null;
  coverImageRemoved: boolean;
  defaultCurrency: string | null;
  /** The trip's default time zone; saved in the same write as the dates so the two can't diverge. */
  timezone: string | null;
  /** Only meaningful when the start date moves: items keep their calendar dates and their
   * day numbers are rebased, instead of moving along with the trip. */
  keepOriginalDates: boolean;
}

interface EditTripInput {
  uid: string;
  trip: TripSpace;
  values: EditTripValues;
}

interface SetTripArchivedInput {
  uid: string;
  trip: TripSpace;
  isArchived: boolean;
}

interface SetSharedAlbumLinkInput {
  uid: string;
  trip: TripSpace;
  url: string | null;
}

export const createTrip = createAsyncThunk<
  TripSpace,
  CreateTripInput,
  { rejectValue: string }
>(
  'waypoint/trips/create',
  async (
    { uid, title, startDate, endDate, timezone, city, areDatesTentative, sharedAlbumUrl, tags },
    { dispatch, rejectWithValue },
  ) => {
    const trimmedTitle = title.trim();

    if (!trimmedTitle) {
      return rejectWithValue('Trip title is required.');
    }

    const dateError = validateTripDates(startDate, endDate);
    if (dateError) {
      return rejectWithValue(dateError);
    }

    const albumUrl = sharedAlbumUrl?.trim() || null;
    if (albumUrl !== null && !isValidHttpUrl(albumUrl)) {
      return rejectWithValue('Enter a valid album link.');
    }

    const tripId = doc(collection(db, ...TRIP_COLLECTION_PATH)).id;
    const inviteCode = await getUniqueInviteCode(INVITE_CODE_COLLECTION, {
      length: WAYPOINT_CODE_LENGTH,
    });
    const trip = createTripSpace({
      id: tripId,
      title: trimmedTitle,
      startDate,
      endDate,
      timezone,
      city,
      areDatesTentative,
      sharedAlbumUrl: albumUrl,
      tags: cleanTripTags(tags ?? []),
      createdBy: uid,
      createdAt: Date.now(),
      inviteCode,
    });
    const batch = writeBatch(db);
    batch.set(doc(db, ...TRIP_COLLECTION_PATH, tripId), trip);
    batch.set(doc(INVITE_CODE_COLLECTION, inviteCode), {
      tripId,
      title: trip.title,
    });
    try {
      await batch.commit();
    } catch (error) {
      if (error instanceof FirebaseError && error.code === 'permission-denied') {
        return rejectWithValue(
          `We couldn't create this trip. Creating trips may be turned off for you right now: ask ${ADMIN_NAME} if you'd like it on, or refresh the page and try again.`,
        );
      }
      throw error;
    }

    dispatch(upsertTrip(trip));

    return trip;
  },
);

interface ShiftTripDatesResponse {
  tripId: string;
  lastEditedAt: number;
}

// The function's own errors carry copy written for people, but anything it
// didn't throw deliberately (a crash, a timeout, an unreachable function)
// reaches the client as code `functions/internal` with the message "internal".
const SHIFT_TRIP_DATES_READABLE_CODES = [
  'functions/unauthenticated',
  'functions/permission-denied',
  'functions/not-found',
  'functions/failed-precondition',
  'functions/invalid-argument',
];

function getShiftTripDatesErrorMessage(error: unknown) {
  const code = error instanceof FirebaseError ? error.code : null;
  if (code === 'functions/unavailable' || code === 'functions/deadline-exceeded') {
    return "We couldn't reach the server to update your trip's dates. Check your connection and try again.";
  }
  if (code && SHIFT_TRIP_DATES_READABLE_CODES.includes(code)) {
    return getErrorMessage(error, "We couldn't update your trip's dates.");
  }

  return "Something went wrong while updating your trip's dates. Give it another try in a moment — if it keeps happening, let us know.";
}

export const editTrip = createAsyncThunk<
  TripSpace,
  EditTripInput,
  { rejectValue: string }
>(
  'waypoint/trips/edit',
  async ({ uid, trip, values }, { dispatch, rejectWithValue }) => {
    const title = values.title.trim();
    let coverImageUrl = values.coverImageUrl?.trim() || null;
    const defaultCurrency =
      values.defaultCurrency?.trim().toUpperCase() || null;

    if (!title) {
      return rejectWithValue('Trip title is required.');
    }

    const dateError = validateTripDates(values.startDate, values.endDate);
    if (dateError) {
      return rejectWithValue(dateError);
    }

    if (
      !trip.members[uid] ||
      !['ADMIN', 'EDITOR'].includes(trip.members[uid].role)
    ) {
      return rejectWithValue('You do not have permission to edit this trip.');
    }

    const tripRef = doc(db, ...TRIP_COLLECTION_PATH, trip.id);
    const lastEditedAt = Date.now();

    if (values.coverImageFile) {
      coverImageUrl = await uploadFile(
        getTripCoverStoragePath(trip.id),
        values.coverImageFile,
      );
    } else if (values.coverImageRemoved) {
      coverImageUrl = null;
      await deleteFile(getTripCoverStoragePath(trip.id));
    }

    const datesChanged =
      values.startDate !== trip.startDate || values.endDate !== trip.endDate;
    const timezone = values.timezone?.trim() || null;
    const timezoneChanged = timezone !== null && timezone !== (trip.timezone ?? null);
    if ((datesChanged || timezoneChanged) && !isRelativeTrip(trip)) {
      return rejectWithValue("This trip's dates are fixed.");
    }

    // Rebasing every item's day number can touch more documents than a client should write
    // one at a time, and editors can't write events/stays on a live trip, so it runs server-side.
    const rebasesItems = datesChanged && values.keepOriginalDates && values.startDate !== trip.startDate;
    if (rebasesItems) {
      try {
        const shiftTripDates = httpsCallable<
          {
            tripId: string;
            title: string;
            startDate: number;
            endDate: number;
            coverImageUrl: string | null;
            defaultCurrency: string | null;
            timezone: string | null;
          },
          ShiftTripDatesResponse
        >(functions, 'shiftTripDates');
        await shiftTripDates({
          tripId: trip.id,
          title,
          startDate: values.startDate,
          endDate: values.endDate,
          coverImageUrl,
          defaultCurrency,
          timezone: timezoneChanged ? timezone : null,
        });
      } catch (error) {
        return rejectWithValue(getShiftTripDatesErrorMessage(error));
      }
    } else {
      const tripBatch = writeBatch(db);
      tripBatch.update(tripRef, {
        title,
        coverImageUrl,
        defaultCurrency,
        ...(datesChanged ? { startDate: values.startDate, endDate: values.endDate } : {}),
        ...(timezoneChanged ? { timezone } : {}),
        lastEditedAt,
      });
      if (title !== trip.title && trip.inviteCode) {
        tripBatch.update(doc(INVITE_CODE_COLLECTION, trip.inviteCode), {
          title,
        });
      }
      await tripBatch.commit();
    }

    const updatedTrip: TripSpace = {
      ...trip,
      title,
      startDate: values.startDate,
      endDate: values.endDate,
      coverImageUrl,
      defaultCurrency,
      ...(timezoneChanged ? { timezone } : {}),
      lastEditedAt,
    };
    dispatch(upsertTrip(updatedTrip));
    return updatedTrip;
  },
);

export const setTripCity = createAsyncThunk<
  TripSpace,
  { uid: string; trip: TripSpace; city: TripCity | null },
  { rejectValue: string }
>('waypoint/trips/setCity', async ({ uid, trip, city }, { dispatch, rejectWithValue }) => {
  if (!['ADMIN', 'EDITOR'].includes(trip.members[uid]?.role ?? '')) {
    return rejectWithValue('You do not have permission to edit this trip.');
  }

  const lastEditedAt = Date.now();
  await updateDoc(doc(db, ...TRIP_COLLECTION_PATH, trip.id), { city, lastEditedAt });
  const updatedTrip: TripSpace = { ...trip, city, lastEditedAt };
  dispatch(upsertTrip(updatedTrip));
  return updatedTrip;
});

export const setTripWatchedMeals = createAsyncThunk<
  TripSpace,
  { uid: string; trip: TripSpace; watchedMeals: MealType[] | null },
  { rejectValue: string }
>('waypoint/trips/setWatchedMeals', async ({ uid, trip, watchedMeals }, { dispatch, rejectWithValue }) => {
  if (!['ADMIN', 'EDITOR'].includes(trip.members[uid]?.role ?? '')) {
    return rejectWithValue('You do not have permission to edit this trip.');
  }

  const lastEditedAt = Date.now();
  await updateDoc(doc(db, ...TRIP_COLLECTION_PATH, trip.id), { watchedMeals, lastEditedAt });
  const updatedTrip: TripSpace = { ...trip, watchedMeals, lastEditedAt };
  dispatch(upsertTrip(updatedTrip));
  return updatedTrip;
});

export const setPlanNeedsNoExpense = createAsyncThunk<
  TripSpace,
  { uid: string; trip: TripSpace; linkKey: string; needsNone: boolean },
  { rejectValue: string }
>('waypoint/trips/setPlanNeedsNoExpense', async ({ uid, trip, linkKey, needsNone }, { rejectWithValue }) => {
  if (!['ADMIN', 'EDITOR'].includes(trip.members[uid]?.role ?? '')) {
    return rejectWithValue('You do not have permission to edit this trip.');
  }

  const lastEditedAt = Date.now();
  await updateDoc(doc(db, ...TRIP_COLLECTION_PATH, trip.id), {
    noExpenseKeys: needsNone ? arrayUnion(linkKey) : arrayRemove(linkKey),
    lastEditedAt,
  });
  return { ...trip, lastEditedAt };
});

export const setTripArchived = createAsyncThunk<
  TripSpace,
  SetTripArchivedInput,
  { rejectValue: string }
>(
  'waypoint/trips/setArchived',
  async ({ uid, trip, isArchived }, { dispatch, rejectWithValue }) => {
    if (trip.members[uid]?.role !== 'ADMIN') {
      return rejectWithValue('Only trip admins can archive trips.');
    }

    const updatedTrip: TripSpace = {
      ...trip,
      isArchived,
      lastEditedAt: Date.now(),
    };
    const batch = writeBatch(db);
    batch.update(doc(db, ...TRIP_COLLECTION_PATH, trip.id), {
      isArchived,
      lastEditedAt: updatedTrip.lastEditedAt,
    });
    await batch.commit();
    dispatch(upsertTrip(updatedTrip));
    return updatedTrip;
  },
);

export const setSharedAlbumLink = createAsyncThunk<
  TripSpace,
  SetSharedAlbumLinkInput,
  { rejectValue: string }
>(
  'waypoint/trips/setSharedAlbumLink',
  async ({ uid, trip, url }, { dispatch, rejectWithValue }) => {
    const trimmedUrl = url?.trim() || null;
    if (trimmedUrl !== null && !isValidHttpUrl(trimmedUrl)) {
      return rejectWithValue('Enter a valid album link.');
    }

    const memberRole = trip.members[uid]?.role;
    if (!memberRole) {
      return rejectWithValue('You must be a trip member to set the album link.');
    }
    if (
      trip.sharedAlbumUrl !== null &&
      !['ADMIN', 'EDITOR'].includes(memberRole)
    ) {
      return rejectWithValue('Only Editors and Admins can change the album link.');
    }

    const sharedAlbumSetAt = trimmedUrl === null ? null : Date.now();
    const updatedTrip: TripSpace = {
      ...trip,
      sharedAlbumUrl: trimmedUrl,
      sharedAlbumSetByUid: trimmedUrl === null ? null : uid,
      sharedAlbumSetAt,
      lastEditedAt: Date.now(),
    };
    const batch = writeBatch(db);
    batch.update(doc(db, ...TRIP_COLLECTION_PATH, trip.id), {
      sharedAlbumUrl: updatedTrip.sharedAlbumUrl,
      sharedAlbumSetByUid: updatedTrip.sharedAlbumSetByUid,
      sharedAlbumSetAt: updatedTrip.sharedAlbumSetAt,
      lastEditedAt: updatedTrip.lastEditedAt,
    });
    await batch.commit();
    dispatch(upsertTrip(updatedTrip));
    return updatedTrip;
  },
);

interface SetDatesTentativeInput {
  trip: TripSpace;
  areDatesTentative: boolean;
}

export const setDatesTentative = createAsyncThunk<
  void,
  SetDatesTentativeInput,
  { rejectValue: string }
>(
  'waypoint/trips/setDatesTentative',
  async ({ trip, areDatesTentative }, { rejectWithValue }) => {
    try {
      await updateDoc(doc(db, ...TRIP_COLLECTION_PATH, trip.id), {
        areDatesTentative,
        lastEditedAt: Date.now(),
      });
    } catch (error) {
      return rejectWithValue(getErrorMessage(error, "We couldn't save that."));
    }
  },
);

const cleanTripTags = (tags: readonly string[]) =>
  tags.reduce<string[]>((kept, tag) => addTripTag(kept, tag, []), []);

/** Admins only: the trip's tags, cleaned the way the field cleans them. */
export const setTripTags = createAsyncThunk<
  TripSpace,
  { uid: string; trip: TripSpace; tags: string[] },
  { rejectValue: string }
>('waypoint/trips/setTags', async ({ uid, trip, tags }, { dispatch, rejectWithValue }) => {
  if (trip.members[uid]?.role !== 'ADMIN') {
    return rejectWithValue('Only an Admin can change the tags.');
  }
  const kept = cleanTripTags(tags);
  const lastEditedAt = Date.now();
  try {
    await updateDoc(doc(db, ...TRIP_COLLECTION_PATH, trip.id), { tags: kept, lastEditedAt });
  } catch (error) {
    return rejectWithValue(getErrorMessage(error, "We couldn't save the tags."));
  }
  const updatedTrip: TripSpace = { ...trip, tags: kept, lastEditedAt };
  dispatch(upsertTrip(updatedTrip));
  return updatedTrip;
});

const DEFAULT_ROUTE_SETTINGS: RouteSettings = { usualMode: 'DRIVE', avoidTolls: false, avoidHighways: false };

/** Merges one change into how the group gets around, read at tap time, shown at once and rolled back if the write fails. Not a change to the plan, so no edit stamp. */
export const setTripRouteSettings = createAsyncThunk<
  void,
  { tripId: string; change: Partial<RouteSettings> },
  { rejectValue: string }
>('waypoint/trips/setRouteSettings', async ({ tripId, change }, { dispatch, getState, rejectWithValue }) => {
  const readTrip = () => (getState() as RootState).waypoint.trip.items.find((item) => item.id === tripId);
  const before = readTrip();
  if (!before) return rejectWithValue("We couldn't save how you get around.");
  const routeSettings = { ...DEFAULT_ROUTE_SETTINGS, ...before.routeSettings, ...change };
  dispatch(upsertTrip({ ...before, routeSettings }));
  try {
    await updateDoc(doc(db, ...TRIP_COLLECTION_PATH, tripId), { routeSettings });
  } catch (error) {
    console.error('Saving how the group gets around failed', { tripId, error });
    const now = readTrip();
    if (now && now.routeSettings === routeSettings) {
      dispatch(upsertTrip({ ...now, routeSettings: before.routeSettings ?? null }));
    }
    return rejectWithValue(getErrorMessage(error, "We couldn't save how you get around."));
  }
});

/** A member says they added their photos to the shared album, or takes it back: shown at once, rolled back if the write fails. Not a change to the plan, so no edit stamp. */
export const setPhotosAdded = createAsyncThunk<
  void,
  { tripId: string; uid: string; isAdded: boolean },
  { rejectValue: string }
>('waypoint/trips/setPhotosAdded', async ({ tripId, uid, isAdded }, { dispatch, getState, rejectWithValue }) => {
  const readTrip = () => (getState() as RootState).waypoint.trip.items.find((item) => item.id === tripId);
  const before = readTrip();
  if (!before) return rejectWithValue("We couldn't save that.");
  const { [uid]: previous, ...others } = before.photosAddedBy;
  const photosAddedBy = isAdded ? { ...others, [uid]: Date.now() } : others;
  dispatch(upsertTrip({ ...before, photosAddedBy }));
  try {
    await updateDoc(doc(db, ...TRIP_COLLECTION_PATH, tripId), {
      [`photosAddedBy.${uid}`]: isAdded ? photosAddedBy[uid] : deleteField(),
    });
  } catch (error) {
    console.error('Saving that photos were added failed', { tripId, error });
    const now = readTrip();
    if (now && now.photosAddedBy === photosAddedBy) {
      dispatch(
        upsertTrip({
          ...now,
          photosAddedBy: previous === undefined ? others : { ...others, [uid]: previous },
        }),
      );
    }
    return rejectWithValue(getErrorMessage(error, "We couldn't save that."));
  }
});

/** One thing the screen staged: an idea on a day, or two food ideas pencilled in as options for one meal. */
export type StagedPlacement =
  | {
      kind: 'ADD';
      idea: TripIdea;
      dayIndex: number;
      mealType: Exclude<MealType, 'SNACK'> | null;
      startTime: string | null;
      partOfDay: TimeBlock | null;
    }
  | {
      kind: 'PENCIL';
      ideas: [TripIdea, TripIdea];
      dayIndex: number;
      mealType: Exclude<MealType, 'SNACK'>;
      startTime: string;
    };

interface StartPlanningInput {
  uid: string;
  trip: TripSpace;
  staged: StagedPlacement[];
}

export interface StartPlanningResult {
  saved: number;
  /** Titles of ideas that were deleted or already on the plan when the write ran. */
  skipped: string[];
  /** Titles of ideas a commit couldn't save; they stay in Ideas. */
  unsent: string[];
}

/** Writes per commit: each idea update and option create runs a long rule chain, and a request evaluates at most 1,000 expressions. */
const START_COMMIT_WRITES = 10;
const writesOf = (item: StagedPlacement) => (item.kind === 'ADD' ? 2 : 5);
const titlesOf = (item: StagedPlacement) =>
  item.kind === 'ADD' ? [item.idea.title] : item.ideas.map((idea) => idea.title);
const toCommits = (staged: readonly StagedPlacement[]) =>
  staged.reduce<StagedPlacement[][]>((commits, item) => {
    const last = commits[commits.length - 1];
    const used = last.reduce((total, placed) => total + writesOf(placed), 0);
    return last.length > 0 && used + writesOf(item) > START_COMMIT_WRITES
      ? [...commits, [item]]
      : [...commits.slice(0, -1), [...last, item]];
  }, [[]]);

const tripRefOf = (tripId: string) => doc(db, ...TRIP_COLLECTION_PATH, tripId);

/** Starts planning and lands every staged idea as one batch, skipping any that someone deleted or placed since the screen opened. */
export const startPlanning = createAsyncThunk<
  StartPlanningResult,
  StartPlanningInput,
  { rejectValue: string }
>('waypoint/trips/startPlanning', async ({ uid, trip, staged }, { getState, rejectWithValue }) => {
  if (!isTripAdmin(trip, uid)) {
    return rejectWithValue('Only an Admin can start planning.');
  }
  const liveIds = selectLiveItineraryIds(getState() as RootState, trip.id);
  const now = Date.now();
  const batchId = generateUuid();
  const ideaRefOf = (ideaId: string) => doc(db, ...TRIP_COLLECTION_PATH, trip.id, 'ideas', ideaId);
  const eventsPath = collection(db, ...TRIP_COLLECTION_PATH, trip.id, 'events');
  const optionsPath = collection(db, ...TRIP_COLLECTION_PATH, trip.id, 'eventOptions');
  const commit = (items: StagedPlacement[], isLast: boolean) =>
    runHeldTransaction(trip.id, async (transaction) => {
      const ideas = items.flatMap((item) => (item.kind === 'ADD' ? [item.idea] : item.ideas));
      const fresh = new Map(
        await Promise.all(
          ideas.map(async (idea) => {
            const snapshot = await transaction.get(ideaRefOf(idea.id));
            const current = snapshot.exists() ? ({ ...snapshot.data(), id: idea.id } as TripIdea) : null;
            const isLanding = current !== null && !isIdeaOnItinerary(current, liveIds);
            return [idea.id, isLanding ? current : null] as const;
          }),
        ),
      );
      const landing = (idea: TripIdea) => fresh.get(idea.id) ?? null;
      const skipped = ideas.filter((idea) => landing(idea) === null).map((idea) => idea.title);

      const batchFields = {
        historyBatchId: batchId,
        historyBatchKind: 'START_PLANNING' as const,
        createdBy: uid,
        createdAt: now,
        lastEditedAt: now,
        seenBy: { [uid]: now },
      };
      const addIdea = (
        idea: TripIdea,
        place: Pick<Extract<StagedPlacement, { kind: 'ADD' }>, 'dayIndex' | 'mealType' | 'startTime' | 'partOfDay'>,
      ) => {
        const base = buildIdeaEvent(idea, place.dayIndex);
        const fields = {
          ...base,
          startTime: place.startTime,
          partOfDay: place.startTime === null ? place.partOfDay : null,
          eventDetails:
            place.mealType === null
              ? base.eventDetails
              : {
                  mealType: place.mealType,
                  cuisines:
                    base.eventDetails && 'cuisines' in base.eventDetails ? base.eventDetails.cuisines : [],
                },
        };
        const timeError = validateEventTime(trip, fields);
        if (timeError !== null) throw new Error(timeError);
        const ref = doc(eventsPath);
        const event: TimelineEvent = {
          ...fields,
          ...batchFields,
          id: ref.id,
          tripId: trip.id,
          lastJoin: null,
          keepVotes: {},
        };
        transaction.set(ref, event);
        transaction.update(ideaRefOf(idea.id), { convertedToEntityId: ref.id });
        return 1;
      };
      const pencil = (item: Extract<StagedPlacement, { kind: 'PENCIL' }>) => {
        const [first, second] = item.ideas.map(landing);
        if (first === null || second === null) {
          const only = first ?? second;
          return only === null
            ? 0
            : addIdea(only, {
                dayIndex: item.dayIndex,
                mealType: item.mealType,
                startTime: item.startTime,
                partOfDay: null,
              });
        }
        const fields = buildPlaceholderEvent(
          {
            title: MEAL_TYPE_LABELS[item.mealType],
            eventType: 'DINING',
            mealType: item.mealType,
            dayIndex: item.dayIndex,
            startTime: item.startTime,
            partOfDay: null,
            area: null,
            isJustMe: false,
          },
          uid,
        );
        const timeError = validateEventTime(trip, fields);
        if (timeError !== null) throw new Error(timeError);
        const ref = doc(eventsPath);
        transaction.set(ref, {
          ...fields,
          ...batchFields,
          id: ref.id,
          tripId: trip.id,
          lastJoin: null,
          keepVotes: {},
        } satisfies TimelineEvent);
        const firstVoters = new Set(first.voterUids);
        [first, second].forEach((idea, index) => {
          const optionRef = doc(optionsPath);
          const voters = index === 0 ? first.voterUids : idea.voterUids.filter((voter) => !firstVoters.has(voter));
          const option: EventOption = {
            id: optionRef.id,
            tripId: trip.id,
            eventId: ref.id,
            title: idea.title.trim(),
            locationName: null,
            address: null,
            latitude: null,
            longitude: null,
            place: null,
            dayIndex: null,
            startTime: null,
            endTime: null,
            startAt: null,
            endAt: null,
            note: null,
            votes: Object.fromEntries(voters.map((voter) => [voter, now])),
            ideaId: idea.id,
            createdBy: idea.addedByUid,
            createdAt: now,
            lastEditedAt: now,
          };
          transaction.set(optionRef, option);
          transaction.update(ideaRefOf(idea.id), { convertedToEntityId: optionRef.id });
        });
        return 2;
      };
      const saved = items.reduce((count, item) => {
        if (item.kind === 'PENCIL') return count + pencil(item);
        const idea = landing(item.idea);
        return idea === null ? count : count + addIdea(idea, item);
      }, 0);
      if (isLast) {
        transaction.update(tripRefOf(trip.id), {
          planningStartedAt: now,
          planningStartedBy: uid,
          lastEditedAt: now,
        });
      }
      return { saved, skipped };
    });
  const unique = staged.reduce<{ items: StagedPlacement[]; ids: ReadonlySet<string> }>(
    ({ items, ids }, item) => {
      const itemIds = item.kind === 'ADD' ? [item.idea.id] : item.ideas.map((idea) => idea.id);
      return itemIds.some((id) => ids.has(id))
        ? { items, ids }
        : { items: [...items, item], ids: new Set([...ids, ...itemIds]) };
    },
    { items: [], ids: new Set() },
  ).items;
  const commits = toCommits(unique);
  const placed = await commits.reduce<Promise<StartPlanningResult & { isStarted: boolean }>>(
    async (previous, items, index) => {
      const sofar = await previous;
      if (sofar.unsent.length > 0) return { ...sofar, unsent: [...sofar.unsent, ...items.flatMap(titlesOf)] };
      try {
        const done = await commit(items, index === commits.length - 1);
        return {
          saved: sofar.saved + done.saved,
          skipped: [...sofar.skipped, ...done.skipped],
          unsent: [],
          isStarted: index === commits.length - 1,
        };
      } catch (error) {
        console.error('Start planning: a commit failed', { tripId: trip.id, commit: index, error });
        return { ...sofar, unsent: items.flatMap(titlesOf) };
      }
    },
    Promise.resolve({ saved: 0, skipped: [], unsent: [], isStarted: false }),
  );
  if (placed.isStarted) return { saved: placed.saved, skipped: placed.skipped, unsent: placed.unsent };
  try {
    await commit([], true);
    return { saved: placed.saved, skipped: placed.skipped, unsent: placed.unsent };
  } catch (error) {
    console.error('Start planning failed', { tripId: trip.id, error });
    return rejectWithValue(
      placed.saved > 0
        ? `${ideaCountWords(placed.saved)} made it onto the plan, but planning didn't start. Try Start planning again.`
        : getErrorMessage(error, "We couldn't start planning. Nothing was changed."),
    );
  }
});

const ideaCountWords = (count: number) => (count === 1 ? '1 idea' : `${count} ideas`);

interface StopPlanningInput {
  trip: TripSpace;
  uid: string;
}

/** "Back to collecting ideas": the trip leaves planning while the plan holds fewer than three things; what was added stays. */
export const stopPlanning = createAsyncThunk<void, StopPlanningInput, { rejectValue: string }>(
  'waypoint/trips/stopPlanning',
  async ({ trip, uid }, { rejectWithValue }) => {
    if (!isTripAdmin(trip, uid)) {
      return rejectWithValue('Only an Admin can take planning back.');
    }
    try {
      await updateDoc(tripRefOf(trip.id), {
        planningStartedAt: null,
        planningStartedBy: null,
        lastEditedAt: Date.now(),
      });
    } catch (error) {
      console.error('Back to collecting ideas failed', { tripId: trip.id, error });
      return rejectWithValue(getErrorMessage(error, "We couldn't save that."));
    }
  },
);

interface DeleteTripInput {
  uid: string;
  trip: TripSpace;
}

export const deleteTrip = createAsyncThunk<string, DeleteTripInput, { rejectValue: string }>(
  'waypoint/trips/delete',
  async ({ uid, trip }, { rejectWithValue }) => {
    if (trip.members[uid]?.role !== 'ADMIN') {
      return rejectWithValue('Only trip admins can delete this trip.');
    }

    try {
      const deleteTripCallable = httpsCallable<{ tripId: string }, { tripId: string }>(
        functions,
        'deleteTrip',
      );
      await deleteTripCallable({ tripId: trip.id });
    } catch (error) {
      return rejectWithValue(getErrorMessage(error, "We couldn't delete this trip. Please try again."));
    }

    return trip.id;
  },
);
