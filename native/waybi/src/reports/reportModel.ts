// What the app shows of the reports a person made: their own copy at `waybi/myReports/{uid}/{number}`, which the
// server writes (functions/src/apps/waybi/problemReports.ts). Pure: `npm run reports:check` runs it.

import { ABOUT_A_PERSON, isReason, type PersonReason, reasonLabel } from './personReport.ts';

export type ReportStatus = 'new' | 'fixing' | 'question' | 'fixed' | 'same';
export type ReportMessage = { from: 'you' | 'waybi'; atMs: number; text: string };
export type MyReport = {
  number: string;
  words: string;
  sentAtMs: number;
  status: ReportStatus;
  /** The version a fix is in, once people can install it. */
  fixedIn: string | null;
  messages: ReportMessage[];
  /** What was wrong, for a report about a person; null for a problem with Waybi. It never says who. */
  reason: PersonReason | null;
};

/** The server's own limit on a report's words and on an answer's. */
export const MAX_WORDS = 2000;

/** How each status reads and looks: `ask` waits on the person, `done` is good news. */
export const STATUS_LOOK: Record<ReportStatus, { label: string; tone: 'plain' | 'ask' | 'done' }> = {
  new: { label: 'New', tone: 'plain' },
  fixing: { label: 'Being fixed', tone: 'plain' },
  question: { label: 'A question for you', tone: 'ask' },
  fixed: { label: 'Fixed', tone: 'done' },
  same: { label: 'Staying the same', tone: 'plain' },
};

/** A report about a person is answered, never fixed or kept the same. */
export const statusLook = ({ status, reason }: Pick<MyReport, 'status' | 'reason'>) =>
  reason !== null && status === 'same' ? { ...STATUS_LOOK.same, label: 'Answered' } : STATUS_LOOK[status];

/** What a report is called in a list. */
export const reportLine = ({ words, reason }: { words: string; reason: PersonReason | null }) =>
  reason === null ? words : ABOUT_A_PERSON;

type Fields = Record<string, unknown>;
const fieldsOf = (value: unknown): Fields => (typeof value === 'object' && value !== null ? (value as Fields) : {});

/** `WB-` for a problem with Waybi, `WP-` for a report about a person, which the server keeps apart. */
const NUMBER = /^W[BP]-[1-9][0-9]{0,8}$/;
export const isReportNumber = (value: unknown): value is string => typeof value === 'string' && NUMBER.test(value);

function readMessages(value: unknown): ReportMessage[] {
  return Object.values(fieldsOf(value))
    .flatMap((entry) => {
      const { from, at, text } = fieldsOf(entry);
      return (from === 'you' || from === 'waybi') && typeof at === 'number' && typeof text === 'string'
        ? [{ from, atMs: at, text } satisfies ReportMessage]
        : [];
    })
    .sort((a, b) => a.atMs - b.atMs);
}

/** The person's reports, newest first. A status this version doesn't know reads as new, never as an error. */
export function readMyReports(value: unknown): MyReport[] {
  return Object.entries(fieldsOf(value))
    .flatMap(([number, entry]) => {
      const { words, sentAt, status, fixedIn, messages, reason } = fieldsOf(entry);
      if (!isReportNumber(number) || typeof words !== 'string' || typeof sentAt !== 'number') return [];
      return [
        {
          number,
          words,
          sentAtMs: sentAt,
          status: typeof status === 'string' && Object.hasOwn(STATUS_LOOK, status) ? (status as ReportStatus) : 'new',
          fixedIn: typeof fixedIn === 'string' ? fixedIn : null,
          messages: readMessages(messages),
          reason: isReason(reason) ? reason : null,
        },
      ];
    })
    .sort((a, b) => b.sentAtMs - a.sentAtMs);
}

export const questionsWaiting = (reports: readonly MyReport[]): number =>
  reports.filter(({ status }) => status === 'question').length;

/**
 * The line under **Your reports** on Your account: what waits on the person first, then what is being fixed, then what
 * is still on the phone. Null with nothing to tell: the row's name says what it is (owner, Dec 28).
 */
export function reportsLine(reports: readonly MyReport[], waitingToSend = 0): string | null {
  const questions = questionsWaiting(reports);
  if (questions > 0) return questions === 1 ? 'A question for you' : `${questions} questions for you`;
  const fixing = reports.filter(({ status }) => status === 'fixing').length;
  if (fixing > 0) return `${fixing} being fixed`;
  return waitingToSend > 0 ? `${waitingToSend} waiting to be sent` : null;
}

/** Waybi's words where a status came with none of its own. */
const SAID: Partial<Record<ReportStatus, string>> = {
  same: 'Thanks for telling us. We’re keeping this the way it is for now.',
};

/** The conversation, oldest first. `hasFix` is whether this phone's Waybi already has the fix. */
export function conversation(report: MyReport, hasFix: boolean): ReportMessage[] {
  const { words: typed, reason } = report;
  const text = reason === null ? typed : [reasonLabel(reason), typed].filter((part) => part !== '').join('\n\n');
  const said: ReportMessage[] = [{ from: 'you', atMs: report.sentAtMs, text }, ...report.messages];
  const last = said[said.length - 1];
  if (last.from === 'waybi') return said;
  const words =
    report.status === 'fixed'
      ? hasFix
        ? 'You have the fix.'
        : 'The fix is in the new Waybi.'
      : report.reason !== null && report.status === 'same'
        ? 'Thanks for telling us. We looked into it.'
        : SAID[report.status];
  return words === undefined ? said : [...said, { from: 'waybi', atMs: last.atMs, text: words }];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const JUST_NOW_MS = 2 * 60 * 1000;
const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);

/** When something was said: "Just now", "Today", "Yesterday", "Monday", "Dec 22", and the year once it's another. */
export function whenLine(atMs: number, nowMs: number): string {
  if (Math.abs(nowMs - atMs) < JUST_NOW_MS) return 'Just now';
  // Rounded, since a day the clocks change on isn't 24 hours long.
  const days = Math.round((midnight(nowMs) - midnight(atMs)) / DAY_MS);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const at = new Date(atMs);
  if (days < 7) return at.toLocaleDateString('en-US', { weekday: 'long' });
  const isThisYear = at.getFullYear() === new Date(nowMs).getFullYear();
  return at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(isThisYear ? {} : { year: 'numeric' }) });
}

/** "Thanks, Sam. We got it." */
export const thanksLine = (name: string | null | undefined): string => {
  const first = name?.trim().split(/\s+/)[0];
  return first ? `Thanks, ${first}. We got it.` : 'Thanks. We got it.';
};

/** The in-app path a report's notification opens, or null for anything else: a push only ever opens a known screen. */
export function reportPathOf(value: unknown): `/reports/${string}` | null {
  const number = typeof value === 'string' ? /^\/reports\/(.+)$/.exec(value)?.[1] : undefined;
  return isReportNumber(number) ? `/reports/${number}` : null;
}
