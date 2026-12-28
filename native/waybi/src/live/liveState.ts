// Whether this phone should be sending Live, and if not, why: the one copy of the rule that the tracking service,
// the circle screen and the ongoing notification all read. Pure, with type imports only, so scripts/checkLiveState.mjs
// runs it on a fixed clock.
//
// Live runs while any circle is on Live with no break, any Go Live is running with a circle that isn't set to Nothing
// and isn't on a break, or any one-to-one share is running (one-to-one shares are Live and timed, owner Dec 21). It
// also runs while a Look at this person is running (#1784): someone they share On the map with asked, and they said yes
// or let that person look anytime; the rules let only that person read it. It
// slows to On the map at 20% battery or in Battery Saver (Low Power Mode on iOS) and comes back by itself (owner,
// Dec 21: https://claude.ai/artifact/JmKRt5ZhEu1kMZgRqb3313).
import type { CircleMember, DirectShare } from '../data/sharing';

/** At or under this battery level, Live slows to On the map. */
export const LOW_BATTERY_PCT = 20;
/** Live comes back once the battery is above this again, so a phone hovering at 20% doesn't switch every minute. */
export const RESUME_BATTERY_PCT = 25;

export type PauseReason = 'battery' | 'saver';

/**
 * - `off`: nobody should see this person Live.
 * - `on`: send at the Live pace.
 * - `slowed`: still send the spot to the Live record, at the On the map pace, with `paused: reason` beside it, since
 *   some viewers (a Go Live from Arrive & leave) read only that record, so slowed is never a cut-off.
 *
 * `batteryLow` is what the caller passes back as `wasBatteryLow` on the next pass, whatever reason is shown.
 */
export type LiveState =
  | { kind: 'off'; batteryLow: boolean }
  | { kind: 'on'; batteryLow: false }
  | { kind: 'slowed'; reason: PauseReason; batteryLow: boolean };

export type LiveInputs = {
  /** This person's own record in each of their circles. */
  myCircles: Pick<CircleMember, 'level' | 'breakUntil' | 'goLive'>[];
  /** The one-to-one shares this person has made. */
  myDirectShares: Pick<DirectShare, 'until'>[];
  /** The Looks at this person that are running (src/look/lookModel.ts `runningLooks`), each with its end. */
  myLooks?: { until: number }[];
  /** Battery from 0 to 100, or null when the phone doesn't say. */
  batteryPct: number | null;
  powerSaver: boolean;
  /** The last pass's `batteryLow`, which keeps the battery counted as low until it passes the resume level. */
  wasBatteryLow: boolean;
  nowMs: number;
};

const onBreak = (breakUntil: number | null, nowMs: number) =>
  breakUntil !== null && breakUntil > nowMs;

/** Whether anyone should be seeing this person Live right now (a Look included), before the battery is considered. */
export function isLiveWanted({
  myCircles,
  myDirectShares,
  myLooks = [],
  nowMs,
}: Pick<LiveInputs, 'myCircles' | 'myDirectShares' | 'myLooks' | 'nowMs'>): boolean {
  const fromCircle = myCircles.some(({ level, breakUntil, goLive }) => {
    if (level === 'nothing' || onBreak(breakUntil, nowMs)) return false;
    return level === 'stream' || (goLive !== null && goLive.until > nowMs);
  });
  return fromCircle || [...myDirectShares, ...myLooks].some(({ until }) => until > nowMs);
}

function isBatteryLow({ batteryPct, wasBatteryLow }: LiveInputs): boolean {
  if (batteryPct === null) return false;
  return batteryPct <= (wasBatteryLow ? RESUME_BATTERY_PCT : LOW_BATTERY_PCT);
}

/** Live on, off, or slowed with its reason; Battery Saver is named first, since turning it off is the quicker fix. */
export function readLiveState(inputs: LiveInputs): LiveState {
  const batteryLow = isBatteryLow(inputs);
  if (!isLiveWanted(inputs)) return { kind: 'off', batteryLow };
  if (inputs.powerSaver) return { kind: 'slowed', reason: 'saver', batteryLow };
  if (batteryLow) return { kind: 'slowed', reason: 'battery', batteryLow };
  return { kind: 'on', batteryLow: false };
}

/**
 * The next time Live may switch on or off by itself (a break, a Go Live or a one-to-one share ending), so the phone
 * looks again then; null when nothing is timed.
 */
