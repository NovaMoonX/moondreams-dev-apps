import { httpsCallable } from 'firebase/functions';

import { functions } from '@/lib/firebase/config';
import type { RecipeCare } from '@apps/pinch/types';

const fillCallable = httpsCallable<{ recipeId: string }, { care: RecipeCare }>(
  functions,
  'fillPinchRecipeCare',
  { timeout: 60_000 },
);

/** Has Claude fill in the keeping details a saved recipe lacks; the server writes them to the recipe and returns its care. */
export async function fillRecipeCare(recipeId: string) {
  const { data } = await fillCallable({ recipeId });
  return data.care;
}
