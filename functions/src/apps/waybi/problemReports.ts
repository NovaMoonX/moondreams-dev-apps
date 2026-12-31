import {
  healthLog,
  reportDetails,
  type ReportDetails,
} from '../../vendor/reportDetails.js';
import {
  type AboutPerson,
  type PersonReason,
  readAbout,
  seenBy,
} from './personReports.js';

// A problem someone reports from Waybi: kept by the server at `waybi/problemReports/WB-12`, which no phone can read,
// with its picture in Storage where no rule opens it. The person's own list, `waybi/myReports/{uid}/{number}`, is a
// smaller copy made from it. A report about a person (personReports.ts) is kept the same way and apart from these, at
// `waybi/personReports/WP-3`, with who it is about and what is wrong in place of the phone's details. Pure, with a store, so scripts/checks/waybiReports.ts runs it without Firebase.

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
  /** Who it is about, for a report about a person; null for a problem with Waybi. */
  about: AboutPerson | null;
  /** Whether the owner was told about a report about a person. */
  isOwnerTold: boolean;
};

/** What the person's phone reads about their own report. */
export type MyReport = Pick<
  ProblemReport,
  'words' | 'sentAt' | 'status' | 'changedAt' | 'fixedIn' | 'messages'
> & {
  /** Set for a report about a person: what was wrong, and never who, in case someone else holds the phone. */
  reason: PersonReason | null;
};

export type ReportStore = {
  read(path: string): Promise<unknown>;
  /** Ends any transaction still running on the same path with an error, so what runs in one is changed only in one. */
  update(values: Record<string, unknown>): Promise<void>;
  /** `change` is first tried on a guess of null, so it only gives up (undefined) on a value that rules it out. */
  transaction(
    path: string,
    change: (current: unknown) => unknown,
  ): Promise<boolean>;
  savePicture(path: string, base64: string): Promise<void>;
  deletePicture(path: string): Promise<void>;
  /** The picture as base64, or null when it is gone. */
  readPicture(path: string): Promise<string | null>;
  /** Numbers of the reports whose `field` is at or before `upTo`, oldest first; it may leave some for the next call. */
  reportsWhere(
    field: 'pictureDueAt' | 'deleteAt',
    upTo: number,
  ): Promise<string[]>;
  reportsOf(uid: string): Promise<string[]>;
  /** Numbers of the reports about this person. */
  reportsAbout(uid: string): Promise<string[]>;
  /** Whether this person still has a sign-in: a finished deletion leaves no other mark. */
  hasSignIn(uid: string): Promise<boolean>;
};

export type ReportRefusalReason =
  | 'bad-report'
  | 'too-many'
  | 'still-sending'
  | 'deleting'
  | 'not-yours'
  | 'too-long'
  | 'person-gone';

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

const PROBLEM_NUMBER = /^WB-[1-9][0-9]{0,8}$/;
/** Its own letters, so a report about a person is never taken for a problem with Waybi. */
const PERSON_NUMBER = /^WP-[1-9][0-9]{0,8}$/;
const KEY = /^[A-Za-z0-9_-]{8,64}$/;

export const isProblemNumber = (value: unknown): value is string =>
  typeof value === 'string' && PROBLEM_NUMBER.test(value);
export const isPersonNumber = (value: unknown): value is string =>
  typeof value === 'string' && PERSON_NUMBER.test(value);
/** Either kind. */
export const isReportNumber = (value: unknown): value is string =>
  isProblemNumber(value) || isPersonNumber(value);

/** The two kinds are kept apart, so whatever reads the problems never meets a report about a person. */
export const REPORT_NODES = ['problemReports', 'personReports'] as const;
const nodeOf = (number: string): (typeof REPORT_NODES)[number] =>
  isPersonNumber(number) ? 'personReports' : 'problemReports';

export const picturePath = (number: string) =>
  `apps/waybi/${nodeOf(number)}/${number}.jpg`;
export const reportPath = (number: string) =>
  `waybi/${nodeOf(number)}/${number}`;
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
    about: readAbout(r.about),
    isOwnerTold: r.isOwnerTold === true,
  };
}

