import { createAsyncThunk } from '@reduxjs/toolkit';
import { doc, type Transaction } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { CompareCriterion, CompareMark } from '@/lib/compare/types';
import { generateUuid } from '@/utils';
import { runHeldTransaction } from '@apps/waypoint/store/actions/heldTransaction';
import type { StayCriterion, TripSpace } from '@apps/waypoint/types';
import { isTripMember } from '@apps/waypoint/utils/roleGuards';
import {
  canAddStayCriteria,
  MAX_STAY_CRITERIA,
} from '@apps/waypoint/utils/stayCriteria';

export type StayCriterionFields = Pick<
  CompareCriterion,
  'text' | 'tier' | 'kind' | 'factKey' | 'limit' | 'place'
>;

const NO_PERMISSION =
  'Only people who can edit this trip can change what matters.';
const GONE = 'That one is already gone.';

const getTripRef = (tripId: string) =>
  doc(db, 'apps', 'waypoint', 'trips', tripId);

const byOrder = (a: StayCriterion, b: StayCriterion) => a.order - b.order;

const writeCriteria = (
  transaction: Transaction,
  tripId: string,
  stayCriteria: StayCriterion[],
) =>
  transaction.update(getTripRef(tripId), {
    stayCriteria: [...stayCriteria].sort(byOrder),
    lastEditedAt: Date.now(),
  });

const readCriteria = async (transaction: Transaction, tripId: string) => {
  const snapshot = await transaction.get(getTripRef(tripId));
  if (!snapshot.exists()) throw new Error('This trip is no longer there.');
  return (snapshot.data().stayCriteria ?? []) as StayCriterion[];
};

interface AddStayCriterionInput {
  uid: string;
  trip: TripSpace;
  fields: StayCriterionFields;
}

export const addStayCriterion = createAsyncThunk<
  StayCriterion,
  AddStayCriterionInput,
  { rejectValue: string }
>(
  'waypoint/stayCriteria/add',
  async ({ uid, trip, fields }, { rejectWithValue }) => {
    if (!canAddStayCriteria(trip, uid)) return rejectWithValue(NO_PERMISSION);
    if (fields.text.trim() === '') {
      return rejectWithValue('Write what matters first.');
    }
    return runHeldTransaction(trip.id, async (transaction) => {
      const current = await readCriteria(transaction, trip.id);
      if (current.length >= MAX_STAY_CRITERIA) {
        throw new Error(
          "That's 12, the most a trip keeps. Remove one to add another.",
        );
      }
      const now = Date.now();
      const created: StayCriterion = {
        ...fields,
        text: fields.text.trim().slice(0, 80),
        id: generateUuid(),
        order: Math.max(-1, ...current.map((criterion) => criterion.order)) + 1,
        createdBy: uid,
        createdAt: now,
        lastEditedAt: now,
      };
      writeCriteria(transaction, trip.id, [...current, created]);
      return created;
    });
  },
);

interface UpdateStayCriterionInput {
  uid: string;
  trip: TripSpace;
  criterionId: string;
  changes: Partial<StayCriterionFields>;
}

export const updateStayCriterion = createAsyncThunk<
  void,
  UpdateStayCriterionInput,
  { rejectValue: string }
>(
  'waypoint/stayCriteria/update',
  async ({ uid, trip, criterionId, changes }, { rejectWithValue }) => {
    if (!canAddStayCriteria(trip, uid)) return rejectWithValue(NO_PERMISSION);
    if (changes.text !== undefined && changes.text.trim() === '') {
      return rejectWithValue('Write what matters first.');
    }
    await runHeldTransaction(trip.id, async (transaction) => {
      const current = await readCriteria(transaction, trip.id);
      if (!current.some((criterion) => criterion.id === criterionId)) {
        throw new Error(GONE);
      }
      writeCriteria(
        transaction,
        trip.id,
        current.map((criterion) =>
          criterion.id === criterionId
            ? {
                ...criterion,
                ...changes,
                text: (changes.text ?? criterion.text).trim().slice(0, 80),
                lastEditedAt: Date.now(),
              }
            : criterion,
        ),
      );
    });
  },
);

