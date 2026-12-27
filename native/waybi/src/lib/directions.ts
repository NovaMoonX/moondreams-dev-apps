// Directions to a person's spot (#1602; canvas "Person sheet": the main button **Directions to Kai**, with the spot's
// age under it). Built on Open in maps (`openInMapsAction` in src/map/openInMaps.ts, #1669): the screen passes in its
// action, so the pin's label, the guard against a missing or broken spot and the line under the button are the same in
// both places, and the person's name never reaches the map app. Pure, with no imports, so scripts/checkPersonPage.mjs
// runs it.
//
// Android has no way to start a route in whichever maps app the person chose (only `google.navigation:`, which forces
// Google Maps), so there Directions opens the same `geo:` pin, where directions are one tap; the line under the button
// says "Opens your maps app" and never promises a route. On iPhone Apple Maps opens with the route.

/** The parts of Open in maps' action that directions use. */
export type MapsAction = { url: string; fallbackUrl: string; subtitle: string };

export type Directions = { url: string; fallbackUrl: string; subtitle: string };

/**
 * Directions for the person's page from Open in maps' `action` for the same spot, or null when it offered none (no
 * spot, a break, a broken fix), so Directions never offers more than the map already shows.
 */
export function directionsFrom(
  action: MapsAction | null,
  spot: { lat: number; lon: number } | null,
  platform: 'android' | 'ios',
): Directions | null {
  if (action === null || spot === null) return null;
  const { fallbackUrl, subtitle } = action;
  if (platform === 'android') return { url: action.url, fallbackUrl, subtitle };
  const at = `${Number(spot.lat.toFixed(5))},${Number(spot.lon.toFixed(5))}`;
  return { url: `https://maps.apple.com/?daddr=${at}`, fallbackUrl, subtitle };
}
