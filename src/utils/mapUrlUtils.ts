interface MapLocation {
  locationName: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
}

export type MapsApp = 'GOOGLE' | 'APPLE' | 'WAZE';

/** iPadOS reports itself as `MacIntel` with no way to tell it apart from desktop Safari except touch support. */
function isApplePlatform() {
  if (typeof navigator === 'undefined') {
    return false;
  }

  const platform = navigator.platform ?? '';
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const isIPadOS = platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const isDesktopMac = /Mac/.test(platform) && navigator.maxTouchPoints === 0;

  return isIOS || isIPadOS || isDesktopMac;
}

/** Whether Apple Maps opens from here: only Apple devices have it. */
export function canOpenAppleMaps() {
  return isApplePlatform();
}

function getAppNavigationUrl(
  location: MapLocation,
  query: string,
  app: MapsApp,
) {
  const hasPoint = location.latitude !== null && location.longitude !== null;
  const destination = hasPoint
    ? `${location.latitude},${location.longitude}`
    : encodeURIComponent(query);

  if (app === 'APPLE') {
    const name = location.locationName
      ? `&q=${encodeURIComponent(location.locationName)}`
      : '';
    return `${isApplePlatform() ? 'maps://' : 'https://maps.apple.com/'}?daddr=${destination}${name}`;
  }
  if (app === 'WAZE') {
    return hasPoint
      ? `https://waze.com/ul?ll=${location.latitude}%2C${location.longitude}&navigate=yes`
      : `https://waze.com/ul?q=${destination}&navigate=yes`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
}

/** With a maps app, the link starts directions from where the person is; without one, it shows the place. */
export function getMapNavigationUrl(location: MapLocation, app?: MapsApp | null) {
  const query = [location.locationName, location.address].filter(Boolean).join(', ');
  if (!query && (location.latitude === null || location.longitude === null)) {
    return null;
  }

  if (app) {
    return getAppNavigationUrl(location, query, app);
  }

  const destination =
    location.latitude !== null && location.longitude !== null
      ? `${location.latitude},${location.longitude}`
      : encodeURIComponent(query);

  if (isApplePlatform()) {
    return `maps://maps.apple.com/?${location.latitude !== null && location.longitude !== null ? `ll=${destination}&q=${encodeURIComponent(query)}` : `q=${destination}`}`;
  }

  return `https://maps.google.com/?q=${destination}`;
}

export function openMapNavigation(location: MapLocation, app?: MapsApp | null) {
  const url = getMapNavigationUrl(location, app);
  if (url) {
    window.location.assign(url);
  }
}

export type MapTravelMode = 'driving' | 'walking' | 'bicycling' | 'transit';

interface MapPoint {
  latitude: number;
  longitude: number;
}

const APPLE_DIRECTION_FLAGS: Record<MapTravelMode, string> = {
  driving: 'd',
  walking: 'w',
  bicycling: 'w',
  transit: 'r',
};

export function getMapDirectionsUrl(
  from: MapPoint,
  to: MapPoint,
  mode: MapTravelMode,
  app?: MapsApp | null,
) {
  const origin = `${from.latitude},${from.longitude}`;
  const destination = `${to.latitude},${to.longitude}`;

  if (app === 'WAZE' && mode === 'driving') {
    return `https://waze.com/ul?ll=${to.latitude}%2C${to.longitude}&navigate=yes`;
  }
  if (app === 'APPLE' || (!app && isApplePlatform())) {
    return `${isApplePlatform() ? 'maps://' : 'https://maps.apple.com/'}?saddr=${origin}&daddr=${destination}&dirflg=${APPLE_DIRECTION_FLAGS[mode]}`;
  }

  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&travelmode=${mode}`;
}

export function openMapDirections(
  from: MapPoint,
  to: MapPoint,
  mode: MapTravelMode,
  app?: MapsApp | null,
) {
  window.location.assign(getMapDirectionsUrl(from, to, mode, app));
}
