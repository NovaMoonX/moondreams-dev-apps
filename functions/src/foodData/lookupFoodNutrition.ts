import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import {
  HttpsError,
  onCall,
  type CallableOptions,
} from 'firebase-functions/v2/https';

import { matchFoodName, toFoodMatch, type FoodMatch } from './matchFood.js';
import { searchUsdaFoods } from './usdaFoods.js';
import { createDailyReserve } from '../videoSearch/dailyCap.js';

if (getApps().length === 0) {
  initializeApp();
}

const OPTIONS: CallableOptions = {
  region: 'us-central1',
  maxInstances: 5,
  timeoutSeconds: 60,
  enforceAppCheck: true,
  cors: [
    'https://apps.moondreams.dev',
    /^https:\/\/moondreams-dev-apps.*\.web\.app$/,
  ],
};

const MAX_NAMES = 30;
const MAX_TEXT = 120;
const MAX_RESULTS = 20;
const CONCURRENCY = 5;
const PERSONAL_DAILY_CAP = 150;

const readText = (value: unknown) => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text.length >= 1 && text.length <= MAX_TEXT ? text : null;
};

type LookupData = { names?: unknown; query?: unknown };

/** The USDA FoodData Central food for each name (`{ names }` → `{ matches }`, same order, `null` where none fits) or the foods a search finds (`{ query }` → `{ results }`). Numbers come only from the table. */
export const lookupFoodNutrition = onCall(OPTIONS, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in to look up foods.');
  }
  const data = (request.data ?? {}) as LookupData;
  if (data.query !== undefined) {
    const query = readText(data.query);
    if (query === null) {
      throw new HttpsError(
        'invalid-argument',
        `Send a search of 1 to ${MAX_TEXT} characters.`,
      );
    }
    return {
      results: searchUsdaFoods(query, MAX_RESULTS).map(toFoodMatch),
    };
  }
  const names = Array.isArray(data.names) ? data.names.map(readText) : [];
  if (
    names.length < 1 ||
    names.length > MAX_NAMES ||
    names.some((name) => name === null)
  ) {
    throw new HttpsError(
      'invalid-argument',
      `Send 1 to ${MAX_NAMES} names of 1 to ${MAX_TEXT} characters.`,
    );
  }
  const firestore = getFirestore();
  const reservePersonal = createDailyReserve(
    firestore,
    `foodMatchPersonalUsage/${request.auth.uid}/days`,
    Date.now,
    PERSONAL_DAILY_CAP,
  );
  const matchOne = (name: string) =>
    matchFoodName(firestore, name, Date.now, reservePersonal).catch(
      (error: unknown) => {
        logger.warn('foodData.lookup.failed', { error: String(error) });
        return null;
      },
    );
  const chunks = (names as string[]).reduce<string[][]>(
    (all, name, index) =>
      index % CONCURRENCY === 0
        ? [...all, [name]]
        : [...all.slice(0, -1), [...all[all.length - 1], name]],
    [],
  );
  const matches = await chunks.reduce<Promise<(FoodMatch | null)[]>>(
    async (done, chunk) => [
      ...(await done),
      ...(await Promise.all(chunk.map(matchOne))),
    ],
    Promise.resolve([]),
  );
  return { matches };
});
