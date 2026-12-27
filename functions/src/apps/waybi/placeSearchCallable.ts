import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { getQuotaDay, readCap, stepBudget } from '../../imageSearch/usage.js';
import { createOptionalSecretReader } from '../../imageSearch/optionalSecret.js';
import type { FetchLike } from '../../imageSearch/types.js';
import { isRunningInEmulator } from '../../emulator.js';
import { readPlaceSearchRequest, searchPlaces } from './placeSearch.js';

if (getApps().length === 0) {
  initializeApp();
}

/** Geoapify's free plan is 3,000 requests a day; stopping at 2,500 leaves room for its day starting at another hour. */
const DAILY_CAP = 2500;
const PERSON_DAILY_CAP = 200;
const SEARCH_DEADLINE_MS = 8000;

const fetchLike: FetchLike = (url, init) => fetch(url, init);
const readSecret = createOptionalSecretReader({ fetch: fetchLike });

/** One request from today's budget, for everyone and for this person, counted by UTC day in server-only documents. */
const reserveFor = (uid: string) => async () => {
  const firestore = getFirestore();
  const day = getQuotaDay(Date.now(), 'UTC');
  const all = firestore.doc(`server/waybiPlaceSearch/days/${day}`);
  const mine = firestore.doc(
    `server/waybiPlaceSearch/days/${day}/people/${uid}`,
  );
  const cap = readCap(process.env.WAYBI_PLACE_SEARCH_DAILY_CAP, DAILY_CAP);
  return firestore.runTransaction(async (transaction) => {
    const [allSnap, mineSnap] = await Promise.all([
      transaction.get(all),
      transaction.get(mine),
    ]);
    const total = stepBudget(Number(allSnap.get('count') ?? 0), cap);
    const person = stepBudget(
      Number(mineSnap.get('count') ?? 0),
      PERSON_DAILY_CAP,
    );
    if (!total.allowed || !person.allowed) return false;
    transaction.set(all, { count: total.next });
    transaction.set(mine, { count: person.next });
    return true;
  });
};

/**
 * Finds addresses for what someone typed (with an area rounded to about 11 km), or names the street at a spot
 * (rounded to about 110 m). Geoapify sees only those and this server, never the phone or the person.
 */
export const searchWaybiPlaces = onCall(
  {
    region: 'us-central1',
    timeoutSeconds: 15,
    // A dev build's debug App Check token is unknown to production, so the emulators skip the check (as Waybi's other
    // callables do); deployed, it holds, so only a genuine Waybi app reaches Geoapify.
    enforceAppCheck: !isRunningInEmulator(),
  },
  async (request) => {
    if (!request.auth)
      throw new HttpsError('unauthenticated', 'Sign in first.');
    const search = readPlaceSearchRequest(request.data);
    if (search === null)
      throw new HttpsError('invalid-argument', 'Not a place search.', {
        reason: 'badRequest',
      });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SEARCH_DEADLINE_MS);
    try {
      const result = await searchPlaces(
        search,
        { fetch: fetchLike, readSecret, reserve: reserveFor(request.auth.uid) },
        controller.signal,
      );
      const { cause, ...answer } = result;
      if (answer.skipped !== null)
        logger.warn('waybi.placeSearch.skipped', {
          kind: search.kind,
          reason: answer.skipped,
          cause: cause ?? null,
        });
      return answer;
    } finally {
      clearTimeout(timer);
    }
  },
);
