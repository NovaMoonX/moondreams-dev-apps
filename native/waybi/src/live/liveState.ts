// Whether this phone should be sending Live, and if not, why: the one copy of the rule that the tracking service,
// the circle screen and the ongoing notification all read. Pure, with type imports only, so scripts/checkLiveState.mjs
// runs it on a fixed clock.
//
// Live runs while any circle is on Live with no break, any Go Live is running with a circle that isn't set to Nothing
// and isn't on a break, or any one-to-one share is running (one-to-one shares are Live and timed, owner Dec 21). It
// slows to On the map at 20% battery or in Battery Saver (Low Power Mode on iOS) and comes back by itself (owner,
// Dec 21: https://claude.ai/artifact/JmKRt5ZhEu1kMZgRqb3313).
import type { CircleMember, DirectShare } from '../data/sharing';

/** At or under this battery level, Live slows to On the map. */
export const LOW_BATTERY_PCT = 20;
/** Live comes back once the battery is above this again, so a phone hovering at 20% doesn't switch every minute. */
export const RESUME_BATTERY_PCT = 25;

export type PauseReason = 'battery' | 'saver';

export type LiveState =
  { kind: 'off' } | { kind: 'on' } | { kind: 'paused'; reason: PauseReason };

export type LiveInputs = {
  /** This person's own record in each of their circles. */
  myCircles: Pick<CircleMember, 'level' | 'breakUntil' | 'goLive'>[];
  /** The one-to-one shares this person has made. */
  myDirectShares: Pick<DirectShare, 'until'>[];
  /** Battery from 0 to 100, or null when the phone doesn't say. */
  batteryPct: number | null;
  powerSaver: boolean;
  /** Whether Live was slowed for the battery last time, which keeps it slowed until the battery passes the resume level. */
  wasPausedForBattery: boolean;
  nowMs: number;
};

const onBreak = (breakUntil: number | null, nowMs: number) =>
  breakUntil !== null && breakUntil > nowMs;

/** Whether anyone should be seeing this person Live right now, before the battery is considered. */
export function isLiveWanted({
  myCircles,
  myDirectShares,
  nowMs,
}: Pick<LiveInputs, 'myCircles' | 'myDirectShares' | 'nowMs'>): boolean {
  const fromCircle = myCircles.some(({ level, breakUntil, goLive }) => {
    if (level === 'nothing' || onBreak(breakUntil, nowMs)) return false;
    return level === 'stream' || (goLive !== null && goLive.until > nowMs);
  });
  return fromCircle || myDirectShares.some(({ until }) => until > nowMs);
}

function batteryLow({ batteryPct, wasPausedForBattery }: LiveInputs): boolean {
  if (batteryPct === null) return false;
  return (
    batteryPct <= (wasPausedForBattery ? RESUME_BATTERY_PCT : LOW_BATTERY_PCT)
  );
}

/** Live on, off, or slowed with its reason; Battery Saver is named first, since turning it off is the quicker fix. */
export function readLiveState(inputs: LiveInputs): LiveState {
  if (!isLiveWanted(inputs)) return { kind: 'off' };
  if (inputs.powerSaver) return { kind: 'paused', reason: 'saver' };
  if (batteryLow(inputs)) return { kind: 'paused', reason: 'battery' };
  return { kind: 'on' };
}

/**
 * The next time Live may switch on or off by itself (a break, a Go Live or a one-to-one share ending), so the phone
 * looks again then; null when nothing is timed.
 */
export function nextLiveChangeAtMs({
  myCircles,
  myDirectShares,
  nowMs,
}: Pick<LiveInputs, 'myCircles' | 'myDirectShares' | 'nowMs'>): number | null {
  const times = [
    ...myCircles.flatMap(({ breakUntil, goLive }) => [
      breakUntil,
      goLive?.until ?? null,
    ]),
    ...myDirectShares.map(({ until }) => until),
  ].filter((at): at is number => at !== null && at > nowMs);
  return times.length === 0 ? null : Math.min(...times);
}
