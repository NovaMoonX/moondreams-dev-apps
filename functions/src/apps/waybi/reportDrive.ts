import { getDatabase } from 'firebase-admin/database';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';

import { GoogleHttpError } from '../../connections/google/client.js';
import {
  dropGoogleAccessToken,
  getGoogleAccessToken,
  ReconnectNeeded,
} from '../../connections/tokens.js';
import {
  ANSWER_WORDS,
  type Desk,
  HEADINGS,
  lastColumn,
  type Tab,
} from './reportDesk.js';

// Problem reports in the owner's own Drive, with Google's narrowest Drive permission: it reaches only the files this
// server made. Nothing here reads or lists anything else of hers.

export const REPORTS_SCOPE = 'https://www.googleapis.com/auth/drive.file';
/** The name this sign-in's sealed token is kept under, apart from any the owner's other apps hold. */
export const REPORTS_ACCOUNT = 'waybi-reports';
export const DRIVE_PATH = 'waybi/meta/reportDrive';

const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const REQUEST_TIMEOUT_MS = 30_000;
/** Google takes 60 reads and 60 writes of a sheet a minute; a change is at most two of either. */
const PAUSE_MS = 2_000;
const ANSWERS_TAB_ID = 1;
const PEOPLE_TAB_ID = 2;
const ANSWER_ROWS = 1000;

/** Where the reports go, kept at `waybi/meta/reportDrive` once the owner connects her Drive. */
export type ReportDrive = {
  uid: string;
  folderId: string;
  sheetId: string;
  reportsTabId: number;
  zone: string;
  needsReconnect: boolean;
  /** A folder made before that Google no longer lets this server reach: only the owner can delete it. */
  oldFolderId: string | null;
};

export async function readReportDrive(): Promise<ReportDrive | null> {
  const value = (await getDatabase().ref(DRIVE_PATH).get()).val() as Partial<
    Record<keyof ReportDrive, unknown>
  > | null;
  if (
    typeof value?.uid !== 'string' ||
    typeof value.folderId !== 'string' ||
    typeof value.sheetId !== 'string' ||
    typeof value.reportsTabId !== 'number'
  )
    return null;
  return {
    uid: value.uid,
    folderId: value.folderId,
    sheetId: value.sheetId,
    reportsTabId: value.reportsTabId,
    zone: typeof value.zone === 'string' ? value.zone : 'UTC',
    needsReconnect: value.needsReconnect === true,
    oldFolderId:
      typeof value.oldFolderId === 'string' ? value.oldFolderId : null,
  };
}

/** Runs `job` with the owner's sign-in, once more with a new token when Google turns the one in hand away. */
export async function withToken<T>(
  uid: string,
  job: (token: string) => Promise<T>,
): Promise<T> {
  const tokenOf = () =>
    getGoogleAccessToken(getFirestore(), uid, REPORTS_ACCOUNT);
  try {
    return await job(await tokenOf());
  } catch (error) {
    if (!hasStatus(error, 401)) throw error;
    dropGoogleAccessToken(uid, REPORTS_ACCOUNT);
    return job(await tokenOf());
  }
}

/** One call to Google. A refusal keeps only its status: its body can repeat what was sent. */
async function ask<T>(
  token: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  body?: { type: string; data: string | Uint8Array<ArrayBuffer> },
): Promise<T | null> {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': body.type } : {}),
    },
    ...(body ? { body: body.data } : {}),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new GoogleHttpError(response.status);
  }
  return (await response.json().catch(() => null)) as T | null;
}

const asJson = (data: unknown) => ({
  type: 'application/json',
  data: JSON.stringify(data),
});

const hasStatus = (error: unknown, ...statuses: number[]) =>
  error instanceof GoogleHttpError && statuses.includes(error.status);

const columnName = (column: number) => String.fromCharCode(64 + column);

