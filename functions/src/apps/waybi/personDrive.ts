import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';

import { PEOPLE } from './personDesk.js';
import { holdToClear, holdToMake, readKeptPlace } from './personPlace.js';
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

export const readPersonDrive = async () =>
  readKeptPlace((await getDatabase().ref(PERSON_DRIVE_PATH).get()).val());

/** Makes the folder and the sheet, one run at a time, so there are never two of them. */
async function makePlace(token: string): Promise<DrivePlace> {
  const kept = getDatabase().ref(PERSON_DRIVE_PATH);
  const { committed } = await kept.transaction((current: unknown) =>
    holdToMake(current, Date.now()),
  );
  if (!committed) {
    const { place } = await readPersonDrive();
    if (place !== null) return place;
    // The daily match puts in whatever this run leaves out.
    throw new Error('Another run is making the folder.');
  }
  try {
    const place = await makeReportDrive(token, PEOPLE);
    await kept.update({ ...place, heldAt: null });
    logger.info('waybi.personReports.folderMade');
    return place;
  } catch (error) {
    await kept.child('heldAt').remove();
    throw error;
  }
}

/**
 * Once a day, and when the owner connects her Drive again: a folder she put in the trash, or that Google no longer
 * shows, gives way to a new one.
 */
async function findPlace(token: string): Promise<DrivePlace | null> {
  const { place } = await readPersonDrive();
  if (place === null) return null;
  const found = await lookForDrive(token, place);
  if (found === 'there') return place;
  const kept = getDatabase().ref(PERSON_DRIVE_PATH);
  // One Google hides is left for the owner to delete; the admin page says so.
  const { committed } = await kept.transaction((current: unknown) =>
    holdToClear(
      current,
      { folderId: place.folderId, isHidden: found === 'gone' },
      Date.now(),
    ),
  );
  if (!committed) return (await readPersonDrive()).place;
  logger.warn('waybi.personReports.folderGone', { found });
  try {
    await forgetFiles(token, PEOPLE);
  } catch (error) {
    // Looked for again next time, so no file is left written down as kept.
    await kept.update({ ...place, heldAt: null });
    throw error;
  }
  await kept.child('heldAt').remove();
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
      ? await findPlace(token)
      : (await readPersonDrive()).place;
    if (place === null && !isMaking) return null;
    return driveDesk(place ?? (await makePlace(token)), token, PEOPLE);
  });
