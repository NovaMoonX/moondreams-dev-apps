import { createHash } from 'node:crypto';

import {
  changeReport,
  isReportNumber,
  MAX_WORDS,
  picturePath,
  type ProblemReport,
  readReport,
  reportPath,
  type ReportStatus,
  type ReportStore,
} from './problemReports.js';

// Problem reports in the owner's Google Drive, in a folder only she opens. Each report is a file of its own, with its
// picture beside it, and is deleted for good on time. A Google Sheet lists them, and never holds what someone wrote or
// who they are: Google keeps a sheet's version history, so what was once in it can't be taken out. In the sheet,
// **Reports** is the server's, one row each, and **Answers** is the owner's: which report, what to say, what the report
// becomes and a tick that sends it. Two tabs, so a row that moves can never put an answer beside another person's
// report. Pure, with ports, so scripts/checks/waybiReportDesk.ts runs it without Google.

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
  removeRow(row: number): Promise<void>;
  /** Waits between changes, since Google takes 60 a minute. */
  pause(): Promise<void>;
};

export type FilePort = {
  /** An id for a file that doesn't exist yet, so it is written down before the file is made and none is ever lost. */
  newId(): Promise<string>;
  /** Makes the file with this id in the reports folder, or replaces what is in it. */
  save(
    id: string,
    file: { name: string; type: 'text/plain' | 'image/jpeg'; base64: string },
  ): Promise<void>;
  /** Deletes a file for good, past the trash; one already gone counts as deleted. */
  remove(id: string): Promise<void>;
};

export type Desk = SheetPort & FilePort;

export const HEADINGS = {
  Reports: [
    'Number',
    'Status',
    'Sent',
    'Screen',
    'Waybi',
    'What they wrote',
    'Picture',
  ],
  Answers: ['Report', 'Your answer', 'Then', 'Send it', 'What happened'],
} as const satisfies Record<Tab, readonly string[]>;

/** The letter of a tab's last column. */
export const lastColumn = (tab: Tab) =>
  String.fromCharCode(64 + HEADINGS[tab].length);

/** The most a run sends or corrects; the rest wait for the next one. */
const MOST_AT_ONCE = 200;

export const STATUS_WORDS: Record<ReportStatus, string> = {
  new: 'New',
  fixing: 'Being fixed',
  question: 'A question for them',
  fixed: 'Fixed',
  same: 'Staying the same',
};

/** What an answer can turn a report into: the two states people are notified about that no release brings. */
const AFTER_ANSWER: ReportStatus[] = ['question', 'same'];
export const ANSWER_WORDS = AFTER_ANSWER.map((status) => STATUS_WORDS[status]);

const shownAt = (at: number, zone: string) =>
  new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: zone,
  })
    .format(at)
    .replace(/\u202f/g, ' ');

const statusLine = (status: ReportStatus, fixedIn: string | null) =>
  status === 'fixed' && fixedIn
    ? `${STATUS_WORDS.fixed} in ${fixedIn}`
    : STATUS_WORDS[status];

/** The report's own file: everything the server keeps about it, for the owner and the session that sorts reports. */
export function toFileText(
  number: string,
  report: ProblemReport,
  zone: string,
): string {
  const details = Object.entries(report.details)
    .filter(([, value]) => value !== null)
    .map(([name, value]) => `${name}: ${value}`);
  const messages = Object.values(report.messages)
    .sort((a, b) => a.at - b.at)
    .map(
      ({ from, at, text: words }) =>
        `${from === 'waybi' ? 'Waybi' : 'Them'}, ${shownAt(at, zone)}:\n${words}`,
    );
  return [
    `${number}, ${statusLine(report.status, report.fixedIn)}`,
    `From ${report.name ?? 'someone with no name set'}, ${shownAt(report.sentAt, zone)}`,
    `What happened:\n${report.words}`,
    ...(messages.length > 0 ? [`Since then:\n${messages.join('\n\n')}`] : []),
    `Phone and app:\n${details.join('\n')}`,
    `Waybi's counts:\n${report.log}`,
  ].join('\n\n');
}

/** What the server has put in Drive for a report, at `waybi/meta/reportFiles/{number}`. */
type Kept = {
  words: string | null;
  picture: string | null;
  /** A mark of the text last saved, so an unchanged file isn't sent again. */
  savedText: string | null;
  isPictureSaved: boolean;
};

const keptPath = (number: string) => `waybi/meta/reportFiles/${number}`;