interface RemoveStayCriterionInput {
  uid: string;
  trip: TripSpace;
  criterionId: string;
}

export const removeStayCriterion = createAsyncThunk<
  StayCriterion,
  RemoveStayCriterionInput,
  { rejectValue: string }
>(
  'waypoint/stayCriteria/remove',
  async ({ uid, trip, criterionId }, { rejectWithValue }) => {
    if (!canAddStayCriteria(trip, uid)) return rejectWithValue(NO_PERMISSION);
    return runHeldTransaction(trip.id, async (transaction) => {
      const current = await readCriteria(transaction, trip.id);
      const removed = current.find((criterion) => criterion.id === criterionId);
      if (removed === undefined) throw new Error(GONE);
      writeCriteria(
        transaction,
        trip.id,
        current.filter((criterion) => criterion.id !== criterionId),
      );
      return removed;
    });
  },
);

interface RestoreStayCriterionInput {
  uid: string;
  trip: TripSpace;
  criterion: StayCriterion;
}

/** Puts a removed criterion back at its own place in the order. */
export const restoreStayCriterion = createAsyncThunk<
  void,
  RestoreStayCriterionInput,
  { rejectValue: string }
>(
  'waypoint/stayCriteria/restore',
  async ({ uid, trip, criterion }, { rejectWithValue }) => {
    if (!canAddStayCriteria(trip, uid)) return rejectWithValue(NO_PERMISSION);
    await runHeldTransaction(trip.id, async (transaction) => {
      const current = await readCriteria(transaction, trip.id);
      if (current.some((existing) => existing.id === criterion.id)) return;
      if (current.length >= MAX_STAY_CRITERIA) {
        throw new Error(
          "That's 12, the most a trip keeps. Remove one to add another.",
        );
      }
      const isOrderTaken = current.some(
        (existing) => existing.order === criterion.order,
      );
      writeCriteria(transaction, trip.id, [
        ...current,
        isOrderTaken
          ? {
              ...criterion,
              order: Math.max(...current.map((existing) => existing.order)) + 1,
            }
          : criterion,
      ]);
    });
  },
);

interface SetStayMarkInput {
  uid: string;
  trip: TripSpace;
  ideaId: string;
  criterionId: string;
  state: CompareMark['state'] | null;
}

/** Marks a stay idea yes or no against one criterion, or back to not known. */
export const setStayMark = createAsyncThunk<
  void,
  SetStayMarkInput,
  { rejectValue: string }
>(
  'waypoint/stayCriteria/mark',
  async ({ uid, trip, ideaId, criterionId, state }, { rejectWithValue }) => {
    if (!isTripMember(trip, uid)) {
      return rejectWithValue('Only members of this trip can mark a stay.');
    }
    const ideaRef = doc(
      db,
      'apps',
      'waypoint',
      'trips',
      trip.id,
      'ideas',
      ideaId,
    );
    await runHeldTransaction(trip.id, async (transaction) => {
      const criteria = await readCriteria(transaction, trip.id);
      const idea = await transaction.get(ideaRef);
      if (!idea.exists() || idea.data().stay == null) {
        throw new Error('That stay is no longer there.');
      }
      const previous = (idea.data().stay.candidate?.marks ?? {}) as Record<
        string,
        CompareMark
      >;
      const others = Object.entries(previous).filter(
        ([id]) => id !== criterionId,
      );
      const next: [string, CompareMark][] =
        state === null
          ? others
          : [
              ...others,
              [
                criterionId,
                {
                  state,
                  source: {
                    kind: 'TYPED',
                    byUid: uid,
                    at: Date.now(),
                    isConfirmed: true,
                  },
                },
              ],
            ];
      const isListed = (id: string) =>
        criteria.some((criterion) => criterion.id === id);
      const excess = Math.max(0, next.length - MAX_STAY_CRITERIA);
      const dropped = new Set(
        next
          .filter(([id]) => !isListed(id))
          .sort(([, a], [, b]) => a.source.at - b.source.at)
          .slice(0, excess)
          .map(([id]) => id),
      );
      const marks = Object.fromEntries(next.filter(([id]) => !dropped.has(id)));
      transaction.update(ideaRef, { 'stay.candidate.marks': marks });
    });
  },
);
