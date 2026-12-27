import { collection, query, where, type Unsubscribe } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { Reminder } from '@/lib/notifications/types';
import { createFirestoreCollectionListener } from '@/store/listeners/createFirestoreCollectionListener';

/** Central, app-wide: every reminder targeting the signed-in user, across every app. */
export function startRemindersListener(
  uid: string,
  onChange: (reminders: Reminder[]) => void,
): Unsubscribe {
  if (!uid) {
    onChange([]);
    return () => undefined;
  }

  const remindersQuery = query(
    collection(db, 'reminders'),
    where('targetUids', 'array-contains', uid),
  );

  return createFirestoreCollectionListener<Reminder>({
    query: remindersQuery,
    normalize: (id, data) => ({
      id,
      ...(data as Omit<Reminder, 'id'>),
      lastSentAt: (data.lastSentAt as number | undefined) ?? null,
      usefulForMs: (data.usefulForMs as number | undefined) ?? null,
      subjectRefs: (data.subjectRefs as string[] | undefined) ?? null,
    }),
    onData: onChange,
  });
}
