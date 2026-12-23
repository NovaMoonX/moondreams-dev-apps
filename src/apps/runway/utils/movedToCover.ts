import { hashText } from '@apps/runway/engine/fingerprint';

const keyFor = (uid: string, dayId: string) =>
  `runway-moved-to-cover:${uid}:${hashText(dayId)}`;

/** Whether this device moved money to cover a skipped pay; stored as a digest only. */
export function isMovedToCover(uid: string, dayId: string): boolean {
  try {
    return localStorage.getItem(keyFor(uid, dayId)) !== null;
  } catch {
    return false;
  }
}

export function setMovedToCover(
  uid: string,
  dayId: string,
  hasMoved: boolean,
): void {
  try {
    if (hasMoved) localStorage.setItem(keyFor(uid, dayId), 'true');
    else localStorage.removeItem(keyFor(uid, dayId));
  } catch {
    // Storage is unavailable, so the note about moved money is left out.
  }
}
