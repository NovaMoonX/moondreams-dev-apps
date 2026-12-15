import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { auth } from '@/lib/firebase/config';
import { store, useAppDispatch, useAppSelector } from '@/store';
import { waitUntil } from '@/utils/waitUntil';
import { HOME_SECTIONS_WORDS } from '@apps/runway/constants';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { setHomeSections } from '@apps/runway/store/actions/planActions';
import {
  holdHomeSections,
  releaseHomeSections,
} from '@apps/runway/store/runwaySlice';
import { selectHomeSections } from '@apps/runway/store/selectors/runwaySelectors';
import type { HomeSectionId, HomeSectionSetting } from '@apps/runway/types';
import {
  isSameHomeSections,
  moveHomeSection,
  toggleHomeSection,
} from '@apps/runway/utils/homeSections';

const HOLD_TIMEOUT_MS = 15_000;
let holdSeq = 0;

/** Home's sections and the writes that show, hide and reorder them; each shows at once, is saved in the background and lets go with a toast when it fails. */
export function useHomeSections() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const dispatch = useAppDispatch();
  const sections = useAppSelector(selectHomeSections);

  const isStillHeld = (seq: number) =>
    store.getState().runway.heldHomeSections?.seq === seq;

  const change = async (
    apply: (current: HomeSectionSetting[]) => HomeSectionSetting[],
  ) => {
    if (!user) return;
    const uid = user.uid;
    holdSeq += 1;
    const seq = holdSeq;
    dispatch(
      holdHomeSections({
        sections: apply(selectHomeSections(store.getState())),
        seq,
      }),
    );
    try {
      const encryption = await getRunwayEncryption(uid);
      const written = await setHomeSections(uid, encryption, apply);
      if (
        isStillHeld(seq) &&
        !isSameHomeSections(
          store.getState().runway.heldHomeSections?.sections ?? [],
          written,
        )
      ) {
        dispatch(holdHomeSections({ sections: written, seq }));
      }
      await waitUntil(() => !isStillHeld(seq), { timeoutMs: HOLD_TIMEOUT_MS });
      dispatch(releaseHomeSections(seq));
    } catch (error) {
      console.error('Saving Home sections failed', error);
      dispatch(releaseHomeSections(null));
      if (auth.currentUser?.uid === uid) {
        addToast({ title: HOME_SECTIONS_WORDS.failed, type: 'error' });
      }
    }
  };

  const setShown = (id: HomeSectionId, isShown: boolean) =>
    change((current) => toggleHomeSection(current, id, isShown));

  const move = (rows: HomeSectionId[], id: HomeSectionId, toIndex: number) =>
    change((current) => moveHomeSection(current, rows, id, toIndex));

  return { sections, setShown, move };
}
