import { createHash } from 'node:crypto';

import { PERSON_REASONS } from './personReports.js';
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
// report. **People** is the server's too: reports about a person, which only the owner reads and acts on, so whoever
// sorts the problems in **Reports** never meets one. Pure, with ports, so scripts/checks/waybiReportDesk.ts runs it without Google.

export type SheetCell = string | boolean;
export type Tab = 'Reports' | 'People' | 'Answers';
/** The server's own tabs, one row a report. */
export type ReportTab = Exclude<Tab, 'Answers'>;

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
  append(tab: ReportTab, cells: SheetCell[]): Promise<void>;
  removeRow(tab: ReportTab, row: number): Promise<void>;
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
  People: [
    'Number',
    'Status',
    'Sent',
    'What’s wrong',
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

/** How a report about a person reads once it is answered: "Staying the same" would be the wrong thing to say. */
const ANSWERED = 'Answered';

/** What an answer can turn a report into: the two states people are notified about that no release brings. */
const AFTER_ANSWER: Record<string, ReportStatus> = {
  [STATUS_WORDS.question]: 'question',
  [STATUS_WORDS.same]: 'same',
  [ANSWERED]: 'same',
};
export const ANSWER_WORDS = Object.keys(AFTER_ANSWER);

const shownAt = (at: number, zone: string) =>
  new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: zone,
  })
    .format(at)
    .replace(/\u202f/g, ' ');

const statusLine = ({ status, fixedIn, about }: ProblemReport) => {
  if (about !== null && status === 'same') return ANSWERED;
  return status === 'fixed' && fixedIn
    ? `${STATUS_WORDS.fixed} in ${fixedIn}`
    : STATUS_WORDS[status];
};

export const tabOf = ({ about }: Pick<ProblemReport, 'about'>): ReportTab =>
  about === null ? 'Reports' : 'People';

const NO_NAME = 'someone with no name set';
const ONLY_THE_OWNER =
  'This is about a person. Only the owner reads it and decides what to do: nobody else acts on it, sums it up or copies any of it elsewhere.';

