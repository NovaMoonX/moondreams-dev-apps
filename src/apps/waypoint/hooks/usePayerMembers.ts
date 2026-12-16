import { useMemo } from 'react';

import { useUserInfo } from '@/hooks/useUserInfo';
import { useAppSelector } from '@/store';
import type { PayerMember } from '@apps/waypoint/components/PayerChip';
import { selectTripExpenses } from '@apps/waypoint/store/selectors';

/** The trip's members for the payer pills: the viewer, then whoever paid the most on this trip, then by name. */
export function usePayerMembers(
  memberIds: string[],
  currentUserId: string,
): PayerMember[] {
  const info = useUserInfo(memberIds)?.map;
  const expenses = useAppSelector(selectTripExpenses);
  return useMemo(() => {
    const nameOf = (uid: string) => info?.[uid]?.displayName || 'Trip member';
    const paidCounts = expenses.reduce<Map<string, number>>(
      (tally, expense) =>
        expense.status === 'PAID' && expense.payerUid !== null
          ? tally.set(expense.payerUid, (tally.get(expense.payerUid) ?? 0) + 1)
          : tally,
      new Map(),
    );
    return [...memberIds]
      .sort(
        (a, b) =>
          Number(b === currentUserId) - Number(a === currentUserId) ||
          (paidCounts.get(b) ?? 0) - (paidCounts.get(a) ?? 0) ||
          nameOf(a).localeCompare(nameOf(b)),
      )
      .map((uid) => ({
        uid,
        name: nameOf(uid),
        isYou: uid === currentUserId,
        user: {
          uid,
          displayName: info?.[uid]?.displayName,
          photoURL: info?.[uid]?.photoURL,
        },
      }));
  }, [memberIds, currentUserId, info, expenses]);
}
