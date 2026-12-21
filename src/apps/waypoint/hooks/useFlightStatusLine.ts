import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { useShownTravelInfos } from '@apps/waypoint/hooks/useShownTravelInfos';
import { selectFlightStatuses } from '@apps/waypoint/store/selectors';
import type { TravelInfo, TravelLeg, TripSpace } from '@apps/waypoint/types';
import {
  findLegFlightStatus,
  formatFlightStatus,
} from '@apps/waypoint/utils/flightStatus';
import { getTripLeg, type TravelMarker } from '@apps/waypoint/utils/travelInfo';
import { getEffectiveTimezone } from '@apps/waypoint/utils/tripTime';

const FINAL_WORDS = new Set(['LANDED', 'CANCELLED', 'DIVERTED']);
const FRESH_MS = 90 * 60_000;

function useLegStatusLine(
  trip: TripSpace,
  leg: TravelLeg | null,
  end: 'ARRIVE' | 'DEPART',
) {
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const now = useNow(60_000);
  const statuses = useAppSelector(selectFlightStatuses);
  if (!isEasierPlanning || leg === null) return null;
  const status = findLegFlightStatus(statuses, trip.startDate, leg);
  const zone = getEffectiveTimezone(trip, end === 'DEPART' ? leg.departZone : leg.arriveZone);
  const line = zone === null ? null : formatFlightStatus(status, end, zone);
  if (line === null || status?.checkedAt == null) return null;
  const isFinal = status.status !== null && FINAL_WORDS.has(status.status);
  return isFinal || now - status.checkedAt <= FRESH_MS ? { ...line, checkedAt: status.checkedAt } : null;
}

/** The latest status of the flight a way in or out rides, with when it was checked; a status that can still change is dropped once its check is over 90 minutes old. */
export function useFlightStatusLine(trip: TripSpace, marker: TravelMarker | null) {
  const infos = useShownTravelInfos();
  const info = marker === null || marker.way !== 'FLYING' ? undefined : infos.find((each) => each.id === marker.travelInfoId);
  return useLegStatusLine(trip, info === undefined ? null : getTripLeg(info), marker?.direction === 'HOME' ? 'DEPART' : 'ARRIVE');
}

/** The same status line for a flight booked between two stops, read at its landing. */
export function useBookedFlightStatusLine(trip: TripSpace, info: TravelInfo | null) {
  return useLegStatusLine(trip, info === null || info.way !== 'FLYING' ? null : (info.legs[info.legs.length - 1] ?? null), 'ARRIVE');
}