/** The report's own file: everything the server keeps about it, for the owner and the session that sorts reports. */
export function toFileText(
  number: string,
  report: ProblemReport,
  zone: string,
): string {
  const { about } = report;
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
    `${number}, ${statusLine(report)}`,
    ...(about === null ? [] : [ONLY_THE_OWNER]),
    `From ${report.name ?? NO_NAME}, ${shownAt(report.sentAt, zone)}`,
    ...(about === null
      ? [`What happened:\n${report.words}`]
      : [
          `About ${about.name ?? NO_NAME}`,
          `What's wrong:\n${PERSON_REASONS[about.reason]}`,
          `Their words:\n${report.words || 'None'}`,
        ]),
    ...(messages.length > 0 ? [`Since then:\n${messages.join('\n\n')}`] : []),
    ...(about === null
      ? [
          `Phone and app:\n${details.join('\n')}`,
          `Waybi's counts:\n${report.log}`,
        ]
      : []),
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

const KEPT_FILES = 'waybi/meta/reportFiles';
const keptPath = (number: string) => `${KEPT_FILES}/${number}`;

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
  statusLine(report),
  shownAt(report.sentAt, zone),
  ...(report.about === null
    ? [report.details.screen, report.details.appVersion]
    : [PERSON_REASONS[report.about.reason]]),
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

const REPORT_TABS: ReportTab[] = ['Reports', 'People'];

/** The first of these tabs that has a row for the report, or the last one looked at. */
async function findRow(
  desk: Desk,
  [tab, ...others]: ReportTab[],
  number: string,
): Promise<{ tab: ReportTab; rows: unknown[][]; row: number | null }> {
  const rows = await readTab(desk, tab);
  const row = rowOf(rows, number);
  return row === null && others.length > 0
    ? findRow(desk, others, number)
    : { tab, rows, row };
}

const freshReport = async (store: ReportStore, number: string) =>
  readReport(await store.read(reportPath(number)));

/** The id a file of this report goes by. Settled in one transaction, so two runs at once never make a file each. */
async function claimId(
  store: ReportStore,
  desk: Desk,
  path: string,
): Promise<string | null> {
  const id = await desk.newId();
  await store.transaction(path, (current) =>
    typeof current === 'string' ? undefined : id,
  );
  const settled = await store.read(path);
  return typeof settled === 'string' ? settled : null;
}

/** Saves a file, then looks again: one whose report or picture went meanwhile goes too. Answers whether it stays. */
async function saveFile(
  store: ReportStore,
  desk: Desk,
  number: string,
  part: 'words' | 'picture',
  id: string,
  file: Parameters<FilePort['save']>[1],
): Promise<boolean> {
  await desk.save(id, file);
  const [report, kept] = await Promise.all([
    freshReport(store, number),
    store.read(keptPath(number)).then(readKept),
  ]);
  if (
    report !== null &&
    kept[part] === id &&
    (part === 'words' || report.hasPicture)
  )
    return true;
  await desk.remove(id);
  return false;
}

/** Puts a report's words and picture in Drive, or takes them out. Ids are kept before files are made. */
async function keepFiles(
  store: ReportStore,
  desk: Desk,
  number: string,
  report: ProblemReport | null,
  zone: string,
): Promise<Kept> {
  const path = keptPath(number);
  const before = readKept(await store.read(path));
  const forget = async (ids: (string | null)[]) => {
    await Promise.all(
      ids.filter((id) => id !== null).map((id) => desk.remove(id)),
    );
    await store.update({ [path]: null });
    return readKept(null);
  };
  if (report === null) return forget([before.words, before.picture]);

  const words = before.words ?? (await claimId(store, desk, `${path}/words`));
  const body = toFileText(number, report, zone);
  if (words !== null && markOf(body) !== before.savedText) {
    const isKept = await saveFile(store, desk, number, 'words', words, {
      name: `${number}.txt`,
      type: 'text/plain',
      base64: Buffer.from(body, 'utf8').toString('base64'),
    });
    if (!isKept) return forget([before.picture]);
    await store.update({ [`${path}/savedText`]: markOf(body) });
  }
  if (!report.hasPicture) {
    if (before.picture !== null) await desk.remove(before.picture);
    if (before.picture !== null || before.isPictureSaved)
      await store.update({
        [`${path}/picture`]: null,
        [`${path}/isPictureSaved`]: null,
      });
    return { ...before, words, picture: null, isPictureSaved: false };
  }
  const picture =
    before.picture ?? (await claimId(store, desk, `${path}/picture`));
  if (picture !== null && !before.isPictureSaved) {
    const base64 = await store.readPicture(picturePath(number));
    const isKept =
      base64 !== null &&
      (await saveFile(store, desk, number, 'picture', picture, {
        name: `${number}.jpg`,
        type: 'image/jpeg',
        base64,
      }));
    if (isKept) await store.update({ [`${path}/isPictureSaved`]: true });
  }
  return { ...before, words, picture };
}

/**
 * Makes Drive match one report: its files and its row, added, rewritten, or removed with the report. The function that
 * calls it takes one report at once. If the daily match runs beside it a row can be doubled or land in another's place;
 * no words are in one, and the next match puts it right.
 */
export async function copyToDesk(
  store: ReportStore,
  desk: Desk,
  number: string,
  zone: string,
): Promise<'added' | 'changed' | 'removed' | 'nothing'> {
  const before = await freshReport(store, number);
  // The files first: whatever happens to the sheet, what someone wrote goes when its report does.
  const kept = await keepFiles(store, desk, number, before, zone);
  // A report that is gone doesn't say which tab it was in, so both are looked at.
  const tabs = before === null ? REPORT_TABS : [tabOf(before)];
  const { tab, rows, row } = await findRow(desk, tabs, number);
  const report = before === null ? null : await freshReport(store, number);
  if (report === null) {
    if (row === null) return 'nothing';
    await desk.removeRow(tab, row);
    return 'removed';
  }
  const cells = toCells(number, report, kept, zone);
  if (row === null) {
    await desk.append(tab, cells);
    return 'added';
  }
  if (isSameRow(rows[row - 1], cells)) return 'nothing';
  await desk.write(tab, row, 1, cells);
  return 'changed';
}

/** One after another, each on its own: one that Google refuses is counted and doesn't hold up the rest. */
const inTurn = async <T>(
  items: T[],
  pause: () => Promise<void>,
  job: (item: T) => Promise<unknown>,
): Promise<number> =>
  items.slice(0, MOST_AT_ONCE).reduce(async (previous, item) => {
    const failed = await previous;
    await pause();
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
  const areFilesRight = (number: string, value: unknown) => {
    const report = readReport(reports[number]);
    const kept = readKept(value);
    if (report === null) return value === undefined;
    return (
      kept.words !== null &&
      kept.savedText === markOf(toFileText(number, report, zone)) &&
      kept.isPictureSaved === report.hasPicture &&
      (kept.picture !== null) === report.hasPicture
    );
  };
  // Before the sheet is read, so a sheet that can't be read never keeps a file past its time.
  const keptBefore = fieldsOf(await store.read(KEPT_FILES));
  const filesToFix = [
    ...new Set([...Object.keys(reports), ...Object.keys(keptBefore)]),
  ].filter(
    (number) =>
      isReportNumber(number) && !areFilesRight(number, keptBefore[number]),
  );
  const failedFiles = await inTurn(
    filesToFix,
    async () => {},
    async (number) =>
      keepFiles(store, desk, number, await freshReport(store, number), zone),
  );

  const allKept = await store.read(KEPT_FILES).then(fieldsOf);
  const match = async (tab: ReportTab) => {
    const rows = await readTab(desk, tab);
    const numbers = rows.map(([first]) => text(first));
    const repeats = numbers.filter(
      (number, index) =>
        isReportNumber(number) && numbers.indexOf(number) !== index,
    );
    const failedRepeats = await inTurn(repeats, desk.pause, async (number) => {
      const now = (await desk.rows(tab)).map(([first]) => text(first));
      const last = now.lastIndexOf(number);
      if (last !== now.indexOf(number)) await desk.removeRow(tab, last + 1);
    });
    const isRowRight = (number: string) => {
      const report = readReport(reports[number]);
      const row = rows[numbers.indexOf(number)];
      if (report === null || row === undefined)
        return report === null && row === undefined;
      const kept = readKept(allKept[number]);
      return isSameRow(row, toCells(number, report, kept, zone));
    };
    const belongs = (number: string) => {
      const report = readReport(reports[number]);
      return report !== null && tabOf(report) === tab;
    };
    const rowsToFix = [
      ...new Set([...Object.keys(reports).filter(belongs), ...numbers]),
    ].filter((number) => isReportNumber(number) && !isRowRight(number));
    const failedRows = await inTurn(rowsToFix, desk.pause, (number) =>
      copyToDesk(store, desk, number, zone),
    );
    return { repeats, rowsToFix, failed: failedRepeats + failedRows };
  };
  // One tab after the other, so Google's limit on calls a minute holds.
  const problems = await match('Reports');
  const people = await match('People');
  const both = [problems, people];
  return {
    repeats: both.flatMap(({ repeats }) => repeats).length,
    fixed: new Set([
      ...filesToFix,
      ...both.flatMap(({ rowsToFix }) => rowsToFix),
    ]).size,
    failed: both.reduce((sum, { failed }) => sum + failed, failedFiles),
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

/** The answer on its way: a run that stops before its tick comes off is followed by one that uses the same key. */
const ON_ITS_WAY = 'waybi/meta/reportAnswer';

const markOfAnswer = ({ number, then }: Answer, words: string) =>
  markOf([number, then, words].join('|'));

/** Sends one answer, or says in a few words why it can't go. */
async function sendAnswer(
  store: ReportStore,
  answer: Answer,
  now: number,
): Promise<string | null> {
  const status = Object.hasOwn(AFTER_ANSWER, answer.then)
    ? AFTER_ANSWER[answer.then]
    : null;
  if (typeof answer.words !== 'string')
    return 'Add a word: the sheet reads this as a number or a date';
  const words = answer.words.trim();
  if (words === '') return 'Write an answer first';
  if (words.length > MAX_WORDS) return 'Too long to send';
  if (!status) return `Then is one of: ${ANSWER_WORDS.join(', ')}`;
  if (!isReportNumber(answer.number)) return 'Which report? Like WB-12';
  const report = readReport(await store.read(reportPath(answer.number)));
  const latest = Object.entries(report?.messages ?? {})
    .filter(([, message]) => message.from === 'you')
    .reduce<[string, number]>(
      (last, [key, { at }]) => (at > last[1] ? [key, at] : last),
      ['', 0],
    )[0];
  const mark = markOfAnswer(answer, words);
  const onItsWay = fieldsOf(await store.read(ON_ITS_WAY));
  const key =
    onItsWay.mark === mark && typeof onItsWay.key === 'string'
      ? onItsWay.key
      : answerKey(answer, words, latest);
  await store.update({ [ON_ITS_WAY]: { mark, key } });
  const isSent = await changeReport(
    store,
    answer.number,
    { status, reply: { key, text: words } },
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
  await store.update({ [ON_ITS_WAY]: null });
  await sheet.pause();
  return sendAnswers(store, sheet, now, zone, {
    sent: counts.sent + (why === null ? 1 : 0),
    heldBack: counts.heldBack + (why === null ? 0 : 1),
  });
}
