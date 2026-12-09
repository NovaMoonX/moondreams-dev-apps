import { createAsyncThunk } from '@reduxjs/toolkit';
import {
  collection,
  deleteDoc,
  doc,
  setDoc,
  writeBatch,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import { getErrorMessage } from '@/utils/errorUtils';
import type {
  TravelEnd,
  TravelInfo,
  TravelLeg,
  TripSpace,
} from '@apps/waypoint/types';
import { isTripAdmin, isTripMember } from '@apps/waypoint/utils/roleGuards';

/** What the flow hands over: everything but the bookkeeping, `id` null for a new journey. */
export type TravelDraft = Pick<
  TravelInfo,
  'direction' | 'way' | 'travellerIds' | 'legs'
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

/** May this person write this journey: one they are on, or any as an Admin. */
export const canWriteTravel = (
  trip: TripSpace,
  uid: string,
  travellerIds: readonly string[],
) =>
  isTripMember(trip, uid) &&
  (travellerIds.includes(uid) || isTripAdmin(trip, uid));

function checkDraft(trip: TripSpace, draft: TravelDraft) {
  if (draft.direction === 'BETWEEN' || draft.way === 'BOAT') {
    return 'That kind of travel is not available yet.';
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
  betweenStops: null,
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
      canWriteTravel(trip, uid, draft.travellerIds) &&
      (existing === null || canWriteTravel(trip, uid, existing.travellerIds));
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
    if (!canWriteTravel(trip, uid, travelInfo.travellerIds)) {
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
      travellerIds: [...travelInfo.travellerIds, travellerId],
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
