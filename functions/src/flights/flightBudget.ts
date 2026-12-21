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

const MONTHLY_CAP_MILLS = 4500;
const DAILY_PERSON_CAP_MILLS = 200;
/** What lookups leave unspent each month so scheduled refreshes keep running. */
const REFRESH_RESERVE_MILLS = 1000;

const getMonthlyCap = () =>
  readCap(process.env.AEROAPI_MONTHLY_CAP_MILLS, MONTHLY_CAP_MILLS);

const toUsage = ({ costMills, uid, now }: FlightSpend) => ({
  service: 'aeroApi',
  sku: 'spendMills',
  units: costMills,
  uid,
  now,
});

/** Counts a flight call's cost, in mills (tenths of a cent), against the month's cap and the person's day; a lookup is refused once the month passes the cap less the refresh reserve. */
export const reserveFlightSpend = (
  firestore: Firestore,
  spend: FlightSpend,
): Promise<ReserveUsageResult> => {
  const monthlyCap = getMonthlyCap();
  const isRefresh = spend.uid === REFRESH_UID;
  return reserveUsage(firestore, {
    ...toUsage(spend),
    monthlyCap: isRefresh
      ? monthlyCap
      : Math.max(0, monthlyCap - REFRESH_RESERVE_MILLS),
    dailyPersonCap: isRefresh
      ? monthlyCap
      : readCap(
          process.env.AEROAPI_DAILY_PERSON_CAP_MILLS,
          DAILY_PERSON_CAP_MILLS,
        ),
  });
};

export const releaseFlightSpend = (firestore: Firestore, spend: FlightSpend) =>
  releaseUsage(firestore, toUsage(spend));
