import { getDatabase, onValue, ref, set } from '@react-native-firebase/database';
import { useEffect, useState } from 'react';

import type { ArrivalsAnswer } from '@/arrivals/arrivalsModel';

// The person's answer to being asked about arrivals, at `waybi/settings/{uid}/arrivals`, read and written only by
// them (and read by the server when it notifies). What a circle reads is `waybi/arrivalsOn/{cid}`, written only by the
// server: true for each person whose arrivals are on there, nothing for a no, no answer or Hidden alike
// (functions/src/apps/waybi/arrivalsShared.ts).

const answerRef = (uid: string) => ref(getDatabase(), `waybi/settings/${uid}/arrivals`);

export const watchArrivalsAnswer = (
  uid: string,
  onChange: (answer: ArrivalsAnswer) => void,
  onError: (error: Error) => void,
) =>
  onValue(
    answerRef(uid),
    (snapshot) => {
      const value: unknown = snapshot.val();
      onChange(typeof value === 'boolean' ? value : null);
    },
    onError,
  );

/** The signed-in person's answer: undefined until it's read, null while they haven't answered. */
export function useArrivalsAnswer(uid: string | null): {
  answer: ArrivalsAnswer | undefined;
  error: Error | null;
} {
  const [state, setState] = useState<{ uid: string | null; answer?: ArrivalsAnswer; error: Error | null }>({
    uid: null,
    error: null,
  });
  useEffect(() => {
    if (uid === null) return;
    return watchArrivalsAnswer(
      uid,
      (answer) => setState({ uid, answer, error: null }),
      (error) => setState({ uid, error }),
    );
  }, [uid]);
  return state.uid === uid ? { answer: state.answer, error: state.error } : { answer: undefined, error: null };
}

/** How long a save waits for the server before the person is told it isn't in yet. */
const SAVE_WAITS_MS = 8000;

/** Saves the answer; rejects when the server hasn't confirmed it, so nobody reads "off" while a circle still hears. */
export async function saveArrivalsAnswer(uid: string, answer: boolean): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The server has not confirmed the answer after 8 seconds')), SAVE_WAITS_MS);
  });
  try {
    await Promise.race([set(answerRef(uid), answer), tooLong]);
  } finally {
    clearTimeout(timer);
  }
}

/** Who has arrivals on in a circle, by uid, as its members may read it. */
export const watchArrivalsOn = (
  cid: string,
  onChange: (on: Record<string, true>) => void,
  onError: (error: Error) => void,
) =>
  onValue(
    ref(getDatabase(), `waybi/arrivalsOn/${cid}`),
    (snapshot) => {
      const value: unknown = snapshot.val();
      const entries = typeof value === 'object' && value !== null ? Object.entries(value) : [];
      onChange(Object.fromEntries(entries.flatMap(([uid, on]) => (on === true ? [[uid, true as const]] : []))));
    },
    onError,
  );
