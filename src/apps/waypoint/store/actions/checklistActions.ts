import { createAsyncThunk } from '@reduxjs/toolkit';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type {
  ChecklistCategory,
  ChecklistDueRule,
  ChecklistItem,
  ExpenseLink,
  TripSpace,
} from '@apps/waypoint/types';
import { runHeldTransaction } from '@apps/waypoint/store/actions/heldTransaction';
import { PLAN_COLLECTIONS } from '@apps/waypoint/constants';
import { getErrorMessage } from '@/utils/errorUtils';
import { canEditExistingItem } from '@apps/waypoint/utils/roleGuards';

const CHECKLIST_COLLECTION = (tripId: string) =>
  collection(db, 'apps', 'waypoint', 'trips', tripId, 'checklist');

const getItemRef = (
  tripId: string,
  uid: string,
  itemId: string,
  isPrivate: boolean,
) =>
  isPrivate
    ? doc(db, 'apps', 'waypoint', 'personalChecklist', uid, 'items', itemId)
    : doc(db, 'apps', 'waypoint', 'trips', tripId, 'checklist', itemId);

interface CreateChecklistItemInput {
  tripId: string;
  uid: string;
  title: string;
  category: ChecklistCategory;
  customCategoryLabel: string | null;
  note: string | null;
  completeByDayIndex: number | null;
  assignedToUids: string[];
  /** Kept under the member's own uid: no one else sees it, and Overview never lists it. */
  isPrivate: boolean;
  /** The event, stay or rental this is a to-do for; ignored for a private item, which can't be linked. */
  linkedTo?: ExpenseLink | null;
  /** `BEFORE_EVENT` needs a `linkedTo` event and its day in `completeByDayIndex`; a private item is always a day to-do. */
  dueRule?: ChecklistDueRule | null;
}

/** A private to-do never follows an event; anything else keeps the rule it was given. */
const readDueRule = (
  completeByDayIndex: number | null,
  dueRule: ChecklistDueRule | null | undefined,
  isPrivate: boolean,
): ChecklistDueRule | null =>
  completeByDayIndex === null
    ? null
    : !isPrivate && dueRule === 'BEFORE_EVENT'
      ? 'BEFORE_EVENT'
      : 'DAY';

type NewChecklistItem = Omit<CreateChecklistItemInput, 'tripId' | 'uid'>;

const readNewItem = (
  tripId: string,
  uid: string,
  {
    title,
    category,
    customCategoryLabel,
    note,
    completeByDayIndex,
    assignedToUids,
    isPrivate,
    linkedTo = null,
    dueRule,
  }: NewChecklistItem,
  now: number,
): { ref: ReturnType<typeof doc>; item: ChecklistItem } | string => {
  const trimmedTitle = title.trim();
  const trimmedCustomLabel = customCategoryLabel?.trim() || null;

  if (!trimmedTitle) {
    return 'Checklist title is required.';
  }
  if (category === 'OTHER' && !trimmedCustomLabel) {
    return 'Enter a label for the custom category.';
  }

  const ref = isPrivate
    ? doc(collection(db, 'apps', 'waypoint', 'personalChecklist', uid, 'items'))
    : doc(CHECKLIST_COLLECTION(tripId));
  return {
    ref,
    item: {
      id: ref.id,
      tripId,
      title: trimmedTitle,
      category,
      customCategoryLabel: category === 'OTHER' ? trimmedCustomLabel : null,
      note: note?.trim() || null,
      completeByDayIndex,
      assignedToUids: isPrivate ? [] : [...new Set(assignedToUids)],
      isCompleted: false,
      markedCompletedByUid: null,
      markedCompletedAt: null,
      linkedTo: isPrivate ? null : linkedTo,
      dueRule: readDueRule(completeByDayIndex, dueRule, isPrivate),
      eventRemovedAt: null,
      createdBy: uid,
      createdAt: now,
      lastEditedAt: now,
    },
  };
};

export const createChecklistItem = createAsyncThunk<
  ChecklistItem,
  CreateChecklistItemInput,
  { rejectValue: string }
>(
  'waypoint/checklist/create',
  async ({ tripId, uid, ...values }, { rejectWithValue }) => {
    const read = readNewItem(tripId, uid, values, Date.now());
    if (typeof read === 'string') {
      return rejectWithValue(read);
    }
    await setDoc(read.ref, read.item);
    return read.item;
  },
);

const getTripRef = (tripId: string) =>
  doc(db, 'apps', 'waypoint', 'trips', tripId);

/** Several to-dos in one write, so a pasted list lands whole or not at all, with a new label saved to the trip in the same write. */
export const createChecklistItems = createAsyncThunk<
  ChecklistItem[],
  {
    tripId: string;
    uid: string;
    items: NewChecklistItem[];
    labelToSave: string | null;
  },
  { rejectValue: string }
