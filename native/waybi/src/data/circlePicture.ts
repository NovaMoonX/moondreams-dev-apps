import { getDatabase, onValue, ref, serverTimestamp, set } from '@react-native-firebase/database';
import { useEffect, useState } from 'react';

import { readCirclePicture, type StoredPicture, toWrite } from '@/circles/pictureModel';
import { confirmedWithin, OfflineError, whenConnected } from '@/data/circles';

// A circle's picture in the Realtime Database (src/circles/pictureModel.ts has the shape).

const pictureRef = (cid: string) => ref(getDatabase(), `waybi/circlePicture/${cid}`);

/** A circle's stored picture, live; `loaded` stays false until the first answer, and a refused read counts as none. */
export function useStoredPicture(cid: string | null): { stored: StoredPicture | null; loaded: boolean } {
  const [state, setState] = useState<{ cid: string | null; stored: StoredPicture | null }>({ cid: null, stored: null });
  useEffect(() => {
    if (!cid) return undefined;
    return onValue(
      pictureRef(cid),
      (snapshot) => setState({ cid, stored: readCirclePicture(snapshot.val()) }),
      (error) => {
        console.warn("Waybi could not read a circle's picture", error);
        setState({ cid, stored: null });
      },
    );
  }, [cid]);
  return state.cid === cid && cid !== null ? { stored: state.stored, loaded: true } : { stored: null, loaded: false };
}

/**
 * Gives a circle its picture for everyone in it. With no signal it throws an `OfflineError` before anything is sent.
 * `sending` means it went out but wasn't confirmed in time: it still lands once the signal is back.
 */
export async function saveCirclePicture(cid: string, picture: StoredPicture): Promise<'saved' | 'sending'> {
  await whenConnected();
  try {
    await confirmedWithin(
      set(pictureRef(cid), { ...toWrite(picture), updatedAt: serverTimestamp() }),
      "Changing the circle's picture",
    );
    return 'saved';
  } catch (error) {
    if (error instanceof OfflineError) return 'sending';
    throw error;
  }
}
