import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useAppSelector } from '@/store';
import { useShownTravelInfos } from '@apps/waypoint/hooks/useShownTravelInfos';
import { selectFlightStatuses } from '@apps/waypoint/store/selectors';
import type { TripSpace } from '@apps/waypoint/types';
import {
  findLegFlightStatus,
  formatFlightStatus,
} from '@apps/waypoint/utils/flightStatus';
import { getTripLeg, type TravelMarker } from '@apps/waypoint/utils/travelInfo';
import { getEffectiveTimezone } from '@apps/waypoint/utils/tripTime';

/** The latest status of the flight a way in or out rides, when it has one, with when it was checked. */
export function useFlightStatusLine(trip: TripSpace, marker: TravelMarker | null) {
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const statuses = useAppSelector(selectFlightStatuses);
  const infos = useShownTravelInfos();
  if (!isEasierPlanning || marker === null || marker.way !== 'FLYING') return null;
  const info = infos.find((each) => each.id === marker.travelInfoId);
  const leg = info === undefined ? null : getTripLeg(info);
  if (leg === null) return null;
  const status = findLegFlightStatus(statuses, trip.startDate, leg);
  const isHome = marker.direction === 'HOME';
  const zone = getEffectiveTimezone(trip, isHome ? leg.departZone : leg.arriveZone);
  const line =
    zone === null ? null : formatFlightStatus(status, isHome ? 'DEPART' : 'ARRIVE', zone);
  return line === null || status?.checkedAt == null
    ? null
    : { ...line, checkedAt: status.checkedAt };
}