export const toMyReport = ({
  words,
  sentAt,
  status,
  changedAt,
  fixedIn,
  messages,
  about,
}: ProblemReport): MyReport => ({
  words,
  sentAt,
  status,
  changedAt,
  fixedIn,
  messages,
  reason: about?.reason ?? null,
});

const cleanWords = (value: unknown, canBeBlank = false): string => {
  const words = typeof value === 'string' ? value.trim() : '';
  if (words === '' && !canBeBlank)
    throw new ReportRefusal('bad-report', 'invalid-argument');
  if (words.length > MAX_WORDS)
    throw new ReportRefusal('too-long', 'invalid-argument');
  return words;
};

/** Who the report is about, or null for a problem with Waybi. Someone can't report themselves. */
const cleanAbout = (value: unknown, sender: string): AboutPerson | null => {
  if (value === null || value === undefined) return null;
  const about = readAbout(value);
  if (about === null || about.uid === sender)
    throw new ReportRefusal('bad-report', 'invalid-argument');
  return about;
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

/** Someone's stored picture, or null when it isn't one that can be kept: the report then goes without it. */
const usable = (jpeg: string | null): string | null => {
  try {
    return cleanPicture(jpeg);
  } catch {
    return null;
  }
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
  // A claim a moment in the future (two servers' clocks) is as live as any other.
  if (mine && now - mine.at < SEND_LEASE_MS) return { kind: 'busy' };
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

async function nextNumber(
  store: ReportStore,
  isAboutPerson: boolean,
): Promise<string> {
  const counts: number[] = [];
  const count = isAboutPerson ? 'personReportCount' : 'problemReportCount';
  await store.transaction(`waybi/meta/${count}`, (current) => {
    const next = numberOr(current, 0) + 1;
    counts.push(next);
    return next;
  });
  return `${isAboutPerson ? 'WP' : 'WB'}-${counts[counts.length - 1]}`;
}

const isBeingDeleted = async (store: ReportStore, uid: string) =>
  typeof fieldsOf(await store.read(`waybi/deletions/${uid}`)).startedAt ===
  'number';

/** Their account is being deleted or already is. In this order, since the deletion's own record goes last. */
const isGone = async (store: ReportStore, uid: string) =>
  (await isBeingDeleted(store, uid)) || !(await store.hasSignIn(uid));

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
  const asked = cleanAbout(sent.about, uid);
  const words = cleanWords(sent.words, asked !== null);
  const sentPicture = asked === null ? cleanPicture(sent.picture) : null;
  if (await isBeingDeleted(store, uid))
    throw new ReportRefusal('deleting', 'failed-precondition');
  if (asked !== null && (await isGone(store, asked.uid)))
    throw new ReportRefusal('person-gone', 'failed-precondition');

  const claim = await claimSend(store, uid, key, now);
  if (claim.kind === 'done') return { number: claim.number, isRepeat: true };
  if (claim.kind === 'busy')
    throw new ReportRefusal('still-sending', 'unavailable');
  if (claim.kind === 'full')
    throw new ReportRefusal('too-many', 'resource-exhausted');

  // The same key again is the same report: one that changed kind would be kept in the wrong place.
  if (
    claim.number !== null &&
    isPersonNumber(claim.number) !== (asked !== null)
  )
    throw new ReportRefusal('bad-report', 'invalid-argument');
  const seen = asked === null ? null : await seenBy(store, uid, asked);
  const about = asked && seen ? { ...asked, name: seen.name } : null;
  const picture = seen === null ? sentPicture : usable(seen.picture);
  const number = claim.number ?? (await nextNumber(store, about !== null));
  const dates = {
    pictureDueAt: picture === null ? null : now + PICTURE_KEPT_MS,
    deleteAt: now + WORDS_KEPT_MS,
  };
  // Whose it is, who it is about and when it goes come first, so a picture is never kept without a record that takes it
  // away again.
  await store.transaction(reportPath(number), (current) =>
    readReport(current) === null ? { uid, about, ...dates } : current,
  );
  // Then the account is checked again: a deletion that starts after this finds the record, and one that has finished
  // took the send with it.
  if (
    (await isBeingDeleted(store, uid)) ||
    !(await markSend(store, uid, key, { number }))
  )
    return refuseDeleted(store, number);
  if (about !== null && (await isGone(store, about.uid)))
    return refuseDeleted(store, number, 'person-gone');
  if (picture !== null) await store.savePicture(picturePath(number), picture);
  else if (claim.number !== null)
    await store.deletePicture(picturePath(number));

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
    about,
    isOwnerTold: false,
  };
  // A report about a person says nothing about the phone, whatever a changed app sends.
  const kept =
    about === null ? report : { ...report, details: null, log: null };
  await store.transaction(reportPath(number), (current) => {
    if (fieldsOf(current).uid !== uid) return null;
    return readReport(current) === null ? { ...kept, ...dates } : current;
  });
  if (readReport(await store.read(reportPath(number))) === null)
    return refuseDeleted(
      store,
      number,
      (await isBeingDeleted(store, uid)) || about === null
        ? 'deleting'
        : 'person-gone',
    );
  await copyToPerson(store, number, uid);
  await markSend(store, uid, key, { isDone: true });
  return { number, isRepeat: false };
}

