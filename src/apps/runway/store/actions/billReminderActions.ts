import { settleQueuedWrite } from '@/lib/firebase/queuedWrite';
import { doc, writeBatch } from 'firebase/firestore';

import { db } from '@lib/firebase/config';

import type { BillReminderDoc, DateOnly } from '@apps/runway/types';

const reminderRef = (uid: string, id: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'billReminders', id);

export const toBillReminderId = (billId: string, dueOn: DateOnly) =>
  `${billId}_${dueOn}`;

/** Puts a bill's payment off until `remindOn`, and clears the person's notes for payments already due. */
export async function putOffBillPayment(
  uid: string,
  input: { billId: string; dueOn: DateOnly; remindOn: DateOnly },
  existing: readonly BillReminderDoc[],
  today: DateOnly,
): Promise<void> {
  const id = toBillReminderId(input.billId, input.dueOn);
  const now = Date.now();
  const previous = existing.find((entry) => entry.id === id);
  const batch = writeBatch(db);
  batch.set(reminderRef(uid, id), {
    id,
    billId: input.billId,
    dueOn: input.dueOn,
    remindOn: input.remindOn,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  } satisfies BillReminderDoc);
  existing
    .filter((entry) => entry.id !== id && entry.dueOn < today)
    .forEach((entry) => batch.delete(reminderRef(uid, entry.id)));
  await settleQueuedWrite(batch.commit());
}

/** Brings a put-off payment back to the to-pay list, or restores how it was put off before (an Undo). */
export async function restoreBillReminder(
  uid: string,
  id: string,
  previous: BillReminderDoc | null,
): Promise<void> {
  const batch = writeBatch(db);
  if (previous) batch.set(reminderRef(uid, id), previous);
  else batch.delete(reminderRef(uid, id));
  await settleQueuedWrite(batch.commit());
}
