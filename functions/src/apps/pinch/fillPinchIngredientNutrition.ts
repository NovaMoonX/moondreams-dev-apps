import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';

import {
  createPersonalFoodReserve,
  matchFoodName,
} from '../../foodData/matchFood.js';

if (getApps().length === 0) {
  initializeApp();
}

type Fields = Record<string, unknown>;

const readName = (fields: Fields | undefined) =>
  typeof fields?.name === 'string' ? fields.name.trim() : '';

const isFillable = (fields: Fields | undefined) =>
  fields !== undefined &&
  (fields.catalogId ?? null) === null &&
  fields.isArchived !== true &&
  readName(fields) !== '' &&
  (fields.nutritionPer100g ?? null) === null &&
  (fields.nutritionSource ?? null) === null;

/** Gives a newly created custom ingredient that has no nutrition the numbers of the USDA food its name matches, and says where they came from. Never touches `updatedAt`, which an outside change's Undo compares. */
export const fillPinchIngredientNutrition = onDocumentWritten(
  {
    document: 'apps/pinch/kitchens/{uid}/ingredients/{ingredientId}',
    region: 'us-central1',
    timeoutSeconds: 60,
    maxInstances: 10,
  },
  async (event) => {
    const change = event.data;
    if (!change) return;
    const after = change.after.data();
    if (change.before.exists || !isFillable(after)) return;
    const name = readName(after);
    const firestore = getFirestore();
    const match = await matchFoodName(
      firestore,
      name,
      createPersonalFoodReserve(firestore, event.params.uid),
    );
    if (match === null) {
      logger.info('pinch.nutrition.noMatch');
      return;
    }
    await firestore.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(change.after.ref);
      const current = snapshot.data();
      if (!isFillable(current) || readName(current) !== name) return;
      transaction.update(change.after.ref, {
        nutritionPer100g: match.per100g,
        nutritionSource: {
          kind: 'usda',
          fdcId: match.fdcId,
          description: match.description,
        },
        ...((current?.gramsEach ?? null) === null && match.gramsEach !== null
          ? { gramsEach: match.gramsEach }
          : {}),
        ...((current?.gramsPerMl ?? null) === null && match.gramsPerMl !== null
          ? { gramsPerMl: match.gramsPerMl }
          : {}),
      });
    });
    logger.info('pinch.nutrition.filled', { fdcId: match.fdcId });
  },
);
