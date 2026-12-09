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

const getRefs = (
  firestore: Firestore,
  service: string,
  uid: string,
  now: number,
) => {
  const day = getQuotaDay(now, QUOTA_ZONE);
  return {
    monthRef: firestore.doc(`serverUsage/${service}/months/${day.slice(0, 7)}`),
    personRef: firestore.doc(
      `serverUsage/${service}/days/${day}/people/${uid}`,
    ),
  };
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
  const { monthRef, personRef } = getRefs(firestore, service, uid, now);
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

/** Gives back units reserved for a call the service refused outright (an error status) or that failed before any answer came back; never for a timeout or an answer that arrived unusable, which may have been counted. Never below zero. Server-only paths. */
export async function releaseUsage(
  firestore: Firestore,
  {
    service,
    sku,
    units,
    uid,
    now,
  }: Pick<ReserveUsageInput, 'service' | 'sku' | 'units' | 'uid' | 'now'>,
) {
  const { monthRef, personRef } = getRefs(firestore, service, uid, now);
  await firestore.runTransaction(async (transaction) => {
    const [month, person] = await Promise.all([
      transaction.get(monthRef),
      transaction.get(personRef),
    ]);
    transaction.set(
      monthRef,
      { [sku]: Math.max(0, readCount(month.data(), sku) - units) },
      { merge: true },
    );
    transaction.set(
      personRef,
      { [sku]: Math.max(0, readCount(person.data(), sku) - units) },
      { merge: true },
    );
  });
}
