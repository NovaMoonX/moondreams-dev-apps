import { httpsCallable } from 'firebase/functions';

import { functions } from '@/lib/firebase/config';
import type { RecipeCare } from '@apps/pinch/types';

interface FilledCare {
  care: RecipeCare | null;
  /** The history entry an Undo takes back; null when nothing was filled in or the history is full. */
  noteId: string | null;
}

const fillCallable = httpsCallable<{ recipeId: string }, FilledCare>(
  functions,
  'fillPinchRecipeCare',
  { timeout: 60_000 },
);

const running = new Map<string, Promise<FilledCare>>();

/** Has Claude fill in the keeping details a saved recipe lacks; the server writes them to the recipe. Asked again while it is still working, it answers with the same call. */
export function fillRecipeCare(recipeId: string): Promise<FilledCare> {
  const current = running.get(recipeId);
  if (current) return current;

  const call = fillCallable({ recipeId })
    .then(({ data }) => data)
    .finally(() => running.delete(recipeId));
  running.set(recipeId, call);
  return call;
}
