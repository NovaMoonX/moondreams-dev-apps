import { breakIsOpenEnded, memberShows, type Shows } from '@/data/breakTimes';
import type { CircleMember } from '@/data/sharing';

// The words on **What a circle sees** about a break (canvas ScreenCircleLevel): until when it runs, and what the
// person's other circles still get meanwhile. Pure, so the screen and its checks say the same thing.

const time = (ms: number) =>
  new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', '');

/** "until 7 AM", "until 3:45 PM", "until Sat 7 AM" past a day out, or "until you're back" for **Till I'm back**. */
export function breakUntilLine(breakUntil: number, nowMs: number): string {
  if (breakIsOpenEnded(breakUntil)) return "until you're back";
  if (breakUntil - nowMs < 24 * 60 * 60 * 1000) return `until ${time(breakUntil)}`;
  return `until ${new Date(breakUntil).toLocaleDateString('en-US', { weekday: 'short' })} ${time(breakUntil)}`;
}

/** One of the person's other circles and their own record there. */
export type OtherCircle = { cid: string; name: string; me: CircleMember };

const STILL: Partial<Record<Shows, [one: string, many: string]>> = {
  live: ['still sees you move live', 'still see you move live'],
  goLive: ['still sees you move live', 'still see you move live'],
  spot: ['still sees you on the map', 'still see you on the map'],
  places: ['still hears when you come and go', 'still hear when you come and go'],
};

const names = (list: string[]) =>
  list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;

/**
 * "**Us two** still sees you on the map." for each kind of sharing the other circles still get, the richest first; an
 * empty string when none of them sees anything of the person.
 */
export function stillSeesLine(others: OtherCircle[], nowMs: number): string {
  const order: Shows[] = ['live', 'goLive', 'spot', 'places'];
  const byWords = new Map<string, { many: string; circles: string[] }>();
  for (const shows of order) {
    const words = STILL[shows];
    if (!words) continue;
    const circles = others.filter((other) => memberShows(other.me, nowMs) === shows).map((o) => `**${o.name}**`);
    if (circles.length === 0) continue;
    const kept = byWords.get(words[0]);
    if (kept) kept.circles.push(...circles);
    else byWords.set(words[0], { many: words[1], circles });
  }
  return [...byWords.entries()]
    .map(([one, { many, circles }]) => `${names(circles)} ${circles.length === 1 ? one : many}.`)
    .join(' ');
}
