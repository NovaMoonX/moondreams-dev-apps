import { getDatabase, onValue, ref } from '@react-native-firebase/database';

import { type LivePause, type LiveRecord, readLiveRecord, readPause } from '@/live/liveDot';

/**
 * A person's Live record (`waybi/stream/{uid}`) as the phone rewrites it, every few seconds while they move. The rules
 * let only the people they share Live with read it (docs/decisions/2026-12-22-waybi-live-record.md); a refused read
 * reaches `onError` and ends the read.
 */
export const watchLiveRecord = (
  uid: string,
  onChange: (record: LiveRecord | null) => void,
  onError: (error: Error) => void,
) =>
  onValue(ref(getDatabase(), `waybi/stream/${uid}`), (snapshot) => onChange(readLiveRecord(snapshot.val())), onError);

/**
 * Why the signed-in person's own Live isn't at full pace, as their circles read it (null when it is). Only that one
 * value of their own record, so a moving phone's spots every few seconds don't reach the screen.
 */
export const watchMyLivePause = (
  uid: string,
  onChange: (pause: LivePause | null) => void,
  onError: (error: Error) => void,
) => onValue(ref(getDatabase(), `waybi/stream/${uid}/paused`), (snapshot) => onChange(readPause(snapshot.val())), onError);
