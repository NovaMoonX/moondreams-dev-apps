import { arrayRemove, arrayUnion, doc, setDoc } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { SaleHousehold } from '@apps/going-once/types';

/** Turns this person's "someone's interested" push for one sale on or off, on their own settings document. */
export function setInquiryPush(
  uid: string,
  saleId: string,
  isOn: boolean,
): Promise<void> {
  return setDoc(
    doc(db, 'apps', 'going-once', 'people', uid),
    { inquiryPushOffSaleIds: isOn ? arrayRemove(saleId) : arrayUnion(saleId) },
    { merge: true },
  );
}

/** Keeps the seller's household answers as the starting point for their next sale; merged, so the push switch is left alone. */
export function saveHouseholdDefaults(
  uid: string,
  householdDefaults: SaleHousehold,
): Promise<void> {
  return setDoc(
    doc(db, 'apps', 'going-once', 'people', uid),
    { householdDefaults },
    { merge: true },
  );
}
