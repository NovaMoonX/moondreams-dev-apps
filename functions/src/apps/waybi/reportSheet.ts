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

// The owner's Google Sheet of problem reports, in two tabs. **Reports** is the server's: one row each, rewritten
// whenever a report changes. **Answers** is the owner's: which report, what to say, what the report becomes and a tick
// that sends it. Kept apart so a row that moves can never put someone's answer beside another person's report. Pure,
// with a sheet port, so scripts/checks/waybiReportSheet.ts runs it without Google.

export type SheetCell = string | boolean;
export type Tab = 'Reports' | 'Answers';

export type SheetPort = {
  /** Every row with its heading row first, as typed; empty cells at the end of a row are left off. */
  rows(tab: Tab): Promise<unknown[][]>;
  /** Writes cells as they are, never as a formula: a report's words can start with an equals sign. */
  write(
    tab: Tab,
    row: number,
    column: number,
    cells: SheetCell[],
  ): Promise<void>;
  append(cells: SheetCell[]): Promise<void>;
  /** Removes a row of Reports. */
  remove(row: number): Promise<void>;
  /** Waits between changes, since Google takes 60 a minute. */
  pause(): Promise<void>;
};

export const HEADINGS = {
  Reports: [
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
  ],
  Answers: ['Report', 'Your answer', 'Then', 'Send it', 'What happened'],
} as const satisfies Record<Tab, readonly string[]>;

/** The letter of a tab's last column. */
export const lastColumn = (tab: Tab) =>
  String.fromCharCode(64 + HEADINGS[tab].length);

/** The most a run sends or corrects; the rest wait for the next one. */
const MOST_AT_ONCE = 200;
/** Google refuses a cell past 50,000 characters. */
const MAX_CELL = 40_000;

export const STATUS_WORDS: Record<ReportStatus, string> = {
  new: 'New',
  fixing: 'Being fixed',
  question: 'A question for them',
  fixed: 'Fixed',
  same: 'Staying the same',
};

/** What an answer can turn a report into: the two states people are notified about that no release brings. */
const AFTER_ANSWER: ReportStatus[] = ['question', 'same'];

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

/** A report's row. */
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

/** The row a report is in, or null. Looked up each time, since rows move. Rows count from 1, with the headings. */
const rowOf = (rows: unknown[][], number: string) => {
  const index = rows.findIndex(([first]) => text(first) === number);
  return index === -1 ? null : index + 1;
};

const isSameRow = (row: unknown[], cells: string[]) =>
  cells.every((cell, index) => text(row[index]) === cell.trim());

/** Reads a tab, giving an empty one its headings; one whose first row holds anything else isn't written over. */
async function readTab(sheet: SheetPort, tab: Tab): Promise<unknown[][]> {
  const rows = await sheet.rows(tab);
  const headings = HEADINGS[tab];
  if (rows.length === 0) {
    await sheet.write(tab, 1, 1, [...headings]);
    return [[...headings]];
  }
  if (headings.some((heading, index) => text(rows[0][index]) !== heading))
    throw new Error(`The ${tab} tab's first row isn't its headings.`);
  return rows;
}

/**
 * Makes one row match its report: added, rewritten, or removed with the report. The function that calls it takes one
 * report at once; if two runs still each add a row, `matchSheet` drops one.
 */
export async function copyToSheet(
  store: ReportStore,
  sheet: SheetPort,
  number: string,
  zone: string,
): Promise<'added' | 'changed' | 'removed' | 'nothing'> {
  const [report, rows] = await Promise.all([
    store.read(`waybi/problemReports/${number}`).then(readReport),
    readTab(sheet, 'Reports'),
  ]);
  const row = rowOf(rows, number);
  if (report === null) {
    if (row === null) return 'nothing';
    await sheet.remove(row);
    return 'removed';
  }
  const cells = toCells(number, report, zone);
  if (row === null) {
    await sheet.append(cells);
    return 'added';
  }
  if (isSameRow(rows[row - 1], cells)) return 'nothing';
  await sheet.write('Reports', row, 1, cells);
  return 'changed';
}

/** One after another, each on its own: one that Google refuses is counted and doesn't hold up the rest. */
const inTurn = async <T>(
  sheet: SheetPort,
  items: T[],
  job: (item: T) => Promise<unknown>,
): Promise<number> =>
  items.slice(0, MOST_AT_ONCE).reduce(async (previous, item) => {
    const failed = await previous;
    await sheet.pause();
    return job(item).then(
      () => failed,
      () => failed + 1,
    );
  }, Promise.resolve(0));

/**
 * Once a day, in case Google didn't answer when something changed: every report has one row, and no row outlives its
 * report. Reads the sheet once when all is well.
 */
