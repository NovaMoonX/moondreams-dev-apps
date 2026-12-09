import { createAsyncThunk } from '@reduxjs/toolkit';
import {
  arrayUnion,
  collection,
  doc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import {
  buildExpenseDocument,
  type CreateExpenseInput,
} from '@apps/waypoint/store/actions/expenseActions';
import { runHeldTransaction } from '@apps/waypoint/store/actions/heldTransaction';
import type {
  Stay,
  StayChangeSnapshot,
  StayFieldChange,
  TripIdea,
  TripSpace,
} from '@apps/waypoint/types';
import { compareDayTime } from '@/utils/dayTimeUtils';
import {
  canCreateItem,
  canEditExistingItem,
  isTripActive,
} from '@apps/waypoint/utils/roleGuards';
import { getStayPrice } from '@apps/waypoint/utils/stayCandidate';
import { getStayTime, isRelativeTrip } from '@apps/waypoint/utils/tripTime';

export type StayFields = Omit<
  Stay,
  'id' | 'tripId' | 'createdBy' | 'createdAt' | 'lastEditedAt'
>;

interface CreateStayInput {
  uid: string;
  trip: TripSpace;
  stay: StayFields;
}

interface UpdateStayInput {
  uid: string;
  trip: TripSpace;
  stayId: string;
  stay: StayFields;
  previousStay: Stay;
}

const ABSOLUTE_TRACKED_FIELDS = ['checkInAt', 'checkOutAt'] as const;
const RELATIVE_TRACKED_FIELDS = [
  'checkInDayIndex',
  'checkInTime',
  'checkOutDayIndex',
  'checkOutTime',
] as const;

function buildStayChangeSnapshot(
  trip: TripSpace,
  previousStay: Stay,
  nextStay: StayFields,
  uid: string,
): StayChangeSnapshot | null {
  const now = Date.now();
  const trackedFields: readonly StayFieldChange['field'][] = isRelativeTrip(
    trip,
  )
    ? RELATIVE_TRACKED_FIELDS
    : ABSOLUTE_TRACKED_FIELDS;
  const changes: StayFieldChange[] = trackedFields
    .filter(
      (field) => (previousStay[field] ?? null) !== (nextStay[field] ?? null),
    )
    .map((field) => ({
      field,
      previousValue: previousStay[field] ?? null,
      changedBy: uid,
      changedAt: now,
    }));

  if (changes.length === 0) {
    return null;
  }

  return { changes, latestChangedBy: uid, latestChangedAt: now };
}

interface DeleteStayInput {
  uid: string;
  trip: TripSpace;
  stayId: string;
}

function buildStayDocument(
  uid: string,
  trip: TripSpace,
  stayRef: DocumentReference,
  stay: StayFields,
  now: number,
): Stay {
  return {
    ...stay,
    id: stayRef.id,
    tripId: trip.id,
    name: stay.name.trim(),
    address: stay.address.trim(),
    checkInTimezone: stay.checkInTimezone?.trim() || null,
    confirmationCode: stay.confirmationCode?.trim() || null,
    notes: stay.notes?.trim() || null,
    linkUrl: stay.linkUrl?.trim() || null,
    linkPreview: stay.linkUrl?.trim() ? stay.linkPreview : null,
    changeHistory: [],
    seenBy: { [uid]: now },
    historyBatchId: null,
    historyBatchKind: null,
    historyRelatedId: null,
    createdBy: uid,
    createdAt: now,
    lastEditedAt: now,
  };
}

export const createStay = createAsyncThunk<
  Stay,
  CreateStayInput,
  { rejectValue: string }
>('waypoint/stays/create', async ({ uid, trip, stay }, { rejectWithValue }) => {
  if (!canCreateItem(trip, uid)) {
    return rejectWithValue('You do not have permission to add stays.');
  }
  if (!stay.name.trim() || !stay.address.trim()) {
    return rejectWithValue('Stay name and address are required.');
  }
  const validationError = validateStayTimes(trip, stay);
  if (validationError) {
    return rejectWithValue(validationError);
  }

  const stayRef = doc(
    collection(db, 'apps', 'waypoint', 'trips', trip.id, 'stays'),
  );
  const createdStay = buildStayDocument(uid, trip, stayRef, stay, Date.now());

  await setDoc(stayRef, createdStay);
  return createdStay;
});

interface BookStayIdeaInput {
  uid: string;
  trip: TripSpace;
  idea: TripIdea;
  stay: StayFields;
  priceExpense: {
    amountMinor: number;
    currency: string;
    memberIds: string[];
  } | null;
}

export const bookStayIdea = createAsyncThunk<
  Stay,
  BookStayIdeaInput,
  { rejectValue: string }
>(
  'waypoint/stays/bookIdea',
  async ({ uid, trip, idea, stay, priceExpense }, { rejectWithValue }) => {
    if (!canCreateItem(trip, uid)) {
      return rejectWithValue('You do not have permission to add stays.');
    }
    const validationError = validateStay(trip, stay);
    if (validationError) {
      return rejectWithValue(validationError);
    }

    const tripRef = ['apps', 'waypoint', 'trips', trip.id] as const;
    const ideaRef = doc(db, ...tripRef, 'ideas', idea.id);
    const stayRef = doc(collection(db, ...tripRef, 'stays'));
    const expenseRef = doc(collection(db, ...tripRef, 'expenses'));
    const now = Date.now();
    const bookedStay = buildStayDocument(uid, trip, stayRef, stay, now);

    try {
      await runHeldTransaction(trip.id, async (transaction) => {
        const ideaSnapshot = await transaction.get(ideaRef);
        if (!ideaSnapshot.exists()) {
          throw new Error('This stay idea was removed.');
        }
        const latest = ideaSnapshot.data() as TripIdea;
        const earlierStayId = latest.convertedToEntityId ?? null;
        if (
          latest.stay?.candidate.pickedAt != null &&
          earlierStayId !== null &&
          (
            await transaction.get(doc(db, ...tripRef, 'stays', earlierStayId))
          ).exists()
        ) {
          throw new Error('Someone already booked this one.');
        }
        if (
          priceExpense !== null &&
          (latest.stay === null ||
            getStayPrice(trip, latest.stay)?.totalMinor !==
              priceExpense.amountMinor)
        ) {
          throw new Error('The price just changed. Check it and save again.');
        }

        transaction.set(stayRef, bookedStay);
        transaction.update(ideaRef, {
          convertedToEntityId: stayRef.id,
          'stay.candidate.pickedAt': now,
        });
        if (priceExpense !== null) {
          const expenseInput: CreateExpenseInput = {
            uid,
            tripId: trip.id,
            memberIds: priceExpense.memberIds,
            title: bookedStay.name,
            amount: priceExpense.amountMinor / 100,
            amountMin: null,
            amountMax: null,
            currency: priceExpense.currency,
            payerUid: uid,
            status: 'EXPECTED',
            dayIndex: bookedStay.checkInDayIndex,
            category: 'LODGING',
            customCategoryLabel: null,
            note: null,
            groupLabel: null,
            isPerPerson: false,
            linkedTo: { kind: 'STAY', id: stayRef.id },
            split: {
              targetType: 'EVERYONE_CURRENT',
              targetMemberIds: priceExpense.memberIds,
            },
          };
          transaction.set(
            expenseRef,
            buildExpenseDocument(expenseInput, expenseRef, now),
          );
        }
      });
    } catch (bookingError) {
      return rejectWithValue(
        bookingError instanceof Error
          ? bookingError.message
          : 'Unable to book this stay.',
      );
    }
    return bookedStay;
  },
);

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function validateStayTimes(trip: TripSpace, stay: StayFields) {
  const message = 'Choose valid check-in and check-out times.';
  if (!isRelativeTrip(trip)) {
    const { checkInAt, checkOutAt, plannedArrivalAt, plannedDepartureAt } =
      stay;
    const isValid =
      checkInAt !== null &&
      checkOutAt !== null &&
      plannedArrivalAt !== null &&
      plannedDepartureAt !== null &&
      [checkInAt, checkOutAt, plannedArrivalAt, plannedDepartureAt].every(
        Number.isFinite,
      ) &&
      checkOutAt > checkInAt &&
      plannedDepartureAt > plannedArrivalAt;
    return isValid ? null : message;
  }

  const { checkIn, checkOut, plannedArrival, plannedDeparture } = getStayTime(
    trip,
    stay,
  );
  const points = [checkIn, checkOut, plannedArrival, plannedDeparture];
  const hasEveryPoint = points.every(
    (point) =>
      point.dayIndex !== null &&
      point.time !== null &&
      TIME_PATTERN.test(point.time),
  );
  if (!hasEveryPoint) {
    return message;
  }

  const asDayTime = (point: (typeof points)[number]) => ({
    day: point.dayIndex as number,
    time: point.time as string,
  });
  const isOrdered =
    compareDayTime(asDayTime(checkOut), asDayTime(checkIn)) > 0 &&
    compareDayTime(asDayTime(plannedDeparture), asDayTime(plannedArrival)) > 0;
  return isOrdered ? null : message;
}

function validateStay(trip: TripSpace, stay: StayFields) {
  if (!stay.name.trim() || !stay.address.trim()) {
    return 'Stay name and address are required.';
  }
  return validateStayTimes(trip, stay);
}

export const updateStay = createAsyncThunk<
  StayFields,
  UpdateStayInput,
  { rejectValue: string }
>(
  'waypoint/stays/update',
  async ({ uid, trip, stayId, stay, previousStay }, { rejectWithValue }) => {
    if (!canEditExistingItem(trip, uid)) {
      return rejectWithValue('You do not have permission to edit stays.');
    }
    const validationError = validateStay(trip, stay);
    if (validationError) {
      return rejectWithValue(validationError);
    }

    const stayRef = doc(
      db,
      'apps',
      'waypoint',
      'trips',
      trip.id,
      'stays',
      stayId,
    );
    const newSnapshot = isTripActive(trip)
      ? buildStayChangeSnapshot(trip, previousStay, stay, uid)
      : null;
    // `seenBy` and `changeHistory` change independently of this form, so the cached copies
    // are never written back — history is appended server-side instead.
    const editableFields = Object.fromEntries(
      Object.entries(stay).filter(
        ([key]) => key !== 'seenBy' && key !== 'changeHistory',
      ),
    );
    const changes = {
      ...getMissingStayFields(previousStay),
      ...editableFields,
      id: stayId,
      tripId: trip.id,
      name: stay.name.trim(),
      address: stay.address.trim(),
      checkInTimezone: stay.checkInTimezone?.trim() || null,
      confirmationCode: stay.confirmationCode?.trim() || null,
      notes: stay.notes?.trim() || null,
      linkUrl: stay.linkUrl?.trim() || null,
      linkPreview: stay.linkUrl?.trim() ? stay.linkPreview : null,
      ...(newSnapshot ? { changeHistory: arrayUnion(newSnapshot) } : {}),
      historyBatchId: null,
      historyBatchKind: null,
      historyRelatedId: null,
      lastEditedAt: Date.now(),
    };

    await updateDoc(stayRef, changes);
    return stay;
  },
);

// The rule validates the whole merged document, so a stay saved before these
// fields existed needs them written alongside any partial update.
export function getMissingStayFields(stay: Stay): Partial<Stay> {
  const defaults: Partial<Stay> = {
    stayType: 'OTHER',
    checkInTimezone: null,
    plannedArrivalAt: stay.checkInAt ?? null,
    plannedDepartureAt: stay.checkOutAt ?? null,
    checkInDayIndex: null,
    checkInTime: null,
    checkOutDayIndex: null,
    checkOutTime: null,
    plannedArrivalDayIndex: null,
    plannedArrivalTime: null,
    plannedDepartureDayIndex: null,
    plannedDepartureTime: null,
    confirmationCode: null,
    place: null,
    linkUrl: null,
    linkPreview: null,
    changeHistory: [],
    seenBy: {},
    historyBatchId: null,
    historyBatchKind: null,
    historyRelatedId: null,
  };
  const missing = Object.fromEntries(
    Object.entries(defaults).filter(([key]) => !(key in stay)),
  ) as Partial<Stay>;
  return missing;
}

interface UpdateStayNotesInput {
  uid: string;
  trip: TripSpace;
  stay: Stay;
  notes: string;
}

export const updateStayNotes = createAsyncThunk<
  Stay,
  UpdateStayNotesInput,
  { rejectValue: string }
>(
  'waypoint/stays/updateNotes',
  async ({ uid, trip, stay, notes }, { rejectWithValue }) => {
    if (!canEditExistingItem(trip, uid)) {
      return rejectWithValue('You do not have permission to edit this stay.');
    }

    const changes = {
      ...getMissingStayFields(stay),
      notes: notes.trim() || null,
      lastEditedAt: Date.now(),
    };
    await updateDoc(
      doc(db, 'apps', 'waypoint', 'trips', trip.id, 'stays', stay.id),
      changes,
    );
    return { ...stay, ...changes };
  },
);

export const deleteStay = createAsyncThunk<
  string,
  DeleteStayInput,
  { rejectValue: string }
>(
  'waypoint/stays/delete',
  async ({ uid, trip, stayId }, { rejectWithValue }) => {
    if (!canEditExistingItem(trip, uid)) {
      return rejectWithValue('You do not have permission to delete stays.');
    }
    const tripRef = ['apps', 'waypoint', 'trips', trip.id] as const;
    const pickedIdeas = await getDocs(
      query(
        collection(db, ...tripRef, 'ideas'),
        where('convertedToEntityId', '==', stayId),
      ),
    );
    const batch = writeBatch(db);
    batch.delete(doc(db, ...tripRef, 'stays', stayId));
    pickedIdeas.docs
      .filter((ideaDoc) => ideaDoc.data().stay != null)
      .forEach((ideaDoc) =>
        batch.update(ideaDoc.ref, {
          convertedToEntityId: null,
          'stay.candidate.pickedAt': null,
        }),
      );
    await batch.commit();
    return stayId;
  },
);

interface MarkStaySeenInput {
  uid: string;
  trip: TripSpace;
  stayId: string;
}

export const markStaySeen = createAsyncThunk<
  void,
  MarkStaySeenInput,
  { rejectValue: string }
>('waypoint/stays/markSeen', async ({ uid, trip, stayId }) => {
  const stayRef = doc(
    db,
    'apps',
    'waypoint',
    'trips',
    trip.id,
    'stays',
    stayId,
  );
  await runHeldTransaction(trip.id, async (transaction) => {
    const snapshot = await transaction.get(stayRef);
    if (!snapshot.exists()) {
      return;
    }
    const seenBy = (snapshot.data().seenBy ?? {}) as Record<string, number>;
    transaction.update(stayRef, { seenBy: { ...seenBy, [uid]: Date.now() } });
  });
});
