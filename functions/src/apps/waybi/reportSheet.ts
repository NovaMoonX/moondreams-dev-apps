import { createHash } from 'node:crypto';

import {
  changeReport,
  isReportNumber,
  MAX_WORDS,
  type ProblemReport,
  readReport,
  type ReportStatus,
  type ReportStore,
} from './problemReports.js';

// The owner's Google Sheet of problem reports: one row each, written by the server and read by the owner and by the
// session that sorts reports each morning. Three columns are the owner's: what to answer, what the report becomes, and
// a tick that sends it. Pure, with a sheet port, so scripts/checks/waybiReportSheet.ts runs it without Google.

export type SheetCell = string | boolean;

export type SheetPort = {
  /** Every row under the heading row, as shown; short rows are allowed. */
  rows(): Promise<unknown[][]>;
  heading(): Promise<unknown[]>;
  /** Writes cells as they are, never as a formula: a report's words can start with an equals sign. */
  write(row: number, column: number, cells: SheetCell[]): Promise<void>;
  append(cells: SheetCell[]): Promise<void>;
  remove(row: number): Promise<void>;
};

export const HEADINGS = [
  'Number',
  'Status',
  'Sent',
  'From',
  'What happened',
  'Conversation',
  'Picture',
  'Screen',
  'Phone',
  'Waybi',
  'Other details',
  'Counts',
  'Your answer',
  'Then',
  'Send it',
] as const;

/** The letter of the last column. */
export const LAST_COLUMN = String.fromCharCode(64 + HEADINGS.length);

/** The first of the owner's columns: the server writes there only to clear an answer it has sent. */
const ANSWER_COLUMN = HEADINGS.indexOf('Your answer') + 1;
/** Row 1 holds the headings. */
const FIRST_ROW = 2;
/** Google refuses a cell past 50,000 characters. */
const MAX_CELL = 40_000;

export const STATUS_WORDS: Record<ReportStatus, string> = {
  new: 'New',
  fixing: 'Being fixed',
  question: 'A question for them',
  fixed: 'Fixed',
  same: 'Staying the same',
};

/** What an answer can turn a report into. Fixed comes only with a release, so it isn't one. */
const AFTER_ANSWER: ReportStatus[] = ['question', 'same', 'fixing'];

const clip = (text: string) =>
  text.length > MAX_CELL ? `${text.slice(0, MAX_CELL)}…` : text;

const shownAt = (at: number, zone: string) =>
  new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: zone,
  })
    .format(at)
    .replace(/\u202f/g, ' ');

/** A report's cells up to the owner's columns. */
export function toCells(
  number: string,
  report: ProblemReport,
  zone: string,
): string[] {
  const {
    appVersion,
    build,
    platform,
    systemVersion,
    phone,
    screen,
    ...others
  } = report.details;
  return [
    number,
    report.status === 'fixed' && report.fixedIn
      ? `${STATUS_WORDS.fixed} in ${report.fixedIn}`
      : STATUS_WORDS[report.status],
    shownAt(report.sentAt, zone),
    report.name ?? 'No name',
    report.words,
    Object.values(report.messages)
      .sort((a, b) => a.at - b.at)
      .map(
        ({ from, at, text }) =>
          `${from === 'waybi' ? 'Waybi' : 'Them'}, ${shownAt(at, zone)}: ${text}`,
      )
      .join('\n'),
    report.hasPicture ? 'Yes' : 'None',
    screen,
    [phone, platform, systemVersion].filter(Boolean).join(', '),
    build === null ? appVersion : `${appVersion} (${build})`,
    Object.entries(others)
      .filter(([, value]) => value !== null)
      .map(([name, value]) => `${name}: ${value}`)
      .join('\n'),
    report.log,
  ].map(clip);
}

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

/** Where a report's row is, or null. Looked up by number each time, since the owner may sort or add rows. */
const rowOf = (rows: unknown[][], number: string) => {
  const index = rows.findIndex(([first]) => text(first) === number);
  return index === -1 ? null : index + FIRST_ROW;
};

const isSameRow = (row: unknown[], cells: string[]) =>
  cells.every((cell, index) => text(row[index]) === cell.trim());

async function keepHeadings(sheet: SheetPort) {
  const now = await sheet.heading();
  if (HEADINGS.some((heading, index) => text(now[index]) !== heading))
    await sheet.write(1, 1, [...HEADINGS]);
}

/**
 * Makes one row match its report: added, rewritten up to the owner's columns, or removed with the report. Run one at a
 * time (the function that calls it takes one report at once), or two runs could each add the same row.
 */
