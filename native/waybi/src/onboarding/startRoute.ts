/** A screen the root layout can open on: home when signed in, otherwise the welcome intro or sign-in. */
export type StartRoute = 'index' | 'welcome' | 'sign-in';

/**
 * Where Waybi opens. A phone that hasn't been through the intro opens on Pip's welcome; one that has, on sign-in.
 * Pure, so `npm run routing:check` can hold it to that (scripts/checkRouting.js).
 */
export function startRoute({ signedIn, introSeen }: { signedIn: boolean; introSeen: boolean }): StartRoute {
  if (signedIn) return 'index';
  return introSeen ? 'sign-in' : 'welcome';
}
