// The line under a person's name when the map can't say where they are: a break, a level that shows no spot, a spot
// still on its way. The map's list (src/components/PersonRow.tsx) and the person's page (src/person/PersonPage.tsx)
// both say it, so the two never disagree. Pure, with type imports only, so scripts/checkPersonPage.mjs runs it.

import type { Freshness } from '../data/freshness';
import type { SharingLevel } from '../data/sharing';

export type PersonStatus = {
  /** Their level in the circle on show. */
  level: SharingLevel;
  freshness: Freshness;
  /** When their spot was taken, in the server's time (`spotTimeMs`). */
  spotMs: number | null;
  breakUntil: number | null;
  /** Their spot is still on its way from the database. */
  loading: boolean;
  /** Their spot couldn't be read (the failure itself went through `useShowError`). */
  failed: boolean;
  /** For someone sharing Live: why Live is slowed or paused (`liveDetail`). */
  liveLine?: string | null;
  /** Where they are in words, as far as the viewer's level lets them see (src/map/whereLine.ts). */
  whereLine?: string | null;
};

/** `clock` words a moment ("3:45 PM") and `openEnded` says a break has no end (src/data/breakTimes.ts). */
export type LineWords = { clock: (ms: number) => string; openEnded: (breakUntil: number) => boolean };

/**
 * What the line says, in what the viewer experiences rather than a setting's name. A spot's age is always beside it, so
 * the line never repeats it as a time. Where they are comes after a break, a paused or slowed Live and anything that
 * kept their spot from loading. A break with no end ("Till I'm back") gives no date: it is stored as one far away.
 */
export function detailLine(status: PersonStatus, { clock, openEnded }: LineWords): string {
  const { level, freshness, spotMs, breakUntil, loading, failed, liveLine, whereLine } = status;
  if (freshness === 'break') {
    return breakUntil === null || openEnded(breakUntil) ? 'Taking a break' : `Taking a break until ${clock(breakUntil)}`;
  }
  if (liveLine) return liveLine;
  if (level === 'places') return whereLine ?? 'You hear when they come and go';
  if (level === 'nothing') return "You don't see where they are";
  if (failed) return "Couldn't load their spot";
  if (loading) return 'Finding their spot…';
  if (spotMs === null) return 'Nothing from their phone yet';
  if (whereLine) return whereLine;
  if (freshness === 'live') return 'You see them move as it happens';
  return 'Finding where they are…';
}
