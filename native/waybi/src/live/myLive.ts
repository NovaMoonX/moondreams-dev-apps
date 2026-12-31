// What this person is told about their own Live being slowed (Nova, Dec 31: "whatever we can say definitively"): the
// card on the map's list, and what a tap on it opens. Every word is a fact the phone gave: a low battery, power saving,
// or both. Never a guess about the phone's maker. Pure, with type imports only, so scripts/checkLiveState.mjs runs it.
import type { LiveState, Slowdown } from './liveState';
import { FLOOR_BATTERY_PCT } from './liveState.ts';

export type MyLive = Pick<Slowdown, 'battery' | 'saver'> & {
  /** They chose **Keep normal speed**, and it holds. */
  isKept: boolean;
  /** **Keep normal speed** can be offered: it would be true now, and this build's tracking can do it. */
  canKeep: boolean;
  /** This build's tracking knows the choice at all. Without it nothing here speaks of a choice or of 5%. */
  hasChoice: boolean;
  /** The phone itself says it limits location while power saving is on. */
  isLimited: boolean;
};

/** Null while Live is off or nothing slows it, so there's nothing to say. */
export function readMyLive(
  state: LiveState,
  slowdown: Slowdown | null,
  phone: { hasChoice: boolean; locationSaveMode: number | null },
): MyLive | null {
  if (state.kind === 'off' || slowdown === null) return null;
  const { battery, saver, canKeep } = slowdown;
  return {
    battery,
    saver,
    isKept: state.kind === 'on',
    canKeep: canKeep && phone.hasChoice,
    hasChoice: phone.hasChoice,
    isLimited: saver && phone.locationSaveMode !== null && phone.locationSaveMode !== 0,
  };
}

export type MyLiveChoice = { act: 'keep' | 'slow' | 'settings'; title: string; body: string };
export type MyLiveWords = {
  title: string;
  /** The card's line, then the words that say a tap opens it. */
  body: string;
  more: string;
  /** The top of what a tap opens. */
  why: string;
  /** What **Okay** leaves as it is. */
  stay: string;
  other: MyLiveChoice | null;
  /** The 5% line, which nobody may miss (Nova, Dec 31). Null where it wouldn't change anything. */
  floor: string | null;
};

const SLOWED = 'Your circles see a new spot every few minutes.';
const NORMAL = 'Your circles see you move as it happens. It uses more battery.';

export function myLiveWords(live: MyLive): MyLiveWords {
  const { battery, saver, isKept, canKeep, hasChoice, isLimited } = live;
  const reason = battery && saver ? 'your battery is low and power saving is on' : battery ? 'your battery is low' : 'power saving is on';
  if (isKept)
    return {
      title: 'Live is at normal speed',
      body: `It slows down at ${FLOOR_BATTERY_PCT}%.`,
      more: 'Tap to change it.',
      why: `You chose this while ${reason}.`,
      stay: NORMAL,
      other: { act: 'slow', title: 'Slow it down', body: SLOWED },
      floor: `At ${FLOOR_BATTERY_PCT}%, Live slows down to save battery.`,
    };
  const said = `${reason[0].toUpperCase()}${reason.slice(1)}`;
  const other: MyLiveChoice | null = canKeep
    ? { act: 'keep', title: 'Keep normal speed', body: NORMAL }
    : saver
      ? {
          act: 'settings',
          title: 'Battery settings',
          body: battery
            ? 'Turn power saving off there and plug in for normal speed.'
            : 'Turn power saving off there for normal speed.',
        }
      : null;
  return {
    title: 'Your Live is slowed',
    body: `${said}.`,
    more: other ? 'Tap to see your options.' : 'Tap to learn more.',
    why: `${said}${isLimited ? ', and your phone limits location while it is' : ''}. ${SLOWED}`,
    stay:
      battery && saver
        ? 'Live stays slowed until you plug in and turn power saving off.'
        : battery
          ? 'Live stays slowed until you plug in your phone.'
          : 'Live stays slowed until you turn power saving off.',
    other,
    floor: canKeep
      ? `At ${FLOOR_BATTERY_PCT}%, Live slows down even if you keep normal speed.`
      : hasChoice && battery && !saver
        ? `At ${FLOOR_BATTERY_PCT}%, Live slows down to save battery.`
        : null,
  };
}

/** Which card they closed: the reasons it named, or the one at normal speed. Kept on this phone only. */
export type ClosedCard = { battery: boolean; saver: boolean; isKept: boolean; atMs: number };
/** A low battery closed this long ago is another low battery: the phone was charged since, with Waybi closed. */
export const CLOSED_BATTERY_MS = 12 * 60 * 60 * 1000;

/** Whether the card stays closed: the same news as when they closed it. A new reason, or a later low battery, is new. */
export function staysClosed(live: MyLive, closed: ClosedCard | null, nowMs: number): boolean {
  if (closed === null || closed.isKept !== live.isKept) return false;
  if ((live.battery && !closed.battery) || (live.saver && !closed.saver)) return false;
  return !live.battery || nowMs - closed.atMs < CLOSED_BATTERY_MS;
}
