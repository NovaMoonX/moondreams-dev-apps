import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { GoogleAuth } from 'google-auth-library';

import { isReportNumber } from './problemReports.js';
import {
  copyToSheet,
  lastColumn,
  matchSheet,
  sendAnswers,
  type SheetPort,
  type Tab,
} from './reportSheet.js';
import { reportStore } from './reportStore.js';

// The function's own Google account reads and writes the one sheet the owner shared with it, and nothing else.
const auth = new GoogleAuth({
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});

const API = 'https://sheets.googleapis.com/v4/spreadsheets';
const REQUEST_TIMEOUT_MS = 20_000;

const columnName = (column: number) => String.fromCharCode(64 + column);

/** `reportsTabId` is the id Google gave the Reports tab, which removing a row asks for instead of its name. */
type SheetPlace = { id: string; reportsTabId: number; zone: string };

/** Google takes 60 reads and 60 writes a minute; a change is at most two of either. */
const PAUSE_MS = 2_000;

/**
 * Which sheet to use, set once at `waybi/meta/reportSheet` when the owner shares one, never in this public repo. Null
 * until then, and every job here does nothing.
 */
async function sheetPlace(): Promise<SheetPlace | null> {
  const value = (
    await getDatabase().ref('waybi/meta/reportSheet').get()
  ).val() as Partial<Record<keyof SheetPlace, unknown>> | null;
  if (
    typeof value?.id !== 'string' ||
    !/^[A-Za-z0-9_-]{20,80}$/.test(value.id) ||
    typeof value.reportsTabId !== 'number'
  )
    return null;
  return {
    id: value.id,
    reportsTabId: value.reportsTabId,
    zone: typeof value.zone === 'string' ? value.zone : 'UTC',
  };
}

function sheetPort({ id, reportsTabId }: SheetPlace): SheetPort {
  const ask = async <T>(
    path: string,
    method: 'GET' | 'PUT' | 'POST' = 'GET',
    data?: unknown,
  ) => {
    const client = await auth.getClient();
    const response = await client.request<T>({
      url: `${API}/${id}${path}`,
      method,
      data,
      timeout: REQUEST_TIMEOUT_MS,
    });
    return response.data;
  };
  const range = (tab: Tab, cells: string) =>
    encodeURIComponent(`'${tab}'!${cells}`);
  return {
    rows: async (tab) =>
      (
        await ask<{ values?: unknown[][] }>(
          `/values/${range(tab, `A1:${lastColumn(tab)}`)}?valueRenderOption=UNFORMATTED_VALUE`,
        )
      ).values ?? [],
    write: async (tab, row, column, cells) => {
      const last = columnName(column + cells.length - 1);
      await ask(
        `/values/${range(tab, `${columnName(column)}${row}:${last}${row}`)}?valueInputOption=RAW`,
        'PUT',
        { values: [cells] },
      );
    },
    append: async (cells) => {
      await ask(
        `/values/${range('Reports', `A1:${lastColumn('Reports')}1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
        'POST',
        { values: [cells] },
      );
    },
    pause: () => new Promise((resolve) => setTimeout(resolve, PAUSE_MS)),
    remove: async (row) => {
      await ask(':batchUpdate', 'POST', {
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: reportsTabId,
                dimension: 'ROWS',
                startIndex: row - 1,
                endIndex: row,
              },
            },
          },
        ],
      });
    },
  };
}

/** Google's status alone: its error can repeat the request, and the request holds what someone wrote. */
const statusOf = (error: unknown) =>
  (error as { response?: { status?: number } } | null)?.response?.status ??
  'none';

/**
 * Keeps a report's row in the owner's sheet up to date. One at a time, so two changes at once can't add a row twice; a
 * change Google didn't take is made by the daily `matchWaybiReportSheet`.
 */
export const copyWaybiReportToSheet = onValueWritten(
  {
    region: 'us-central1',
    maxInstances: 1,
    concurrency: 1,
    timeoutSeconds: 60,
    ref: '/waybi/problemReports/{number}',
  },
  async (event) => {
    const { number } = event.params;
    const place = await sheetPlace();
    if (place === null || !isReportNumber(number)) return;
    try {
      const outcome = await copyToSheet(
        reportStore(),
        sheetPort(place),
        number,
        place.zone,
      );
      logger.info('waybi.reports.sheet', { number, outcome });
    } catch (error) {
      logger.error('waybi.reports.sheetFailed', {
        number,
        status: statusOf(error),
      });
    }
  },
);

/** Every 10 minutes: sends the answers the owner ticked in the sheet. */
export const sendWaybiReportAnswers = onSchedule(
  {
    schedule: 'every 10 minutes',
    timeZone: 'UTC',
    region: 'us-central1',
    maxInstances: 1,
    timeoutSeconds: 540,
  },
  async () => {
    const place = await sheetPlace();
    if (place === null) return;
    try {
      const counts = await sendAnswers(
        reportStore(),
        sheetPort(place),
        Date.now(),
        place.zone,
      );
      if (counts.sent + counts.heldBack > 0)
        logger.info('waybi.reports.answersSent', counts);
    } catch (error) {
      logger.error('waybi.reports.answersFailed', { status: statusOf(error) });
    }
  },
);

/** Once a day, after old reports are cleared and before they are sorted: the sheet matches the reports again. */
export const matchWaybiReportSheet = onSchedule(
  {
    schedule: '40 5 * * *',
    timeZone: 'UTC',
    region: 'us-central1',
    maxInstances: 1,
    timeoutSeconds: 540,
  },
  async () => {
    const place = await sheetPlace();
    if (place === null) return;
    try {
      const reports = (
        await getDatabase().ref('waybi/problemReports').get()
      ).val() as Record<string, unknown> | null;
      const counts = await matchSheet(
        reportStore(),
        sheetPort(place),
        reports ?? {},
        place.zone,
      );
      if (counts.failed > 0)
        logger.error('waybi.reports.sheetMatchPartly', counts);
      else logger.info('waybi.reports.sheetMatched', counts);
    } catch (error) {
      logger.error('waybi.reports.sheetMatchFailed', {
        status: statusOf(error),
      });
    }
  },
);
