import { createHash } from 'node:crypto';

import { isForOwner, toItemKey } from './inbox.ts';

/** The required check's name: one check run on the pull request's head, written only by GitHub Actions. */
export const OWNER_REVIEW_NAME = 'Owner review';

const MAX_SHOWN = 200;

/** An answer's id: a hash of the item's key, never its words. The server's `toAnswerId` must give the same. */
export const toAnswerId = (key: string) =>
  createHash('sha256').update(key).digest('hex').slice(0, 32);

// ---- The same reading as `functions/src/pipeline/ownerItemKey.ts`, line for line, from here to `scanOwnerText`. ----

/** A list line as GitHub renders one: a bullet or a number, after any blockquote marks or HTML tags in front. */
const LIST_LEAD = /^\s*(?:<\/?[a-zA-Z][^>]*>\s*)*(?:>\s*)*(?:[-*+]|\d{1,9}[.)])\s+/;
const QUOTE_LEAD = /^(?:\s*>)+/;
const MARKS_LEAD = /^\s*(?:(?:[-*+]|\d{1,9}[.)])\s+)+/;
const DASHBOARD_BOX = /^\s*[-*]\s+\[[ xX]\]/;

export const isListLine = (line: string) => LIST_LEAD.test(line);

/** A line's key whatever its list mark: `+ [ ] x`, `1. [ ] x` and `> - [ ] x` are all the item `- [ ] x`. */
export const toLineKey = (line: string) => toItemKey(line.replace(LIST_LEAD, '- '));

/** What an answer is recorded under: the line's key and, for a question, its options, so changed options need a new answer. */
export const toRecordKey = (key: string, options: readonly string[]) =>
  options.length === 0 ? key : [key, ...options.map((option) => `- ${option}`)].join('\n');

export interface ScannedLine {
  /** The line as written, with any HTML comment marks taken out. */
  line: string;
  /** `toLineKey` of the line: one wording is one item, whatever its box, tags or list mark. */
  key: string;
  /** The keys of the list lines indented under it: a question's options. A `(to do)` step has none. */
  options: string[];
  recordKey: string;
  /** Inside an HTML comment, so GitHub doesn't show it. It still counts. */
  isHidden: boolean;
  /** A `- [ ]` or `* [ ]` line the dashboard reads; behind `>`, a `+`, a number or an HTML tag it can't show it. */
  isDashboardBox: boolean;
  isTicked: boolean;
}

export interface Scanned {
  lines: ScannedLine[];
  /** A code block that never closes, or whose lines leave its indent: it may hide lines GitHub shows, so it never passes. */
  hasUnclearFence: boolean;
}

interface Fence {
  mark: string;
  size: number;
  depth: number;
  indent: number;
}

interface Kept {
  /** The line without its comment marks. */
  text: string;
  /** Only what sits outside HTML comments, as GitHub shows it. */
  shown: string;
}

const quoteDepth = (line: string) => (line.match(QUOTE_LEAD)?.[0].match(/>/g) ?? []).length;
const afterQuote = (line: string) => line.replace(QUOTE_LEAD, '');
const isBlank = (line: string) => afterQuote(line).trim() === '';
const indentOf = (line: string) => Math.max(0, afterQuote(line).search(/\S/));

