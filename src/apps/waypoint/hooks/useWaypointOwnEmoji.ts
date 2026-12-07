import { useIsGateOpen } from '@/hooks/useFeatureGates';

/** True while the person's screens still draw the app's own marks as emoji. */
export function useWaypointOwnEmoji() {
  return !useIsGateOpen('waypoint', 'easier-planning');
}
