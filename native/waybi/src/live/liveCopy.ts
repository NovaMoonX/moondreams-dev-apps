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
    ? 'Live is slowed: your battery is low'
    : `Live is slowed: ${saverName(platform)} is on`;

/** For the people watching, on the pin and card beside the spot's age; their phone's name for the setting isn't known. */
export const viewerPausedLine = (
  reason: PauseReason | 'closed' | 'locationOff',
) =>
  ({
    battery: 'Live slowed: their battery is low',
    saver: 'Live slowed: their phone is saving battery',
    closed: 'Live paused: Waybi was closed',
    locationOff: 'Live paused: their location is off',
  })[reason];

/**
 * What "slowed" means, shown when someone taps a slowed label (owner, Dec 22: "Go with "slowed" for now. In the UI,
 * make it easily accessible for a user to understand what that means."). Closed and location off stop updates, so
 * they stay "paused".
 */
export const slowedExplainer = (who: 'you' | 'them', platform: Platform) =>
  who === 'you'
    ? `While your battery is at 20% or lower, or ${saverName(platform)} is on, your spot is sent every few minutes instead of every few seconds. People still see you, just less often. Live goes back to full speed once your battery is at 25%.`
    : 'Their phone is low on battery or saving battery, so their spot comes every few minutes instead of every few seconds. They still share Live, just less often.';
