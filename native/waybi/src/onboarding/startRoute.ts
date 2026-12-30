/** A screen the root layout can open on: home when signed in (after the rules), otherwise the welcome intro or sign-in. */
export type StartRoute = '(tabs)' | 'rules' | 'welcome' | 'sign-in';

/**
 * Where Waybi opens, and where a sign-in or sign-out lands. A phone that hasn't been through the intro opens on Pip's
 * welcome; one that has, on sign-in. Signed in, the rules come first until the person agrees to them; then it's the screen that draws home, never one that only renders
 * `<Redirect>`: that is a second stack change straight after the guard's, which iOS drops, leaving a blank screen until
 * a cold start (#1653). Home is the tabs, which open on the map; `index` only redirects there, so it is never the
 * start (on Android too: someone already in a circle signing in on a fresh install saw only the gear button).
 * Pure, so `npm run routing:check` can hold it to that (scripts/checkRouting.js).
 */
export function startRoute({
  signedIn,
  agreed,
  introSeen,
}: {
  signedIn: boolean;
  agreed: boolean;
  introSeen: boolean;
}): StartRoute {
  if (signedIn) return agreed ? '(tabs)' : 'rules';
  return introSeen ? 'sign-in' : 'welcome';
}