export async function matchSheet(
  store: ReportStore,
  sheet: SheetPort,
  reports: Record<string, unknown>,
  zone: string,
): Promise<{ repeats: number; fixed: number; failed: number }> {
  const rows = await readTab(sheet, 'Reports');
  const numbers = rows.map(([first]) => text(first));
  const repeats = numbers.filter(
    (number, index) =>
      isReportNumber(number) && numbers.indexOf(number) !== index,
  );
  const failedRepeats = await inTurn(sheet, repeats, async (number) => {
    const now = (await sheet.rows('Reports')).map(([first]) => text(first));
    const last = now.lastIndexOf(number);
    if (last !== now.indexOf(number)) await sheet.remove(last + 1);
  });
  const differs = (number: string) => {
    const report = readReport(reports[number]);
    const index = numbers.indexOf(number);
    if (report === null || index === -1) return report !== null || index !== -1;
    return !isSameRow(rows[index], toCells(number, report, zone));
  };
  const toFix = [
    ...new Set([...Object.keys(reports), ...numbers].filter(isReportNumber)),
  ].filter(differs);
  const failedFixes = await inTurn(sheet, toFix, (number) =>
    copyToSheet(store, sheet, number, zone),
  );
  return {
    repeats: repeats.length,
    fixed: toFix.length,
    failed: failedRepeats + failedFixes,
  };
}

type Answer = { number: string; words: unknown; then: string };

const isTicked = (value: unknown) =>
  value === true || text(value).toUpperCase() === 'TRUE';

const toAnswer = (cells: unknown[]): Answer => ({
  number: text(cells[0]),
  words: cells[1] ?? '',
  then: text(cells[2]),
});

const isSameAnswer = (a: Answer, b: Answer) =>
  a.number === b.number && a.words === b.words && a.then === b.then;

/**
 * One answer has one key, so a run that stopped before unticking it can't send it twice. What the person wrote last is
 * part of it, so the same words can be said again once they have written back.
 */
const answerKey = ({ number, then }: Answer, words: string, latest: string) =>
  `answer-${createHash('sha256').update([number, then, words, latest].join('|')).digest('hex').slice(0, 24)}`;

/** Sends one answer, or says in a few words why it can't go. */
async function sendAnswer(
  store: ReportStore,
  answer: Answer,
  now: number,
): Promise<string | null> {
  const status = AFTER_ANSWER.find((s) => STATUS_WORDS[s] === answer.then);
  if (typeof answer.words !== 'string')
    return 'Add a word: the sheet reads this as a number or a date';
  const words = answer.words.trim();
  if (words === '') return 'Write an answer first';
  if (words.length > MAX_WORDS) return 'Too long to send';
  if (!status)
    return `Then is one of: ${AFTER_ANSWER.map((s) => STATUS_WORDS[s]).join(', ')}`;
  if (!isReportNumber(answer.number)) return 'Which report? Like WB-12';
  const report = readReport(
    await store.read(`waybi/problemReports/${answer.number}`),
  );
  const latest = Object.entries(report?.messages ?? {})
    .filter(([, message]) => message.from === 'you')
    .reduce<[string, number]>(
      (last, [key, { at }]) => (at > last[1] ? [key, at] : last),
      ['', 0],
    )[0];
  const isSent = await changeReport(
    store,
    answer.number,
    { status, reply: { key: answerKey(answer, words, latest), text: words } },
    now,
  );
  return isSent ? null : 'That report is gone';
}

/**
 * Sends each answer the owner ticked, one at a time from a fresh read, so one she unticks or changes meanwhile is taken
 * as it stands. Its tick comes off and the last column says what happened; her words are never touched.
 */
export async function sendAnswers(
  store: ReportStore,
  sheet: SheetPort,
  now: number,
  zone: string,
  counts = { sent: 0, heldBack: 0 },
): Promise<{ sent: number; heldBack: number }> {
  if (counts.sent + counts.heldBack >= MOST_AT_ONCE) return counts;
  const [, ...rows] = await readTab(sheet, 'Answers');
  const cells = rows.find((row) => isTicked(row[3]));
  if (!cells) return counts;
  const answer = toAnswer(cells);
  const why = await sendAnswer(store, answer, now);
  const after = await sheet.rows('Answers');
  const index = after.findIndex(
    (row, at) =>
      at > 0 && isTicked(row[3]) && isSameAnswer(toAnswer(row), answer),
  );
  // Not there any more: she changed it while it went, and what she has now is read as a new answer.
  if (index !== -1)
    await sheet.write('Answers', index + 1, 4, [
      false,
      why ?? `Sent ${shownAt(now, zone)}`,
    ]);
  await sheet.pause();
  return sendAnswers(store, sheet, now, zone, {
    sent: counts.sent + (why === null ? 1 : 0),
    heldBack: counts.heldBack + (why === null ? 0 : 1),
  });
}
