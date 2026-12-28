// Clock times on the Sharing tab, in the phone's own format.

/** "9:00 PM" today, "Tue 9:00 PM" on another day this week (a share runs at most 7 days). */
export function clockAt(ms: number, nowMs: number): string {
  const at = new Date(ms);
  const time = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (at.toDateString() === new Date(nowMs).toDateString()) return time;
  return `${at.toLocaleDateString([], { weekday: 'short' })} ${time}`;
}

/** The short form of an end on the hour: "9 PM", "9:30 PM". */
export const shortClock = (ms: number, nowMs: number) => clockAt(ms, nowMs).replace(/:00(?=\s|$)/, '');
