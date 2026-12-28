import type { DrivePlace } from './reportDrive.js';

// What is kept at `waybi/meta/personDrive` about the folder for reports about people, and who may change it: one run at
// a time makes it or clears it. Pure, so scripts/checks/waybiReportDesk.ts runs it.

/** Longer than any run that makes or clears it may take; one that stopped half way is taken over after this. */
export const HOLD_MS = 6 * 60 * 1000;

export type KeptPlace = {
  place: DrivePlace | null;
  /** One made before that Google no longer lets this server reach: only the owner can delete it. */
  oldFolderId: string | null;
  /** When the run that is making or clearing it started. */
  heldAt: number | null;
};

export function readKeptPlace(value: unknown): KeptPlace {
  const { folderId, sheetId, reportsTabId, oldFolderId, heldAt } = (value ??
    {}) as Record<string, unknown>;
  return {
    place:
      typeof folderId === 'string' &&
      typeof sheetId === 'string' &&
      typeof reportsTabId === 'number'
        ? { folderId, sheetId, reportsTabId }
        : null,
    oldFolderId: typeof oldFolderId === 'string' ? oldFolderId : null,
    heldAt: typeof heldAt === 'number' ? heldAt : null,
  };
}

/** Takes the making of the folder, or leaves things as they are (undefined) when there is one or it is being made. */
export function holdToMake(current: unknown, now: number) {
  const { place, heldAt, oldFolderId } = readKeptPlace(current);
  if (place !== null || (heldAt !== null && now - heldAt < HOLD_MS))
    return undefined;
  return { heldAt: now, oldFolderId };
}

/**
 * Takes away a folder that is no longer there, and holds the place while its files are forgotten. Only while it is still
 * the folder that was looked for: another run may have made a new one meanwhile.
 */
export function holdToClear(
  current: unknown,
  { folderId, isHidden }: { folderId: string; isHidden: boolean },
  now: number,
) {
  // A transaction is tried on null first; that goes to the server, which then gives what is really there.
  if (current === null) return null;
  const { place, oldFolderId } = readKeptPlace(current);
  if (place?.folderId !== folderId) return undefined;
  return { heldAt: now, oldFolderId: isHidden ? folderId : oldFolderId };
}
