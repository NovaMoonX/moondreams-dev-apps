import {
  healthLog,
  reportDetails,
  type ReportDetails,
} from '../../vendor/reportDetails.js';

// A problem someone reports from Waybi: kept by the server at `waybi/problemReports/{number}`, which no phone can read,
// with its picture in Storage where no rule opens it. The person's own list, `waybi/myReports/{uid}/{number}`, is a
// smaller copy made from it. Pure, with a store, so scripts/checks/waybiReports.ts runs it without Firebase.

export const PICTURE_KEPT_MS = 30 * 24 * 60 * 60 * 1000;
export const WORDS_KEPT_MS = 365 * 24 * 60 * 60 * 1000;
export const MAX_REPORTS_A_DAY = 20;
export const MAX_WORDS = 2000;
export const MAX_MESSAGES = 40;
/** Base64 characters: about 1.5 MB of picture. */
export const MAX_PICTURE_LENGTH = 2_000_000;
/** A send that never finished is taken over after this long; longer than the callable can run. */
export const SEND_LEASE_MS = 90_000;
/** How long a sent report's key is remembered, so a phone that never heard the answer can't send it twice. */
const KEY_KEPT_MS = 30 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const REPORT_STATUSES = [
  'new',
  'fixing',
  'question',
  'fixed',
  'same',
] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export type ReportMessage = { from: 'you' | 'waybi'; at: number; text: string };

export type ProblemReport = {
  uid: string;
  name: string | null;
  words: string;
  sentAt: number;
  status: ReportStatus;
  changedAt: number;
  /** The version a fix is in, once people can install it. */
  fixedIn: string | null;
  details: ReportDetails;
  /** The app's own counts as JSON: their names hold dots, which a database key can't. */
  log: string;
  hasPicture: boolean;
  messages: Record<string, ReportMessage>;
  /** What the person was last notified about, so the same news never goes twice. */
  notifiedFor: string | null;
};

/** What the person's phone reads about their own report. */
export type MyReport = Pick<
  ProblemReport,
  'words' | 'sentAt' | 'status' | 'changedAt' | 'fixedIn' | 'messages'
>;

export type ReportStore = {
  read(path: string): Promise<unknown>;
  update(values: Record<string, unknown>): Promise<void>;
  /** `change` is first tried on a guess of null, so it only gives up (undefined) on a value that rules it out. */
  transaction(
    path: string,
    change: (current: unknown) => unknown,
  ): Promise<boolean>;
  savePicture(path: string, base64: string): Promise<void>;
  deletePicture(path: string): Promise<void>;
  /** Keys of `waybi/problemReports` whose `field` is a number at or before `limit`, or equals a text. */
  reportsWhere(
    field: 'pictureDueAt' | 'deleteAt',
    upTo: number,
  ): Promise<string[]>;
  reportsOf(uid: string): Promise<string[]>;
};

export type ReportRefusalReason =
  | 'bad-report'
  | 'too-many'
  | 'still-sending'
  | 'deleting'
  | 'not-yours'
  | 'too-long';

export class ReportRefusal extends Error {
  constructor(
    readonly reason: ReportRefusalReason,
    readonly code:
      | 'invalid-argument'
      | 'resource-exhausted'
      | 'unavailable'
      | 'failed-precondition'
      | 'not-found',
  ) {
    super('That report could not be taken.');
    this.name = 'ReportRefusal';
  }
}

const NUMBER = /^WB-[1-9][0-9]{0,8}$/;
const KEY = /^[A-Za-z0-9_-]{8,64}$/;

export const isReportNumber = (value: unknown): value is string =>
  typeof value === 'string' && NUMBER.test(value);

export const picturePath = (number: string) =>
  `apps/waybi/problemReports/${number}.jpg`;
const reportPath = (number: string) => `waybi/problemReports/${number}`;
const minePath = (uid: string, number: string) =>
  `waybi/myReports/${uid}/${number}`;
const sendsPath = (uid: string) => `waybi/reportSends/${uid}`;