// A fence sits at most three spaces in, after any list marks (`- ```` opens one inside its item).
const toFence = (line: string): Fence | null => {
  const rest = afterQuote(line);
  const marks = rest.match(MARKS_LEAD)?.[0] ?? '';
  const match = /^( {0,3})(`{3,}|~{3,})(.*)$/.exec(rest.slice(marks.length));
  if (!match || (match[2][0] === '`' && match[3].includes('`'))) return null;
  return {
    mark: match[2][0],
    size: match[2].length,
    depth: quoteDepth(line),
    indent: marks.length + match[1].length,
  };
};

const isFenceEnd = (line: string, fence: Fence) => {
  const rest = afterQuote(line);
  const spaces = rest.search(/\S/);
  return (
    spaces >= 0 &&
    spaces <= fence.indent + 3 &&
    new RegExp(`^\\${fence.mark}{${String(fence.size)},}\\s*$`).test(rest.slice(spaces))
  );
};

// Whether a line ends inside an HTML comment, its words without the comment marks, and the part GitHub shows.
const readComment = (line: string, isOpen: boolean) =>
  line.split(/(<!--|-->)/).reduce(
    (acc, part) => {
      if (part === '<!--' && !acc.isOpen) return { ...acc, isOpen: true };
      if (part === '-->' && acc.isOpen) return { ...acc, isOpen: false };
      const words = part === '<!--' || part === '-->' ? '' : part;
      return { ...acc, text: acc.text + words, shown: acc.isOpen ? acc.shown : acc.shown + words };
    },
    { isOpen, text: '', shown: '' },
  );

const readKept = (all: string[]): { kept: (Kept | null)[]; hasUnclearFence: boolean } => {
  const kept: (Kept | null)[] = [];
  let fence: Fence | null = null;
  let openedAt = -1;
  let isInComment = false;
  let hasUnclearFence = false;
  for (const line of all) {
    if (fence !== null) {
      if (isFenceEnd(line, fence)) {
        fence = null;
        kept.push(null);
        continue;
      }
      // GitHub ends a fence with the list item or quote around it, so a line that leaves either is no longer code.
      const isLeaving = quoteDepth(line) < fence.depth || (!isBlank(line) && indentOf(line) < fence.indent);
      if (!isLeaving) {
        kept.push(null);
        continue;
      }
      fence = null;
      hasUnclearFence = true;
    }
    const opened = isInComment ? null : toFence(line);
    if (opened !== null) {
      fence = opened;
      openedAt = kept.length;
      kept.push(null);
      continue;
    }
    const comment = readComment(line, isInComment);
    isInComment = comment.isOpen;
    kept.push({ text: comment.text, shown: comment.shown });
  }
  if (fence === null) return { kept, hasUnclearFence };
  // GitHub shows the rest of a fence that never closes as code; read it as text instead, so nothing in it goes unseen.
  return { kept: [...kept.slice(0, openedAt + 1), ...readKept(all.slice(openedAt + 1)).kept], hasUnclearFence: true };
};

/**
 * The owner-tagged list lines of a status comment or PR body as GitHub shows them, and those inside HTML comments too.
 * Fenced code is left out, so a quoted template isn't an ask; a fence that may hide more than that is flagged.
 */
export const scanOwnerText = (text: string | null): Scanned => {
  const { kept, hasUnclearFence } = readKept((text ?? '').split(/\r?\n/));
  const isOwnerLine = (entry: Kept | null): entry is Kept =>
    entry !== null && isListLine(entry.text) && isForOwner(entry.text);
  const lines = kept.flatMap((entry, index): ScannedLine[] => {
    if (!isOwnerLine(entry)) return [];
    const key = toLineKey(entry.text);
    if (key === '') return [];
    const depth = indentOf(entry.text);
    const after = kept.slice(index + 1);
    const end = after.findIndex(
      (next) => next === null || isBlank(next.text) || indentOf(next.text) <= depth || isOwnerLine(next),
    );
    const nested = (end === -1 ? after : after.slice(0, end)).filter((next): next is Kept => next !== null);
    const options = /\(to do\)/i.test(entry.text)
      ? []
      : nested
          .filter((next) => isListLine(next.text))
          .map((next) => toLineKey(next.text))
          .filter((option) => option !== '');
    const isHidden = !(isListLine(entry.shown) && isForOwner(entry.shown));
    return [
      {
        line: entry.text,
        key,
        options,
        recordKey: toRecordKey(key, options),
        isHidden,
        isDashboardBox: !isHidden && DASHBOARD_BOX.test(entry.text),
        isTicked: /^\[[xX]\]/.test(entry.text.replace(LIST_LEAD, '')),
      },
    ];
  });
  return { lines, hasUnclearFence };
};

// ---- End of the shared reading. ----

export type Source = 'status' | 'body';

/** One version of a status comment or PR body: the one GitHub shows now, or one from its edit history. */
export interface Revision {
  text: string | null;
  source: Source;
  /** When this version was written; the current ones count as newest. */
  at: number;
  isCurrent: boolean;
}

export interface OwnerLine {
  /** The line's words as the owner reads them, without its box and tags. */
  text: string;
  /** Its options' words, for a question. */
  options: string[];
  /** `toLineKey` of the line: the same reading the inbox and the dashboard use, so one wording is one item. */
  key: string;
  /** The key and its options, which an answer is recorded under (`toRecordKey`). */
  recordKey: string;
  /** What the server stores an answer under and returns, so its list carries no words. */
  id: string;
  isTicked: boolean;
  /** A `- [ ]` line the dashboard can show and answer. */
  hasBox: boolean;
  /** Inside an HTML comment, so GitHub hides it. */
  isHidden: boolean;
  source: Source;
  /** Raised in an earlier version of the comment or body and reworded or removed since: it still needs an answer. */
  isEarlier: boolean;
}

export interface OwnerScan {
  lines: OwnerLine[];
  /** What keeps the check from reading the lines safely; any of these fails it. */
  problems: string[];
  /** What it couldn't read but doesn't fail on, said in its summary. */
  notes: string[];
}

const toShown = (line: string) =>
  line
    .replace(LIST_LEAD, '')
    .replace(/^\[[ xX]\]\s+/, '')
    .replace(/\s*\((who|owner):[^)]*\)/gi, '')
    .replace(/\s*\(pick any\)/i, '')
    .replace(/\s*\(to do\)/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_SHOWN);

const WHERE: Record<Source, string> = { status: 'status comment', body: 'PR body' };

/**
 * Every owner line ever raised on a pull request, once per item: the status comment's and PR body's lines as they are
 * now, then each line an earlier version had that's gone or reworded since, in its newest wording. An item's newest
 * version (its words and options) is the one that needs the answer, so changing a question's options asks again.
 */
export function collectOwnerReview(revisions: Revision[]): OwnerScan {
  const ordered = [
    ...revisions.filter((revision) => revision.isCurrent).sort((a, b) => (a.source === b.source ? 0 : a.source === 'status' ? -1 : 1)),
    ...revisions.filter((revision) => !revision.isCurrent).sort((a, b) => b.at - a.at),
  ];
  const scans = ordered.map((revision) => ({ revision, scan: scanOwnerText(revision.text) }));
  const lines = scans
    .flatMap(({ revision, scan }) =>
      scan.lines.map(
        (line): OwnerLine => ({
          text: toShown(line.line),
          options: line.options,
          key: line.key,
          recordKey: line.recordKey,
          id: toAnswerId(line.recordKey),
          isTicked: line.isTicked,
          hasBox: line.isDashboardBox,
          isHidden: line.isHidden,
          source: revision.source,
          isEarlier: !revision.isCurrent,
        }),
      ),
    )
    .filter((line, index, all) => all.findIndex((other) => other.key === line.key) === index);
  const problems = scans
    .filter(({ revision, scan }) => revision.isCurrent && scan.hasUnclearFence)
    .map(
      ({ revision }) =>
        `The ${WHERE[revision.source]} has a code block that never closes, or whose lines leave its indent, so it may hide lines GitHub shows. Close it with a line of the same backticks or tildes.`,
    );
  return { lines, problems, notes: [] };
}

/** The status comment's owner lines, then the PR body's that the comment doesn't already carry, once per item, as they are now. */
export function collectOwnerLines(statusBody: string | null, prBody: string | null): OwnerLine[] {
  return collectOwnerReview([
    { text: statusBody, source: 'status', at: Infinity, isCurrent: true },
    { text: prBody, source: 'body', at: Infinity, isCurrent: true },
  ]).lines;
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
  const options = line.options.length > 0 ? ` (options: ${line.options.join('; ')})` : '';
  if (line.isEarlier) {
    return `- ${line.text}${options} (was in the ${WHERE[line.source]}, reworded or removed since). It still needs Nova’s answer on this wording: put it back as written, for example under **Earlier wording** in the PR body, so she can answer it on the dashboard or mark it Not doing it.`;
  }
  const why = line.isHidden
    ? ' It’s inside an HTML comment, so GitHub and the dashboard don’t show it: take it out of the comment.'
    : !line.hasBox
      ? ' The dashboard can’t show it as written: write it as `- [ ] … (who: owner)`, with no `>`, `+`, number or HTML in front.'
      : line.isTicked
        ? ' It is ticked, but not from the dashboard: untick it so Nova can answer it there.'
        : '';
  return `- ${line.text}${options} (${WHERE[line.source]}).${why}`;
};

/**
 * The check's verdict: it passes only when every owner line ever raised has an answer the dashboard recorded for its
 * newest wording, nothing in the text may hide a line, and the answers could be read; it fails closed otherwise.
 */
export function reviewOwnerLines(
  scan: OwnerScan | OwnerLine[],
  answers: Answers | null,
): OwnerReview {
  const { lines, problems, notes } = Array.isArray(scan) ? { lines: scan, problems: [], notes: [] } : scan;
  const problemLines = problems.map((problem) => `- ${problem}`);
  if (lines.length === 0 && problems.length === 0) {
    return { isPassing: true, title: 'No items for Nova', lines: notes, waiting: [] };
  }
  if (lines.length > 0 && (answers === null || !answers.ok)) {
    return {
      isPassing: false,
      title: `Couldn’t read Nova’s answers, so ${plural(lines.length, 'item')} count as waiting`,
      lines: [
        `The dashboard’s answer service didn’t answer: ${answers?.ok === false ? answers.reason : 'it wasn’t asked'}.`,
        'This check never passes on answers it couldn’t read. Re-run it once the service is back.',
        ...problemLines,
        ...lines.map(toWaitingLine),
        ...notes,
      ],
      waiting: lines,
    };
  }
  const ids = answers?.ok ? answers.ids : new Set<string>();
  const waiting = lines.filter((line) => !ids.has(line.id));
  if (waiting.length === 0 && problems.length === 0) {
    return {
      isPassing: true,
      title: `Nova answered all ${plural(lines.length, 'item')}`,
      lines: [...lines.map((line) => `- ${line.text}`), ...notes],
      waiting: [],
    };
  }
  const title =
    waiting.length === 0
      ? `The text may hide items for Nova`
      : `${plural(waiting.length, 'item')} still ${waiting.length === 1 ? 'waits' : 'wait'} on Nova`;
  return {
    isPassing: false,
    title,
    lines: [
      'Only an answer Nova gives on the admin dashboard counts. A tick or a comment on GitHub doesn’t. A line once raised stays until she answers its newest wording, so a line whose words or options change, or that is removed, needs her answer again.',
      ...problemLines,
      ...waiting.map(toWaitingLine),
      ...notes,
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