/** Notes how far a send got, or answers false when the account's deletion has already taken it. */
async function markSend(
  store: ReportStore,
  uid: string,
  key: string,
  change: Partial<Send>,
): Promise<boolean> {
  const found: boolean[] = [];
  await store.transaction(sendsPath(uid), (current) => {
    const sends = readSends(current);
    const isThere = Object.hasOwn(sends.sent, key);
    found.push(isThere);
    return isThere
      ? {
          ...sends,
          sent: { ...sends.sent, [key]: { ...sends.sent[key], ...change } },
        }
      : current;
  });
  return found[found.length - 1];
}

async function refuseDeleted(
  store: ReportStore,
  number: string,
  reason: 'deleting' | 'person-gone' = 'deleting',
): Promise<never> {
  await removeReport(store, number);
  throw new ReportRefusal(reason, 'failed-precondition');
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

  const isFull: boolean[] = [];
  await store.transaction(reportPath(number), (current) => {
    const report = readReport(current);
    const isRepeat = report !== null && Object.hasOwn(report.messages, key);
    const isPastLimit =
      report !== null &&
      !isRepeat &&
      Object.keys(report.messages).length >= MAX_MESSAGES;
    isFull.push(isPastLimit);
    if (report === null || report.uid !== uid || isRepeat || isPastLimit)
      return current;
    const isFixing = report.status === 'fixing';
    return {
      ...fieldsOf(current),
      messages: {
        ...report.messages,
        [key]: { from: 'you', at: now, text: words },
      },
      status: isFixing ? 'fixing' : 'new',
      changedAt: now,
      // Looked at again, so the next fix or answer is news even when it reads like the last one.
      notifiedFor: isFixing ? report.notifiedFor : null,
    };
  });
  if (isFull[isFull.length - 1])
    throw new ReportRefusal('too-many', 'resource-exhausted');
  await copyToPerson(store, number, uid);
  const after = readReport(await store.read(reportPath(number)));
  if (after === null) throw new ReportRefusal('not-yours', 'not-found');
  return { status: after.status };
}

/**
 * Changes a report from Waybi's side: a new state, an answer the owner approved, or the version a fix is in. All in one
 * write, so the person is notified once, and only on a report that is still there. The same `key` adds its words once.
 * Answers false when the report is gone, and for a report about a person unless it is the owner's own answer: nobody is
 * told that a person was fixed.
 */
export async function changeReport(
  store: ReportStore,
  number: string,
  change: {
    status: ReportStatus;
    fixedIn?: string | null;
    reply?: { key: string; text: string } | null;
  },
  now: number,
): Promise<boolean> {
  const found: boolean[] = [];
  const reply = change.reply ?? null;
  await store.transaction(reportPath(number), (current) => {
    const report = readReport(current);
    const isTheirs =
      report !== null && (report.about === null || reply !== null);
    found.push(isTheirs);
    if (report === null || !isTheirs) return current;
    if (reply !== null && Object.hasOwn(report.messages, reply.key))
      return current;
    return {
      ...fieldsOf(current),
      status: change.status,
      changedAt: now,
      fixedIn: change.fixedIn ?? report.fixedIn,
      messages:
        reply === null
          ? report.messages
          : {
              ...report.messages,
              [reply.key]: { from: 'waybi', at: now, text: reply.text },
            },
    };
  });
  return found[found.length - 1];
}

