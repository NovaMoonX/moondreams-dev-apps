import { createAsyncThunk } from '@reduxjs/toolkit';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  runTransaction,
  setDoc,
  type DocumentReference,
  type Transaction,
  updateDoc,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import { runHeldTransaction } from '@apps/waypoint/store/actions/heldTransaction';
import { PLAN_COLLECTIONS } from '@apps/waypoint/constants';
import {
  getSettleChanges,
  hasUnreturnedEarlyPayment,
} from '@apps/waypoint/utils/closeOutBatches';
import {
  getExpenseState,
  getReopenedAtForUnpaid,
} from '@apps/waypoint/utils/expenseCloseOut';
import type { CloseOutTrip } from '@apps/waypoint/utils/expenseCloseOut';
import {
  emptyRepaidStatus,
  flipRepaidStatus,
  getRepaidStatus,
  resetRepaidStatus,
} from '@apps/waypoint/utils/repaidStatus';
import type {
  EarlyPayment,
  ExpenseCategory,
  ExpenseLink,
  ExpenseStatus,
  ExpenseTargetType,
  PersonalExpense,
  TripExpense,
} from '@apps/waypoint/types';

const getExpenseRef = (tripId: string, expenseId: string) =>
  doc(db, 'apps', 'waypoint', 'trips', tripId, 'expenses', expenseId);

export interface CreateExpenseInput {
  uid: string;
  tripId: string;
  memberIds: string[];
  title: string;
  amount: number | null;
  amountMin: number | null;
  amountMax: number | null;
  currency: string;
  payerUid: string | null;
  status: ExpenseStatus;
  dayIndex: number | null;
  category: ExpenseCategory;
  customCategoryLabel: string | null;
  note: string | null;
  groupLabel: string | null;
  isPerPerson: boolean;
  linkedTo: ExpenseLink | null;
  split: {
    targetType: 'EVERYONE_CURRENT' | 'SPECIFIC_MEMBERS';
    targetMemberIds: string[];
  };
  /** Each person's exact share, when it isn't an even split (a receipt split item by item). */
  splitAmounts?: Record<string, number> | null;
}

// Rules move a paid expense to its payer, so a screen opened before someone paid it is refused.
const explainDenied = (error: unknown): never => {
  throw (error as { code?: string } | null)?.code === 'permission-denied'
    ? new Error(
        'You can no longer change this expense. Once someone has paid it, only they can change it.',
      )
    : error;
};

const getSharedWith = (input: CreateExpenseInput) =>
  Array.from(
    new Set(
      input.split.targetMemberIds.filter((uid) =>
        input.memberIds.includes(uid),
      ),
    ),
  );

export function buildExpenseDocument(
  input: CreateExpenseInput,
  expenseRef: DocumentReference,
  now: number,
): TripExpense {
  const sharedWith = getSharedWith(input);
  const paidMemberStatus = Object.fromEntries(
    input.memberIds.map((uid) => [uid, emptyRepaidStatus()]),
  );
  return {
    id: expenseRef.id,
    tripId: input.tripId,
    dayIndex: input.dayIndex,
    title: input.title.trim(),
    amount: input.amount,
    amountMin: input.amountMin,
    amountMax: input.amountMax,
    paidAmount: null,
    currency: input.currency.trim().toUpperCase(),
    isPerPerson: input.isPerPerson,
    payerUid: input.status === 'PAID' ? input.payerUid : null,
    status: input.status,
    category: input.category,
    customCategoryLabel:
      input.category === 'OTHER'
        ? input.customCategoryLabel?.trim() || null
        : null,
    targetType: input.split.targetType,
    targetMemberIds:
      input.split.targetType === 'EVERYONE_CURRENT'
        ? input.memberIds
        : sharedWith,
    splitAmounts: input.splitAmounts
      ? Object.fromEntries(
          sharedWith.map((uid) => [uid, input.splitAmounts?.[uid] ?? 0]),
        )
      : null,
    paidMemberStatus,
    earlyPayments: {},
    note: input.note?.trim() || null,
    groupLabel: input.groupLabel?.trim() || null,
    linkedTo: input.linkedTo,
    reopenedAt: null,
    createdBy: input.uid,
    createdAt: now,
    lastEditedAt: now,
  };
}

export const createExpense = createAsyncThunk<
  TripExpense,
  CreateExpenseInput,
  { rejectValue: string }
