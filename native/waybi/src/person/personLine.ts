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

/** Keeps a number with its unit and its "away" ("3 mph", "2,573 mi away"), so a line never ends between them. */
export const keepUnits = (line: string) =>
  line.replace(/(\d) (mi|ft|mph|km\/h|km|meters?)\b( away)?/g, (_, number, unit, away) => `${number}\u00a0${unit}${away ? '\u00a0away' : ''}`);

/** From this text size on, each part of the line under a name has its own line (as Sharing's rows, src/sharing/seesNow.ts). */
const LARGE_TEXT = 1.15;

/**
 * The line under someone's name as the map's list draws it, so a dot never starts a line when it wraps: at larger text
 * each part on its own line, without the dot ("On Brooklyn Avenue, New York", "2,573 mi away"); otherwise one line with
 * the dot held to the word before it, so a wrap falls after it.
 */
export function whereLines(detail: string, fontScale: number): string[] {
  const parts = keepUnits(detail).split(' · ').filter((part) => part.length > 0);
  if (parts.length < 2) return [keepUnits(detail)];
  if (fontScale >= LARGE_TEXT) return parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1));
  return [parts.join('\u00a0· ')];
}
