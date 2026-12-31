// The one place that writes a time of day (scripts/checkLevels.mjs fails another), in the phone's own format, with the
// time and its AM or PM kept on one line. Pure, with no imports, so the checks run it.

const DAY = 24 * 60 * 60 * 1000;
const NBSP = '\u00a0';

/** "8:20 AM", or "20:20" on a 24-hour clock. A line can never break before the AM or PM. */
export const clockTime = (ms: number, locale: string | [] = []): string =>
  new Date(ms)
    .toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
    .replace(/\s+(?=[ap]\.?\s?m)/i, NBSP);

/** "9:00 PM" today, "Tue 9:00 PM" on another day this week (a share runs at most 7 days). */
export function clockAt(ms: number, nowMs: number): string {
  const at = new Date(ms);
  if (at.toDateString() === new Date(nowMs).toDateString())
    return clockTime(ms);
  return `${at.toLocaleDateString([], { weekday: 'short' })} ${clockTime(ms)}`;
}

/** Drops ":00" before AM or PM only, since "15" alone doesn't read as a time. */
export const shortHour = (time: string) =>
  time.replace(/:00(?=\s?[ap]\.?\s?m)/i, '');

/** The short form of an end on the hour: "9 PM", "9:30 PM". A 24-hour clock keeps its minutes: "15:00". */
export const shortClock = (ms: number, nowMs: number) =>
  shortHour(clockAt(ms, nowMs));

/** A moment in the phone's own time: "8:20 AM" today, "Mon 8:20 PM" this week, "Dec 3" before that. */
export const formatClock = (ms: number, nowMs: number): string =>
  Math.abs(nowMs - ms) < 6 * DAY
    ? clockAt(ms, nowMs)
    : new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });

/** A moment with its date, for words kept outside Waybi (a pin in another map app), so in plain spaces: "Dec 22, 8:20 AM". */
export const formatSeenAt = (ms: number): string =>
  `${new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${clockTime(ms).replace(NBSP, ' ')}`;

export type ClockStyle = '12h' | '24h';

/** The phone's own clock style, from its locale: 24-hour where the locale's hour cycle is h23 or h24. */
export function phoneClockStyle(): ClockStyle {
  try {
    const cycle = new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
    }).resolvedOptions().hourCycle;
    return cycle === 'h23' || cycle === 'h24' ? '24h' : '12h';
  } catch {
    return '12h';
  }
}

const zoneFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * A clock time in another time zone, for a day kept in the zone it was lived in: "7:10 AM" or "19:10". The time and
 * its AM or PM stay on one line, as everywhere else.
 */
export function zoneClockTime(
  ms: number,
  zone: string,
  clock: ClockStyle,
): string {
  let f = zoneFormats.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
    });
    zoneFormats.set(zone, f);
  }
  const parts = Object.fromEntries(
    f.formatToParts(new Date(ms)).map((p) => [p.type, p.value]),
  );
  const hour = Number(parts.hour) % 24;
  const mm = parts.minute;
  if (clock === '24h') return `${String(hour).padStart(2, '0')}:${mm}`;
  return `${hour % 12 === 0 ? 12 : hour % 12}:${mm}${NBSP}${hour < 12 ? 'AM' : 'PM'}`;
}
