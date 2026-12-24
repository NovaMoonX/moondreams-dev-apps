// What time it is for someone in another time zone (owner, Dec 23, #1791: "Allow display in local time first. In
// detailed views, indicate what time it is for the viewed users."). Lists keep every clock time in the viewer's own
// zone; a person's page adds "It’s 2:10 PM for Kai (Central time)" only when their clock reads differently from the
// viewer's right now, and a day in their history says whose day it is. Pure, with no imports, so
// scripts/checkTheirTime.mjs runs it on a fixed clock. The person's zone is the one their phone saves for day history
// (`waybi/history/{uid}/zone`, src/history/timeZone.ts).

const ZONE = /^[A-Za-z0-9_+/-]{1,64}$/;

/** A stored zone such as America/Chicago, or null when it isn't one this runtime knows. */
export function readZone(value: unknown): string | null {
  if (typeof value !== 'string' || !ZONE.test(value)) return null;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return value;
  } catch {
    return null;
  }
}

type Parts = { year: number; month: number; day: number; hour: number; minute: number; weekday: string };

function partsIn(zone: string, atMs: number): Parts | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      weekday: 'short',
    }).formatToParts(new Date(atMs));
    const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
    const n = (type: string) => Number(get(type));
    const out = { year: n('year'), month: n('month'), day: n('day'), hour: n('hour') % 24, minute: n('minute') };
    if (Object.values(out).some((value) => !Number.isFinite(value))) return null;
    return { ...out, weekday: get('weekday') };
  } catch {
    return null;
  }
}

/** Minutes the zone's clock is ahead of UTC at `atMs` (Chicago in December: -360), or null for an unknown zone. */
export function zoneOffsetMin(zone: string, atMs: number): number | null {
  const p = partsIn(zone, atMs);
  if (p === null) return null;
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((wall - Math.floor(atMs / 60_000) * 60_000) / 60_000);
}

/**
 * Whether two zones' clocks read differently at `atMs`. Compared by offset, never by name: America/Detroit and
 * America/New_York are the same time, and Phoenix matches Denver only in winter. Unknown on either side is false, so
 * nothing extra shows when Waybi can't tell.
 */
export function zonesDiffer(a: string | null, b: string | null, atMs: number): boolean {
  if (a === null || b === null) return false;
  const offA = zoneOffsetMin(a, atMs);
  const offB = zoneOffsetMin(b, atMs);
  return offA !== null && offB !== null && offA !== offB;
}

/**
 * A zone's everyday name: "Central time", "Japan time", "United Kingdom time". Where the runtime only knows an offset
 * ("GMT-06:00"), the zone's city stands in: "Chicago time"; Etc zones and UTC keep the offset ("GMT-05:00").
 */
export function zoneName(zone: string, atMs: number): string {
  let name = '';
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longGeneric' }).formatToParts(
      new Date(atMs),
    );
    name = parts.find((part) => part.type === 'timeZoneName')?.value ?? '';
  } catch {
    name = '';
  }
  const offsetOnly = name === '' || /^(GMT|UTC)([+-]|$)/.test(name);
  if (!offsetOnly) return `${name.replace(/( Standard)? Time$/, '')} time`;
  const city = zone.split('/').pop() ?? zone;
  if (zone === 'UTC' || zone.startsWith('Etc/') || city === '') return name !== '' ? name : 'UTC';
  return `${city.replace(/_/g, ' ')} time`;
}

/** A clock time in a zone, in the phone's own 12- or 24-hour style: "2:10 PM". */
function clockIn(zone: string, atMs: number): string {
  return new Date(atMs).toLocaleTimeString([], { timeZone: zone, hour: 'numeric', minute: '2-digit' });
}

/**
 * The line on a person's page: "It’s 2:10 PM for Kai (Central time)", with the weekday when their date isn't the
 * viewer's ("It’s Wed 1:10 AM for Kai (Japan time)"). Null when the clocks read the same or either zone is unknown.
 */
export function theirTimeLine({
  name,
  theirZone,
  viewerZone,
  nowMs,
}: {
  name: string | null;
  theirZone: string | null;
  viewerZone: string | null;
  nowMs: number;
}): string | null {
  if (theirZone === null || viewerZone === null || !zonesDiffer(theirZone, viewerZone, nowMs)) return null;
  const theirs = partsIn(theirZone, nowMs);
  const mine = partsIn(viewerZone, nowMs);
  if (theirs === null || mine === null) return null;
  const sameDate = theirs.year === mine.year && theirs.month === mine.month && theirs.day === mine.day;
  const clock = clockIn(theirZone, nowMs);
  const when = sameDate ? clock : `${theirs.weekday} ${clock}`;
  return `It’s ${when} for ${name ?? 'them'} (${zoneName(theirZone, nowMs)})`;
}

/**
 * Whose day a day in history is, when it was cut in a zone other than the viewer's: "Kai’s day, Central time" (or
 * "Their day, Central time" with no name). `atMs` is a moment in that day, for the offset. Null when it's the same.
 */
export function dayOwnerLabel({
  name,
  dayZone,
  viewerZone,
  atMs,
}: {
  name: string | null;
  dayZone: string | null;
  viewerZone: string | null;
  atMs: number;
}): string | null {
  if (dayZone === null || !zonesDiffer(dayZone, viewerZone, atMs)) return null;
  return `${name ? `${name}’s day` : 'Their day'}, ${zoneName(dayZone, atMs)}`;
}