const fieldsOf = (value: unknown) =>
  (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;

function readKept(value: unknown): Kept {
  const { words, picture, savedText, isPictureSaved } = fieldsOf(value);
  const id = (field: unknown) => (typeof field === 'string' ? field : null);
  return {
    words: id(words),
    picture: id(picture),
    savedText: id(savedText),
    isPictureSaved: isPictureSaved === true,
  };
}

const markOf = (words: string) =>
  createHash('sha256').update(words).digest('hex').slice(0, 24);

const linkTo = (id: string | null) =>
  id === null ? '' : `https://drive.google.com/file/d/${id}/view`;

/** A report's row: nothing in it says who sent the report or what they wrote. */
export const toCells = (
  number: string,
  report: ProblemReport,
  kept: Pick<Kept, 'words' | 'picture'>,
  zone: string,
): string[] => [
  number,
  statusLine(report.status, report.fixedIn),
  shownAt(report.sentAt, zone),
  report.details.screen,
  report.details.appVersion,
  linkTo(kept.words),
  report.hasPicture ? linkTo(kept.picture) : 'None',
];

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

/** Puts a report's words and picture in Drive, or takes them out. Ids are kept before files are made. */
async function keepFiles(
  store: ReportStore,
  desk: Desk,
  number: string,
  report: ProblemReport | null,
  zone: string,
): Promise<Kept> {
  const before = readKept(await store.read(keptPath(number)));
  if (report === null) {
    await Promise.all(
      [before.words, before.picture]
        .filter((id) => id !== null)
        .map((id) => desk.remove(id)),
    );
    await store.update({ [keptPath(number)]: null });
    return readKept(null);
  }
  const kept: Kept = {
    ...before,
    words: before.words ?? (await desk.newId()),
    picture: before.picture ?? (report.hasPicture ? await desk.newId() : null),
  };
  if (kept.words !== before.words || kept.picture !== before.picture)
    await store.update({ [keptPath(number)]: kept });

  const words = toFileText(number, report, zone);
  if (kept.words !== null && markOf(words) !== kept.savedText) {
    await desk.save(kept.words, {
      name: `${number}.txt`,
      type: 'text/plain',
      base64: Buffer.from(words, 'utf8').toString('base64'),
    });
    await store.update({ [`${keptPath(number)}/savedText`]: markOf(words) });
  }
  if (kept.picture !== null && !report.hasPicture) {
    await desk.remove(kept.picture);
    await store.update({
      [`${keptPath(number)}/picture`]: null,
      [`${keptPath(number)}/isPictureSaved`]: null,
    });
    return { ...kept, picture: null };
  }
  if (kept.picture !== null && !kept.isPictureSaved) {
    const base64 = await store.readPicture(picturePath(number));
    if (base64 !== null) {
      await desk.save(kept.picture, {
        name: `${number}.jpg`,
        type: 'image/jpeg',
        base64,
      });
      await store.update({ [`${keptPath(number)}/isPictureSaved`]: true });
    }
  }
  return kept;
}

/**
 * Makes Drive match one report: its files and its row, added, rewritten, or removed with the report. The function that
 * calls it takes one report at once; if two runs still each add a row, `matchDesk` drops one.
 */
export async function copyToDesk(
  store: ReportStore,
  desk: Desk,
  number: string,
  zone: string,
): Promise<'added' | 'changed' | 'removed' | 'nothing'> {
  const report = readReport(await store.read(reportPath(number)));
  // The files first: whatever happens to the sheet, what someone wrote goes when its report does.
  const kept = await keepFiles(store, desk, number, report, zone);
  const rows = await readTab(desk, 'Reports');
  const row = rowOf(rows, number);
  if (report === null) {
    if (row === null) return 'nothing';
    await desk.removeRow(row);
    return 'removed';
  }
  const cells = toCells(number, report, kept, zone);
  if (row === null) {
    await desk.append(cells);
    return 'added';
  }
  if (isSameRow(rows[row - 1], cells)) return 'nothing';
  await desk.write('Reports', row, 1, cells);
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
 * Once a day, in case Google didn't answer when something changed: every report has its files and one row, and no file
 * or row outlives its report. Reads the sheet once when all is well.
 */
export async function matchDesk(
  store: ReportStore,
  desk: Desk,
  reports: Record<string, unknown>,
  zone: string,
): Promise<{ repeats: number; fixed: number; failed: number }> {
  const [rows, allKept] = await Promise.all([
    readTab(desk, 'Reports'),
    store.read('waybi/meta/reportFiles').then(fieldsOf),
  ]);
  const numbers = rows.map(([first]) => text(first));
  const repeats = numbers.filter(
    (number, index) =>
      isReportNumber(number) && numbers.indexOf(number) !== index,
  );
  const failedRepeats = await inTurn(desk, repeats, async (number) => {
    const now = (await desk.rows('Reports')).map(([first]) => text(first));
    const last = now.lastIndexOf(number);
    if (last !== now.indexOf(number)) await desk.removeRow(last + 1);
  });
  const isSettled = (number: string) => {
    const report = readReport(reports[number]);
    const kept = readKept(allKept[number]);
    const row = rows[numbers.indexOf(number)];
    if (report === null)
      return row === undefined && kept.words === null && kept.picture === null;
    return (
      row !== undefined &&
      isSameRow(row, toCells(number, report, kept, zone)) &&
      kept.savedText === markOf(toFileText(number, report, zone)) &&
      kept.isPictureSaved === report.hasPicture
    );
  };
  const toFix = [
    ...new Set([...Object.keys(reports), ...Object.keys(allKept), ...numbers]),
  ].filter((number) => isReportNumber(number) && !isSettled(number));
  const failedFixes = await inTurn(desk, toFix, (number) =>
    copyToDesk(store, desk, number, zone),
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
  const report = readReport(await store.read(reportPath(answer.number)));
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
