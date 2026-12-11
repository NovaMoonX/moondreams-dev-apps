import { createAsyncThunk } from '@reduxjs/toolkit';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  setDoc,
  writeBatch,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import { getErrorMessage } from '@/utils/errorUtils';
import type {
  StoredLeg,
  TravelDirection,
  TravelEnd,
  TravelInfo,
  TravelLeg,
  TripSpace,
} from '@apps/waypoint/types';
import { getBookedMode } from '@apps/waypoint/utils/bookedLegs';
import {
  canEditExistingItem,
  isTripAdmin,
  isTripMember,
} from '@apps/waypoint/utils/roleGuards';

/** What the flow hands over: everything but the bookkeeping, `id` null for a new journey. */
export type TravelDraft = Pick<
  TravelInfo,
  'direction' | 'way' | 'travellerIds' | 'legs' | 'betweenStops'
> & { id: string | null };

export const TRAVEL_LEG_LIMIT = 6;
export const TRAVEL_LABEL_MAX_LENGTH = 80;
export const TRAVEL_TRAVELLER_LIMIT = 200;

const travelRefOf = (tripId: string, id: string) =>
  doc(db, 'apps', 'waypoint', 'trips', tripId, 'travelInfo', id);

const cleanText = (value: string | null, max = TRAVEL_LABEL_MAX_LENGTH) => {
  const text = value?.trim().slice(0, max) ?? '';
  return text === '' ? null : text;
};

function cleanEnd(end: TravelEnd | null): TravelEnd | null {
  const label = cleanText(end?.label ?? null);
  if (end === null || label === null) return null;
  return { ...end, label, code: cleanText(end.code, 4)?.toUpperCase() ?? null };
}

const cleanLeg = (leg: TravelLeg): TravelLeg => ({
  ...leg,
  from: cleanEnd(leg.from),
  to: cleanEnd(leg.to),
  operator: cleanText(leg.operator),
  confirmationCode: cleanText(leg.confirmationCode, 40),
});

/** May this person write this journey: one they are on, or any as an Admin; a booking between stops also by anyone who may edit the plan. */
export const canWriteTravel = (
  trip: TripSpace,
  uid: string,
  travellerIds: readonly string[],
  direction: TravelDirection | null = null,
) =>
  isTripMember(trip, uid) &&
  (travellerIds.includes(uid) ||
    isTripAdmin(trip, uid) ||
    (direction === 'BETWEEN' && canEditExistingItem(trip, uid)));

function checkDraft(trip: TripSpace, draft: TravelDraft) {
  if (draft.direction !== 'BETWEEN' && draft.way === 'BOAT') {
    return 'A boat is only booked between two stops.';
  }
  if (
    draft.direction === 'BETWEEN' &&
    (draft.betweenStops === null ||
      (draft.way !== 'FLYING' && draft.way !== 'BOAT'))
  ) {
    return 'A booking between stops is a flight or a boat between two stops.';
  }
  if (draft.direction !== 'BETWEEN' && draft.betweenStops !== null) {
    return 'Only a booking between stops names two stops.';
  }
  if (draft.travellerIds.length === 0) return 'Pick who is travelling.';
  if (draft.travellerIds.length > TRAVEL_TRAVELLER_LIMIT) {
    return 'That is more travellers than one journey can hold.';
  }
  if (!draft.travellerIds.every((id) => isTripMember(trip, id))) {
    return 'Everyone on a journey needs to be on the trip.';
  }
  if (draft.legs.length > TRAVEL_LEG_LIMIT) {
    return `A journey can have up to ${TRAVEL_LEG_LIMIT} legs.`;
  }
  return null;
}

const newTravelRefOf = (tripId: string) =>
  doc(collection(db, 'apps', 'waypoint', 'trips', tripId, 'travelInfo'));

const toStored = (
  tripId: string,
  id: string,
  uid: string,
  draft: TravelDraft,
  existing: TravelInfo | null,
  now: number,
): TravelInfo => ({
  id,
  tripId,
  direction: draft.direction,
  way: draft.way,
  travellerIds: Array.from(new Set(draft.travellerIds)),
  legs: draft.legs.map(cleanLeg),
  betweenStops: draft.direction === 'BETWEEN' ? draft.betweenStops : null,
  createdBy: existing?.createdBy ?? uid,
  createdAt: existing?.createdAt ?? now,
  lastEditedAt: now,
});

