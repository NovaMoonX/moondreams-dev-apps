import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { auth } from '@/lib/firebase/config';
import { store, useAppDispatch, useAppSelector } from '@/store';
import { waitUntil } from '@/utils/waitUntil';
import { HOME_PIN_WORDS, HOME_TILE_COUNT } from '@apps/runway/constants';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  setHomePin,
  setHomePinOrder,
} from '@apps/runway/store/actions/planActions';
import { holdHomePins, releaseHomePins } from '@apps/runway/store/runwaySlice';
import {
  selectEnvelopes,
  selectHomePins,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly } from '@apps/runway/types';
import { withHiddenPins } from '@apps/runway/utils/homePins';

const HOLD_TIMEOUT_MS = 15_000;
let holdSeq = 0;

/** The envelopes pinned to Home and the writes that pin, unpin and reorder them; each shows at once, is saved in the background and goes back with a toast when it fails. */
export function useHomePins(today: DateOnly) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const dispatch = useAppDispatch();
  const pins = useAppSelector((state) => selectHomePins(state, today));
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const liveIds = envelopes.map(({ item }) => item.id);
  const isFull = pins.length >= HOME_TILE_COUNT;

  const failed = (error: unknown) =>
    addToast({
      title:
        error instanceof Error && error.message === HOME_PIN_WORDS.full
          ? HOME_PIN_WORDS.full
          : HOME_PIN_WORDS.failed,
      type: 'error',
    });

  const hold = (next: string[]) => {
    holdSeq += 1;
    const saved = store.getState().runway.plan?.homePins ?? null;
    dispatch(
      holdHomePins({
        pins: withHiddenPins(next, saved, liveIds),
        seq: holdSeq,
      }),
    );
    return holdSeq;
  };

  const isStillHeld = (seq: number) =>
    store.getState().runway.heldHomePins?.seq === seq;

  const save = async (
    uid: string,
    seq: number,
    write: () => Promise<string[]>,
  ) => {
    try {
      const written = await write();
      // The server's list can differ from the held one when another device changed the pins meanwhile.
      if (isStillHeld(seq)) dispatch(holdHomePins({ pins: written, seq }));
      await waitUntil(() => !isStillHeld(seq), { timeoutMs: HOLD_TIMEOUT_MS });
      dispatch(releaseHomePins(seq));
      return auth.currentUser?.uid === uid;
    } catch (error) {
      dispatch(releaseHomePins(null));
      if (auth.currentUser?.uid === uid) failed(error);
      return false;
    }
  };

  const setPin = async (itemId: string, name: string, isPinned: boolean) => {
    if (!user) return;
    if (isPinned && !pins.includes(itemId) && isFull) {
      failed(new Error(HOME_PIN_WORDS.full));
      return;
    }
    const next = isPinned
      ? Array.from(new Set([...pins, itemId]))
      : pins.filter((id) => id !== itemId);
    const seq = hold(next);
    const isSaved = await save(user.uid, seq, async () => {
      const encryption = await getRunwayEncryption(user.uid);
      return setHomePin(user.uid, encryption, itemId, isPinned, liveIds);
    });
    if (!isSaved) return;
    addToast({
      title: isPinned
        ? HOME_PIN_WORDS.pinnedToast(name)
        : HOME_PIN_WORDS.unpinnedToast(name),
      type: 'success',
    });
  };

  const reorder = async (order: string[]) => {
    if (!user) return;
    const seq = hold(order);
    await save(user.uid, seq, async () => {
      const encryption = await getRunwayEncryption(user.uid);
      return setHomePinOrder(user.uid, encryption, order, liveIds);
    });
  };

  return { pins, isFull, setPin, reorder };
}
