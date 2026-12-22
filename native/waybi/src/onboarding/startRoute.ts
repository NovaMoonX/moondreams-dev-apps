/** A screen the root layout can open on: home when signed in, otherwise the welcome intro or sign-in. */
export type StartRoute = '(tabs)' | 'welcome' | 'sign-in';

/**
 * Where Waybi opens. A phone that hasn't been through the intro opens on Pip's welcome; one that has, on sign-in.
 * Pure, so `npm run routing:check` can hold it to that (scripts/checkRouting.js).
 */
export function startRoute({ signedIn, introSeen }: { signedIn: boolean; introSeen: boolean }): StartRoute {
  // The tabs themselves, never `index`, which only redirects: a second stack change straight after the guard's can be
  // dropped and leave a blank screen (#1729). Stand-in on the screens base until #1729 and #1653 bring it.
  if (signedIn) return '(tabs)';
  return introSeen ? 'sign-in' : 'welcome';
}
