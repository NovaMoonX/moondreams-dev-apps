// Development and test builds only: how long a screen takes to show, from the tap that asked for it to the second frame
// drawn after the screen took focus. Nova, Dec 31: "Tab loads or screen loads should never be slow", after going back
// to the Map tab lagged while every other tab was quick. One line in the app's log a load, which the phone checks read
// (scripts/ciLoadTime.sh for the tabs, scripts/ciFlows.sh for each screens flow):
//   [load] map return 1840 ms     going back to a tab or screen opened before in this run
//   [load] places first 420 ms    its first open in this run
// "Second frame" because the first frame after focus can still be drawn before the screen's own work: a screen that
// does its work on focus, or a tab that rebuilds itself, delays the frames after it, and so the number. A release build
// logs nothing and keeps no times.

let askedAt: number | null = null;
const seen = new Set<string>();
// A focus long after the last tap or move wasn't asked for by it (a redirect, a screen the app put up by itself).
const ASKED_WITHIN_MS = 5000;

/** The moment a tap on a tab or a router move asked for a screen. Development builds only. */
export function markAsked(): void {
  if (__DEV__) askedAt = performance.now();
}

/** On a screen's focus: logs the time since the tap or move that asked for it, once its second frame is drawn. */
export function logLoad(name: string): void {
  if (!__DEV__ || name.startsWith('(') || askedAt === null) return;
  const start = askedAt;
  askedAt = null;
  if (performance.now() - start > ASKED_WITHIN_MS) return;
  const kind = seen.has(name) ? 'return' : 'first';
  seen.add(name);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => console.log(`[load] ${name} ${kind} ${Math.round(performance.now() - start)} ms`)),
  );
}