interface SaveTravelInput {
  uid: string;
  trip: TripSpace;
  draft: TravelDraft;
  /** The stored journey when editing, so its people and author are checked as they were. */
  existing: TravelInfo | null;
}

/** Adds or replaces one journey (a way there or a way home). */
export const saveTravelInfo = createAsyncThunk<
  TravelInfo,
  SaveTravelInput,
  { rejectValue: string }
>(
  'waypoint/travelInfo/save',
  async ({ uid, trip, draft, existing }, { rejectWithValue }) => {
    const isAllowed =
      canWriteTravel(trip, uid, draft.travellerIds, draft.direction) &&
      (existing === null ||
        canWriteTravel(trip, uid, existing.travellerIds, existing.direction));
    if (!isAllowed) {
      return rejectWithValue(
        'You can change your own travel, or anyone’s as an Admin.',
      );
    }
    const error = checkDraft(trip, draft);
    if (error) return rejectWithValue(error);

    const ref =
      existing === null
        ? newTravelRefOf(trip.id)
        : travelRefOf(trip.id, existing.id);
    const travelInfo = toStored(
      trip.id,
      ref.id,
      uid,
      draft,
      existing,
      Date.now(),
    );
    try {
      await setDoc(ref, travelInfo);
    } catch (writeError) {
      return rejectWithValue(
        getErrorMessage(writeError, 'Unable to save this travel.'),
      );
    }
    return travelInfo;
  },
);

export const deleteTravelInfo = createAsyncThunk<
  void,
  { uid: string; trip: TripSpace; travelInfo: TravelInfo },
  { rejectValue: string }
>(
  'waypoint/travelInfo/delete',
  async ({ uid, trip, travelInfo }, { rejectWithValue }) => {
    if (
      !canWriteTravel(trip, uid, travelInfo.travellerIds, travelInfo.direction)
    ) {
      return rejectWithValue(
        'You can remove your own travel, or anyone’s as an Admin.',
      );
    }
    try {
      await deleteDoc(travelRefOf(trip.id, travelInfo.id));
    } catch (writeError) {
      return rejectWithValue(
        getErrorMessage(writeError, 'Unable to remove this travel.'),
      );
    }
    return undefined;
  },
);

interface LeaveTravelInput {
  uid: string;
  trip: TripSpace;
  travelInfo: TravelInfo;
  /** The person's own journey, started in the same write, or null to only step off. */
  replacement: TravelDraft | null;
}

/** Takes the person off a journey they share, leaving the others on it. */
export const leaveTravelInfo = createAsyncThunk<
  TravelInfo | null,
  LeaveTravelInput,
  { rejectValue: string }
>(
  'waypoint/travelInfo/leave',
  async ({ uid, trip, travelInfo, replacement }, { rejectWithValue }) => {
    const remaining = travelInfo.travellerIds.filter((id) => id !== uid);
    if (
      !isTripMember(trip, uid) ||
      !travelInfo.travellerIds.includes(uid) ||
      remaining.length === 0
    ) {
      return rejectWithValue('You can only step off travel you share.');
    }
    const draft =
      replacement === null
        ? null
        : { ...replacement, id: null, travellerIds: [uid] };
    const error = draft === null ? null : checkDraft(trip, draft);
    if (error) return rejectWithValue(error);

    const now = Date.now();
    const batch = writeBatch(db);
    batch.update(travelRefOf(trip.id, travelInfo.id), {
      travellerIds: remaining,
      lastEditedAt: now,
    });
    const ref = draft === null ? null : newTravelRefOf(trip.id);
    const created =
      draft === null || ref === null
        ? null
        : toStored(trip.id, ref.id, uid, draft, null, now);
    if (ref !== null && created !== null) batch.set(ref, created);
    try {
      await batch.commit();
    } catch (writeError) {
      return rejectWithValue(
        getErrorMessage(writeError, 'Unable to update this travel.'),
      );
    }
    return created;
  },
);

interface JoinTravelInput {
  uid: string;
  trip: TripSpace;
  /** The journey to join. */
  travelInfo: TravelInfo;
  /** Who joins it: the person themselves, or anyone for an Admin. */
  travellerId: string;
  /** Their journey in the same direction, left in the same write. */
  own: TravelInfo | null;
}