>('waypoint/expenses/create', async (input, { rejectWithValue }) => {
  const title = input.title.trim();
  const currency = input.currency.trim().toUpperCase();

  if (!title) {
    return rejectWithValue('Expense title is required.');
  }
  const sharedWith = getSharedWith(input);
  if (
    input.split.targetType === 'SPECIFIC_MEMBERS' &&
    sharedWith.length === 0
  ) {
    return rejectWithValue('Pick at least one person on the trip to share it.');
  }
  if (!currency) {
    return rejectWithValue('Currency is required.');
  }
  if (
    input.amount === null &&
    (input.amountMin === null ||
      input.amountMax === null ||
      input.amountMin < 0 ||
      input.amountMax < input.amountMin)
  ) {
    return rejectWithValue('Enter a valid amount or range.');
  }
  if (
    input.amount !== null &&
    (!Number.isFinite(input.amount) || input.amount < 0)
  ) {
    return rejectWithValue('Enter a valid amount.');
  }

  if (input.splitAmounts) {
    const shares = input.splitAmounts;
    const covers = sharedWith.every((uid) => uid in shares);
    const shareCents = sharedWith.reduce(
      (sum, uid) => sum + Math.round((shares[uid] ?? 0) * 100),
      0,
    );
    if (
      !covers ||
      input.amount === null ||
      shareCents !== Math.round(input.amount * 100)
    ) {
      return rejectWithValue('The shares need to add up to the total.');
    }
  }

  const expenseRef = doc(
    collection(db, 'apps', 'waypoint', 'trips', input.tripId, 'expenses'),
  );
  const expense = buildExpenseDocument(input, expenseRef, Date.now());

  await setDoc(expenseRef, expense);
  return expense;
});

interface UpdateExpenseInput {
  expense: TripExpense;
  title: string;
  amount: number | null;
  amountMin: number | null;
  amountMax: number | null;
  dayIndex: number | null;
  category: ExpenseCategory;
  customCategoryLabel: string | null;
  note: string | null;
  groupLabel: string | null;
  isPerPerson: boolean;
  linkedTo: ExpenseLink | null;
}

export const updateExpense = createAsyncThunk<
  TripExpense,
  UpdateExpenseInput,
  { rejectValue: string }
>('waypoint/expenses/update', async (input, { rejectWithValue }) => {
  const title = input.title.trim();
  if (!title) {
    return rejectWithValue('Expense title is required.');
  }
  if (
    input.amount === null &&
    (input.amountMin === null ||
      input.amountMax === null ||
      input.amountMin < 0 ||
      input.amountMax < input.amountMin)
  ) {
    return rejectWithValue('Enter a valid amount or range.');
  }
  if (
    input.amount !== null &&
    (!Number.isFinite(input.amount) || input.amount < 0)
  ) {
    return rejectWithValue('Enter a valid amount.');
  }
  const changes = {
    title,
    amount: input.amount,
    amountMin: input.amountMin,
    amountMax: input.amountMax,
    dayIndex: input.dayIndex,
    // A paid-amount override only exists beside an estimated range, so an exact amount clears it.
    ...(input.amount !== null ? { paidAmount: null } : {}),
    category: input.category,
    customCategoryLabel:
      input.category === 'OTHER'
        ? input.customCategoryLabel?.trim() || null
        : null,
    note: input.note?.trim() || null,
    groupLabel: input.groupLabel?.trim() || null,
    isPerPerson: input.isPerPerson,
    linkedTo: input.linkedTo,
    ...(input.dayIndex !== input.expense.dayIndex ||
    JSON.stringify(input.linkedTo) !== JSON.stringify(input.expense.linkedTo)
      ? { reopenedAt: null }
      : {}),
    // Custom shares add up to the old price, so a new price starts over from an even split.
    ...(input.amount !== input.expense.amount ||
    input.isPerPerson !== input.expense.isPerPerson
      ? { splitAmounts: null }
      : {}),
    lastEditedAt: Date.now(),
  };

  await updateDoc(
    getExpenseRef(input.expense.tripId, input.expense.id),
    changes,
  ).catch(explainDenied);
  return { ...input.expense, ...changes };
});

interface LinkExpenseInput {
  expense: TripExpense;
  link: ExpenseLink;
  /** The plan's day, used only when the expense has none of its own. */
  dayIndex: number | null;
}

/** Attaches an expense to a plan without changing anything it already has; a day it lacks is filled in from the plan. */
export const linkExpenseToPlan = createAsyncThunk<
  TripExpense,
  LinkExpenseInput
