import { collection, onSnapshot, type Unsubscribe } from 'firebase/firestore';

import { db } from '@lib/firebase/config';

import type { BillReminderDoc } from '@apps/runway/types';

/** Every bill payment the person put off. */
export function startBillRemindersListener(
  uid: string,
  onChange: (reminders: BillReminderDoc[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, 'apps', 'runway', 'plans', uid, 'billReminders'),
    (snapshot) =>
      onChange(
        snapshot.docs.map((entry) => ({
          ...(entry.data() as BillReminderDoc),
          id: entry.id,
        })),
      ),
    (error) =>
      onError(
        error instanceof Error ? error : new Error('The plan did not open.'),
      ),
  );
}
