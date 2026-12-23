import { getDatabase, onValue, ref } from '@react-native-firebase/database';

import { type LiveRecord, readLiveRecord } from '@/live/liveDot';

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
