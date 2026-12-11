import {
  ARRIVALS_FOLD_AT,
  formatFoldLine,
  getMarkerLabel,
  getMarkerMinutes,
  type TravelMarker,
} from '@apps/waypoint/utils/travelInfo';

export type TravelDirectionKey = TravelMarker['direction'];

/** One row on a day: a single way in or out, or three or more of one direction folded together. */
export interface TravelRowGroup {
  key: string;
  direction: TravelDirectionKey;
  markers: TravelMarker[];
  minutes: number;
}

export const isFoldedGroup = (group: TravelRowGroup) =>
  group.markers.length >= ARRIVALS_FOLD_AT;

/** A day's markers as rows in time order, each direction folding once it reaches `ARRIVALS_FOLD_AT`. */
export function groupDayMarkers(
  markers: readonly TravelMarker[],
): TravelRowGroup[] {
  const directions: TravelDirectionKey[] = ['THERE', 'HOME'];
  return directions
    .flatMap((direction) => {
      const own = markers.filter((marker) => marker.direction === direction);
      if (own.length >= ARRIVALS_FOLD_AT) {
        return [
          {
            key: `fold-${direction}-${own[0].dayIndex}`,
            direction,
            markers: own,
            minutes: getMarkerMinutes(own[0]),
          },
        ];
      }
      return own.map((marker) => ({
        key: marker.key,
        direction,
        markers: [marker],
        minutes: getMarkerMinutes(marker),
      }));
    })
    .sort((first, second) => first.minutes - second.minutes);
}

export const getGroupLine = (
  group: TravelRowGroup,
  nameOf: (uid: string) => string,
) =>
  isFoldedGroup(group)
    ? formatFoldLine(group.markers)
    : getMarkerLabel(group.markers[0], nameOf);
