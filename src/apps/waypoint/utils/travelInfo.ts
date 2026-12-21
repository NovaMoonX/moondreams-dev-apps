import { formatClockTime } from '@/utils/formatUtils';
import type {
  TravelDirection,
  TravelInfo,
  TravelLeg,
  TravelWay,
} from '@apps/waypoint/types';

export const TRAVEL_WAY_LABELS: Record<Exclude<TravelWay, 'BOAT'>, string> = {
  FLYING: 'Flying',
  DRIVING: 'Driving',
  TRAIN_OR_BUS: 'Train or bus',
  LIVES_THERE: 'I live there',
  NOT_SURE: 'Not sure yet',
};

/** Ways with a time at the trip: the others draw no marker and make no travel day. */
export const isTimedWay = (way: TravelWay) =>
  way !== 'LIVES_THERE' && way !== 'NOT_SURE';

export interface TravelMarker {
  key: string;
  travelInfoId: string;
  direction: Exclude<TravelDirection, 'BETWEEN'>;
  way: TravelWay;
  travellerIds: string[];
  dayIndex: number;
  time: string | null;
  place: string | null;
  flightLabel: string | null;
}

/** The leg that meets the trip: the way there's last arrival, the way home's first departure. */
export function getTripLeg(info: TravelInfo): TravelLeg | null {
  if (info.legs.length === 0) return null;
  return info.direction === 'HOME'
    ? info.legs[0]
    : info.legs[info.legs.length - 1];
}

const toFlightLabel = (leg: TravelLeg) =>
  leg.flight === null
    ? null
    : `${leg.flight.airlineIata} ${leg.flight.flightNumber}`.trim() || null;

function toMarker(info: TravelInfo): TravelMarker | null {
  if (info.direction === 'BETWEEN' || !isTimedWay(info.way)) return null;
  const leg = getTripLeg(info);
  if (leg === null) return null;
  const isHome = info.direction === 'HOME';
  const dayIndex = isHome ? leg.departDayIndex : leg.arriveDayIndex;
  if (dayIndex === null) return null;
  const end = isHome ? leg.from : leg.to;
  return {
    key: `travel-${info.id}`,
    travelInfoId: info.id,
    direction: info.direction,
    way: info.way,
    travellerIds: info.travellerIds,
    dayIndex,
    time: isHome ? leg.departTime : leg.arriveTime,
    place: end === null ? null : (end.code ?? end.label),
    flightLabel: toFlightLabel(leg),
  };
}

const toMinutes = (time: string | null) => {
  if (time === null) return -1;
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/** Every arrival and departure with a day, in time order. */
export function getTravelMarkers(infos: readonly TravelInfo[]): TravelMarker[] {
  return infos
    .map(toMarker)
    .filter((marker): marker is TravelMarker => marker !== null)
    .sort(
      (a, b) =>
        a.dayIndex - b.dayIndex || toMinutes(a.time) - toMinutes(b.time),
    );
}

export const getMarkerMinutes = (marker: TravelMarker) =>
  toMinutes(marker.time);

/** Days on which someone arrives or leaves. */
export const getTravelDayIndexes = (infos: readonly TravelInfo[]) =>
  new Set(getTravelMarkers(infos).map((marker) => marker.dayIndex));

/** "Alex", "Alex and Sam", "Alex, Sam and Jo". */
export function formatTravellerNames(
  travellerIds: readonly string[],
  nameOf: (uid: string) => string,
) {
  const names = travellerIds.map(nameOf);
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function getVerb(marker: TravelMarker) {
  const isOne = marker.travellerIds.length === 1;
  if (marker.direction === 'HOME') return isOne ? 'leaves' : 'leave';
  if (marker.way === 'FLYING') return isOne ? 'lands' : 'land';
  return isOne ? 'arrives' : 'arrive';
}

/** "Alex and Sam land", "Jo leaves", "Priya arrives". */
export const getMarkerLabel = (
  marker: TravelMarker,
  nameOf: (uid: string) => string,
) => `${formatTravellerNames(marker.travellerIds, nameOf)} ${getVerb(marker)}`;

/** "3:40 PM", "around 6:00 PM" for a drive, or `null` with no time. */
export function formatMarkerTime(marker: TravelMarker) {
  if (marker.time === null) return null;
  const clock = formatClockTime(marker.time);
  return marker.way === 'DRIVING' ? `around ${clock}` : clock;
}

/** The person's journey in one direction, if they are on one. */
export const getJourneyFor = (
  infos: readonly TravelInfo[],
  uid: string,
  direction: Exclude<TravelDirection, 'BETWEEN'>,
) =>
  infos.find(
    (info) => info.direction === direction && info.travellerIds.includes(uid),
  ) ?? null;

/** Three or more arrivals or departures on one day fold into one row. */
export const ARRIVALS_FOLD_AT = 3;

function formatTimeSpan(times: readonly string[]) {
  if (times.length === 0) return null;
  const first = times[0];
  const last = times[times.length - 1];
  if (first === last) return formatClockTime(first);
  return `${formatClockTime(first)} to ${formatClockTime(last)}`;
}

/** How many people the markers carry, so a fold and the sheet it opens count alike. */
export const countTravellers = (markers: readonly TravelMarker[]) =>
  markers.reduce((count, marker) => count + marker.travellerIds.length, 0);

/** "4 arriving · 11:20 AM to 5:05 PM", or "3 leaving · …". */
export function formatFoldLine(markers: readonly TravelMarker[]) {
  const verb = markers[0]?.direction === 'HOME' ? 'leaving' : 'arriving';
  const times = markers
    .map((marker) => marker.time)
    .filter((time): time is string => time !== null);
  return [`${countTravellers(markers)} ${verb}`, formatTimeSpan(times)]
    .filter(Boolean)
    .join(' · ')
    .replace(/ (AM|PM)/g, '\u00a0$1');
}

/** Members with no journey in a direction, in the order given; for the way home, people who live there are left out. */
export function getMissingTravellers(
  infos: readonly TravelInfo[],
  memberIds: readonly string[],
  direction: Exclude<TravelDirection, 'BETWEEN'>,
) {
  return memberIds.filter((uid) => {
    if (getJourneyFor(infos, uid, direction) !== null) return false;
    return (
      direction === 'THERE' ||
      getJourneyFor(infos, uid, 'THERE')?.way !== 'LIVES_THERE'
    );
  });
}

/** Journeys in a direction and way someone could join: "Same flight as someone?" */
export const getJoinableJourneys = (
  infos: readonly TravelInfo[],
  uid: string,
  direction: Exclude<TravelDirection, 'BETWEEN'>,
  way: TravelWay,
) =>
  isTimedWay(way)
    ? infos.filter(
        (info) =>
          info.direction === direction &&
          info.way === way &&
          !info.travellerIds.includes(uid),
      )
    : [];