>(
  'waypoint/checklist/createMany',
  async ({ tripId, uid, items, labelToSave }, { rejectWithValue }) => {
    const now = Date.now();
    const reads = items.map((values, index) =>
      readNewItem(tripId, uid, values, now + index),
    );
    const failure = reads.find((read) => typeof read === 'string');
    if (failure !== undefined) {
      return rejectWithValue(failure);
    }
    const ready = reads.filter((read) => typeof read !== 'string');
    const commit = (label: string | null) => {
      const batch = writeBatch(db);
      ready.forEach(({ ref, item }) => batch.set(ref, item));
      if (label !== null) {
        batch.update(getTripRef(tripId), {
          checklistLabels: arrayUnion(label),
        });
      }
      return batch.commit();
    };
    // Someone else can fill the trip's last label slot first; the to-dos still land.
    await commit(labelToSave).catch((error: unknown) =>
      labelToSave !== null &&
      (error as { code?: unknown } | null)?.code === 'permission-denied'
        ? commit(null)
        : Promise.reject(error),
    );
    return ready.map(({ item }) => item);
  },
);

/** Offers a label typed on an edited shared to-do to everyone. */
export const saveChecklistLabel = createAsyncThunk<
  void,
  { tripId: string; label: string }
>('waypoint/checklist/saveLabel', async ({ tripId, label }) => {
  await updateDoc(getTripRef(tripId), { checklistLabels: arrayUnion(label) });
});

/** Takes back what was just added (an Undo), private or shared, in one write. */
export const deleteChecklistItems = createAsyncThunk<
  void,
  { tripId: string; uid: string; itemIds: string[]; isPrivate: boolean },
  { rejectValue: string }
>(
  'waypoint/checklist/deleteMany',
  async ({ tripId, uid, itemIds, isPrivate }) => {
    const batch = writeBatch(db);
    itemIds.forEach((itemId) =>
      batch.delete(getItemRef(tripId, uid, itemId, isPrivate)),
    );
    await batch.commit();
  },
);

interface ToggleChecklistItemInput {
  tripId: string;
  itemId: string;
  uid: string;
  isCompleted: boolean;
  isPrivate: boolean;
}

interface UpdateChecklistItemInput {
  trip: TripSpace;
  uid: string;
  itemId: string;
  title: string;
  category: ChecklistCategory;
  customCategoryLabel: string | null;
  note: string | null;
  completeByDayIndex: number | null;
  assignedToUids: string[];
  isPrivate: boolean;
  dueRule?: ChecklistDueRule | null;
  /** Left as it is when `undefined`; `null` unlinks. */
  linkedTo?: ExpenseLink | null;
}

export const updateChecklistItem = createAsyncThunk<
  void,
  UpdateChecklistItemInput,
  { rejectValue: string }
>(
  'waypoint/checklist/update',
  async (
    {
      trip,
      uid,
      itemId,
      title,
      category,
      customCategoryLabel,
      note,
      completeByDayIndex,
      assignedToUids,
      isPrivate,
      dueRule,
      linkedTo,
    },
    { rejectWithValue },
  ) => {
    if (!isPrivate && !canEditExistingItem(trip, uid)) {
      return rejectWithValue(
        'You do not have permission to edit checklist items.',
      );
    }
    const trimmedTitle = title.trim();
    const trimmedCustomLabel = customCategoryLabel?.trim() || null;

    if (!trimmedTitle) {
      return rejectWithValue('Checklist title is required.');
    }
    if (category === 'OTHER' && !trimmedCustomLabel) {
      return rejectWithValue('Enter a label for the custom category.');
    }

    await updateDoc(getItemRef(trip.id, uid, itemId, isPrivate), {
      title: trimmedTitle,
      category,
      customCategoryLabel: category === 'OTHER' ? trimmedCustomLabel : null,
      note: note?.trim() || null,
      completeByDayIndex,
      dueRule: readDueRule(completeByDayIndex, dueRule, isPrivate),
      ...(linkedTo === undefined
        ? {}
        : { linkedTo: isPrivate ? null : linkedTo, eventRemovedAt: null }),
      assignedToUids: isPrivate ? [] : [...new Set(assignedToUids)],
      lastEditedAt: Date.now(),
    });
  },
);

interface DeleteChecklistItemInput {
  trip: TripSpace;
  uid: string;
  itemId: string;
  isPrivate: boolean;
}

export const deleteChecklistItem = createAsyncThunk<
  void,
  DeleteChecklistItemInput,
  { rejectValue: string }
>(
  'waypoint/checklist/delete',
  async ({ trip, uid, itemId, isPrivate }, { rejectWithValue }) => {
    if (!isPrivate && !canEditExistingItem(trip, uid)) {
      return rejectWithValue(
        'You do not have permission to delete checklist items.',
      );
    }
    await deleteDoc(getItemRef(trip.id, uid, itemId, isPrivate));
  },
);

export const toggleChecklistItem = createAsyncThunk<
  void,
  ToggleChecklistItemInput,
  { rejectValue: string }