>('waypoint/expenses/link', async ({ expense, link, dayIndex }) => {
  const expenseRef = doc(
    db,
    'apps',
    'waypoint',
    'trips',
    expense.tripId,
    'expenses',
    expense.id,
  );
  const linked = await runHeldTransaction(
    expense.tripId,
    async (transaction) => {
      const snapshot = await transaction.get(expenseRef);
      if (!snapshot.exists()) {
        throw new Error('This expense was removed.');
      }
      const current = snapshot.data() as Partial<TripExpense>;
      const existing = current.linkedTo ?? null;
      const existingTarget =
        existing && (existing.kind !== link.kind || existing.id !== link.id)
          ? await transaction.get(
              doc(
                db,
                'apps',
                'waypoint',
                'trips',
                expense.tripId,
                PLAN_COLLECTIONS[existing.kind],
                existing.id,
              ),
            )
          : null;
      if (existingTarget?.exists()) {
        throw new Error('This expense is already linked to something else.');
      }
      const changes = {
        linkedTo: link,
        dayIndex: current.dayIndex ?? dayIndex,
        // A link rule on a paid expense allows only these fields, and a paid expense never closes.
        ...(current.status === 'EXPECTED' ? { reopenedAt: null } : {}),
        lastEditedAt: Date.now(),
      };
      transaction.update(expenseRef, changes);
      return { ...expense, ...changes };
    },
  );
  return linked;
});

interface UpdateExpenseSplitInput {
  expense: TripExpense;
  targetType: ExpenseTargetType;
  targetMemberIds: string[];
  splitAmounts: Record<string, number> | null;
}

export const updateExpenseSplit = createAsyncThunk<
  TripExpense,
  UpdateExpenseSplitInput,
  { rejectValue: string }
>('waypoint/expenses/updateSplit', async (input, { rejectWithValue }) => {
  if (
    input.targetType === 'SPECIFIC_MEMBERS' &&
    input.targetMemberIds.length === 0
  ) {
    return rejectWithValue('Select at least one member.');
  }

  const expenseRef = getExpenseRef(input.expense.tripId, input.expense.id);
  const result = await runHeldTransaction(
    input.expense.tripId,
    async (transaction) => {
      const snapshot = await transaction.get(expenseRef);
      if (!snapshot.exists()) {
        return 'This expense was removed.';
      }
      const current = snapshot.data() as TripExpense;
      const { expense } = input;
      const hasPriceChanged =
        current.amount !== expense.amount ||
        (current.paidAmount ?? null) !== expense.paidAmount ||
        (current.isPerPerson ?? false) !== expense.isPerPerson;
      if (input.splitAmounts !== null && hasPriceChanged) {
        return 'The price of this expense changed while you were editing the split. Close this and open it again.';
      }
      const changes = {
        targetType: input.targetType,
        targetMemberIds: input.targetMemberIds,
        splitAmounts: input.splitAmounts,
        lastEditedAt: Date.now(),
      };
      transaction.update(expenseRef, changes);
      return { ...current, ...changes };
    },
  ).catch(explainDenied);
  return typeof result === 'string' ? rejectWithValue(result) : result;
});

export const deleteExpense = createAsyncThunk<
  string,
  TripExpense,
  { rejectValue: string }
>('waypoint/expenses/delete', async (expense) => {
  await deleteDoc(
    doc(
      db,
      'apps',
      'waypoint',
      'trips',
      expense.tripId,
      'expenses',
      expense.id,
    ),
  ).catch(explainDenied);
  return expense.id;
});

interface MarkExpensePaidInput {
  expense: TripExpense;
  payerUid: string | null;
  /** Only meaningful when keeping the expense as an estimated range — a paid-amount override
   * shown alongside the range instead of replacing it. */
  paidAmount: number | null;
  /** Only meaningful for a range expense — converts it to a known-amount expense, clearing
   * amountMin/amountMax. This is the default path from the mark-paid modal. */
  knownAmount: number | null;
}

export const markExpensePaid = createAsyncThunk<
  TripExpense,
  MarkExpensePaidInput
>(
  'waypoint/expenses/markPaid',
  async ({ expense, payerUid, paidAmount, knownAmount }) => {
    const expenseRef = getExpenseRef(expense.tripId, expense.id);
    // Re-read inside the transaction so a second person tapping Mark paid, or an edit that
    // changed the amount, is never overwritten from a stale copy.
    const updatedExpense = await runHeldTransaction(
      expense.tripId,
      async (transaction) => {
        const snapshot = await transaction.get(expenseRef);
        if (!snapshot.exists()) {
          throw new Error('This expense no longer exists.');
        }
        const current = snapshot.data() as TripExpense;
        if (current.status === 'PAID') {
          throw new Error('Someone already marked this as paid.');
        }
        if ((current.amount === null) !== (expense.amount === null)) {
          throw new Error(
            'The amount was changed while you were paying. Close this and try again.',
          );
        }
        const changes = {
          status: 'PAID' as const,
          payerUid,
          amount: knownAmount ?? current.amount,
          amountMin: knownAmount !== null ? null : current.amountMin,
          amountMax: knownAmount !== null ? null : current.amountMax,
          paidAmount:
            knownAmount === null && current.amount === null ? paidAmount : null,
          // Custom shares add up to the old price, so a new price splits evenly again.
          ...(knownAmount !== null &&
          knownAmount !== current.amount &&
          current.splitAmounts !== null
            ? { splitAmounts: null }
            : {}),
          reopenedAt: null,
          lastEditedAt: Date.now(),
        };
        transaction.update(expenseRef, changes);
        return { ...current, ...changes } as TripExpense;
      },
    );
    return updatedExpense;
  },
);

