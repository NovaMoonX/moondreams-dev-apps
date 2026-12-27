import { useEffect, useRef, useState } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { auth } from '@/lib/firebase/config';
import { store, useAppDispatch, useAppSelector } from '@/store';
import { waitUntil } from '@/utils/waitUntil';
import { HOME_SECTIONS_WORDS } from '@apps/runway/constants';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  markHomeSectionsSeen,
  setHomeSections,
} from '@apps/runway/store/actions/planActions';
import {
  holdHomeSections,
  releaseHomeSections,
} from '@apps/runway/store/runwaySlice';
import {
  selectHomeSections,
  selectSeenHomeSections,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  HOME_SECTION_IDS,
  type HomeSectionId,
  type HomeSectionSetting,
} from '@apps/runway/types';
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
      dispatch(releaseHomeSections(seq));
      if (auth.currentUser?.uid === uid) {
        addToast({ title: HOME_SECTIONS_WORDS.failed, type: 'error' });
      }
    }
  };

  const setShown = async (id: HomeSectionId, isShown: boolean) => {
    const saved = change((current) => toggleHomeSection(current, id, isShown));
    if (!isShown && user) {
      // Turned off by the person, so it is never announced as new.
      await getRunwayEncryption(user.uid)
        .then((encryption) => markHomeSectionsSeen(user.uid, encryption, [id]))
        .catch((error: unknown) =>
          console.error('Saving the seen Home sections failed', error),
        );
    }
    await saved;
  };

  const move = (rows: HomeSectionId[], id: HomeSectionId, toIndex: number) =>
    change((current) => moveHomeSection(current, rows, id, toIndex));

  return { sections, setShown, move };
}

/** Which hidden sections have content the person hasn't been shown, and how to mark it shown. */
export function useNewHomeSections(
  hasContent: Partial<Record<HomeSectionId, boolean>>,
  isReady: boolean,
) {
  const { user } = useAuth();
  const sections = useAppSelector(selectHomeSections);
  const seen = useAppSelector(selectSeenHomeSections);
  const [marked, setMarked] = useState<readonly HomeSectionId[]>([]);
  const hasBaseline = useRef(false);
  const withContent = HOME_SECTION_IDS.filter((id) => hasContent[id]);
  // What is already off on an older plan was turned off by the person, so it starts seen too.
  const contentKey = HOME_SECTION_IDS.filter(
    (id) =>
      hasContent[id] ||
      sections.some((entry) => entry.id === id && !entry.isShown),
  ).join(',');
  const uid = user?.uid ?? null;

  const save = async (ids: readonly HomeSectionId[]) => {
    if (uid === null) return;
    try {
      await markHomeSectionsSeen(uid, await getRunwayEncryption(uid), ids);
    } catch (error) {
      // The dot comes back on the next visit, which is all a lost write costs.
      console.error('Saving the seen Home sections failed', error);
    }
  };

  // A plan from before this was kept starts with what it already has, so nothing is new on the first open.
  const needsBaseline = isReady && seen === null;
  useEffect(() => {
    if (!needsBaseline || hasBaseline.current || uid === null) return;
    hasBaseline.current = true;
    void getRunwayEncryption(uid)
      .then((encryption) =>
        markHomeSectionsSeen(
          uid,
          encryption,
          contentKey === '' ? [] : (contentKey.split(',') as HomeSectionId[]),
        ),
      )
      .catch((error: unknown) =>
        console.error('Saving the seen Home sections failed', error),
      );
  }, [needsBaseline, uid, contentKey]);

  const newIds =
    seen === null
      ? []
      : sections
          .filter(
            ({ id, isShown }) =>
              !isShown &&
              hasContent[id] &&
              !seen.includes(id) &&
              !marked.includes(id),
          )
          .map(({ id }) => id);

  const markSeen = () => {
    setMarked(withContent);
    void save(withContent);
  };

  return { newIds, markSeen };
}
