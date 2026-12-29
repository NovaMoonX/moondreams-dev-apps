// Whether to show that someone's power saving is on (Nova, Dec 29: a mark "only if it's currently on for a user"). Pure,
// with type imports only, so scripts/checkSharingGap.mjs runs it.
import type { LivePause } from '../live/liveDot';
import type { LiveSpot } from './spots';

/** How long the power saving mark lasts with no newer spot: a phone closed by the mode can't say it ended. */
export const SAVER_MARK_MS = 10 * 60 * 60 * 1000;

/** Whether to show that this person's power saving is on, at server time `nowMs`. */
export const saverOn = (spot: LiveSpot | null, nowMs: number): boolean =>
  typeof spot?.saverAtMs === 'number' && nowMs - spot.saverAtMs < SAVER_MARK_MS;

/**
 * The time a person's phone last said power saving is on, or null when it's off as far as we know. Their Live record
 * says it too, as why Live slowed, and the newer of the two wins: a Live record still coming in without it means
 * power saving has ended. Only what the viewer may already read goes in, so a Hidden or on-break person has neither.
 */
export function savingSince(input: {
  /** `waybi/live`, for someone the viewer sees on the map or Live. */
  latest: LiveSpot | null;
  /** Their Live record: whether it's still coming in, why it slowed, and its time. */
  live: { current: boolean; pause: LivePause | null; atMs: number | null } | null;
  nowMs: number;
}): number | null {
  const { latest, live, nowMs } = input;
  const recent = (atMs: number | null) => (atMs !== null && nowMs - atMs < SAVER_MARK_MS ? atMs : null);
  if (live?.current && live.pause === 'saver') return recent(live.atMs);
  const saidAt = saverOn(latest, nowMs) ? (latest?.saverAtMs ?? null) : null;
  const endedAt = live?.current ? live.atMs : null;
  return saidAt !== null && endedAt !== null && endedAt > saidAt ? null : saidAt;
}
