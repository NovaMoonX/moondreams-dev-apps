// What people read about Live, its battery rule and its pauses, in one place so the circle screen, the ongoing
// notification, the map's pin and card all say the same thing (write-up: https://claude.ai/artifact/JmKRt5ZhEu1kMZgRqb3313).
import type { PauseReason } from './liveState';

/** The Live choice in a circle's settings: what the circle experiences. */
export const LIVE_CHOICE = {
  title: 'Live',
  body: 'They see you move on the map as it happens. Uses more battery.',
};

type Platform = 'ios' | 'android';

/** What this phone calls its battery-saving setting. */
const saverName = (platform: Platform) =>
  platform === 'ios' ? 'Low Power Mode' : 'Battery Saver';

/** Said when someone turns Live on, so the battery rule is never a surprise. */
export const liveBatteryNote = (platform: Platform) =>
  `Live slows to every few minutes when your battery is at 20% or lower, or ${saverName(platform)} is on.`;

/** For the person sharing, on the ongoing notification and the circle screen, while Live is slowed. */
export const sharerPausedLine = (reason: PauseReason, platform: Platform) =>
  reason === 'battery'
    ? 'Live is paused: your battery is low'
    : `Live is paused: ${saverName(platform)} is on`;

/** For the people watching, on the pin and card beside the spot's age; their phone's name for the setting isn't known. */
export const viewerPausedLine = (
  reason: PauseReason | 'closed' | 'locationOff',
) =>
  ({
    battery: 'Live paused: their battery is low',
    saver: 'Live paused: their phone is saving battery',
    closed: 'Live paused: Waybi was closed',
    locationOff: 'Live paused: their location is off',
  })[reason];
