export interface Coordinates {
  latitude: number;
  longitude: number;
}

/** The rejection `getCurrentCoordinates` gives when the person or the browser refused, as opposed to a timeout or no fix. */
export const LOCATION_DENIED = 'location-denied';

/** Asks the browser for the current position (it prompts the person), rounded to about a kilometre unless `isPrecise` asks for the exact, fresh fix; a refusal rejects with `cause` `LOCATION_DENIED`. */
export function getCurrentCoordinates({
  isPrecise = false,
}: { isPrecise?: boolean } = {}): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('This browser can’t share your location.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: isPrecise
            ? position.coords.latitude
            : Math.round(position.coords.latitude * 100) / 100,
          longitude: isPrecise
            ? position.coords.longitude
            : Math.round(position.coords.longitude * 100) / 100,
        }),
      (error) =>
        reject(
          error.code === error.PERMISSION_DENIED
            ? new Error('Location is turned off for this site.', {
                cause: LOCATION_DENIED,
              })
            : new Error('We couldn’t find your location just now.'),
        ),
      { timeout: 10_000, maximumAge: isPrecise ? 60_000 : 5 * 60_000 },
    );
  });
}
