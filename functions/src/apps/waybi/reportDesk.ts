import { createHash } from 'node:crypto';

import {
  changeReport,
  isProblemNumber,
  MAX_WORDS,
  picturePath,
  type ProblemReport,
  readReport,
  reportPath,
  type ReportStatus,
  type ReportStore,
} from './problemReports.js';
import { type HowTo, KEEP_IT_WORKING } from './reportSheet.js';

// Problem reports in the owner's Google Drive, in a folder only she opens. Each report is a file of its own, with its
// picture beside it, and is deleted for good on time. A Google Sheet lists them, and never holds what someone wrote or
// who they are: Google keeps a sheet's version history, so what was once in it can't be taken out. In the sheet,
// **Reports** is the server's, one row each, and **Answers** is the owner's: which report, what to say, what the report
// becomes and a tick that sends it. Two tabs, so a row that moves can never put an answer beside another person's
// report. Reports about a person go in a folder and a sheet of their own, worked by the same code with another `Book`
// (personDesk.ts). Pure, with ports, so scripts/checks/waybiReportDesk.ts runs it without Google.

export type SheetCell = string | boolean;
export type Tab = 'Reports' | 'Answers';

/** What one sheet is for: this file's own is the problems; the one about people is in personDesk.ts. */
export type Book = {
  /** The name of the folder and of the sheet in it. */
  title: string;
  headings: Record<Tab, readonly string[]>;
  /** Where the ids of its files are kept, and the answer on its way. */
  files: string;
  answer: string;
  isNumber(value: unknown): value is string;
  exampleNumber: string;
  /** Whether the owner's words leave the sheet once they are sent; they are in the report's own file from then on. */
  isAnswerCleared: boolean;
  /** What each choice in **Then** turns a report into. */
  answers: Record<string, ReportStatus>;
  toFileText(number: string, report: ProblemReport, zone: string): string;
  /** The columns between **Sent** and the two links. */
  toDetails(report: ProblemReport): string[];
  toStatus(report: Pick<ProblemReport, 'status' | 'fixedIn'>): string;
  /** The words of the sheet's **How to use** tab, written once when it is made. */
  howTo: HowTo;
};

export type SheetPort = {
  /** The problems when left out. */
  book?: Book;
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
export const lastColumn = (
  tab: Tab,
  headings: Book['headings'] = HEADINGS,
) => String.fromCharCode(64 + headings[tab].length);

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

export const shownAt = (at: number, zone: string) =>
  new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: zone,
  })
    .format(at)
    .replace(/\u202f/g, ' ');

const statusLine = ({
  status,
  fixedIn,
}: Pick<ProblemReport, 'status' | 'fixedIn'>) =>
  status === 'fixed' && fixedIn
    ? `${STATUS_WORDS.fixed} in ${fixedIn}`
    : STATUS_WORDS[status];

/** What was said since a report came in, or nothing. */
export const toConversation = (report: ProblemReport, zone: string) => {
  const messages = Object.values(report.messages)
    .sort((a, b) => a.at - b.at)
    .map(
      ({ from, at, text: words }) =>
        `${from === 'waybi' ? 'Waybi' : 'Them'}, ${shownAt(at, zone)}:\n${words}`,
    );
  return messages.length > 0 ? [`Since then:\n${messages.join('\n\n')}`] : [];
};

/** The report's own file: everything the server keeps about it, for the owner and the session that sorts reports. */
export function toFileText(
  number: string,
  report: ProblemReport,
  zone: string,
): string {
  const details = Object.entries(report.details)
    .filter(([, value]) => value !== null)
    .map(([name, value]) => `${name}: ${value}`);
  return [
    `${number}, ${statusLine(report)}`,
    `From ${report.name ?? 'someone with no name set'}, ${shownAt(report.sentAt, zone)}`,
    `What happened:\n${report.words}`,
    ...toConversation(report, zone),
    `Phone and app:\n${details.join('\n')}`,
    `Waybi's counts:\n${report.log}`,
  ].join('\n\n');
}

