// When someone's phone stops sending spots while they share (Dec 24: Nova's partner showed at a truck stop for 17 hours
// after power saving ended tracking). Every 15 minutes the server looks at each sharer's newest spot. Once it is
// QUIET_AFTER_MS old, their Android phones get one silent push (no sound, nothing shown), which wakes Waybi and lets it
// check its tracking and take a fresh spot (the app's background message handler, #1853's resume). Only if no fresh
// spot follows within SILENT_WAIT_MS is it a failure, and then the person is notified, at NOTIFY_AFTER_HOURS of quiet,
// starting over once a spot arrives (Nova, Dec 24: "Yes to both").
//
// Never a false alarm for a phone that is only still: a healthy Android phone sends a heartbeat spot every 15 minutes,
// and one in Doze answers the silent push with a spot. A still iPhone sends nothing until it moves, so an iPhone is
// notified only with proof that tracking stopped: the phone said so (`waybi/live/{uid}/stopped`, a permission off).
// Nobody Hidden everywhere, on a break everywhere, or with the notification turned off in Waybi is notified; the app
// still shows them the problem.
//
// Pure, with a store, so scripts/checks/waybiQuietPhones.ts runs it on a fixed clock. The state per person is kept at
// `waybi/quietPhones/{uid}`, which only the server reads and writes (no client rule).

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

/** No spot for this long while sharing: the phone may have gone quiet. Matches the app's RECENT_MS. */
export const QUIET_AFTER_MS = 45 * MIN;
/** How long the phone has to answer the silent push with a fresh spot before it counts as a failure. */
export const SILENT_WAIT_MS = 15 * MIN;
/** Hours of quiet (since the newest spot) at which the person is notified: after 1 hour, 4 hours, then daily for 3 days. */
export const NOTIFY_AFTER_HOURS: readonly number[] = [1, 4, 28, 52, 76];

/** Levels that keep a person's phone sending spots to a circle. */
const SENDS: ReadonlySet<string> = new Set(['stream', 'live', 'places']);

export type QuietState = {
  /** The spot this quiet spell is about; a newer one starts over. */
  spotAt: number;
  silentAt?: number;
  notified?: number;
};

export type QuietFacts = {
  nowMs: number;
  /** Their newest spot (`waybi/live/{uid}`), with the reason the phone gave for stopping, if any. */
  spot: { atMs: number; stopped?: string | null } | null;
  /** They share with someone now: a circle at a level that sends spots with no break running, or a one-to-one share. */
  sharing: boolean;
  /** The platforms of their phones that can answer the silent check: iPhones, and Android phones on 0.1.7 or newer. */
  platforms: ReadonlyArray<'android' | 'ios'>;
  /** Every phone that can get a push, any version: enough for a phone that said tracking stopped. */
  allPlatforms?: ReadonlyArray<'android' | 'ios'>;
  /** Their "Tell me when my location stops updating" setting (on unless they turned it off). */
  alertsOn: boolean;
  state: QuietState | null;
};

export type QuietPlan = {
  /** Send the silent push to their Android phones now. */
  silent: boolean;
  /** Notify them now, and which notification: quiet, or tracking stopped on the phone. */
  notify: 'quiet' | 'stopped' | null;
  /** What to keep; null clears it. */
  next: QuietState | null;
};

const nothing = (next: QuietState | null): QuietPlan => ({ silent: false, notify: null, next });

/**
 * The first version whose phones answer the silent push (#1856's phone part). The job sends nothing until Android
 * phones have been asked to update to it for a day: a phone on 0.1.6 or older can't answer, so someone only asleep or
 * sitting still would be notified for nothing, and a day gives the people on it time to update.
 */
export const QUIET_FROM_VERSION = '0.1.7';
export const QUIET_WAIT_AFTER_ASK_MS = 24 * HOUR;

const parts = (v: string) => v.split('.').map((n) => Number.parseInt(n, 10) || 0);

/** True once appConfig/waybi has asked Android phones for QUIET_FROM_VERSION or newer for at least a day. */
/** True when a phone's saved Waybi version is `from` or newer; a phone that saved none is older than 0.1.7. */
export function versionAtLeast(version: string | null, from = QUIET_FROM_VERSION): boolean {
  if (version === null || !/^\d+\.\d+\.\d+$/.test(version)) return false;
  const [a, b] = [parts(version), parts(from)];
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return true;
}