/** Puts a paid expense back to expected, clearing everyone's "repaid" marks (their history stays, with one reset entry) so paying it again starts clean. */
export const markExpenseUnpaid = createAsyncThunk<
  TripExpense,
  {
    expense: TripExpense;
    actorUid: string;
    /** The expense's close instant, so unpaid after its day reads Expected again, not Closed. */
    closeInstant: number | null;
  }
>(
  'waypoint/expenses/markUnpaid',
  async ({ expense, actorUid, closeInstant }) => {
    const now = Date.now();
    const expenseRef = getExpenseRef(expense.tripId, expense.id);
    const updatedExpense = await runHeldTransaction(
      expense.tripId,
      async (transaction) => {
        const snapshot = await transaction.get(expenseRef);
        if (!snapshot.exists()) {
          throw new Error('This expense no longer exists.');
        }
        const current = snapshot.data() as TripExpense;
        if (current.status !== 'PAID') {
          throw new Error('This was already marked as unpaid.');
        }
        const changes = {
          status: 'EXPECTED' as const,
          payerUid: null,
          paidAmount: null,
          reopenedAt: getReopenedAtForUnpaid(closeInstant, now),
          paidMemberStatus: Object.fromEntries(
            Object.keys(current.paidMemberStatus ?? {}).map((uid) => {
              const status = getRepaidStatus(current, uid);
              return [
                uid,
                status.isPaid
                  ? resetRepaidStatus(status, actorUid, now)
                  : status,
              ];
            }),
          ),
          lastEditedAt: now,
        };
        transaction.update(expenseRef, changes);
        return { ...current, ...changes } as TripExpense;
      },
    ).catch(explainDenied);
    return updatedExpense;
  },
);

/** Writes `reopenedAt` through a held transaction so the row moves at once; returns what it replaced so an Undo can restore it. */
export const putExpenseBack = createAsyncThunk<
  { previous: number | null; written: number | null },
  {
    expense: TripExpense;
    /** Omitted to put it back now; a number or `null` restores an earlier value (Undo). */
    reopenedAt?: number | null;
    /** Undo only: what the put-back wrote; the restore is refused if the expense has changed since. */
    expectedReopenedAt?: number | null;
  }
>(
  'waypoint/expenses/putBack',
  async ({ expense, reopenedAt, expectedReopenedAt }) => {
    const expenseRef = getExpenseRef(expense.tripId, expense.id);
    return runHeldTransaction(expense.tripId, async (transaction) => {
      const snapshot = await transaction.get(expenseRef);
      if (!snapshot.exists()) {
        throw new Error('This expense no longer exists.');
      }
      const current = snapshot.data() as Partial<TripExpense>;
      if (current.status === 'PAID') {
        throw new Error('Someone already marked this as paid.');
      }
      if (
        expectedReopenedAt !== undefined &&
        (current.reopenedAt ?? null) !== expectedReopenedAt
      ) {
        throw new Error('Someone changed this expense since.');
      }
      const written = reopenedAt === undefined ? Date.now() : reopenedAt;
      transaction.update(expenseRef, {
        reopenedAt: written,
        lastEditedAt: Date.now(),
      });
      return { previous: current.reopenedAt ?? null, written };
    }).catch(explainDenied);
  },
);

interface ToggleExpenseRepaidInput {
  /** Whose share is flipped. */
  uid: string;
  /** Who tapped: the person who owes it, or the person it is owed to. */
  actorUid: string;
  tripId: string;
  expenseId: string;
}

// Each debtor toggles only their own key, so — like markEventSeen — this must
// read-modify-write inside a transaction to avoid clobbering a concurrent toggle.
export const toggleExpenseRepaid = createAsyncThunk<
  void,
  ToggleExpenseRepaidInput