/** The owner's folder and sheet, behind the ports the pure code uses. */
export function driveDesk(
  { folderId, sheetId, reportsTabId }: ReportDrive,
  token: string,
): Desk {
  const cells = (tab: string, area: string) =>
    `${SHEETS}/${sheetId}/values/${encodeURIComponent(`'${tab}'!${area}`)}`;
  const change = (requests: unknown[]) =>
    ask(
      token,
      'POST',
      `${SHEETS}/${sheetId}:batchUpdate`,
      asJson({ requests }),
    );
  const read = async (tab: Tab) =>
    (
      await ask<{ values?: unknown[][] }>(
        token,
        'GET',
        `${cells(tab, `A1:${lastColumn(tab)}`)}?valueRenderOption=UNFORMATTED_VALUE`,
      )
    )?.values ?? [];
  return {
    rows: (tab) =>
      read(tab).catch(async (error: unknown) => {
        // Google answers 400 for a tab that isn't there. **People** is made the first time it is looked for, so a sheet
        // from before it gets one too.
        if (tab !== 'People' || !hasStatus(error, 400)) throw error;
        await change([
          {
            addSheet: {
              properties: {
                sheetId: PEOPLE_TAB_ID,
                title: 'People',
                gridProperties: { frozenRowCount: 1 },
              },
            },
          },
        ]);
        return [];
      }),
    write: async (tab, row, column, values) => {
      const last = columnName(column + values.length - 1);
      await ask(
        token,
        'PUT',
        `${cells(tab, `${columnName(column)}${row}:${last}${row}`)}?valueInputOption=RAW`,
        asJson({ values: [values] }),
      );
    },
    append: async (tab, values) => {
      await ask(
        token,
        'POST',
        `${cells(tab, `A1:${lastColumn(tab)}1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
        asJson({ values: [values] }),
      );
    },
    removeRow: async (tab, row) => {
      await change([
        {
          deleteDimension: {
            range: {
              sheetId: tab === 'Reports' ? reportsTabId : PEOPLE_TAB_ID,
              dimension: 'ROWS',
              startIndex: row - 1,
              endIndex: row,
            },
          },
        },
      ]);
    },
    pause: () => new Promise((resolve) => setTimeout(resolve, PAUSE_MS)),
    newId: async () => {
      const answer = await ask<{ ids?: string[] }>(
        token,
        'GET',
        `${DRIVE}/generateIds?count=1`,
      );
      const id = answer?.ids?.[0];
      if (!id) throw new Error('Google gave no file id.');
      return id;
    },
    save: async (id, { name, type, base64 }) => {
      const line = 'waybi-report-part';
      const parts = [
        `--${line}`,
        'Content-Type: application/json; charset=UTF-8',
        '',
        JSON.stringify({ id, name, mimeType: type, parents: [folderId] }),
        `--${line}`,
        `Content-Type: ${type}`,
        'Content-Transfer-Encoding: base64',
        '',
        base64,
        `--${line}--`,
        '',
      ].join('\r\n');
      try {
        await ask(token, 'POST', `${UPLOAD}?uploadType=multipart&fields=id`, {
          type: `multipart/related; boundary=${line}`,
          data: parts,
        });
      } catch (error) {
        // Made before: only what is in it changes.
        if (!hasStatus(error, 409)) throw error;
        await ask(
          token,
          'PATCH',
          `${UPLOAD}/${id}?uploadType=media&fields=id`,
          { type, data: new Uint8Array(Buffer.from(base64, 'base64')) },
        ).catch((patchError: unknown) => {
          // One she deleted herself stays deleted, and its row still gets its changes.
          if (!hasStatus(patchError, 404)) throw patchError;
        });
      }
    },
    remove: (id) => removeFile(token, id),
  };
}

export async function removeFile(token: string, id: string) {
  try {
    await ask(token, 'DELETE', `${DRIVE}/${id}`);
  } catch (error) {
    if (!hasStatus(error, 404)) throw error;
  }
}

const makeFile = async (token: string, file: Record<string, unknown>) => {
  const made = await ask<{ id?: string }>(
    token,
    'POST',
    `${DRIVE}?fields=id`,
    asJson(file),
  );
  if (!made?.id) throw new Error('Google made no file.');
  return made.id;
};

/** `gone` also when Google no longer lets this server see it: the two answer the same. */
const placeOf = async (
  token: string,
  id: string,
): Promise<'there' | 'trashed' | 'gone'> => {
  try {
    const file = await ask<{ trashed?: boolean }>(
      token,
      'GET',
      `${DRIVE}/${id}?fields=trashed`,
    );
    return file?.trashed === true ? 'trashed' : 'there';
  } catch (error) {
    if (hasStatus(error, 404)) return 'gone';
    throw error;
  }
};

/** What became of the folder and the sheet made before: both `there`, or the folder `gone`, or one of them missing. */
export const lookForDrive = async (
  token: string,
  { folderId, sheetId }: ReportDrive,
): Promise<'there' | 'missing' | 'gone'> => {
  const [folder, sheet] = await Promise.all([
    placeOf(token, folderId),
    placeOf(token, sheetId),
  ]);
  if (folder === 'gone') return 'gone';
  return folder === 'there' && sheet === 'there' ? 'there' : 'missing';
};

