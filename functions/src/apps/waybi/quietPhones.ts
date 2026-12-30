// When someone's phone stops sending spots while they share (Dec 24: Nova's partner showed at a truck stop for 17 hours
// after power saving ended tracking). Every 15 minutes the server looks at each sharer's newest spot. Once it is
// QUIET_AFTER_MS old, their Android phones get a silent push (no sound, nothing shown) at high priority, which wakes
// Waybi and lets it check its tracking and take a fresh spot (the app's background message handler, #1853's resume).
// Only if no fresh spot follows within SILENT_WAIT_MS is it a failure, and then the person is notified, at
// NOTIFY_AFTER_HOURS of quiet, starting over once a spot arrives (Nova, Dec 24: "Yes to both").
//
// Retries (Dec 29): Samsung's Maximum power saving closes Waybi, and tracking never came back after the mode ended. A
// push sent while the mode is on finds Waybi held back, so the silent push is sent again at RETRY_AFTER_MS of quiet, at
// normal priority, every hour for the first day (delivered at once when the phone isn't asleep, and it costs no high-priority allowance; whether one sent during the mode survives isn't known, so the next one tries again). One of
// those lands after the mode is off and starts tracking again. A force-stopped Waybi gets no push at all; only
// opening it helps, which the notifications ask for.
//
// A phone that said power saving paused sharing (it notifies its person itself, quietly) has that notification stand
// for the server's next "quiet" one: both use the same tag, so either replaces the other, and the person isn't told
// twice. Later ones still go, in case Android took the phone's away.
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

/**
 * Quiet at which the silent push is sent again, at normal priority, after the first one at QUIET_AFTER_MS: every hour
 * from 2 hours to 24, so sharing picks up within about an hour of power saving ending (Nova, Dec 29: picking sharing
 * back up once the mode is off comes first). Normal priority has no limit that hourly sends would hit (Firebase's
 * message priority page); a push sent while the mode holds Waybi back may be lost, so the next one tries again.
 */
export const RETRY_AFTER_MS: readonly number[] = Array.from({ length: 23 }, (_, i) => (i + 2) * HOUR);

/** The Android notification tag shared by the server's quiet-phone notifications and the phone's power-saving one. */
export const QUIET_TAG = 'waybi-quiet';

/** Levels that keep a person's phone sending spots to a circle. */
const SENDS: ReadonlySet<string> = new Set(['stream', 'live', 'places']);

export type QuietState = {
  /** The spot this quiet spell is about; a newer one starts over. */
  spotAt: number;
  silentAt?: number;
  /** How many of RETRY_AFTER_MS are done (sent, or already past when the first push went). */
  retries?: number;
  notified?: number;
  /** When the last notification was sent, or skipped for the phone's own (announcedAt). */
  notifiedAt?: number;
};

export type QuietFacts = {
  nowMs: number;
  /** Their newest spot (`waybi/live/{uid}`), with the reason the phone gave for stopping, if any. */
  spot: { atMs: number; stopped?: string | null; saverAtMs?: number | null } | null;
  /** The person's IANA time zone, as their phone last wrote it (`waybi/history/{uid}/zone`), or null. */
  zone?: string | null;
  /** They share with someone now: a circle at a level that sends spots with no break running, or a one-to-one share. */
  sharing: boolean;
  /** The platforms of their phones that can answer the silent check: iPhones, and Android phones on 0.1.7 or newer. */
  platforms: ReadonlyArray<'android' | 'ios'>;
  /** Every phone that can get a push, any version: enough for a phone that said tracking stopped. */
  allPlatforms?: ReadonlyArray<'android' | 'ios'>;
  /** Their "Tell me when my location stops updating" setting (on unless they turned it off). */
  alertsOn: boolean;
  /**
   * When one of their phones last said it notified them itself that power saving paused sharing; null when none did.
   * Only counts for this quiet spell (newer than the spot).
   */
  announcedAt?: number | null;
  state: QuietState | null;
};

