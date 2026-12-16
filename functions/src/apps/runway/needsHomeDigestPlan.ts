import { getLocalClock } from '../../notifications/localClock.js';

export const DEFAULT_NOTIFY_HOUR = 19;

export interface DigestSettings {
  hour: number;
  zone: string | null;
}

/** Reads the person's chosen hour and zone from opened sealed fields; a plan sealed before the settings existed lacks both keys. */
export function readDigestSettings(
  sealed: Record<string, unknown>,
): DigestSettings {
  const hour = sealed.notifyHour;
  const zone = sealed.notifyTimeZone;
  return {
    hour:
      typeof hour === 'number' &&
      Number.isInteger(hour) &&
      hour >= 0 &&
      hour <= 23
        ? hour
        : DEFAULT_NOTIFY_HOUR,
    zone: typeof zone === 'string' && zone !== '' ? zone : null,
  };
}

/** The local date to claim when `now` falls in the person's chosen hour, else null. */
export function getDigestDay(now: number, settings: DigestSettings) {
  const clock = getLocalClock(now, settings.zone);
  return clock.hour === settings.hour ? clock.date : null;
}

const TICK_MS = 30 * 60_000;

/** The digest's local date from the start of the person's hour until two hours after it (the 30-minute ticks in between), else null. */
export function getDigestWindowDay(now: number, settings: DigestSettings) {
  return (
    [0, 1, 2, 3]
      .map((back) => getDigestDay(now - back * TICK_MS, settings))
      .find((date) => date !== null) ?? null
  );
}

/** True when the next 30-minute tick falls outside the window, so a deferred digest sends now rather than not at all. */
export const isLastDigestTick = (now: number, settings: DigestSettings) =>
  getDigestWindowDay(now + TICK_MS, settings) === null;

/** The longest wait a pending change has between runs without a failure (once the day's full runs are spent), so a run due sooner may still be sorting it. */
export const REWORK_SOON_MS = 10 * 60_000;

/** True when the plan's figures run is not leased, not retrying a failure, has read every change (`seq`) and is not due within `REWORK_SOON_MS`, so what the server sorts is final for this count; a plan with no run state is settled. */
export const isReworkSettled = (
  state: {
    dueAt: number;
    leaseUntil: number;
    failures: number;
    seq: number;
    lastRunSeq: number | null;
  } | null,
  now: number,
) =>
  state === null ||
  (state.leaseUntil <= now &&
    state.failures === 0 &&
    ((state.lastRunSeq ?? null) === null || state.seq === state.lastRunSeq) &&
    state.dueAt > now + REWORK_SOON_MS);

export const claimPath = (uid: string, date: string) =>
  `apps/runway/server/${uid}/notified/needsHome_${date}`;

/** How long before the person's hour the banks are asked for new transactions, so the server has sorted them by the digest. */
export const REFRESH_AHEAD_MS = 30 * 60_000;

/** The digest's local date when the person's hour starts within the next half hour and hasn't started yet, else null. */
export const getRefreshDay = (now: number, settings: DigestSettings) =>
  getDigestDay(now, settings)
    ? null
    : getDigestDay(now + REFRESH_AHEAD_MS, settings);

export const refreshClaimPath = (uid: string, date: string) =>
  `apps/runway/server/${uid}/notified/refresh_${date}`;

/** The count the latest run stored, or null when there is none for this engine, a later run failed to store one, or it was worked out before the plan's last midnight (a run with no state settles nothing, so any count stands). */
export function readStoredCount(
  stored: {
    count?: unknown;
    engineVersion?: unknown;
    computedAt?: unknown;
  } | null,
  engineVersion: number,
  run: { lastRunAt: number; nextMidnightAt: number } | null,
  now: number,
): number | null {
  if (stored === null || stored.engineVersion !== engineVersion) return null;
  if (
    run !== null &&
    (stored.computedAt !== run.lastRunAt || now >= run.nextMidnightAt)
  ) {
    return null;
  }
  const { count } = stored;
  return typeof count === 'number' && Number.isInteger(count) && count >= 0
    ? count
    : null;
}
