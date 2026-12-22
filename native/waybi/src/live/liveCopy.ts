// What people read about Live, its battery rule and its pauses, in one place so the circle screen, the ongoing
// notification, the map's pin and card all say the same thing (write-up: https://claude.ai/artifact/JmKRt5ZhEu1kMZgRqb3313).
import type { PauseReason } from './liveState';

/** The Live choice in a circle's settings: what the circle experiences. */
export const LIVE_CHOICE = {
  title: 'Live',
  body: 'They see you move on the map as it happens. Uses more battery.',
};

/** Said when someone turns Live on, so the battery rule is never a surprise. */
export const LIVE_BATTERY_NOTE =
  'Live slows to every few minutes when your battery is under 20% or Battery Saver is on.';

/** For the person sharing, on the ongoing notification and the circle screen, while Live is slowed. */
export const sharerPausedLine = (reason: PauseReason) =>
  reason === 'battery'
    ? 'Live is paused: your battery is low'
    : 'Live is paused: Battery Saver is on';

/** For the people watching, on the person's pin and card, beside how old the spot is. */
export const viewerPausedLine = (
  reason: PauseReason | 'closed' | 'locationOff',
) =>
  ({
    battery: 'Live paused: their battery is low',
    saver: 'Live paused: Battery Saver is on',
    closed: 'Live paused: Waybi was closed',
    locationOff: 'Live paused: their location is off',
  })[reason];