>(
  'waypoint/expenses/toggleRepaid',
  async ({ uid, actorUid, tripId, expenseId }) => {
    const expenseRef = doc(
      db,
      'apps',
      'waypoint',
      'trips',
      tripId,
      'expenses',
      expenseId,
    );
    await runHeldTransaction(tripId, async (transaction) => {
      const snapshot = await transaction.get(expenseRef);
      if (!snapshot.exists()) {
        return;
      }
      const current = snapshot.data() as TripExpense;
      transaction.update(expenseRef, {
        [`paidMemberStatus.${uid}`]: flipRepaidStatus(
          getRepaidStatus(current, uid),
          actorUid,
          Date.now(),
        ),
      });
    });
  },
);

interface EarlyPaymentTarget {
  uid: string;
  tripId: string;
  expenseId: string;
}

interface SetEarlyPaymentInput extends EarlyPaymentTarget {
  toUid: string;
  amount: number;
}

export const setEarlyPayment = createAsyncThunk<
  void,
  SetEarlyPaymentInput,
  { rejectValue: string }
>(
  'waypoint/expenses/setEarlyPayment',
  async ({ uid, tripId, expenseId, toUid, amount }, { rejectWithValue }) => {
    if (toUid === uid) {
      return rejectWithValue('Choose who you paid.');
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return rejectWithValue('Enter an amount greater than zero.');
    }
    const payment: EarlyPayment = {
      toUid,
      amount,
      paidAt: Date.now(),
      isReturned: false,
      returnedAt: null,
    };
    await updateDoc(getExpenseRef(tripId, expenseId), {
      [`earlyPayments.${uid}`]: payment,
    });
  },
);

export const removeEarlyPayment = createAsyncThunk<void, EarlyPaymentTarget>(
  'waypoint/expenses/removeEarlyPayment',
  async ({ uid, tripId, expenseId }) => {
    await updateDoc(getExpenseRef(tripId, expenseId), {
      [`earlyPayments.${uid}`]: deleteField(),
    });
  },
);

interface SetEarlyPaymentReturnedInput extends EarlyPaymentTarget {
  isReturned: boolean;
}

export const setEarlyPaymentReturned = createAsyncThunk<
  void,
  SetEarlyPaymentReturnedInput
>(
  'waypoint/expenses/setEarlyPaymentReturned',
  async ({ uid, tripId, expenseId, isReturned }) => {
    await updateDoc(getExpenseRef(tripId, expenseId), {
      [`earlyPayments.${uid}.isReturned`]: isReturned,
      [`earlyPayments.${uid}.returnedAt`]: isReturned ? Date.now() : null,
    });
  },
);

interface SavePersonalExpenseInput {
  uid: string;
  tripId: string;
  title: string;
  amount: number | null;
  amountMin: number | null;
  amountMax: number | null;
  status: ExpenseStatus;
  dayIndex: number | null;
  category: ExpenseCategory;
  customCategoryLabel: string | null;
  note: string | null;
}

type PersonalExpenseFields = Omit<SavePersonalExpenseInput, 'uid' | 'tripId'>;

const personalExpensesRef = (uid: string) =>
  collection(db, 'apps', 'waypoint', 'personalExpenses', uid, 'items');

function getPersonalExpenseFields(
  input: PersonalExpenseFields,
): PersonalExpenseFields | string {
  const title = input.title.trim();
  if (!title) {
    return 'A title is required.';
  }
  const isValid = (value: number | null) =>
    value !== null && Number.isFinite(value) && value >= 0;
  const round = (value: number | null) =>
    value === null ? null : Math.round(value * 100) / 100;
  const isEstimate = input.amount === null;
  if (
    isEstimate
      ? !isValid(input.amountMin) || !isValid(input.amountMax)
      : !isValid(input.amount)
  ) {
    return 'Enter a valid amount.';
  }
  if (isEstimate && (input.amountMin as number) > (input.amountMax as number)) {
    return 'The highest amount has to be at least the lowest.';
  }
  // A range whose ends match is an exact amount.
  const isRange = isEstimate && input.amountMin !== input.amountMax;
  return {
    ...input,
    title,
    amount: isRange ? null : round(isEstimate ? input.amountMin : input.amount),
    amountMin: isRange ? round(input.amountMin) : null,
    amountMax: isRange ? round(input.amountMax) : null,
    note: input.note?.trim() || null,
  };
}

export const createPersonalExpense = createAsyncThunk<
  PersonalExpense,
  SavePersonalExpenseInput,
  { rejectValue: string }
>(
  'waypoint/personalExpenses/create',
  async ({ uid, tripId, ...input }, { rejectWithValue }) => {
    const fields = getPersonalExpenseFields(input);
    if (typeof fields === 'string') {
      return rejectWithValue(fields);
    }

    const expenseRef = doc(personalExpensesRef(uid));
    const now = Date.now();
    const expense: PersonalExpense = {
      ...fields,
      id: expenseRef.id,
      tripId,
      currency: 'USD',
      reopenedAt: null,
      createdAt: now,
      lastEditedAt: now,
    };
    await setDoc(expenseRef, expense);
    return expense;
  },
);