>(
  'waypoint/checklist/toggle',
  async ({ tripId, itemId, uid, isCompleted, isPrivate }) => {
    await updateDoc(getItemRef(tripId, uid, itemId, isPrivate), {
      isCompleted,
      markedCompletedByUid: isCompleted ? uid : null,
      markedCompletedAt: isCompleted ? Date.now() : null,
      lastEditedAt: Date.now(),
    });
  },
);

interface LinkChecklistItemsInput {
  tripId: string;
  itemIds: string[];
  link: ExpenseLink;
}

/** Links shared items to a plan, aborting if someone linked one elsewhere meanwhile; a link to a deleted plan counts as free. */
export const linkChecklistItems = createAsyncThunk<
  void,
  LinkChecklistItemsInput,
  { rejectValue: string }
>(
  'waypoint/checklist/link',
  async ({ tripId, itemIds, link }, { rejectWithValue }) => {
    try {
      await runHeldTransaction(tripId, async (transaction) => {
        const itemRefs = itemIds.map((itemId) =>
          doc(CHECKLIST_COLLECTION(tripId), itemId),
        );
        const snapshots = await Promise.all(
          itemRefs.map((itemRef) => transaction.get(itemRef)),
        );
        const currentLinks = snapshots.map((snapshot) => {
          if (!snapshot.exists()) {
            throw new Error('One of those to-dos was removed.');
          }
          return (snapshot.data() as Partial<ChecklistItem>).linkedTo ?? null;
        });
        const targets = await Promise.all(
          currentLinks.map((current) =>
            current && (current.kind !== link.kind || current.id !== link.id)
              ? transaction.get(
                  doc(
                    db,
                    'apps',
                    'waypoint',
                    'trips',
                    tripId,
                    PLAN_COLLECTIONS[current.kind],
                    current.id,
                  ),
                )
              : null,
          ),
        );
        if (targets.some((target) => target?.exists())) {
          throw new Error(
            'One of those to-dos was just linked to something else.',
          );
        }
        const lastEditedAt = Date.now();
        itemRefs.forEach((itemRef) =>
          transaction.update(itemRef, { linkedTo: link, lastEditedAt }),
        );
      });
    } catch (error) {
      return rejectWithValue(getErrorMessage(error, 'Please try again.'));
    }
  },
);

/** Unlinks only the to-dos still linked to this plan, so a link someone just moved elsewhere is left alone. */
export const unlinkChecklistItems = createAsyncThunk<
  void,
  { tripId: string; itemIds: string[]; link: ExpenseLink },
  { rejectValue: string }
>(
  'waypoint/checklist/unlink',
  async ({ tripId, itemIds, link }, { rejectWithValue }) => {
    try {
      await runHeldTransaction(tripId, async (transaction) => {
        const itemRefs = itemIds.map((itemId) =>
          doc(CHECKLIST_COLLECTION(tripId), itemId),
        );
        const snapshots = await Promise.all(
          itemRefs.map((itemRef) => transaction.get(itemRef)),
        );
        const lastEditedAt = Date.now();
        snapshots.forEach((snapshot, index) => {
          const current = snapshot.exists()
            ? ((snapshot.data() as Partial<ChecklistItem>).linkedTo ?? null)
            : null;
          if (current && current.kind === link.kind && current.id === link.id) {
            transaction.update(itemRefs[index], {
              linkedTo: null,
              lastEditedAt,
            });
          }
        });
      });
    } catch (error) {
      return rejectWithValue(getErrorMessage(error, 'Please try again.'));
    }
  },
);

interface SyncEventBookingsInput {
  tripId: string;
  eventId: string;
  /** Every to-do that should end up linked to the event. */
  picked: string[];
  /** The ones that were linked when the form opened; only these can be unlinked, so a link added meanwhile survives. */
  initial: string[];
}

/** Makes an event's linked to-dos the picked ones. Link and unlink are tried separately; `message` is set when either failed. */
export const syncEventBookings = createAsyncThunk<
  { linked: boolean; message: string | null },
  SyncEventBookingsInput
>(
  'waypoint/checklist/syncBookings',
  async ({ tripId, eventId, picked, initial }, { dispatch }) => {
    const link: ExpenseLink = { kind: 'EVENT', id: eventId };
    const toLink = picked.filter((itemId) => !initial.includes(itemId));
    const toUnlink = initial.filter((itemId) => !picked.includes(itemId));
    const attempt = async (
      action: () => Promise<unknown>,
      shouldRun: boolean,
    ) => {
      if (!shouldRun) {
        return null;
      }
      try {
        await action();
        return null;
      } catch (error) {
        return getErrorMessage(error, 'Please try again.');
      }
    };
    const linkMessage = await attempt(
      () =>
        dispatch(
          linkChecklistItems({ tripId, itemIds: toLink, link }),
        ).unwrap(),
      toLink.length > 0,
    );
    const unlinkMessage = await attempt(
      () =>
        dispatch(
          unlinkChecklistItems({ tripId, itemIds: toUnlink, link }),
        ).unwrap(),
      toUnlink.length > 0,
    );
    return {
      linked: picked.length > 0 && linkMessage === null,
      message: linkMessage ?? unlinkMessage,
    };
  },
);
