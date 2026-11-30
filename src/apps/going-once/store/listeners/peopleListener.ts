import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import { toHousehold } from '@apps/going-once/store/listeners/toSale';
import type { SaleHousehold } from '@apps/going-once/types';

/** This person's own settings: the sales whose interest push they turned off and their household defaults; a person who never touched either has no document, which reads as none. */
export function startPushOffListener(
  uid: string,
  onChange: (settings: {
    pushOffSaleIds: string[];
    householdDefaults: SaleHousehold | null;
  }) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'apps', 'going-once', 'people', uid),
    (snapshot) => {
      const stored: unknown = snapshot.data()?.inquiryPushOffSaleIds;
      onChange({
        pushOffSaleIds: Array.isArray(stored)
          ? stored.filter((id): id is string => typeof id === 'string')
          : [],
        householdDefaults: toHousehold(snapshot.data()?.householdDefaults),
      });
    },
    // A failed read says nothing about the switch, so the last answer stands.
    () => undefined,
  );
}
