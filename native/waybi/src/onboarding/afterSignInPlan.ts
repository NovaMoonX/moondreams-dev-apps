// What the steps after sign-in do next on Home, as one plain function so `scripts/checkAsksOpen.mjs` can drive it with a
// fake clock (src/onboarding/afterSignIn.ts runs it). A screen that was asked to open but never did is asked again
// after RETRY_MS, and nothing that comes after it (the next ask, the circle step) goes ahead until it has opened.

/** How long a push may take to show its screen before it is sent again. */
export const RETRY_MS = 2000;

export type Plan =
  | { kind: 'wait' } // nothing to do now
  | { kind: 'open'; key: string } // push this screen now
  | { kind: 'retry-at'; at: number } // a push is on its way; look again then
  | { kind: 'step' }; // permissions are done: the circle step may go

export type PlanInput = {
  now: number;
  /** The permission screen still waiting (its pathname), or null when none is. */
  route: string | null;
  /** Whether that screen has opened in this run. */
  opened: boolean;
  /** When a push for that same screen was last sent, if one was. */
  sentAt: number | null;
};

/**
 * One look at Home. A waiting ask that never opened is pushed, or pushed again once RETRY_MS has gone by; one that
 * opened and is still waiting (put off with Not now) lets the circle step go, as before.
 */
export function planPermissions({ now, route, opened, sentAt }: PlanInput): Plan {
  if (route === null || opened) return { kind: 'step' };
  if (sentAt !== null && now - sentAt < RETRY_MS) return { kind: 'retry-at', at: sentAt + RETRY_MS };
  return { kind: 'open', key: route };
}