/** Puts someone on a journey already planned (the same flight or car), taking them off their own one in the same write. */
export const joinTravelInfo = createAsyncThunk<
  void,
  JoinTravelInput,
  { rejectValue: string }
>(
  'waypoint/travelInfo/join',
  async ({ uid, trip, travelInfo, travellerId, own }, { rejectWithValue }) => {
    const isAllowed =
      isTripMember(trip, uid) &&
      isTripMember(trip, travellerId) &&
      (uid === travellerId || isTripAdmin(trip, uid));
    if (!isAllowed) {
      return rejectWithValue(
        'You can join travel yourself, or add anyone as an Admin.',
      );
    }
    if (travelInfo.travellerIds.includes(travellerId)) return undefined;
    if (travelInfo.travellerIds.length >= TRAVEL_TRAVELLER_LIMIT) {
      return rejectWithValue(
        'That is more travellers than one journey can hold.',
      );
    }
    const isOwnSame =
      own === null ||
      (own.id !== travelInfo.id &&
        own.direction === travelInfo.direction &&
        own.travellerIds.includes(travellerId));
    if (!isOwnSame) return rejectWithValue('Unable to join this travel.');

    const now = Date.now();
    const batch = writeBatch(db);
    batch.update(travelRefOf(trip.id, travelInfo.id), {
      travellerIds: arrayUnion(travellerId),
      lastEditedAt: now,
    });
    if (own !== null) {
      const remaining = own.travellerIds.filter((id) => id !== travellerId);
      if (remaining.length === 0) {
        batch.delete(travelRefOf(trip.id, own.id));
      } else {
        batch.update(travelRefOf(trip.id, own.id), {
          travellerIds: remaining,
          lastEditedAt: now,
        });
      }
    }
    try {
      await batch.commit();
    } catch (writeError) {
      return rejectWithValue(
        getErrorMessage(writeError, 'Unable to join this travel.'),
      );
    }
    return undefined;
  },
);

const eventRefOf = (tripId: string, eventId: string) =>
  doc(db, 'apps', 'waypoint', 'trips', tripId, 'events', eventId);

const toBookedLeg = (
  travelInfo: Pick<TravelInfo, 'way' | 'id'>,
  fromEventId: string,
): StoredLeg => ({
  mode: getBookedMode(travelInfo),
  fromEventId,
  typedMinutes: null,
  travelInfoId: travelInfo.id,
});

interface SaveBetweenInput {
  uid: string;
  trip: TripSpace;
  draft: TravelDraft;
  existing: TravelInfo | null;
  /** Ignored: a new booking points the later stop's leg (the draft's `toEventId`) at itself in the same batch. */
  linksLegOf?: string | null;
}

/** Adds or edits a flight or boat between two stops; a new one is written with the later stop's leg in one batch. */
export const saveBetweenBooking = createAsyncThunk<
  TravelInfo,
  SaveBetweenInput,
  { rejectValue: string }
>(
  'waypoint/travelInfo/saveBetween',
  async ({ uid, trip, draft, existing }, { rejectWithValue }) => {
    const isAllowed =
      draft.direction === 'BETWEEN' &&
      canWriteTravel(trip, uid, draft.travellerIds, 'BETWEEN') &&
      (existing === null ||
        canWriteTravel(trip, uid, existing.travellerIds, existing.direction));
    if (!isAllowed) {
      return rejectWithValue(
        'You can change a booking between stops if you can edit the plan.',
      );
    }
    const error = checkDraft(trip, draft);
    if (error) return rejectWithValue(error);

    const ref =
      existing === null
        ? newTravelRefOf(trip.id)
        : travelRefOf(trip.id, existing.id);
    const travelInfo = toStored(
      trip.id,
      ref.id,
      uid,
      draft,
      existing,
      Date.now(),
    );
    const batch = writeBatch(db);
    batch.set(ref, travelInfo);
    if (existing === null && travelInfo.betweenStops !== null) {
      batch.update(eventRefOf(trip.id, travelInfo.betweenStops.toEventId), {
        travelFromPrevious: toBookedLeg(
          travelInfo,
          travelInfo.betweenStops.fromEventId,
        ),
        viaStayMinutes: null,
      });
    }
    try {
      await batch.commit();
    } catch (writeError) {
      return rejectWithValue(
        getErrorMessage(writeError, 'Unable to save this booking.'),
      );
    }
    return travelInfo;
  },
);

