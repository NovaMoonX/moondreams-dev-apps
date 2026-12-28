// Clock times on the Sharing tab, in the phone's own format.

/** "9:00 PM" today, "Tue 9:00 PM" on another day this week (a share runs at most 7 days). */
export function clockAt(ms: number, nowMs: number): string {
  const at = new Date(ms);
  const time = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (at.toDateString() === new Date(nowMs).toDateString()) return time;
  return `${at.toLocaleDateString([], { weekday: 'short' })} ${time}`;
}

/** Drops ":00" before AM or PM only, since "15" alone doesn't read as a time. */
export const shortHour = (time: string) => time.replace(/:00(?=\s?[ap]\.?\s?m)/i, '');

/** The short form of an end on the hour: "9 PM", "9:30 PM". A 24-hour clock keeps its minutes: "15:00". */
export const shortClock = (ms: number, nowMs: number) => shortHour(clockAt(ms, nowMs));