/** Marks a personal expense paid; an estimate takes the amount it really cost and drops its range. */
export const markPersonalExpensePaid = createAsyncThunk<
  void,
  { uid: string; expenseId: string; amount?: number },
  { rejectValue: string }
>(
  'waypoint/personalExpenses/markPaid',
  async ({ uid, expenseId, amount }, { rejectWithValue }) => {
    if (amount !== undefined && (!Number.isFinite(amount) || amount < 0)) {
      return rejectWithValue('Enter a valid amount.');
    }
    // A plain write, so it shows at once offline; the rules refuse a paid estimate if another device made it one since.
    await updateDoc(doc(personalExpensesRef(uid), expenseId), {
      status: 'PAID',
      ...(amount === undefined
        ? {}
        : {
            amount: Math.round(amount * 100) / 100,
            amountMin: null,
            amountMax: null,
          }),
      reopenedAt: null,
      lastEditedAt: Date.now(),
    }).catch((error: unknown) => {
      throw (error as { code?: string } | null)?.code === 'permission-denied'
        ? new Error(
            'It became an estimate since. Open it again to enter what it really cost.',
          )
        : error;
    });
  },
);

export const markPersonalExpenseUnpaid = createAsyncThunk<
  void,
  { uid: string; expenseId: string; closeInstant: number | null }
>(
  'waypoint/personalExpenses/markUnpaid',
  async ({ uid, expenseId, closeInstant }) => {
    const now = Date.now();
    await updateDoc(doc(personalExpensesRef(uid), expenseId), {
      status: 'EXPECTED',
      reopenedAt: getReopenedAtForUnpaid(closeInstant, now),
      lastEditedAt: now,
    });
  },
);

export const putPersonalExpenseBack = createAsyncThunk<
  { previous: number | null; written: number | null },
  {
    uid: string;
    expenseId: string;
    reopenedAt?: number | null;
    expectedReopenedAt?: number | null;
  }
>(
  'waypoint/personalExpenses/putBack',
  async ({ uid, expenseId, reopenedAt, expectedReopenedAt }) => {
    const expenseRef = doc(personalExpensesRef(uid), expenseId);
    return runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(expenseRef);
      if (!snapshot.exists()) {
        throw new Error('This expense no longer exists.');
      }
      const current = snapshot.data() as Partial<PersonalExpense>;
      if (
        expectedReopenedAt !== undefined &&
        (current.reopenedAt ?? null) !== expectedReopenedAt
      ) {
        throw new Error('Someone changed this expense since.');
      }
      const written = reopenedAt === undefined ? Date.now() : reopenedAt;
      transaction.update(expenseRef, {
        reopenedAt: written,
        lastEditedAt: Date.now(),
      });
      return { previous: current.reopenedAt ?? null, written };
    });
  },
);

export const updatePersonalExpense = createAsyncThunk<
  void,
  {
    uid: string;
    expenseId: string;
    previousDayIndex: number | null;
  } & PersonalExpenseFields,
  { rejectValue: string }
>(
  'waypoint/personalExpenses/update',
  async (
    { uid, expenseId, previousDayIndex, ...input },
    { rejectWithValue },
  ) => {
    const fields = getPersonalExpenseFields(input);
    if (typeof fields === 'string') {
      return rejectWithValue(fields);
    }

    await updateDoc(doc(personalExpensesRef(uid), expenseId), {
      ...fields,
      ...(fields.dayIndex !== previousDayIndex || fields.status === 'PAID'
        ? { reopenedAt: null }
        : {}),
      lastEditedAt: Date.now(),
    });
  },
);

export const deletePersonalExpense = createAsyncThunk<
  void,
  { uid: string; expenseId: string }
>('waypoint/personalExpenses/delete', async ({ uid, expenseId }) => {
  await deleteDoc(doc(personalExpensesRef(uid), expenseId));
});

export interface CloseOutWriteResult {
  saved: string[];
  /** Left alone: gone, paid, put back or no longer closed since the screen was opened. */
  skipped: string[];
  failed: string[];
  error: string | null;
  /** The browser's own words for `error`, for debug viewers. */
  rawError: string | null;
}

const CLOSE_OUT_CHUNK = 100;

const chunk = <T>(items: ReadonlyArray<T>, size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );

const explainCloseOutFailure = (error: unknown): string =>
  (error as { code?: string } | null)?.code === 'permission-denied'
    ? 'Some of these can no longer be changed by you. Once someone has paid an expense, only they can change it.'
    : 'Something went wrong saving these. Nothing after this point was saved.';