/** Makes the private folder and the sheet in it, with both tabs ready: headings that stay put, a tick and a list. */
export async function makeReportDrive(token: string) {
  const folderId = await makeFile(token, {
    name: 'Waybi reports',
    mimeType: 'application/vnd.google-apps.folder',
  });
  try {
    return { folderId, ...(await makeSheet(token, folderId)) };
  } catch (error) {
    // Nothing is left behind, so trying again doesn't pile up folders.
    await removeFile(token, folderId).catch(() => undefined);
    throw error;
  }
}

async function makeSheet(
  token: string,
  folderId: string,
): Promise<Pick<ReportDrive, 'sheetId' | 'reportsTabId'>> {
  const sheetId = await makeFile(token, {
    name: 'Waybi reports',
    mimeType: 'application/vnd.google-apps.spreadsheet',
    parents: [folderId],
  });
  const made = await ask<{ sheets?: { properties?: { sheetId?: number } }[] }>(
    token,
    'GET',
    `${SHEETS}/${sheetId}?fields=sheets.properties.sheetId`,
  );
  const reportsTabId = made?.sheets?.[0]?.properties?.sheetId;
  if (typeof reportsTabId !== 'number')
    throw new Error('Google made a sheet with no tab.');
  const answers = (column: string) => {
    const at = HEADINGS.Answers.findIndex((heading) => heading === column);
    return {
      sheetId: ANSWERS_TAB_ID,
      startRowIndex: 1,
      endRowIndex: ANSWER_ROWS,
      startColumnIndex: at,
      endColumnIndex: at + 1,
    };
  };
  const words = (tab: 'Reports' | 'Answers') => ({
    rows: [
      {
        values: HEADINGS[tab].map((stringValue) => ({
          userEnteredValue: { stringValue },
          userEnteredFormat: { textFormat: { bold: true } },
        })),
      },
    ],
    fields: 'userEnteredValue,userEnteredFormat.textFormat.bold',
    start: {
      sheetId: tab === 'Reports' ? reportsTabId : ANSWERS_TAB_ID,
      rowIndex: 0,
      columnIndex: 0,
    },
  });
  await ask(
    token,
    'POST',
    `${SHEETS}/${sheetId}:batchUpdate`,
    asJson({
      requests: [
        {
          updateSheetProperties: {
            properties: {
              sheetId: reportsTabId,
              title: 'Reports',
              gridProperties: { frozenRowCount: 1 },
            },
            fields: 'title,gridProperties.frozenRowCount',
          },
        },
        {
          addSheet: {
            properties: {
              sheetId: ANSWERS_TAB_ID,
              title: 'Answers',
              gridProperties: { rowCount: ANSWER_ROWS, frozenRowCount: 1 },
            },
          },
        },
        { updateCells: words('Reports') },
        { updateCells: words('Answers') },
        {
          setDataValidation: {
            range: answers('Send it'),
            rule: { condition: { type: 'BOOLEAN' }, strict: true },
          },
        },
        {
          setDataValidation: {
            range: answers('Then'),
            rule: {
              condition: {
                type: 'ONE_OF_LIST',
                values: ANSWER_WORDS.map((userEnteredValue) => ({
                  userEnteredValue,
                })),
              },
              showCustomUi: true,
            },
          },
        },
      ],
    }),
  );
  return { sheetId, reportsTabId };
}

/**
 * Runs `job` on the owner's Drive, or does nothing until she connects one. Answers `reconnect` when Google no longer
 * takes the sign-in: reports wait on the server, and the daily match catches up once she connects again.
 */
export async function withDrive(
  event: string,
  job: (desk: Desk, zone: string) => Promise<void>,
): Promise<'done' | 'not-connected' | 'reconnect' | 'failed'> {
  const drive = await readReportDrive();
  if (drive === null) return 'not-connected';
  try {
    await withToken(drive.uid, (token) =>
      job(driveDesk(drive, token), drive.zone),
    );
    return 'done';
  } catch (error) {
    if (error instanceof ReconnectNeeded) {
      await getDatabase().ref(`${DRIVE_PATH}/needsReconnect`).set(true);
      logger.error(`${event}.needsReconnect`);
      return 'reconnect';
    }
    logger.error(`${event}.failed`, {
      name: error instanceof Error ? error.name : 'unknown',
      status: error instanceof GoogleHttpError ? error.status : 'none',
    });
    return 'failed';
  }
}
