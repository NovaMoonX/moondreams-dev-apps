import { getDatabase, onValue, ref } from '@react-native-firebase/database';

/**
 * `waybi/live/{uid}`: the newest spot a person's phone sent, which the database rules let only the people they share
 * it with read (`.claude/rules/waybi.md`, the sharing grants). `atMs` is when the phone took it; `updatedAt` is when
 * it reached the server.
 */
export type LiveSpot = {
  lat: number;
  lon: number;
  accuracyM: number;
  atMs: number;
  updatedAt: number | null;
  /**
   * The sender's tracking mode when the spot went up ("MOVING" while a trip runs, "STATIONARY" sitting still), or null
   * from an older phone. Read only to time **Last seen** (src/data/freshness.ts `readPace`), never shown: it is part of
   * the spot, so only viewers the rules let read the spot (On the map and Live) ever have it.
   */
  mode?: string | null;
  /** The phone is still and sends again only once it moves (an iPhone at rest), so a quiet spell is expected. */
  stillQuiet?: boolean;
  /**
   * Server time of the newest spot sent while the person's power saving was on (Nova's yes, Dec 29). Missing when it
   * was off. Shown only through `saverOn`, as a mark while the mode is likely still on.
   */
  saverAtMs?: number | null;
};

/** How long the power saving mark lasts with no newer spot: a phone closed by the mode can't say it ended. */
export const SAVER_MARK_MS = 10 * 60 * 60 * 1000;

/** Whether to show that this person's power saving is on, at server time `nowMs`. */
export const saverOn = (spot: LiveSpot | null, nowMs: number): boolean =>
  typeof spot?.saverAtMs === 'number' && nowMs - spot.saverAtMs < SAVER_MARK_MS;

/** A `waybi/live/{uid}` value, or null when it is missing or not a spot. */
export function readLiveSpot(value: unknown): LiveSpot | null {
  if (typeof value !== 'object' || value === null) return null;
  const { lat, lon, accuracyM, atMs, updatedAt, mode, stillQuiet, saverAtMs } = value as Record<string, unknown>;
  if (typeof lat !== 'number' || typeof lon !== 'number' || typeof atMs !== 'number') return null;
  return {
    lat,
    lon,
    accuracyM: typeof accuracyM === 'number' ? accuracyM : 0,
    atMs,
    updatedAt: typeof updatedAt === 'number' ? updatedAt : null,
    mode: typeof mode === 'string' ? mode : null,
    stillQuiet: stillQuiet === true,
    saverAtMs: typeof saverAtMs === 'number' ? saverAtMs : null,
  };
}

/** A person's newest spot as it changes; a read the rules refuse reaches `onError` and ends the read. */
export const watchLiveSpot = (
  uid: string,
  onChange: (spot: LiveSpot | null) => void,
  onError: (error: Error) => void,
) =>
  onValue(
    ref(getDatabase(), `waybi/live/${uid}`),
    (snapshot) => onChange(readLiveSpot(snapshot.val())),
    onError,
  );

/**
 * How far the server's clock is ahead of this phone's, as the database measures it, so ages are counted in the
 * server's time; 0 until it is known.
 */
export const watchServerTimeOffset = (onChange: (offsetMs: number) => void, onError: (error: Error) => void) =>
  onValue(
    ref(getDatabase(), '.info/serverTimeOffset'),
    (snapshot) => {
      const offset: unknown = snapshot.val();
      onChange(typeof offset === 'number' ? offset : 0);
    },
    onError,
  );
