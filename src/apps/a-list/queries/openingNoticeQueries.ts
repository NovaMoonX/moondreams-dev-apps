import { queryOptions } from '@tanstack/react-query';
import { doc, getDoc } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type { OpeningNoticeRecord } from '@apps/a-list/types';

/** What the last Thursday run decided for the member; null before the first. Read only by debug viewers. */
export function openingNoticeQueryOptions(uid: string) {
  return queryOptions({
    queryKey: ['a-list', 'opening-notice', uid] as const,
    queryFn: async () => {
      const snapshot = await getDoc(
        doc(db, 'apps', 'a-list', 'memberships', uid, 'openingNotices', 'latest'),
      );
      return snapshot.exists() ? (snapshot.data() as OpeningNoticeRecord) : null;
    },
    staleTime: 0,
  });
}
