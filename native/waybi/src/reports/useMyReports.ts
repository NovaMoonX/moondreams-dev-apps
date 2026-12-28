import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { useEffect, useState } from 'react';

import { type MyReport, questionsWaiting, readMyReports } from './reportModel';

/** The signed-in person's reports, live and newest first; `loaded` stays false until the first answer. */
export function useMyReports(uid: string | null): { reports: MyReport[]; loaded: boolean } {
  const [state, setState] = useState<{ uid: string | null; reports: MyReport[] }>({ uid: null, reports: [] });
  useEffect(() => {
    if (uid === null) return undefined;
    return onValue(
      ref(getDatabase(), `waybi/myReports/${uid}`),
      (snapshot) => setState({ uid, reports: readMyReports(snapshot.val()) }),
      // Your reports then says it is loading, and the next opening asks again.
      (error) => console.warn('Waybi could not read your reports', error),
    );
  }, [uid]);
  return uid !== null && state.uid === uid ? { reports: state.reports, loaded: true } : { reports: [], loaded: false };
}

/** How many of the person's reports wait on an answer from them. */
export const useQuestions = (uid: string | null): number => questionsWaiting(useMyReports(uid).reports);
