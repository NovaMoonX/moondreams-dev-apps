import { collection, onSnapshot, type Unsubscribe } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { Viewing } from '@apps/a-list/types';

export function startViewingsListener(
  uid: string,
  onChange: (viewings: Viewing[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const viewingsRef = collection(
    db,
    'apps',
    'a-list',
    'memberships',
    uid,
    'viewings',
  );

  return onSnapshot(
    viewingsRef,
    (snapshot) => {
      const viewings = snapshot.docs.map((viewingSnapshot) => {
        const data = viewingSnapshot.data() as Partial<Viewing>;
        return {
          ...(data as Viewing),
          id: viewingSnapshot.id,
          amcConfirmation: data.amcConfirmation ?? null,
          amcTicketCount: data.amcTicketCount ?? null,
          amcRefundedOrders: data.amcRefundedOrders ?? null,
          emailEventId: data.emailEventId ?? null,
        };
      });
      onChange(viewings);
    },
    onError,
  );
}
