import { createHash } from 'node:crypto';

// A hand-kept twin of `scripts/ownerInbox/inbox.ts` (`toItemKey`, `isForOwner`) and `scripts/ownerInbox/ownerReview.ts`
// (`toAnswerId` and everything from `LIST_LEAD` to `scanOwnerText`); `check:owner-review` fails when they disagree.

/** An owner line's identity across rewrites: its words without the box, the tags or the owner's note, in lower case. */
export const toItemKey = (line: string) =>
  line
    .replace(/^\s*[-*]\s+(\[[ xX]\]\s+)?/, '')
    .replace(/\s*\(who:[^)]*\)/gi, '')
    .replace(/\s*\(pick any\)/i, '')
    .replace(/\s*\(to do\)/i, '')
    .replace(/\s*\(owner:[^)]*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!]+$/, '')
    .toLowerCase();

/** Any `(who: …)` tag on the line that names the owner, not only the first. */
export const isForOwner = (line: string) =>
  Array.from(line.matchAll(/\(who:([^)]*)\)/gi)).some((match) =>
    match[1].split(/[,/]/).some((who) => who.trim().toLowerCase() === 'owner'),
  );

/** An answer's id: a hash of the item's key, so what the public read returns carries no words. */
export const toAnswerId = (key: string) =>
  createHash('sha256').update(key).digest('hex').slice(0, 32);

// ---- The same reading as `scripts/ownerInbox/ownerReview.ts`, line for line, from here to `scanOwnerText`. ----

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

/** Every owner line of a status comment and PR body as they stand, by key, with what an answer to each is recorded under. */
export const listOwnerItems = (...texts: (string | null)[]) =>
  texts
    .flatMap((text) => scanOwnerText(text).lines)
    .reduce<Map<string, Set<string>>>(
      (acc, line) => new Map(acc).set(line.key, new Set([...(acc.get(line.key) ?? []), line.recordKey])),
      new Map(),
    );

// The dashboard shows an owner line's words made safe for markdown; this reads them back as GitHub holds them.
const fromPlain = (text: string) =>
  text.replace(/@\u200b/g, '@').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** The record keys of the owner lines in these texts that `shown` (the dashboard's words for a line) names; empty when none is there now. */
export const findRecordKeys = (shown: string, ...texts: (string | null)[]) => {
  const key = toItemKey(fromPlain(shown));
  return key === '' ? [] : Array.from(listOwnerItems(...texts).get(key) ?? []);
};

const CHAT_ANSWER = /^\s*answered in chat:/i;

// An option as the owner read it: links as their words, no "(Recommended)", in the item key's spelling.
const toOptionWords = (text: string) =>
  toItemKey(
    fromPlain(text)
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\s*\(recommended\)/gi, ''),
  );

/**
 * A chat answer the owner confirmed counts only for a line whose options still carry those exact words, so a session
 * can't change what it proposed after she read it: the record keys that hold her choice, or every key when she picked
 * no chat answer.
 */
export const keepChatChoice = (recordKeys: string[], choices: readonly string[]) => {
  const chat = choices.find((choice) => CHAT_ANSWER.test(choice));
  if (chat === undefined) return recordKeys;
  const words = toOptionWords(chat);
  return recordKeys.filter((recordKey) =>
    recordKey
      .split('\n')
      .slice(1)
      .some((option) => toOptionWords(option.replace(/^- /, '')) === words),
  );
};
