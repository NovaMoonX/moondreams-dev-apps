import { getDatabase, onValue, ref, remove, set } from '@react-native-firebase/database';

import { callFunction } from '@/lib/firebase/callable';

import { type LookRecord, type LookSetting, readLookRecord, readLookRecords, readLookSetting } from './lookModel';

// Look now's reads and writes (#1784). The server writes every Look (askWaybiLook, answerWaybiLook); a person writes
// only their own Looking choice for each other person. The database rules decide every read.

type Unsubscribe = () => void;

function watch<T>(
  path: string,
  read: (value: unknown) => T,
  onChange: (value: T) => void,
  onError: (e: Error) => void,
) {
  return onValue(ref(getDatabase(), path), (snapshot) => onChange(read(snapshot.val())), onError) as Unsubscribe;
}

/** Every Look at the signed-in person, by who asked (`waybi/looks/{uid}`). */
export const watchLooksAtMe = (
  uid: string,
  onChange: (looks: Record<string, LookRecord>) => void,
  onError: (error: Error) => void,
) => watch(`waybi/looks/${uid}`, readLookRecords, onChange, onError);

/** The signed-in person's own asks, by whom they asked (`waybi/lookOut/{uid}`). */
export const watchMyLooks = (
  uid: string,
  onChange: (looks: Record<string, LookRecord>) => void,
  onError: (error: Error) => void,
) => watch(`waybi/lookOut/${uid}`, readLookRecords, onChange, onError);

/** One Look at the signed-in person, from `viewer`. */
export const watchLookFrom = (
  uid: string,
  viewer: string,
  onChange: (look: LookRecord | null) => void,
  onError: (error: Error) => void,
) => watch(`waybi/looks/${uid}/${viewer}`, readLookRecord, onChange, onError);

/** The signed-in person's Looking choice for `viewer`: Ask me unless they picked another. */
export const watchLookSetting = (
  uid: string,
  viewer: string,
  onChange: (setting: LookSetting) => void,
  onError: (error: Error) => void,
) => watch(`waybi/lookSettings/${uid}/${viewer}`, readLookSetting, onChange, onError);

/** Every choice the signed-in person made that isn't Ask me (Always allow or Never), by the other person's id. */
export const watchMyLookChoices = (
  uid: string,
  onChange: (choices: Record<string, LookSetting>) => void,
  onError: (error: Error) => void,
) =>
  watch(
    `waybi/lookSettings/${uid}`,
    (value) =>
      Object.fromEntries(
        Object.entries(typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}).flatMap(
          ([other, raw]) => {
            const setting = readLookSetting(raw);
            return setting === 'ask' ? [] : [[other, setting]];
          },
        ),
      ),
    onChange,
    onError,
  );

/** Ask me is stored as nothing, so it's the default for everyone not picked. */
export const setLookSetting = (uid: string, viewer: string, setting: LookSetting) => {
  const at = ref(getDatabase(), `waybi/lookSettings/${uid}/${viewer}`);
  return setting === 'ask' ? remove(at) : set(at, setting);
};

export type AskAnswer = { state: LookRecord['state']; untilMs: number | null; delivered: boolean };

/** Asks to see `of` Live for a few minutes; the server decides from their choice for you. */
export const askToLook = (of: string) => callFunction<AskAnswer>('askWaybiLook', { of });

/** The looked-at person's answer to `from`: yes, no, or stop a running Look now. */
export const answerLook = (from: string, answer: 'yes' | 'no' | 'stop') =>
  callFunction<{ state: LookRecord['state']; untilMs: number | null }>('answerWaybiLook', { from, answer });
