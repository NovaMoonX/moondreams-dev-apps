import { createHash } from 'node:crypto';

import { isForOwner, toItemKey, withoutQuoted } from './inbox.ts';

/** The required check's name: one check run on the pull request's head, written only by GitHub Actions. */
export const OWNER_REVIEW_NAME = 'Owner review';

const MAX_SHOWN = 200;

export interface OwnerLine {
  /** The line's words as the owner reads them, without its box and tags. */
  text: string;
  /** `toItemKey` of the line: the same reading the inbox and the dashboard use, so one wording is one key. */
  key: string;
  /** What the server stores an answer under and returns, so its list carries no words. */
  id: string;
  isTicked: boolean;
  hasBox: boolean;
  source: 'status' | 'body';
}

/** An answer's id: a hash of the item's key, never its words. The server's `toAnswerId` must give the same. */
export const toAnswerId = (key: string) =>
  createHash('sha256').update(key).digest('hex').slice(0, 32);

const toShown = (line: string) =>
  line
    .replace(/^\s*[-*]\s+(\[[ xX]\]\s+)?/, '')
    .replace(/\s*\((who|owner):[^)]*\)/gi, '')
    .replace(/\s*\(pick any\)/i, '')
    .replace(/\s*\(to do\)/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_SHOWN);

/** Every list line tagged `(who: owner)`, ticked or not, boxed or not: a tick or a missing box never hides an ask from the check. */
export function listOwnerLines(
  text: string | null,
  source: OwnerLine['source'],
): OwnerLine[] {
  return withoutQuoted(text ?? '')
    .split(/\r?\n/)
    .filter((line) => /^\s*[-*]\s+/.test(line) && isForOwner(line))
    .flatMap((line): OwnerLine[] => {
      const key = toItemKey(line);
      if (key === '') return [];
      return [
        {
          text: toShown(line),
          key,
          id: toAnswerId(key),
          isTicked: /^\s*[-*]\s+\[[xX]\]/.test(line),
          hasBox: /^\s*[-*]\s+\[[ xX]\]/.test(line),
          source,
        },
      ];
    });
}

/** The status comment's owner lines, then the PR body's that the comment doesn't already carry, once per key. */
export function collectOwnerLines(
  statusBody: string | null,
  prBody: string | null,
): OwnerLine[] {
  const all = [
    ...listOwnerLines(statusBody, 'status'),
    ...listOwnerLines(prBody, 'body'),
  ];
  return all.filter(
    (line, index) => all.findIndex((other) => other.key === line.key) === index,
  );
}

export type Answers =
  | { ok: true; ids: ReadonlySet<string> }
  | { ok: false; reason: string };

export interface OwnerReview {
  isPassing: boolean;
  title: string;
  lines: string[];
  waiting: OwnerLine[];
}

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

const toWaitingLine = (line: OwnerLine) => {
  const where = line.source === 'status' ? 'status comment' : 'PR body';
  const why = !line.hasBox
    ? ' It has no box, so the dashboard can’t show it: write it as `- [ ] … (who: owner)`.'
    : line.isTicked
      ? ' It is ticked, but not from the dashboard: untick it so Nova can answer it there.'
      : '';
  return `- ${line.text} (${where}).${why}`;
};

/** The check's verdict: it passes only when every owner line has an answer the dashboard recorded, and fails closed when the answers can't be read. */
export function reviewOwnerLines(
  lines: OwnerLine[],
  answers: Answers | null,
): OwnerReview {
  if (lines.length === 0) {
    return { isPassing: true, title: 'No items for Nova', lines: [], waiting: [] };
  }
  if (answers === null || !answers.ok) {
    return {
      isPassing: false,
      title: `Couldn’t read Nova’s answers, so ${plural(lines.length, 'item')} count as waiting`,
      lines: [
        `The dashboard’s answer service didn’t answer: ${answers?.ok === false ? answers.reason : 'it wasn’t asked'}.`,
        'This check never passes on answers it couldn’t read. Re-run it once the service is back.',
        ...lines.map(toWaitingLine),
      ],
      waiting: lines,
    };
  }
  const waiting = lines.filter((line) => !answers.ids.has(line.id));
  if (waiting.length === 0) {
    return {
      isPassing: true,
      title: `Nova answered all ${plural(lines.length, 'item')}`,
      lines: lines.map((line) => `- ${line.text}`),
      waiting: [],
    };
  }
  return {
    isPassing: false,
    title: `${plural(waiting.length, 'item')} still ${waiting.length === 1 ? 'waits' : 'wait'} on Nova`,
    lines: [
      'Only an answer Nova gives on the admin dashboard counts. A tick or a comment on GitHub doesn’t, and a line whose words change needs a new answer.',
      ...waiting.map(toWaitingLine),
    ],
    waiting,
  };
}

/** What the answer service returned, read strictly: anything but a list of ids for this pull request is no answer. */
export function readAnswersResponse(
  prNumber: number,
  status: number,
  body: unknown,
): Answers {
  if (status !== 200) return { ok: false, reason: `it answered ${status}` };
  const result =
    typeof body === 'object' && body !== null && 'result' in body
      ? (body as { result: unknown }).result
      : null;
  if (typeof result !== 'object' || result === null) {
    return { ok: false, reason: 'its answer had no result' };
  }
  const { prNumber: number, answered } = result as {
    prNumber?: unknown;
    answered?: unknown;
  };
  if (
    number !== prNumber ||
    !Array.isArray(answered) ||
    answered.some((id) => typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id))
  ) {
    return { ok: false, reason: 'its answer was the wrong shape' };
  }
  return { ok: true, ids: new Set(answered as string[]) };
}

/** Asks the dashboard's server which owner lines of a pull request Nova answered; any failure is no answer, never an empty list. */
export async function fetchAnswers(
  url: string,
  prNumber: number,
  timeoutMs = 20_000,
): Promise<Answers> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { prNumber } }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body: unknown = await response.json().catch(() => null);
    return readAnswersResponse(prNumber, response.status, body);
  } catch (error) {
    return {
      ok: false,
      reason: `it couldn’t be reached (${error instanceof Error ? error.name : 'unknown error'})`,
    };
  }
}
