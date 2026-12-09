import type { Firestore } from 'firebase-admin/firestore';

import { getQuotaDay } from '../imageSearch/usage.js';

const QUOTA_ZONE = 'America/Los_Angeles';

export interface ReserveUsageInput {
  service: string;
  sku: string;
  units: number;
  monthlyCap: number;
  uid: string;
  dailyPersonCap: number;
  now: number;
}

export type ReserveUsageResult =
  { allowed: true } | { allowed: false; reason: 'MONTH' | 'PERSON_DAY' };

const readCount = (data: Record<string, unknown> | undefined, sku: string) => {
  const value = data?.[sku];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
};

/** Counts paid calls to an outside service against a monthly cap shared by everyone and a daily cap per person, both in Pacific time; writes nothing when either would be passed. Server-only paths. */
export async function reserveUsage(
  firestore: Firestore,
  {
    service,
    sku,
    units,
    monthlyCap,
    uid,
    dailyPersonCap,
    now,
  }: ReserveUsageInput,
): Promise<ReserveUsageResult> {
  const day = getQuotaDay(now, QUOTA_ZONE);
  const monthRef = firestore.doc(
    `serverUsage/${service}/months/${day.slice(0, 7)}`,
  );
  const personRef = firestore.doc(
    `serverUsage/${service}/days/${day}/people/${uid}`,
  );
  return firestore.runTransaction(
    async (transaction): Promise<ReserveUsageResult> => {
      const [month, person] = await Promise.all([
        transaction.get(monthRef),
        transaction.get(personRef),
      ]);
      const monthCount = readCount(month.data(), sku);
      const personCount = readCount(person.data(), sku);
      if (monthCount + units > monthlyCap) {
        return { allowed: false, reason: 'MONTH' };
      }
      if (personCount + units > dailyPersonCap) {
        return { allowed: false, reason: 'PERSON_DAY' };
      }
      transaction.set(monthRef, { [sku]: monthCount + units }, { merge: true });
      transaction.set(
        personRef,
        { [sku]: personCount + units },
        { merge: true },
      );
      return { allowed: true };
    },
  );
}