export async function copyToSheet(
  store: ReportStore,
  sheet: SheetPort,
  number: string,
  zone: string,
): Promise<'added' | 'changed' | 'removed' | 'nothing'> {
  await keepHeadings(sheet);
  const [report, rows] = await Promise.all([
    store.read(`waybi/problemReports/${number}`).then(readReport),
    sheet.rows(),
  ]);
  const row = rowOf(rows, number);
  if (report === null) {
    if (row === null) return 'nothing';
    await sheet.remove(row);
    return 'removed';
  }
  const cells = toCells(number, report, zone);
  if (row === null) {
    await sheet.append([...cells, '', '', false]);
    return 'added';
  }
  if (isSameRow(rows[row - FIRST_ROW], cells)) return 'nothing';
  await sheet.write(row, 1, cells);
  return 'changed';
}

/**
 * Once a day, in case Google didn't answer when something changed: every report has one row, and no row outlives its
 * report. Reads the sheet once and touches only what differs, since Google limits reads a minute.
 */
export async function matchSheet(
  store: ReportStore,
  sheet: SheetPort,
  reports: Record<string, unknown>,
  zone: string,
): Promise<{ repeats: number; fixed: number }> {
  const rows = await sheet.rows();
  const numbers = rows.map(([first]) => text(first));
  // From the bottom, so removing one doesn't move the next.
  const repeats = numbers
    .flatMap((number, index) =>
      isReportNumber(number) && numbers.indexOf(number) !== index
        ? [index + FIRST_ROW]
        : [],
    )
    .reverse();
  await repeats.reduce(async (previous, row) => {
    await previous;
    await sheet.remove(row);
  }, Promise.resolve());
  const differs = (number: string) => {
    const report = readReport(reports[number]);
    const row = rows[numbers.indexOf(number)];
    if (report === null || row === undefined)
      return report !== null || row !== undefined;
    return !isSameRow(row, toCells(number, report, zone));
  };
  const toFix = [
    ...new Set([...Object.keys(reports), ...numbers].filter(isReportNumber)),
  ].filter(differs);
  await toFix.reduce(async (previous, number) => {
    await previous;
    await copyToSheet(store, sheet, number, zone);
  }, Promise.resolve());
  return { repeats: repeats.length, fixed: toFix.length };
}

/** The same words sent twice for one report are one answer, so a run that stopped before clearing them is safe. */
const answerKey = (number: string, words: string) =>
  `answer-${createHash('sha256').update(`${number}|${words}`).digest('hex').slice(0, 24)}`;

const isTicked = (value: unknown) =>
  value === true || text(value).toUpperCase() === 'TRUE';

/**
 * Sends every answer the owner ticked, then clears it. An answer that can't be sent keeps its words, loses its tick
 * and says why in the Then column.
 */
export async function sendAnswers(
  store: ReportStore,
  sheet: SheetPort,
  now: number,
): Promise<{ sent: number; heldBack: number }> {
  const ticked = (await sheet.rows()).filter((cells) =>
    isTicked(cells[ANSWER_COLUMN + 1]),
  );
  return ticked.reduce(
    async (previous, cells) => {
      const counts = await previous;
      const number = text(cells[0]);
      const words = text(cells[ANSWER_COLUMN - 1]);
      const becomes = AFTER_ANSWER.find(
        (status) => STATUS_WORDS[status] === text(cells[ANSWER_COLUMN]),
      );
      const problem = () => {
        if (words === '') return 'Write an answer first';
        if (words.length > MAX_WORDS) return 'Too long to send';
        if (!becomes)
          return `Pick: ${AFTER_ANSWER.map((s) => STATUS_WORDS[s]).join(', ')}`;
        return null;
      };
      const why = problem();
      const isSent =
        why === null &&
        becomes !== undefined &&
        isReportNumber(number) &&
        (await changeReport(
          store,
          number,
          {
            status: becomes,
            reply: { key: answerKey(number, words), text: words },
          },
          now,
        ));
      // Looked up again: rows can have moved while the answer was on its way.
      const row = rowOf(await sheet.rows(), number);
      if (row !== null)
        await sheet.write(
          row,
          ANSWER_COLUMN,
          isSent
            ? ['', '', false]
            : [words, why ?? 'This report is gone', false],
        );
      return isSent
        ? { ...counts, sent: counts.sent + 1 }
        : { ...counts, heldBack: counts.heldBack + 1 };
    },
    Promise.resolve({ sent: 0, heldBack: 0 }),
  );
}
