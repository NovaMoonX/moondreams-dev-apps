// What someone's phone last said about power saving, from the two records a viewer may read. Whether that still counts
// is `saverOn`'s to say (./spots), the only place that knows how long the mark lasts. Pure, with type imports only, so
// scripts/checkSharingGap.mjs runs it.
import type { LivePause } from '../live/liveDot';
import type { LiveSpot } from './spots';

/**
 * When a person's phone last said power saving is on, or null when its newest word is that it's off. Their Live record
 * says it too, as why Live slowed, and the newer of the two wins: a Live record still coming in without it means power
 * saving has ended. Hand the answer to `saverOn` before showing anything.
 */
export function lastSaverWord(
  /** `waybi/live`, for someone the viewer sees on the map or Live. */
  latest: Pick<LiveSpot, 'saverAtMs'> | null,
  /** Their Live record: whether it's still coming in, why it slowed, and its time. */
  live: { current: boolean; pause: LivePause | null; atMs: number | null } | null,
): number | null {
  if (live?.current && live.pause === 'saver') return live.atMs;
  const saidAt = latest?.saverAtMs ?? null;
  const endedAt = live?.current ? live.atMs : null;
  return saidAt !== null && endedAt !== null && endedAt > saidAt ? null : saidAt;
}