interface ReattachInput {
  uid: string;
  trip: TripSpace;
  travelInfo: TravelInfo;
  fromEventId: string;
  toEventId: string;
}

/** Puts a booking back between two stops: its journey and the later stop's leg change together. */
export const reattachBetweenBooking = createAsyncThunk<
  void,
  ReattachInput,
  { rejectValue: string }
>(
  'waypoint/travelInfo/reattachBetween',
  async (
    { uid, trip, travelInfo, fromEventId, toEventId },
    { rejectWithValue },
  ) => {
    if (
      travelInfo.direction !== 'BETWEEN' ||
      !canWriteTravel(trip, uid, travelInfo.travellerIds, 'BETWEEN')
    ) {
      return rejectWithValue(
        'You can fix a booking between stops if you can edit the plan.',
      );
    }
    const batch = writeBatch(db);
    batch.update(travelRefOf(trip.id, travelInfo.id), {
      betweenStops: { fromEventId, toEventId },
      lastEditedAt: Date.now(),
    });
    batch.update(eventRefOf(trip.id, toEventId), {
      travelFromPrevious: toBookedLeg(travelInfo, fromEventId),
      viaStayMinutes: null,
    });
    try {
      await batch.commit();
    } catch (writeError) {
      return rejectWithValue(
        getErrorMessage(writeError, 'Unable to fix this booking.'),
      );
    }
    return undefined;
  },
);

interface UndoReattachInput {
  uid: string;
  trip: TripSpace;
  travelInfo: TravelInfo;
  toEventId: string;
  previousLeg: StoredLeg | null;
  previousViaStayMinutes: number | null;
}

/** Takes a booking back to where it was before a fix: its stops and the later stop's leg change together. */
export const undoReattachBetweenBooking = createAsyncThunk<
  void,
  UndoReattachInput,
  { rejectValue: string }
>(
  'waypoint/travelInfo/undoReattachBetween',
  async (
    { uid, trip, travelInfo, toEventId, previousLeg, previousViaStayMinutes },
    { rejectWithValue },
  ) => {
    if (!canWriteTravel(trip, uid, travelInfo.travellerIds, 'BETWEEN')) {
      return rejectWithValue('You can undo this if you can edit the plan.');
    }
    const batch = writeBatch(db);
    batch.update(travelRefOf(trip.id, travelInfo.id), {
      betweenStops: travelInfo.betweenStops,
      lastEditedAt: Date.now(),
    });
    batch.update(eventRefOf(trip.id, toEventId), {
      travelFromPrevious: previousLeg,
      viaStayMinutes: previousViaStayMinutes,
    });
    try {
      await batch.commit();
    } catch (writeError) {
      return rejectWithValue(
        getErrorMessage(writeError, 'Unable to undo that.'),
      );
    }
    return undefined;
  },
);

interface DeleteBetweenInput {
  uid: string;
  trip: TripSpace;
  travelInfo: TravelInfo;
  /** A stop whose leg still rides this booking: its leg goes back to the usual way in the same batch. */
  clearsLegOf: string | null;
}

/** Removes a booking between stops, and the leg that rode it. */
export const deleteBetweenBooking = createAsyncThunk<
  void,
  DeleteBetweenInput,
  { rejectValue: string }
>(
  'waypoint/travelInfo/deleteBetween',
  async ({ uid, trip, travelInfo, clearsLegOf }, { rejectWithValue }) => {
    if (
      !canWriteTravel(trip, uid, travelInfo.travellerIds, travelInfo.direction)
    ) {
      return rejectWithValue(
        'You can remove a booking between stops if you can edit the plan.',
      );
    }
    const batch = writeBatch(db);
    batch.delete(travelRefOf(trip.id, travelInfo.id));
    if (clearsLegOf !== null) {
      batch.update(eventRefOf(trip.id, clearsLegOf), {
        travelFromPrevious: null,
        viaStayMinutes: null,
      });
    }
    try {
      await batch.commit();
    } catch (writeError) {
      return rejectWithValue(
        getErrorMessage(writeError, 'Unable to remove this booking.'),
      );
    }
    return undefined;
  },
);