interface ClosedRecord {
  dayIndex?: number | null;
  status: TripExpense['status'];
  reopenedAt?: number | null;
  amount: number | null;
  amountMin?: number | null;
  amountMax?: number | null;
  earlyPayments?: TripExpense['earlyPayments'] | null;
}

/** The price a row showed when the screen was read, so a price changed since is left alone. */
export interface ShownPrice {
  amount: number | null;
  amountMin: number | null;
  amountMax: number | null;
}

const isStillClosed = (
  current: ClosedRecord,
  trip: CloseOutTrip,
  linkedDayIndex: number | null,
  now: number,
) =>
  current.status === 'EXPECTED' &&
  getExpenseState(
    {
      dayIndex: current.dayIndex ?? null,
      status: current.status,
      reopenedAt: current.reopenedAt ?? null,
    },
    { trip, linkedDayIndex },
    now,
  ) === 'CLOSED';

const isShownPrice = (current: ClosedRecord, shown: ShownPrice) =>
  current.amount === shown.amount &&
  (current.amountMin ?? null) === shown.amountMin &&
  (current.amountMax ?? null) === shown.amountMax &&
  !hasUnreturnedEarlyPayment({ earlyPayments: current.earlyPayments ?? null });

type ChunkOutcome = Array<{ id: string; isWritable: boolean }>;

async function writeClosedChunks<
  R extends { id: string; linkedDayIndex: number | null },
  T extends ClosedRecord,
>({
  trip,
  rows,
  refOf,
  run,
  build,
  isUnchanged = () => true,
}: {
  trip: CloseOutTrip;
  rows: ReadonlyArray<R>;
  refOf: (id: string) => DocumentReference;
  run: (
    body: (transaction: Transaction) => Promise<ChunkOutcome>,
  ) => Promise<ChunkOutcome>;
  build: (row: R, now: number, current: T) => Record<string, unknown>;
  isUnchanged?: (row: R, current: T) => boolean;
}): Promise<CloseOutWriteResult> {
  return chunk(rows, CLOSE_OUT_CHUNK).reduce<Promise<CloseOutWriteResult>>(
    async (previous, group) => {
      const soFar = await previous;
      if (soFar.error !== null) {
        return {
          ...soFar,
          failed: [...soFar.failed, ...group.map((row) => row.id)],
        };
      }
      try {
        const outcome = await run(async (transaction) => {
          const now = Date.now();
          const snapshots = await Promise.all(
            group.map((row) => transaction.get(refOf(row.id))),
          );
          return snapshots.map((snapshot, index) => {
            const row = group[index];
            const current = snapshot.exists() ? (snapshot.data() as T) : null;
            const isWritable =
              current !== null &&
              isStillClosed(current, trip, row.linkedDayIndex, now) &&
              isUnchanged(row, current);
            if (isWritable) {
              transaction.update(refOf(row.id), build(row, now, current));
            }
            return { id: row.id, isWritable };
          });
        });
        return {
          ...soFar,
          saved: [
            ...soFar.saved,
            ...outcome.filter((item) => item.isWritable).map((item) => item.id),
          ],
          skipped: [
            ...soFar.skipped,
            ...outcome
              .filter((item) => !item.isWritable)
              .map((item) => item.id),
          ],
        };
      } catch (error) {
        console.error(error);
        return {
          ...soFar,
          failed: [...soFar.failed, ...group.map((row) => row.id)],
          error: explainCloseOutFailure(error),
          rawError: error instanceof Error ? error.message : String(error),
        };
      }
    },
    Promise.resolve({
      saved: [],
      skipped: [],
      failed: [],
      error: null,
      rawError: null,
    }),
  );
}

/** Marks closed expected expenses paid, each with its own amount and payer in one write. */
export const settleClosedExpenses = createAsyncThunk<
  CloseOutWriteResult,
  {
    tripId: string;
    trip: CloseOutTrip;
    rows: Array<{
      id: string;
      amount: number;
      payerUid: string | null;
      linkedDayIndex: number | null;
      shown: ShownPrice;
    }>;
  }
>('waypoint/expenses/settleClosed', ({ tripId, trip, rows }) =>
  writeClosedChunks<(typeof rows)[number], TripExpense>({
    trip,
    rows,
    refOf: (id) => getExpenseRef(tripId, id),
    run: (body) => runHeldTransaction(tripId, body),
    build: (row, now, current) =>
      getSettleChanges(current, row.amount, row.payerUid, now),
    isUnchanged: (row, current) => isShownPrice(current, row.shown),
  }),
);