export function quietReady(androidVersion: unknown, androidVersionAt: unknown, nowMs: number): boolean {
  if (typeof androidVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(androidVersion)) return false;
  if (typeof androidVersionAt !== 'number' || nowMs - androidVersionAt < QUIET_WAIT_AFTER_ASK_MS) return false;
  const [a, b] = [parts(androidVersion), parts(QUIET_FROM_VERSION)];
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return true;
}

export function planQuiet(f: QuietFacts): QuietPlan {
  const { spot, nowMs } = f;
  if (!spot || !f.sharing) return nothing(null);
  const stopped = typeof spot.stopped === 'string' && spot.stopped !== '';
  const age = nowMs - spot.atMs;
  if (age < QUIET_AFTER_MS && !stopped) return nothing(null);
  const s: QuietState = f.state && f.state.spotAt === spot.atMs ? { ...f.state } : { spotAt: spot.atMs, notified: 0 };

  if (!stopped) {
    if (s.silentAt === undefined) {
      const silent = f.platforms.includes('android');
      return { silent, notify: null, next: { ...s, silentAt: nowMs } };
    }
    if (nowMs - s.silentAt < SILENT_WAIT_MS) return nothing(s);
  }

  // Failure shown: the silent push brought no spot, or the phone said tracking stopped.
  const notified = s.notified ?? 0;
  const dueHours = NOTIFY_AFTER_HOURS[notified];
  if (dueHours === undefined || age < dueHours * HOUR) return nothing(s);
  // A phone that said tracking stopped is proof whatever its version; a quiet one only counts from a version that answers.
  const reaches = stopped ? (f.allPlatforms ?? f.platforms).length > 0 : f.platforms.includes('android');
  if (!f.alertsOn || !reaches) return nothing(s);
  return { silent: false, notify: stopped ? 'stopped' : 'quiet', next: { ...s, notified: notified + 1 } };
}

/**
 * Whether a person shares with anyone now, from their circle records and one-to-one shares. Someone whose account is
 * set to be deleted shares with nobody: the rules already hide their spot from everyone (`waybi/deletions/{uid}`).
 */
export function isSharing(
  members: ReadonlyArray<{ level?: unknown; breakUntil?: unknown } | null>,
  directUntils: ReadonlyArray<unknown>,
  nowMs: number,
  deleting = false,
): boolean {
  if (deleting) return false;
  const inCircle = members.some(
    (m) =>
      m !== null &&
      typeof m.level === 'string' &&
      SENDS.has(m.level) &&
      !(typeof m.breakUntil === 'number' && m.breakUntil > nowMs),
  );
  return inCircle || directUntils.some((u) => typeof u === 'number' && u > nowMs);
}

/** Levels at which a circle sees a person's spot on the map (Arrive & leave shows only arrivals and departures). */
const SHOWS_SPOT: ReadonlySet<string> = new Set(['stream', 'live']);

/**
 * Whether anyone sees the person's spot on the map now: a circle at Live or On the map with no break running, or a
 * one-to-one share. False for someone who shares only at Arrive & leave, whose circles hear arrivals, not a spot.
 */
export function showsSpot(
  members: ReadonlyArray<{ level?: unknown; breakUntil?: unknown } | null>,
  directUntils: ReadonlyArray<unknown>,
  nowMs: number,
): boolean {
  const inCircle = members.some(
    (m) =>
      m !== null &&
      typeof m.level === 'string' &&
      SHOWS_SPOT.has(m.level) &&
      !(typeof m.breakUntil === 'number' && m.breakUntil > nowMs),
  );
  return inCircle || directUntils.some((u) => typeof u === 'number' && u > nowMs);
}

/**
 * The words, at about a 5th grade reading level. Nothing about why goes to anyone else. Someone who shares only at
 * Arrive & leave hears what their circles miss, arrivals and departures, since nobody sees their spot.
 */
export function quietPush(kind: 'quiet' | 'stopped', spotShown = true) {
  const what = spotShown ? 'Your circles see an old spot.' : 'Your circles may not hear when you arrive or leave.';
  return {
    title: kind === 'stopped' ? "Waybi can't get your location" : "Your location isn't updating",
    body: kind === 'stopped' ? `${what} Tap to turn location back on.` : `${what} Tap to update it.`,
    path: '/',
    collapseKey: 'waybi-quiet',
    ttlSeconds: 4 * 60 * 60,
  };
}
