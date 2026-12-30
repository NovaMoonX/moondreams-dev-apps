import { useEffect, useState } from 'react';

import {
  dayOf,
  FIRST_STAY_MS,
  type PastStop,
  REPEAT_VISIT_MS,
  REPEAT_VISITS,
  type Spot,
  type TimedSpot,
} from './suggestions';

// A pretend stay, for trying the "You've been here a while" card without waiting hours: the debug Details on Your
// account, and a screens flow through waybi://dev/stay (src/app/dev/stay.tsx). It stands in for the phone's own kept
// points until the app closes or it is ended, and is never saved or sent. The real rules still decide
// (src/places/suggestions.ts), so a "Not here" said to the spot still keeps the card away. Only the one-ask-a-day gap
// is left out, so a try right after a real ask still shows the card.

export type TrialMode = 'long' | 'days';
export type TrialStay = {
  spot: Spot;
  points: TimedSpot[];
  past: (PastStop & { since: number })[];
};

let trial: TrialStay | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

/**
 * long: one stay of 13 hours, past the 12-hour rule. days: an hour here today and an hour on each of the two days
 * before, the third visit in a week.
 */
export function buildTrialStay(
  spot: Spot,
  mode: TrialMode,
  now: number,
  offsetMinutes: number,
): TrialStay {
  const stayed =
    mode === 'long' ? FIRST_STAY_MS + 60 * MIN : REPEAT_VISIT_MS + 5 * MIN;
  const points: TimedSpot[] = [];
  for (let at = now - stayed; at <= now; at += 5 * MIN)
    points.push({ ...spot, at });
  const past =
    mode === 'long'
      ? []
      : Array.from({ length: REPEAT_VISITS - 1 }, (_, i) => {
          const endedAt = now - (i + 1) * DAY;
          return {
            ...spot,
            since: endedAt - REPEAT_VISIT_MS - 5 * MIN,
            endedAt,
            stayedMs: REPEAT_VISIT_MS + 5 * MIN,
            day: dayOf(endedAt, offsetMinutes),
          };
        });
  return { spot, points, past };
}

export function startTrialStay(spot: Spot, mode: TrialMode) {
  trial = buildTrialStay(
    spot,
    mode,
    Date.now(),
    new Date().getTimezoneOffset(),
  );
  tell();
}

export function endTrialStay() {
  trial = null;
  tell();
}

/** The pretend stay going on, if any, and redraws when one starts or ends. */
export function useTrialStay(): TrialStay | null {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const listener = () => setVersion((v) => v + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return trial;
}
