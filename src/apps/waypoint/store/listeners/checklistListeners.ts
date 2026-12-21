import {
  collection,
  onSnapshot,
  query,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { ChecklistItem } from '@apps/waypoint/types';

export function startChecklistListener(
  tripId: string | null,
  onChange: (items: ChecklistItem[]) => void,
): Unsubscribe {
  if (!tripId) {
    onChange([]);
    return () => undefined;
  }

  return onSnapshot(
    query(collection(db, 'apps', 'waypoint', 'trips', tripId, 'checklist')),
    (snapshot) => {
      const items = snapshot.docs.map((docSnapshot) => {
        const data = docSnapshot.data() as Omit<ChecklistItem, 'id'>;
        return {
          id: docSnapshot.id,
          ...data,
          dueRule: data.dueRule ?? null,
          eventRemovedAt: data.eventRemovedAt ?? null,
        };
      });
      onChange(items);
    },
    () => onChange([]),
  );
}