/** Puts closed expected expenses back to expected. */
export const putBackClosedExpenses = createAsyncThunk<
  CloseOutWriteResult,
  {
    tripId: string;
    trip: CloseOutTrip;
    rows: Array<{ id: string; linkedDayIndex: number | null }>;
  }
>('waypoint/expenses/putBackClosed', ({ tripId, trip, rows }) =>
  writeClosedChunks<(typeof rows)[number], TripExpense>({
    trip,
    rows,
    refOf: (id) => getExpenseRef(tripId, id),
    run: (body) => runHeldTransaction(tripId, body),
    build: (_row, now) => ({ reopenedAt: now, lastEditedAt: now }),
  }),
);

/** Marks the viewer's own closed personal expenses paid with what each cost. */
export const settleClosedPersonalExpenses = createAsyncThunk<
  CloseOutWriteResult,
  {
    uid: string;
    trip: CloseOutTrip;
    rows: Array<{ id: string; amount: number; shown: ShownPrice }>;
  }
>('waypoint/personalExpenses/settleClosed', ({ uid, trip, rows }) =>
  writeClosedChunks<
    (typeof rows)[number] & { linkedDayIndex: null },
    PersonalExpense
  >({
    trip,
    rows: rows.map((row) => ({ ...row, linkedDayIndex: null })),
    refOf: (id) => doc(personalExpensesRef(uid), id),
    run: (body) => runTransaction(db, body),
    build: (row, now) => ({
      status: 'PAID',
      amount: Math.round(row.amount * 100) / 100,
      amountMin: null,
      amountMax: null,
      reopenedAt: null,
      lastEditedAt: now,
    }),
    isUnchanged: (row, current) => isShownPrice(current, row.shown),
  }),
);

async function deleteClosedChunks({
  trip,
  rows,
  refOf,
  run,
}: {
  trip: CloseOutTrip;
  rows: ReadonlyArray<{ id: string; linkedDayIndex: number | null }>;
  refOf: (id: string) => DocumentReference;
  run: (
    body: (transaction: Transaction) => Promise<{ kept: number }>,
  ) => Promise<{ kept: number }>;
}): Promise<string | null> {
  const outcome = await chunk(rows, CLOSE_OUT_CHUNK).reduce<
    Promise<{ kept: number; unsent: number }>
  >(
    async (previous, group) => {
      const soFar = await previous;
      if (soFar.unsent > 0) {
        return { ...soFar, unsent: soFar.unsent + group.length };
      }
      try {
        const { kept } = await run(async (transaction) => {
          const now = Date.now();
          const snapshots = await Promise.all(
            group.map((row) => transaction.get(refOf(row.id))),
          );
          const present = snapshots.flatMap((snapshot, index) =>
            snapshot.exists()
              ? [
                  {
                    snapshot,
                    row: group[index],
                    current: snapshot.data() as ClosedRecord,
                  },
                ]
              : [],
          );
          const removable = present.filter(
            ({ row, current }) =>
              isStillClosed(current, trip, row.linkedDayIndex, now) &&
              Object.keys(current.earlyPayments ?? {}).length === 0,
          );
          removable.forEach(({ snapshot }) => transaction.delete(snapshot.ref));
          return { kept: present.length - removable.length };
        });
        return { kept: soFar.kept + kept, unsent: 0 };
      } catch (error) {
        console.error(error);
        return { ...soFar, unsent: group.length };
      }
    },
    Promise.resolve({ kept: 0, unsent: 0 }),
  );
  if (outcome.unsent > 0) {
    return `Couldn't delete ${outcome.unsent} of these. Try again in a moment.`;
  }
  return outcome.kept > 0
    ? `${outcome.kept} of these ${outcome.kept === 1 ? 'was' : 'were'} kept: someone paid, put back or paid toward ${outcome.kept === 1 ? 'it' : 'them'} since.`
    : null;
}

export const deleteClosedExpenses = (
  tripId: string,
  trip: CloseOutTrip,
  rows: ReadonlyArray<{ id: string; linkedDayIndex: number | null }>,
) =>
  deleteClosedChunks({
    trip,
    rows,
    refOf: (id) => getExpenseRef(tripId, id),
    run: (body) => runHeldTransaction(tripId, body),
  });

export const deleteClosedPersonalExpenses = (
  uid: string,
  trip: CloseOutTrip,
  ids: ReadonlyArray<string>,
) =>
  deleteClosedChunks({
    trip,
    rows: ids.map((id) => ({ id, linkedDayIndex: null })),
    refOf: (id) => doc(personalExpensesRef(uid), id),
    run: (body) => runTransaction(db, body),
  });