export function nextLiveChangeAtMs({
  myCircles,
  myDirectShares,
  myLooks = [],
  nowMs,
}: Pick<LiveInputs, 'myCircles' | 'myDirectShares' | 'myLooks' | 'nowMs'>): number | null {
  const times = [
    ...myCircles.flatMap(({ breakUntil, goLive }) => [
      breakUntil,
      goLive?.until ?? null,
    ]),
    ...myDirectShares.map(({ until }) => until),
    ...myLooks.map(({ until }) => until),
  ].filter((at): at is number => at !== null && at > nowMs);
  return times.length === 0 ? null : Math.min(...times);
}

/**
 * How long one call keeps Live on when nothing timed ends it sooner (a circle on Live). The tracking service keeps
 * Live going for this long without the app, so Live holds with Waybi swiped away or paused by the phone (owner, Dec 23:
 * her partner saw her "20 minutes ago" while she was on Live, since a 10 min lease ran out once Android paused the
 * app). The app renews it whenever it runs, and changes made in the app reach tracking at once.
 */
export const LIVE_LEASE_MS = 24 * 60 * 60 * 1000;
/**
 * The lease in an Android test build on the test database only (src/live/liveLease.ts): a few minutes, so the phone
 * checks see the tracking service renew Live several times with Waybi closed, without moving the phone's clock.
 * Longer than LIVE_RENEW_MS, so an open app still renews it in time. `npm run live-lease:check` fails a release
 * build that could use it.
 */
export const TEST_LIVE_LEASE_MS = 5 * 60 * 1000;
/** How often the app renews a lease that is still wanted. */
export const LIVE_RENEW_MS = 4 * 60 * 1000;

export type LiveCall = {
  mode: 'OFF' | 'ON' | 'SLOWED';
  untilMs: number;
  pausedReason: 'battery' | 'saver' | null;
};

/**
 * What to tell tracking now: Live on, slowed or off, and until when. The lease ends at the next time Live may switch by
 * itself (a break, a Go Live or a one-to-one share ending), or after LIVE_LEASE_MS, whichever is first. A timed Live
 * stops on time with Waybi closed; Live from a circle keeps going in the tracking service until the app says otherwise.
 */
export function planLiveCall(
  inputs: LiveInputs,
  leaseMs: number = LIVE_LEASE_MS,
): { state: LiveState; call: LiveCall } {
  const state = readLiveState(inputs);
  const next = nextLiveChangeAtMs(inputs);
  const lease = inputs.nowMs + leaseMs;
  const untilMs = next === null ? lease : Math.min(next, lease);
  if (state.kind === 'off') return { state, call: { mode: 'OFF', untilMs: inputs.nowMs, pausedReason: null } };
  if (state.kind === 'slowed') return { state, call: { mode: 'SLOWED', untilMs, pausedReason: state.reason } };
  return { state, call: { mode: 'ON', untilMs, pausedReason: null } };
}

/** When the app should look again: at the next switch, or to renew the lease, whichever is first. */
export function nextLookAtMs(inputs: LiveInputs): number {
  const next = nextLiveChangeAtMs(inputs);
  const renew = inputs.nowMs + LIVE_RENEW_MS;
  return next === null ? renew : Math.min(next, renew);
}

/** Whether a new call changes anything tracking already has: another mode or reason, or a lease to renew. */
export const callChanged = (before: LiveCall | null, after: LiveCall) =>
  before === null ||
  before.mode !== after.mode ||
  before.pausedReason !== after.pausedReason ||
  (after.mode !== 'OFF' && after.untilMs !== before.untilMs);

/**
 * The battery inputs from the phone's own reading (Android); null on iOS, which reports none yet, so Live never slows
 * there. A phone that's charging isn't counted as low, whatever its level: it's gaining charge, not running out.
 */
export function batteryInputs(
  reading: { levelPct: number; charging?: boolean; powerSaver?: boolean } | null | undefined,
): Pick<LiveInputs, 'batteryPct' | 'powerSaver'> {
  if (!reading || !Number.isFinite(reading.levelPct)) return { batteryPct: null, powerSaver: false };
  const powerSaver = reading.powerSaver === true;
  if (reading.charging === true) return { batteryPct: null, powerSaver };
  return { batteryPct: Math.round(reading.levelPct), powerSaver };
}
