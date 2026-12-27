import { useState } from 'react';

import { useBackStep } from '@/hooks/useBackHistory';
import { DELETE_WORDS, EDIT_PAGE_WORDS } from '@apps/runway/constants';
import type { FormSubpage } from '@apps/runway/forms/edit/EditPageParts';

export type EditView = 'fields' | 'emoji' | 'delete';

/** Which view of the edit page shows; the back gesture returns to the fields first. */
export function useEditView(name: string) {
  const [view, setView] = useState<EditView>('fields');
  const back = () => setView('fields');
  useBackStep(view !== 'fields', back);
  const titles = {
    emoji: EDIT_PAGE_WORDS.emojiTitle,
    delete: DELETE_WORDS.title(name),
  };
  const subpage: FormSubpage | undefined =
    view === 'fields' ? undefined : { title: titles[view], onBack: back };
  return { view, setView, subpage };
}
