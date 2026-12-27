import type { Href } from 'expo-router';

// The permission screens the tabs have already opened in this run of the app, so each opens at most once and "Not now"
// goes on to the map instead of bringing the same screen straight back.
const shown = new Set<string>();

const keyOf = (route: Href) => (typeof route === 'object' && 'pathname' in route ? String(route.pathname) : String(route));

/** Whether this permission screen has opened in this run. */
export const permissionsShown = (route: Href) => shown.has(keyOf(route));

/** True the first time a screen is asked for in this run, and marks it shown. */
export function showOnce(route: Href): boolean {
  const key = keyOf(route);
  if (shown.has(key)) return false;
  shown.add(key);
  return true;
}
