import { useEffect, useRef, useState } from 'react';

// Development builds only: where a screens flow asks the map to look (waybi://dev/look, src/app/dev/look.tsx), so the
// far, state, city and street views each get a picture. The map tab listens while it is up; release builds never ask.

export type DevLook = { lat: number; lon: number; zoom: number };

let latest: DevLook | null = null;
const listeners = new Set<(look: DevLook) => void>();

/** Reads a look from a link's query, or null when any part is missing or out of range. */
export function readDevLook(params: {
  lat?: string;
  lon?: string;
  zoom?: string;
}): DevLook | null {
  const lat = Number(params.lat);
  const lon = Number(params.lon);
  const zoom = Number(params.zoom);
  if (![lat, lon, zoom].every(Number.isFinite)) return null;
  if (Math.abs(lat) > 85 || Math.abs(lon) > 180 || zoom < 0 || zoom > 20)
    return null;
  return { lat, lon, zoom };
}

export function askDevLook(look: DevLook) {
  latest = look;
  listeners.forEach((listener) => listener(look));
}

/** Calls `onLook` for each look asked while mounted, and once for one asked just before (the map may mount after). */
export function useDevLook(onLook: (look: DevLook) => void) {
  const handler = useRef(onLook);
  useEffect(() => {
    handler.current = onLook;
  });
  useEffect(() => {
    if (!__DEV__) return;
    const listener = (look: DevLook) => handler.current(look);
    listeners.add(listener);
    if (latest) listener(latest);
    return () => {
      listeners.delete(listener);
    };
  }, []);
}

/**
 * Development builds only: how place ideas read the phone's points, so map-return-seeded.yaml can time 0.1.8's way
 * (every point of 17 hours, read while the map draws) beside the new one in one build
 * (waybi://dev/look?places=all or places=paged).
 */
let placesRead: 'all' | 'paged' = 'paged';
export const setDevPlacesRead = (mode: 'all' | 'paged') => {
  if (__DEV__) placesRead = mode;
};
export const devPlacesRead = () => (__DEV__ ? placesRead : 'paged');

/**
 * Development builds only: whether the tabs keep a hidden tab on screen (the default) or take it off as before, so
 * map-return-seeded.yaml can time and measure both in one build (waybi://dev/look?tabs=keep or tabs=detach).
 */
let keepTabs = true;
const tabsListeners = new Set<(keep: boolean) => void>();
export const setDevKeepTabs = (keep: boolean) => {
  if (!__DEV__) return;
  keepTabs = keep;
  tabsListeners.forEach((listener) => listener(keep));
};
/** Whether hidden tabs stay on screen, following the development setting above. */
export function useKeepTabs(): boolean {
  const [keep, setKeep] = useState(keepTabs);
  useEffect(() => {
    if (!__DEV__) return;
    tabsListeners.add(setKeep);
    return () => {
      tabsListeners.delete(setKeep);
    };
  }, []);
  return __DEV__ ? keep : true;
}
