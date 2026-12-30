import type { SheetCircle, SheetPerson } from '@/blocks/blockModel';
import { createStore, useStore } from '@/lib/valueStore';

import type { PersonReason } from './personReport';

// The person being reported, for the form, its **What's sent** and the screen after it. Kept here and never in the
// address, which can hold no name. It stays in memory only, until the next one starts or the screen after Send is left.

export type PersonDraft = {
  person: SheetPerson;
  /** The circle they were opened from, for the block sheet's words. */
  circle: SheetCircle | null;
  reason: PersonReason | null;
  hasWords: boolean;
};

const draft = createStore<PersonDraft | null>(null);

export const usePersonDraft = () => useStore(draft);
export const startPersonDraft = (person: SheetPerson, circle: SheetCircle | null) =>
  draft.set({ person, circle, reason: null, hasWords: false });
export function changePersonDraft(change: Partial<Pick<PersonDraft, 'reason' | 'hasWords'>>) {
  const now = draft.get();
  if (now) draft.set({ ...now, ...change });
}
export const dropPersonDraft = () => draft.set(null);