/** Rewrites the person's copy from the report as it is now, or removes it with the report. */
export async function copyToPerson(
  store: ReportStore,
  number: string,
  uid: string,
  triesLeft = 3,
): Promise<void> {
  const report = readReport(await store.read(reportPath(number)));
  const mine =
    report === null || report.uid !== uid ? null : toMyReport(report);
  await store.update({ [minePath(uid, number)]: mine });
  // A slower run can write after a newer one, or after the report was removed: the last look decides.
  const now = readReport(await store.read(reportPath(number)));
  if (triesLeft > 0 && now?.changedAt !== report?.changedAt)
    await copyToPerson(store, number, uid, triesLeft - 1);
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
  if (before === null) return null;
  const mark = newsMark(before);
  if (mark === null || mark === before.notifiedFor) return null;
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

/** True once for each report about a person, so the owner is told when one comes in and never twice. */
export async function claimOwnerNews(
  store: ReportStore,
  number: string,
): Promise<boolean> {
  const isUntold = (value: unknown) => {
    const report = readReport(value);
    return report !== null && report.about !== null && !report.isOwnerTold;
  };
  if (!isUntold(await store.read(reportPath(number)))) return false;
  const claims: boolean[] = [];
  await store.transaction(reportPath(number), (current) => {
    const isNews = isUntold(current);
    claims.push(isNews);
    return isNews ? { ...fieldsOf(current), isOwnerTold: true } : current;
  });
  return claims[claims.length - 1];
}

const settled = async (jobs: Promise<unknown>[]) =>
  (await Promise.allSettled(jobs)).filter(({ status }) => status === 'rejected')
    .length;

async function removeReport(store: ReportStore, number: string) {
  const { uid } = fieldsOf(await store.read(reportPath(number)));
  // The picture first: a run that stops here still finds the report next time.
  await store.deletePicture(picturePath(number));
  await store.update({
    [reportPath(number)]: null,
    ...(typeof uid === 'string' ? { [minePath(uid, number)]: null } : {}),
  });
}

/**
 * Everything one person ever reported and every report about them, pictures included, when their account goes. Throws
 * so the sweep tries again.
 */
export async function deleteReportsOf(
  store: ReportStore,
  uid: string,
): Promise<number> {
  const numbers = [
    ...new Set([
      ...(await store.reportsOf(uid)),
      ...(await store.reportsAbout(uid)),
    ]),
  ];
  const failed = await settled(
    numbers.map((number) => removeReport(store, number)),
  );
  if (failed > 0) throw new Error(`${failed} reports could not be deleted`);
  return numbers.length;
}

/** The most rounds of a query one daily run makes, so it always ends. */
const MAX_ROUNDS = 50;

/** Runs `job` on every number `due` gives, round after round, until none are left or a round gets nowhere. */
async function clearAll(
  due: () => Promise<string[]>,
  job: (number: string) => Promise<unknown>,
  rounds = MAX_ROUNDS,
): Promise<{ cleared: number; failed: number }> {
  const numbers = await due();
  const failed = await settled(numbers.map(job));
  const cleared = numbers.length - failed;
  if (cleared === 0 || rounds <= 1) return { cleared, failed };
  const rest = await clearAll(due, job, rounds - 1);
  return { cleared: cleared + rest.cleared, failed: rest.failed };
}

/** Once a day: pictures 30 days old go, and reports a year old go whole. */
export async function clearOldReports(store: ReportStore, now: number) {
  const reports = await clearAll(
    () => store.reportsWhere('deleteAt', now),
    (number) => removeReport(store, number),
  );
  const pictures = await clearAll(
    () => store.reportsWhere('pictureDueAt', now),
    async (number) => {
      await store.deletePicture(picturePath(number));
      // Only while the record is still there: writing would bring back a stub of one deleted meanwhile.
      await store.transaction(reportPath(number), (current) =>
        current === null
          ? null
          : { ...fieldsOf(current), hasPicture: false, pictureDueAt: null },
      );
    },
  );
  return {
    reports: reports.cleared,
    pictures: pictures.cleared,
    failed: reports.failed + pictures.failed,
  };
}