export type QuietPlan = {
  /** Send the silent push to their Android phones now. */
  silent: boolean;
  /** With `silent`: high for the first push, normal for the retries. */
  priority?: 'high' | 'normal';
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
    const android = f.platforms.includes('android');
    if (s.silentAt === undefined) {
      // Retries already past (the job was off, or the first check came late) are counted as done, not sent in a burst.
      const retries = RETRY_AFTER_MS.filter((r) => r <= age).length;
      const next = { ...s, silentAt: nowMs, retries };
      return android ? { silent: true, priority: 'high', notify: null, next } : { silent: false, notify: null, next };
    }
    if (nowMs - s.silentAt < SILENT_WAIT_MS) return nothing(s);
    const done = s.retries ?? RETRY_AFTER_MS.filter((r) => r <= s.silentAt! - s.spotAt).length;
    const due = RETRY_AFTER_MS[done];
    if (due !== undefined && age >= due) {
      // Every retry past now counts as done, so a late run sends one push, not several.
      const next = { ...s, retries: RETRY_AFTER_MS.filter((r) => r <= age).length };
      const notice = noticeFor(f, next, age, false);
      return { silent: android, ...(android ? { priority: 'normal' as const } : {}), notify: notice.notify, next: notice.next };
    }
    s.retries = done;
  }

  const notice = noticeFor(f, s, age, stopped);
  return { silent: false, notify: notice.notify, next: notice.next };
}

/** Failure shown: the silent push brought no spot, or the phone said tracking stopped. Nova's timing, unchanged. */
function noticeFor(f: QuietFacts, s: QuietState, age: number, stopped: boolean): Pick<QuietPlan, 'notify' | 'next'> {
  const notified = s.notified ?? 0;
  const dueHours = NOTIFY_AFTER_HOURS[notified];
  if (dueHours === undefined || age < dueHours * HOUR) return { notify: null, next: s };
  // A phone that said tracking stopped is proof whatever its version; a quiet one only counts from a version that answers.
  const reaches = stopped ? (f.allPlatforms ?? f.platforms).length > 0 : f.platforms.includes('android');
  if (!f.alertsOn || !reaches) return { notify: null, next: s };
  // Their phone last said power saving was on (a nightly sleep mode, say): the quiet reminder waits for 8 AM where they
  // are, or for them to be back (a fresh spot ends the spell), so nobody is notified at 1 AM and 4 AM.
  if (!stopped && typeof f.spot?.saverAtMs === 'number' && atNight(f.nowMs, f.zone ?? null)) return { notify: null, next: s };
  // Every time already past counts as done, so a reminder held for the morning goes once, not two in a row.
  const passed = NOTIFY_AFTER_HOURS.filter((h) => h * HOUR <= age).length;
  const next = { ...s, notified: Math.max(notified + 1, passed), notifiedAt: f.nowMs };
  // The phone already told them (power saving paused sharing) since the last one: that notification stands for this one.
  const announced = f.announcedAt ?? null;
  if (!stopped && announced !== null && announced >= s.spotAt && announced > (s.notifiedAt ?? s.spotAt)) {
    return { notify: null, next };
  }
  return { notify: stopped ? 'stopped' : 'quiet', next };
}

/** Morning starts at this hour, and night at NIGHT_FROM_HOUR, in the person's own time zone. */
export const MORNING_HOUR = 8;
export const NIGHT_FROM_HOUR = 22;

/** True from 10 PM to 8 AM in `zone`. With no zone known, never: the reminder goes as before rather than being lost. */
export function atNight(nowMs: number, zone: string | null): boolean {
  if (zone === null) return false;
  let hour: number;
  try {
    hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' }).format(nowMs));
  } catch {
    return false;
  }
  return hour >= NIGHT_FROM_HOUR || hour < MORNING_HOUR;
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
    // The phone's own power-saving notification uses this tag too (QUIET_TAG in the app's PowerSaveNotice.kt).
    tag: QUIET_TAG,
    ttlSeconds: 4 * 60 * 60,
  };
}
