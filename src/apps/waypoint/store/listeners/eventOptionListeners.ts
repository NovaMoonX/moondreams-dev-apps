import {
  collection,
  onSnapshot,
  query,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { EventOption } from '@apps/waypoint/types';

export function startEventOptionsListener(
  tripId: string | null,
  onChange: (options: EventOption[]) => void,
): Unsubscribe {
  if (!tripId) {
    onChange([]);
    return () => undefined;
  }

  return onSnapshot(
    query(collection(db, 'apps', 'waypoint', 'trips', tripId, 'eventOptions')),
    (snapshot) => {
      const options = snapshot.docs.map((docSnapshot) => ({
        id: docSnapshot.id,
        ...(docSnapshot.data() as Omit<EventOption, 'id'>),
      }));
      onChange(options);
    },
    () => onChange([]),
  );
}
