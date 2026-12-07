import { useIsGateOpen } from '@/hooks/useFeatureGates';

/** True while `easier-planning` is closed for the person: Waypoint draws its own marks as emoji, as it always has. */
export function useWaypointOwnEmoji() {
  return !useIsGateOpen('waypoint', 'easier-planning');
}
