import type { Firestore } from 'firebase-admin/firestore';

import { readCap } from '../imageSearch/usage.js';
import {
  releaseUsage,
  reserveUsage,
  type ReserveUsageResult,
} from '../usage/reserveUsage.js';

/** The person under which scheduled refreshes are counted; its daily cap is the whole month's. */
export const REFRESH_UID = '_refresh';

interface FlightSpend {
  costMills: number;
  uid: string;
  now: number;
}

const getMonthlyCap = () =>
  readCap(process.env.AEROAPI_MONTHLY_CAP_MILLS, 4500);

const toUsage = ({ costMills, uid, now }: FlightSpend) => ({
  service: 'aeroApi',
  sku: 'spendMills',
  units: costMills,
  uid,
  now,
});

/** Counts a flight call's cost, in mills (tenths of a cent), against the month's cap and the person's day. */
export const reserveFlightSpend = (
  firestore: Firestore,
  spend: FlightSpend,
): Promise<ReserveUsageResult> => {
  const monthlyCap = getMonthlyCap();
  return reserveUsage(firestore, {
    ...toUsage(spend),
    monthlyCap,
    dailyPersonCap:
      spend.uid === REFRESH_UID
        ? monthlyCap
        : readCap(process.env.AEROAPI_DAILY_PERSON_CAP_MILLS, 600),
  });
};

export const releaseFlightSpend = (firestore: Firestore, spend: FlightSpend) =>
  releaseUsage(firestore, toUsage(spend));
