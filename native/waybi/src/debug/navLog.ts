import { router, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';

import { markMapTabTap } from './mapTiming';
import { markAsked } from './loadTime';

// Development and test builds only: where a lost first tap went (the CI lane, Dec 28: now and then the first tap on a
// tab just after Waybi opens on the map leaves it on the map). Three lines in the app's log, which a failed phone flow
// prints (ciFlows.sh app_log):
//   [Tabs] tap places +2310ms       the tab bar got the tap (none: something on top took the touch)
//   [Nav] replace / from useX ...   something in the app moved the screen, and from where
//   [Route] /places -> /map +2600ms the screen did change (back to the map after a tab tap: something sent it back)
// A release build logs nothing and wraps nothing.

const openedAt = Date.now();
const since = () => `+${Date.now() - openedAt}ms`;

/** The first frame of the stack outside this file and the router, so a log says who asked. */
function caller(): string {
  const lines = (new Error().stack ?? '').split('\n').slice(1);
  const outside = lines.find((line) => !/navLog|expo-router|node_modules/.test(line)) ?? lines[0] ?? '';
  return outside.trim().slice(0, 160);
}

let wrapped = false;
/** Wraps the router's moves to log each one with who asked. Once a run; development builds only. */
export function logRouterMoves(): void {
  if (!__DEV__ || wrapped) return;
  wrapped = true;
  for (const name of ['push', 'replace', 'navigate', 'dismissTo', 'back', 'dismiss', 'dismissAll'] as const) {
    const move = router[name] as (...args: unknown[]) => unknown;
    if (typeof move !== 'function') continue;
    (router as unknown as Record<string, unknown>)[name] = (...args: unknown[]) => {
      markAsked();
      console.log(`[Nav] ${name} ${JSON.stringify(args[0] ?? '')} ${since()} from ${caller()}`);
      return move.apply(router, args);
    };
  }
}

/** Logs each change of screen with the time since Waybi opened. Development builds only. */
export function useRouteLog(): void {
  const pathname = usePathname();
  const before = useRef<string | null>(null);
  useEffect(() => {
    if (!__DEV__) return;
    console.log(`[Route] ${before.current ?? '(opening)'} -> ${pathname} ${since()}`);
    before.current = pathname;
  }, [pathname]);
}

/** For the tab bar's listeners: logs a tap the bar received. Development builds only. */
export const logTabTap = (name: string): void => {
  if (!__DEV__) return;
  markAsked();
  console.log(`[Tabs] tap ${name} ${since()}`);
  if (name === 'map') markMapTabTap();
};
