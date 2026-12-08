import { useUserInfo } from '@/hooks/useUserInfo';
import type { TripSpace } from '@apps/waypoint/types';
import { getShortName } from '@apps/waypoint/utils/checklistDue';

/** Short names for the trip's members, for lines that say who a to-do is for. */
export function useMemberNames(trip: TripSpace) {
  const members = useUserInfo(Object.keys(trip.members))?.map ?? {};
  return (uid: string) => getShortName(members[uid]?.displayName);
}
