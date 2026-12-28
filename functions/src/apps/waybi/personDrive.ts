import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';

import { PEOPLE } from './personDesk.js';
import type { Desk } from './reportDesk.js';
import {
  driveDesk,
  type DrivePlace,
  forgetFiles,
  lookForDrive,
  makeReportDrive,
  withDrive,
} from './reportDrive.js';

// The folder and the sheet for reports about people, made by themselves the first time one comes in, with the sign-in
// the owner gave for problem reports. Nobody else has access: the folder is hers and is shared with no one.

export const PERSON_DRIVE_PATH = 'waybi/meta/personDrive';
/** Longer than it takes to make them; a run that stopped half way is taken over after this. */
const MAKING_MS = 5 * 60 * 1000;

type Kept = {
  place: DrivePlace | null;
  /** One made before that Google no longer lets this server reach: only the owner can delete it. */
  oldFolderId: string | null;
  makingAt: number | null;
};

const readKept = (value: unknown): Kept => {
  const { folderId, sheetId, reportsTabId, oldFolderId, makingAt } = (value ??
    {}) as Record<string, unknown>;
  return {
    place:
      typeof folderId === 'string' &&
      typeof sheetId === 'string' &&
      typeof reportsTabId === 'number'
        ? { folderId, sheetId, reportsTabId }
        : null,
    oldFolderId: typeof oldFolderId === 'string' ? oldFolderId : null,
    makingAt: typeof makingAt === 'number' ? makingAt : null,
  };
};

export const readPersonDrive = async () =>
  readKept((await getDatabase().ref(PERSON_DRIVE_PATH).get()).val());

/** Makes the folder and the sheet, one run at a time, so there are never two of them. */
async function makePlace(token: string): Promise<DrivePlace> {
  const kept = getDatabase().ref(PERSON_DRIVE_PATH);
  const now = Date.now();
  const { committed } = await kept.transaction((current: unknown) => {
    const { place, makingAt, oldFolderId } = readKept(current);
    if (place !== null || (makingAt !== null && now - makingAt < MAKING_MS))
      return undefined;
    return { makingAt: now, oldFolderId };
  });
  if (!committed) {
    const { place } = await readPersonDrive();
    if (place !== null) return place;
    // The daily match puts in whatever this run leaves out.
    throw new Error('Another run is making the folder.');
  }
  try {
    const place = await makeReportDrive(token, PEOPLE);
    await kept.update({ ...place, makingAt: null });
    logger.info('waybi.personReports.folderMade');
    return place;
  } catch (error) {
    await kept.child('makingAt').remove();
    throw error;
  }
}

/**
 * Once a day, and when the owner connects her Drive again: a folder she put in the trash, or that Google no longer
 * shows, gives way to a new one.
 */
export async function findPersonPlace(token: string): Promise<DrivePlace | null> {
  const { place, oldFolderId } = await readPersonDrive();
  if (place === null) return null;
  const found = await lookForDrive(token, place);
  if (found === 'there') return place;
  await forgetFiles(token, PEOPLE);
  await getDatabase()
    .ref(PERSON_DRIVE_PATH)
    .set({
      // One Google hides is left for the owner to delete; the admin page says so.
      oldFolderId: found === 'gone' ? place.folderId : oldFolderId,
    });
  logger.warn('waybi.personReports.folderGone', { found });
  return null;
}

/**
 * Runs `job` on the owner's sheet of reports about people. `isMaking` makes the folder when there is none; without it,
 * nothing is done until the first report has made one. `isChecking` looks whether it is still there.
 */
export const withPersonDrive = (
  event: string,
  job: (desk: Desk, zone: string) => Promise<void>,
  { isMaking, isChecking = false }: { isMaking: boolean; isChecking?: boolean },
) =>
  withDrive(event, job, async (_, token) => {
    const place = isChecking
      ? await findPersonPlace(token)
      : (await readPersonDrive()).place;
    if (place === null && !isMaking) return null;
    return driveDesk(place ?? (await makePlace(token)), token, PEOPLE);
  });