/** The problems with Waybi, in the sheet the session that sorts them reads. */
export const PROBLEMS: Book = {
  title: 'Waybi reports',
  headings: HEADINGS,
  files: 'waybi/meta/reportFiles',
  answer: 'waybi/meta/reportAnswer',
  isNumber: isProblemNumber,
  exampleNumber: 'WB-12',
  isAnswerCleared: false,
  answers: Object.fromEntries(
    AFTER_ANSWER.map((status) => [STATUS_WORDS[status], status]),
  ),
  toFileText,
  toDetails: ({ details }) => [details.screen, details.appVersion],
  toStatus: statusLine,
  howTo: {
    title: 'How this sheet works',
    intro: 'Waybi fills in Reports by itself. You only ever write in Answers.',
    sections: [
      {
        heading: 'Answer someone',
        rows: [
          ['1. Open Answers', 'Use the next empty row.'],
          ['2. Report', 'Pick the report’s number, like WB-12.'],
          [
            '3. Your answer',
            'Write what they’ll read. Leave out names and places, since Google keeps old versions of this sheet.',
          ],
          [
            '4. Then',
            'Pick what the report becomes: A question for them, or Staying the same.',
          ],
          [
            '5. Send it',
            'Tick the box. It goes out within about 10 minutes, and they’re notified.',
          ],
          [
            '6. What happened',
            'Shows Sent and the time, or what to fix. The box unticks itself. To try again, fix it and tick the box again.',
          ],
        ],
      },
      {
        heading: 'What each status means',
        rows: [
          [
            'New',
            'Nobody has picked it up yet. Claude sorts these each morning.',
          ],
          [
            'Being fixed',
            'A fix is on its way. Set on GitHub, by you or Claude.',
          ],
          [
            'A question for them',
            'You asked them something. What they write back is added to the report’s file. Set by your answer.',
          ],
          [
            'Staying the same',
            'You told them why it isn’t changing. Set by your answer.',
          ],
          [
            'Fixed in a version',
            'The fix is in a version they can install, and they’re notified. Set on GitHub, by you or Claude.',
          ],
        ],
      },
      {
        heading: 'Mark one Being fixed or Fixed yourself',
        rows: [
          [
            '1. Open the page',
            'https://github.com/NovaMoonX/moondreams-dev-apps/actions/workflows/waybi-report-status.yml',
          ],
          [
            '2. Press Run workflow',
            'Type the report’s number, and pick fixing or fixed. For several, put a space between the numbers.',
          ],
          [
            '3. For fixed',
            'Add the version people can install now, like 0.1.9. The status here changes by itself.',
          ],
        ],
      },
      KEEP_IT_WORKING,
      {
        heading: 'Good to know',
        rows: [
          [
            'Reports about a person',
            'These go to their own folder and sheet, Waybi reports about people. Only you read them. It appears with the first one.',
          ],
          [
            'What gets deleted',
            'Pictures after 30 days and the rest after a year, or sooner if the person deletes their account.',
          ],
          [
            'The report’s words',
            'They’re in the linked file, not here, so they can really be deleted.',
          ],
        ],
      },
    ],
  },
};

const bookOf = ({ book }: Pick<SheetPort, 'book'>): Book => book ?? PROBLEMS;

/** What the server has put in Drive for a report, at `waybi/meta/reportFiles/{number}` for a problem. */
type Kept = {
  words: string | null;
  picture: string | null;
  /** A mark of the text last saved, so an unchanged file isn't sent again. */
  savedText: string | null;
  isPictureSaved: boolean;
};

