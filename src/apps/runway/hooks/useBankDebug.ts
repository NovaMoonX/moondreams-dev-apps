import { useQuery } from '@tanstack/react-query';
import {
  collection,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';

import { useAuth } from '@/hooks/useAuth';
import { db } from '@lib/firebase/config';
import { createSealedReader } from '@lib/security';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { openJson } from '@apps/runway/security';
import type {
  BankEventDoc,
  BankEventSealed,
  OpenBankEvent,
  SyncRunDoc,
} from '@apps/runway/types';

const PURCHASE_EVENTS = 50;
const TARGET_EVENTS = 100;
const SYNC_RUNS = 20;

interface BankDebugRequest {
  /** The bank charge whose events to read. */
  purchaseId?: string | null;
  /** The card or account whose events to read. */
  targetId?: string | null;
  /** The sign-in whose sync runs to read. */
  linkId?: string | null;
  /** True only while a debug sheet is open: nothing is read before. */
  isEnabled: boolean;
}

const planPath = (uid: string, name: string) =>
  collection(db, 'apps', 'runway', 'plans', uid, name);

/** One read from the server of what the bank sent and what each sync did, for a debug sheet: never listened to, and never run until `isEnabled`. Events that won't open are left out. */
export function useBankDebug({
  purchaseId = null,
  targetId = null,
  linkId = null,
  isEnabled,
}: BankDebugRequest) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const events = useQuery({
    queryKey: ['runway', 'bankEvents', uid, purchaseId, targetId],
    enabled: isEnabled && uid !== null && (purchaseId ?? targetId) !== null,
    staleTime: 0,
    gcTime: 60_000,
    queryFn: async (): Promise<OpenBankEvent[]> => {
      if (uid === null) return [];
      const snapshot = await getDocsFromServer(
        purchaseId !== null
          ? query(
              planPath(uid, 'bankEvents'),
              where('purchaseId', '==', purchaseId),
              orderBy('at', 'desc'),
              limit(PURCHASE_EVENTS),
            )
          : query(
              planPath(uid, 'bankEvents'),
              where('targetId', '==', targetId),
              orderBy('at', 'desc'),
              limit(TARGET_EVENTS),
            ),
      );
      const read = createSealedReader(await getRunwayEncryption(uid), openJson);
      const opened = await Promise.all(
        snapshot.docs.map(async (entry) => {
          const { sealed, ...rest } = {
            ...(entry.data() as BankEventDoc),
            id: entry.id,
          };
          try {
            return { ...rest, ...(await read<BankEventSealed>(sealed)) };
          } catch (error) {
            console.error('An unreadable bank event', error);
            return null;
          }
        }),
      );
      return opened.filter((entry): entry is OpenBankEvent => entry !== null);
    },
  });
  const runs = useQuery({
    queryKey: ['runway', 'syncRuns', uid, linkId],
    enabled: isEnabled && uid !== null && linkId !== null,
    staleTime: 0,
    gcTime: 60_000,
    queryFn: async (): Promise<SyncRunDoc[]> => {
      if (uid === null) return [];
      const snapshot = await getDocsFromServer(
        query(
          planPath(uid, 'syncRuns'),
          where('linkId', '==', linkId),
          orderBy('at', 'desc'),
          limit(SYNC_RUNS),
        ),
      );
      return snapshot.docs.map((entry) => ({
        ...(entry.data() as SyncRunDoc),
        id: entry.id,
      }));
    },
  });

  return {
    events: events.data ?? [],
    runs: runs.data ?? [],
    isLoading: events.isLoading || runs.isLoading,
    error: events.error ?? runs.error ?? null,
  };
}
