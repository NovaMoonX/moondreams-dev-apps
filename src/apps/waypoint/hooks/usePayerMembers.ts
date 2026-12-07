import { useMemo } from 'react';

import { useUserInfo } from '@/hooks/useUserInfo';
import type { PayerMember } from '@apps/waypoint/components/PayerChip';

/** The trip's members for the payer pills, the viewer first. */
export function usePayerMembers(
  memberIds: string[],
  currentUserId: string,
): PayerMember[] {
  const info = useUserInfo(memberIds)?.map;
  return useMemo(
    () =>
      [...memberIds]
        .sort(
          (a, b) => Number(b === currentUserId) - Number(a === currentUserId),
        )
        .map((uid) => ({
          uid,
          name: info?.[uid]?.displayName || 'Trip member',
          isYou: uid === currentUserId,
          user: {
            uid,
            displayName: info?.[uid]?.displayName,
            photoURL: info?.[uid]?.photoURL,
          },
        })),
    [memberIds, currentUserId, info],
  );
}
