import { useEffect, useSyncExternalStore } from 'react';

import { useAuth } from '@hooks/useAuth';
import { useCanSeeDebugDetails } from '@lib/debugProfiles/useCanSeeDebugDetails';
import {
  claimTurnLog,
  readTurnLog,
  recordTurnSession,
  setTurnLogRecording,
  subscribeTurnLog,
} from '@/lib/speech/turnLog';

/** The conversation log's events, oldest first, updating as they are recorded. */
export const useTurnLog = () =>
  useSyncExternalStore(subscribeTurnLog, readTurnLog);

/** Records the conversation log while this screen shows, only for viewers who can see debug details; returns whether they can. A `session` (what the screen is for) marks where this sitting starts and ends in the log. */
export function useTurnLogRecording(session?: string) {
  const canSee = useCanSeeDebugDetails();
  const uid = useAuth().user?.uid ?? null;
  useEffect(() => {
    claimTurnLog(uid);
  }, [uid]);
  useEffect(() => {
    setTurnLogRecording(canSee);
    if (session !== undefined) recordTurnSession(`${session}: started`);
    return () => {
      if (session !== undefined) recordTurnSession(`${session}: ended`);
      setTurnLogRecording(false);
    };
  }, [canSee, session]);
  return canSee;
}
