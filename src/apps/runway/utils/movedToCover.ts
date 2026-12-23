import { hashText } from '@apps/runway/engine/fingerprint';

const keyFor = (dayId: string) => `runway-moved-to-cover:${hashText(dayId)}`;

/** Whether this device moved money to cover a skipped pay; stored as a digest only. */
export function isMovedToCover(dayId: string): boolean {
  try {
    return localStorage.getItem(keyFor(dayId)) !== null;
  } catch {
    return false;
  }
}

export function setMovedToCover(dayId: string, hasMoved: boolean): void {
  try {
    if (hasMoved) localStorage.setItem(keyFor(dayId), 'true');
    else localStorage.removeItem(keyFor(dayId));
  } catch {
    // Storage is unavailable, so the note about moved money is left out.
  }
}
