/**
 * People come first where things overlap on the map (Nova, Dec 25). Android draws every map pin as a picture in the
 * map, in the order the pins were added, and MapLibre gives no way to put one pin above another there. So a place's
 * icon that would touch a person's pin isn't drawn at all; the place's ring still shows (as #1822 does while someone
 * stands inside a place). #1802 brings the same rule with its piles and replaces this file's twin there.
 */

/** A place's icon box, in points. */
export const PLACE_ICON_PT = 48;
/** The largest a person's pin is, in points. */
export const PERSON_PIN_PT = 44;
/** Middles closer than this touch on screen. */
export const ICON_CLEAR_PT = (PLACE_ICON_PT + PERSON_PIN_PT) / 2;

/** Where a spot sits on the world map at a zoom, in points (Web Mercator, 512 points across at zoom 0). */
export function worldPoint(
  lon: number,
  lat: number,
  zoom: number,
): [number, number] {
  const scale = 512 * 2 ** zoom;
  const sin = Math.sin(
    (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180,
  );
  return [
    ((lon + 180) / 360) * scale,
    (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  ];
}

/** True when a place's icon at this zoom would touch any person's pin. */
export function touchesPerson(
  place: { lat: number; lng: number },
  people: { lat: number; lon: number }[],
  zoom: number,
): boolean {
  const [px, py] = worldPoint(place.lng, place.lat, zoom);
  return people.some((person) => {
    const [x, y] = worldPoint(person.lon, person.lat, zoom);
    return (x - px) ** 2 + (y - py) ** 2 < ICON_CLEAR_PT ** 2;
  });
}
