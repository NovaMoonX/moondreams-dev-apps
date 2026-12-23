import { randomUUID } from 'node:crypto';

import type { Firestore } from 'firebase-admin/firestore';

import { CATALOG_NAMES } from '../share/catalogNames.js';
import { kitchenPath, readLiveRecipe, toLiveRecipe } from '../share/changes.js';
import { SOFT_MAX_RECIPE_NOTES } from '../share/pinchConstants.js';
import type { Recipe, RecipeCare, RecipeNote } from '../share/pinchTypes.js';
import {
  fillCareGaps,
  getRecipeCare,
  isCareComplete,
} from '../share/recipeCare.js';
import {
  getRecipeChanges,
  getRecipeSnapshot,
  isUnrestoredLine,
} from '../share/recipeChanges.js';
import { CARE_HELD } from './writeRecipeCare.js';
import type { CareContent, WrittenCare } from './writeRecipeCare.js';

export type FillCareOutcome =
  | {
      status: 'ok';
      care: RecipeCare | null;
      /** The history entry an Undo takes back; null when nothing was filled in or the history is full. */
      noteId: string | null;
    }
  | { status: 'notFound' }
  | { status: 'held' }
  | { status: 'unavailable' };

const toContent = async (
  firestore: Firestore,
  uid: string,
  recipe: Recipe,
): Promise<CareContent> => ({
  title: recipe.title,
  description: recipe.description ?? null,
  servings: recipe.servings ?? null,
  ingredients: await Promise.all(
    recipe.ingredients.map(async (line) => {
      const id = line.ingredientId;
      const stored = id
        ? (
            await firestore
              .doc(`${kitchenPath(uid, 'ingredients')}/${id}`)
              .get()
          ).get('name')
        : null;
      return {
        name:
          (typeof stored === 'string' && stored) ||
          (id ? (CATALOG_NAMES as Record<string, string>)[id] : null) ||
          line.freeText ||
          '',
        amount: line.amount ?? null,
        unit: line.amount == null ? null : line.unit,
        amountText: line.amountText ?? null,
        note: line.note ?? null,
      };
    }),
  ),
  steps: recipe.steps,
  care: getRecipeCare(recipe),
});

/** Fills only what a saved recipe's keeping details lack and records it as Claude's edit at the person's ask, with Undo while the recipe's history has room. */
export async function fillSavedRecipeCare(
  firestore: Firestore,
  {
    uid,
    recipeId,
    now,
    write,
  }: {
    uid: string;
    recipeId: string;
    now: number;
    write: (content: CareContent) => Promise<WrittenCare>;
  },
): Promise<FillCareOutcome> {
  const recipeRef = firestore.doc(`${kitchenPath(uid, 'recipes')}/${recipeId}`);
  const found = toLiveRecipe(await recipeRef.get());
  if (!found) return { status: 'notFound' };
  const stored = getRecipeCare(found.recipe);
  if (isCareComplete(stored))
    return { status: 'ok', care: stored, noteId: null };

  const filled = await write(await toContent(firestore, uid, found.recipe));
  if (filled === CARE_HELD) return { status: 'held' };
  if (filled === null) return { status: 'unavailable' };

  return firestore.runTransaction(
    async (transaction): Promise<FillCareOutcome> => {
      const [live, notes] = await Promise.all([
        readLiveRecipe(transaction, recipeRef),
        transaction.get(
          firestore
            .collection(kitchenPath(uid, 'notes'))
            .where('recipeId', '==', recipeId)
            .count(),
        ),
      ]);
      if (!live) return { status: 'notFound' };
      const before = getRecipeSnapshot(live.recipe);
      const current = before.care ?? null;
      const care = fillCareGaps(current, filled);
      const changes = getRecipeChanges(before, { ...before, care }, new Map());
      if (changes.length === 0) {
        return { status: 'ok', care: current, noteId: null };
      }

      transaction.update(recipeRef, { care, updatedAt: now });
      const noteId =
        notes.data().count < SOFT_MAX_RECIPE_NOTES ? randomUUID() : null;
      if (noteId !== null) {
        const note: RecipeNote = {
          id: noteId,
          recipeId,
          kind: 'TWEAK',
          text: null,
          changes,
          cookId: null,
          stepIndex: null,
          stepText: null,
          reason: null,
          previous: changes.every(isUnrestoredLine) ? null : before,
          resolvedAt: null,
          resolvedBy: null,
          by: { kind: 'you', name: 'Claude' },
          createdAt: now,
          updatedAt: now,
        };
        transaction.create(
          firestore.doc(`${kitchenPath(uid, 'notes')}/${noteId}`),
          note,
        );
      }
      return { status: 'ok', care, noteId };
    },
  );
}