type Fields = Record<string, unknown>;
const fieldsOf = (value: unknown): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : {};
const numberOr = (value: unknown, other: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : other;

function readMessages(value: unknown): Record<string, ReportMessage> {
  return Object.fromEntries(
    Object.entries(fieldsOf(value)).flatMap(([key, entry]) => {
      const { from, at, text } = fieldsOf(entry);
      return (from === 'you' || from === 'waybi') &&
        typeof at === 'number' &&
        typeof text === 'string'
        ? [[key, { from, at, text }]]
        : [];
    }),
  );
}

/** A stored report, or null when there is none. The database keeps no nulls and no empty lists, so both come back. */
export function readReport(value: unknown): ProblemReport | null {
  const r = fieldsOf(value);
  if (typeof r.uid !== 'string' || typeof r.words !== 'string') return null;
  const status = REPORT_STATUSES.find((known) => known === r.status) ?? 'new';
  const sentAt = numberOr(r.sentAt, 0);
  return {
    uid: r.uid,
    name: typeof r.name === 'string' ? r.name : null,
    words: r.words,
    sentAt,
    status,
    changedAt: numberOr(r.changedAt, sentAt),
    fixedIn: typeof r.fixedIn === 'string' ? r.fixedIn : null,
    details: reportDetails(
      fieldsOf(r.details) as Parameters<typeof reportDetails>[0],
    ),
    log: typeof r.log === 'string' ? r.log : '{}',
    hasPicture: r.hasPicture === true,
    messages: readMessages(r.messages),
    notifiedFor: typeof r.notifiedFor === 'string' ? r.notifiedFor : null,
  };
}

export const toMyReport = ({
  words,
  sentAt,
  status,
  changedAt,
  fixedIn,
  messages,
}: ProblemReport): MyReport => ({
  words,
  sentAt,
  status,
  changedAt,
  fixedIn,
  messages,
});

const cleanWords = (value: unknown): string => {
  const words = typeof value === 'string' ? value.trim() : '';
  if (words === '') throw new ReportRefusal('bad-report', 'invalid-argument');
  if (words.length > MAX_WORDS)
    throw new ReportRefusal('too-long', 'invalid-argument');
  return words;
};

const cleanKey = (value: unknown): string => {
  if (typeof value !== 'string' || !KEY.test(value))
    throw new ReportRefusal('bad-report', 'invalid-argument');
  return value;
};

/** The picture as sent, null when the person left it out. A JPEG's base64 always starts the same way. */
const cleanPicture = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  if (
    typeof value !== 'string' ||
    value.length > MAX_PICTURE_LENGTH ||
    !value.startsWith('/9j/') ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    throw new ReportRefusal('bad-report', 'invalid-argument');
  return value;
};

function cleanLog(value: unknown): string {
  const { counters, countersSinceMs, battery } = fieldsOf(value);
  return JSON.stringify(
    healthLog({
      counters: fieldsOf(counters),
      countersSinceMs,
      battery: (Array.isArray(battery) ? battery : []).map((reading) => {
        const { atMs, levelPct, charging, isCharging } = fieldsOf(reading);
        return { atMs, levelPct, charging: charging ?? isCharging };
      }),
    }),
  );
}

type Send = { at: number; number: string | null; isDone: boolean };
type Sends = { day: number; count: number; sent: Record<string, Send> };

function readSends(value: unknown): Sends {
  const { day, count, sent } = fieldsOf(value);
  return {
    day: numberOr(day, 0),
    count: numberOr(count, 0),
    sent: Object.fromEntries(
      Object.entries(fieldsOf(sent)).map(([key, entry]) => {
        const send = fieldsOf(entry);
        return [
          key,
          {
            at: numberOr(send.at, 0),
            number: isReportNumber(send.number) ? send.number : null,
            isDone: send.isDone === true,
          },
        ];
      }),
    ),
  };
}

type Claim =
  | { kind: 'claimed'; number: string | null; next: Sends }
  | { kind: 'done'; number: string }
  | { kind: 'busy' }
  | { kind: 'full' };

/** What to do with a send: take it, answer with the number it already has, or hold it back. */
function decideClaim(current: unknown, key: string, now: number): Claim {
  const sends = readSends(current);
  const mine = Object.hasOwn(sends.sent, key) ? sends.sent[key] : null;
  if (mine?.isDone && mine.number !== null)
    return { kind: 'done', number: mine.number };
  if (mine && now - mine.at >= 0 && now - mine.at < SEND_LEASE_MS)
    return { kind: 'busy' };
  const today = Math.floor(now / DAY_MS);
  const count = sends.day === today ? sends.count : 0;
  if (!mine && count >= MAX_REPORTS_A_DAY) return { kind: 'full' };
  const number = mine?.number ?? null;
  const kept = Object.entries(sends.sent).filter(
    ([, send]) => now - send.at < KEY_KEPT_MS,
  );
  return {
    kind: 'claimed',
    number,
    next: {
      day: today,
      count: mine ? count : count + 1,
      sent: {
        ...Object.fromEntries(kept),
        [key]: { at: now, number, isDone: false },
      },
    },
  };
}

async function claimSend(
  store: ReportStore,
  uid: string,
  key: string,
  now: number,
): Promise<Claim> {
  // The last call the transaction makes is the one it settles on, so the last decision is the answer.
  const decisions: Claim[] = [];
  await store.transaction(sendsPath(uid), (current) => {
    const decision = decideClaim(current, key, now);
    decisions.push(decision);
    return decision.kind === 'claimed' ? decision.next : undefined;
  });
  return decisions[decisions.length - 1];
}

async function nextNumber(store: ReportStore): Promise<string> {
  const counts: number[] = [];
  await store.transaction('waybi/meta/problemReportCount', (current) => {
    const next = numberOr(current, 0) + 1;
    counts.push(next);
    return next;
  });
  return `WB-${counts[counts.length - 1]}`;
}

const isBeingDeleted = async (store: ReportStore, uid: string) =>
  typeof fieldsOf(await store.read(`waybi/deletions/${uid}`)).startedAt ===
  'number';

/**
 * Keeps one report. Sending the same `key` again answers with the number it already has, so a phone that never heard
 * the answer can't make two; a send that stopped part way is finished under the number it was given.
 */
export async function sendReport(
  { store, uid, name, now }: ReportContext,
  data: unknown,
): Promise<{ number: string; isRepeat: boolean }> {
  const sent = fieldsOf(data);
  const key = cleanKey(sent.key);
  const words = cleanWords(sent.words);
  const picture = cleanPicture(sent.picture);
  if (await isBeingDeleted(store, uid))
    throw new ReportRefusal('deleting', 'failed-precondition');

  const claim = await claimSend(store, uid, key, now);
  if (claim.kind === 'done') return { number: claim.number, isRepeat: true };
  if (claim.kind === 'busy')
    throw new ReportRefusal('still-sending', 'unavailable');
  if (claim.kind === 'full')
    throw new ReportRefusal('too-many', 'resource-exhausted');

  const number = claim.number ?? (await nextNumber(store));
  if (claim.number === null)
    await store.update({ [`${sendsPath(uid)}/sent/${key}/number`]: number });
  if (picture !== null) await store.savePicture(picturePath(number), picture);

  const report: ProblemReport = {
    uid,
    name,
    words,
    sentAt: now,
    status: 'new',
    changedAt: now,
    fixedIn: null,
    details: reportDetails(
      fieldsOf(sent.details) as Parameters<typeof reportDetails>[0],
    ),
    log: cleanLog(sent.log),
    hasPicture: picture !== null,
    messages: {},
    notifiedFor: null,
  };
  await store.update({
    [reportPath(number)]: {
      ...report,
      pictureDueAt: picture === null ? null : now + PICTURE_KEPT_MS,
      deleteAt: now + WORDS_KEPT_MS,
    },
    [minePath(uid, number)]: toMyReport(report),
    [`${sendsPath(uid)}/sent/${key}/isDone`]: true,
  });
  return { number, isRepeat: false };
}

export type ReportContext = {
  store: ReportStore;
  uid: string;
  name: string | null;
  now: number;
};

/** The person writes back under their own report. It joins the next morning's reports, unless it is being fixed. */
export async function answerReport(
  { store, uid, now }: Omit<ReportContext, 'name'>,
  data: unknown,
): Promise<{ status: ReportStatus }> {
  const { number, key: sentKey, words: sentWords } = fieldsOf(data);
  const key = cleanKey(sentKey);
  const words = cleanWords(sentWords);
  if (!isReportNumber(number))
    throw new ReportRefusal('not-yours', 'not-found');
  const before = readReport(await store.read(reportPath(number)));
  // The same answer for a report that isn't there and one that is someone else's.
  if (before === null || before.uid !== uid)
    throw new ReportRefusal('not-yours', 'not-found');
  if (
    !Object.hasOwn(before.messages, key) &&
    Object.keys(before.messages).length >= MAX_MESSAGES
  )
    throw new ReportRefusal('too-many', 'resource-exhausted');

  await store.transaction(reportPath(number), (current) => {
    const report = readReport(current);
    if (report === null) return null;
    if (report.uid !== uid || Object.hasOwn(report.messages, key))
      return current;
    return {
      ...fieldsOf(current),
      messages: {
        ...report.messages,
        [key]: { from: 'you', at: now, text: words },
      },
      status: report.status === 'fixing' ? 'fixing' : 'new',
      changedAt: now,
    };
  });
  await copyToPerson(store, number, uid);
  const after = readReport(await store.read(reportPath(number)));
  if (after === null) throw new ReportRefusal('not-yours', 'not-found');
  return { status: after.status };
}

/** Rewrites the person's copy from the report as it is now, or removes it with the report. */
export async function copyToPerson(
  store: ReportStore,
  number: string,
  uid: string,
): Promise<void> {
  const report = readReport(await store.read(reportPath(number)));
  await store.update({
    [minePath(uid, number)]:
      report === null || report.uid !== uid ? null : toMyReport(report),
  });
}

export type ReportNews = {
  uid: string;
  title: string;
  body: string;
  path: string;
  collapseKey: string;
};

const NEWS_WORDS: Partial<
  Record<ReportStatus, { title: string; body: string }>
> = {
  question: {
    title: 'A question about your report',
    body: 'Tap to see it and answer.',
  },
  fixed: {
    title: 'A problem you reported is fixed',
    body: 'Get the update to see it.',
  },
  same: { title: 'An answer to your report', body: 'Tap to read it.' },
};

/** What the news is about: its state and the last thing Waybi said. Null when there is nothing to notify for. */
function newsMark(report: ProblemReport): string | null {
  if (!Object.hasOwn(NEWS_WORDS, report.status)) return null;
  const last = Object.values(report.messages)
    .filter((message) => message.from === 'waybi')
    .reduce((latest, message) => Math.max(latest, message.at), 0);
  return `${report.status}:${last}:${report.fixedIn ?? ''}`;
}

/**
 * Claims the news in a report, once: the words never quote the report or the answer, since a notification can show on
 * a locked phone. Null when there is none, or it went already.
 */
export async function claimNews(
  store: ReportStore,
  number: string,
): Promise<ReportNews | null> {
  const before = readReport(await store.read(reportPath(number)));
  if (before === null || newsMark(before) === before.notifiedFor) return null;
  const claims: (ProblemReport | null)[] = [];
  await store.transaction(reportPath(number), (current) => {
    const report = readReport(current);
    if (report === null) {
      claims.push(null);
      return null;
    }
    const mark = newsMark(report);
    const isNews = mark !== null && mark !== report.notifiedFor;
    claims.push(isNews ? report : null);
    return isNews ? { ...fieldsOf(current), notifiedFor: mark } : current;
  });
  const report = claims[claims.length - 1];
  const words = report ? NEWS_WORDS[report.status] : undefined;
  if (!report || !words) return null;
  return {
    uid: report.uid,
    ...words,
    path: `/reports/${number}`,
    collapseKey: `report.${number}`,
  };
}

const settled = async (jobs: Promise<unknown>[]) =>
  (await Promise.allSettled(jobs)).filter(({ status }) => status === 'rejected')
    .length;

async function removeReport(store: ReportStore, number: string) {
  const report = readReport(await store.read(reportPath(number)));
  // The picture first: a run that stops here still finds the report next time.
  await store.deletePicture(picturePath(number));
  await store.update({
    [reportPath(number)]: null,
    ...(report ? { [minePath(report.uid, number)]: null } : {}),
  });
}

/** Everything one person ever reported, pictures included, when their account goes. Throws so the sweep tries again. */
export async function deleteReportsOf(
  store: ReportStore,
  uid: string,
): Promise<number> {
  const numbers = await store.reportsOf(uid);
  const failed = await settled(
    numbers.map((number) => removeReport(store, number)),
  );
  if (failed > 0) throw new Error(`${failed} reports could not be deleted`);
  return numbers.length;
}

/** Once a day: pictures 30 days old go, and reports a year old go whole. */
export async function clearOldReports(store: ReportStore, now: number) {
  const old = await store.reportsWhere('deleteAt', now);
  const failedReports = await settled(
    old.map((number) => removeReport(store, number)),
  );
  const pictures = (await store.reportsWhere('pictureDueAt', now)).filter(
    (number) => !old.includes(number),
  );
  const failedPictures = await settled(
    pictures.map(async (number) => {
      await store.deletePicture(picturePath(number));
      // Only while the report is still there: an update would bring back a stub of one deleted meanwhile.
      await store.transaction(reportPath(number), (current) =>
        readReport(current) === null
          ? null
          : { ...fieldsOf(current), hasPicture: false, pictureDueAt: null },
      );
    }),
  );
  return {
    reports: old.length - failedReports,
    pictures: pictures.length - failedPictures,
    failed: failedReports + failedPictures,
  };
}