const keptPath = (desk: Desk, number: string) =>
  `${bookOf(desk).files}/${number}`;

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
  book: Book = PROBLEMS,
): string[] => [
  number,
  book.toStatus(report),
  shownAt(report.sentAt, zone),
  ...book.toDetails(report),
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
  const headings = bookOf(sheet).headings[tab];
  if (rows.length === 0) {
    await sheet.write(tab, 1, 1, [...headings]);
    return [[...headings]];
  }
  if (headings.some((heading, index) => text(rows[0][index]) !== heading))
    throw new Error(`The ${tab} tab's first row isn't its headings.`);
  return rows;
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
    store.read(keptPath(desk, number)).then(readKept),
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
  const path = keptPath(desk, number);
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
  const body = bookOf(desk).toFileText(number, report, zone);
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
  const rows = await readTab(desk, 'Reports');
  const row = rowOf(rows, number);
  const report = before === null ? null : await freshReport(store, number);
  if (report === null) {
    if (row === null) return 'nothing';
    await desk.removeRow(row);
    return 'removed';
  }
  const cells = toCells(number, report, kept, zone, bookOf(desk));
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
  const book = bookOf(desk);
  const areFilesRight = (number: string, value: unknown) => {
    const report = readReport(reports[number]);
    const kept = readKept(value);
    if (report === null) return value === undefined;
    return (
      kept.words !== null &&
      kept.savedText === markOf(book.toFileText(number, report, zone)) &&
      kept.isPictureSaved === report.hasPicture &&
      (kept.picture !== null) === report.hasPicture
    );
  };
  // Before the sheet is read, so a sheet that can't be read never keeps a file past its time.
  const keptBefore = fieldsOf(await store.read(book.files));
  const filesToFix = [
    ...new Set([...Object.keys(reports), ...Object.keys(keptBefore)]),
  ].filter(
    (number) =>
      book.isNumber(number) && !areFilesRight(number, keptBefore[number]),
  );
  const failedFiles = await inTurn(
    filesToFix,
    async () => {},
    async (number) =>
      keepFiles(store, desk, number, await freshReport(store, number), zone),
  );

  const [rows, allKept] = await Promise.all([
    readTab(desk, 'Reports'),
    store.read(book.files).then(fieldsOf),
  ]);
  const numbers = rows.map(([first]) => text(first));
  const repeats = numbers.filter(
    (number, index) =>
      book.isNumber(number) && numbers.indexOf(number) !== index,
  );
  const failedRepeats = await inTurn(repeats, desk.pause, async (number) => {
    const now = (await desk.rows('Reports')).map(([first]) => text(first));
    const last = now.lastIndexOf(number);
    if (last !== now.indexOf(number)) await desk.removeRow(last + 1);
  });
  const isRowRight = (number: string) => {
    const report = readReport(reports[number]);
    const row = rows[numbers.indexOf(number)];
    if (report === null || row === undefined)
      return report === null && row === undefined;
    const kept = readKept(allKept[number]);
    return isSameRow(row, toCells(number, report, kept, zone, book));
  };
  const rowsToFix = [...new Set([...Object.keys(reports), ...numbers])].filter(
    (number) => book.isNumber(number) && !isRowRight(number),
  );
  const failedRows = await inTurn(rowsToFix, desk.pause, (number) =>
    copyToDesk(store, desk, number, zone),
  );
  return {
    repeats: repeats.length,
    fixed: new Set([...filesToFix, ...rowsToFix]).size,
    failed: failedFiles + failedRepeats + failedRows,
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

const markOfAnswer = ({ number, then }: Answer, words: string) =>
  markOf([number, then, words].join('|'));

/** Sends one answer, or says in a few words why it can't go. */
async function sendAnswer(
  store: ReportStore,
  { answers, answer: onItsWayPath, isNumber, exampleNumber }: Book,
  answer: Answer,
  now: number,
): Promise<string | null> {
  const status = Object.hasOwn(answers, answer.then)
    ? answers[answer.then]
    : null;
  if (typeof answer.words !== 'string')
    return 'Add a word: the sheet reads this as a number or a date';
  const words = answer.words.trim();
  if (words === '') return 'Write an answer first';
  if (words.length > MAX_WORDS) return 'Too long to send';
  if (!status) return `Then is one of: ${Object.keys(answers).join(', ')}`;
  if (!isNumber(answer.number)) return `Which report? Like ${exampleNumber}`;
  const report = readReport(await store.read(reportPath(answer.number)));
  const latest = Object.entries(report?.messages ?? {})
    .filter(([, message]) => message.from === 'you')
    .reduce<[string, number]>(
      (last, [key, { at }]) => (at > last[1] ? [key, at] : last),
      ['', 0],
    )[0];
  const mark = markOfAnswer(answer, words);
  const onItsWay = fieldsOf(await store.read(onItsWayPath));
  const key =
    onItsWay.mark === mark && typeof onItsWay.key === 'string'
      ? onItsWay.key
      : answerKey(answer, words, latest);
  // Before it is sent: a run that stops before its tick comes off is followed by one that uses the same key.
  await store.update({ [onItsWayPath]: { mark, key } });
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
  const why = await sendAnswer(store, bookOf(sheet), answer, now);
  const after = await sheet.rows('Answers');
  const index = after.findIndex(
    (row, at) =>
      at > 0 && isTicked(row[3]) && isSameAnswer(toAnswer(row), answer),
  );
  // Not there any more: she changed it while it went, and what she has now is read as a new answer.
  if (index !== -1) {
    const outcome = [false, why ?? `Sent ${shownAt(now, zone)}`];
    if (why === null && bookOf(sheet).isAnswerCleared)
      await sheet.write('Answers', index + 1, 2, ['', answer.then, ...outcome]);
    else await sheet.write('Answers', index + 1, 4, outcome);
  }
  await store.update({ [bookOf(sheet).answer]: null });
  await sheet.pause();
  return sendAnswers(store, sheet, now, zone, {
    sent: counts.sent + (why === null ? 1 : 0),
    heldBack: counts.heldBack + (why === null ? 0 : 1),
  });
}
