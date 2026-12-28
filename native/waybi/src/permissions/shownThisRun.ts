import type { Href } from 'expo-router';

// The permission screens that have really opened in this run of the app: each screen marks itself when it comes into
// view (`markOpened`), never when someone only asks for it to open. An ask only asked for can be lost while another
// screen is still sliding away (Dec 28, the more part on #1996: after Allow all the time in Android's settings, the
// notifications ask was marked as shown, never opened, and the circle step waited on it for ever), so nothing waits on
// a mark that a screen didn't make itself.
const opened = new Set<string>();

const keyOf = (route: Href | string) =>
  typeof route === 'object' && route !== null && 'pathname' in route ? String(route.pathname) : String(route);

/** Whether this permission screen has opened in this run. */
export const permissionsShown = (route: Href | string) => opened.has(keyOf(route));

/** Called by a permission screen as it comes into view. */
export function markOpened(route: Href | string) {
  opened.add(keyOf(route));
}

/** Signing out: the next person on this phone starts over. */
export function forgetOpened() {
  opened.clear();
}

// Decisions made once a run (the tabs' check for a pending account deletion), kept apart from the screens above.
const decided = new Set<string>();

/** True the first time a once-a-run decision is asked for in this run, and marks it. */
export function showOnce(key: string): boolean {
  if (decided.has(key)) return false;
  decided.add(key);
  return true;
}
