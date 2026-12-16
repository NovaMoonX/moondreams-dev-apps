import { createHash, timingSafeEqual } from 'node:crypto';

import { Timestamp, type Firestore } from 'firebase-admin/firestore';

export const EMAIL_DOMAIN = 'moondreamsmail.com';

const RATE_KEEP_MS = 2 * 86_400_000;

const digest = (value: string) => createHash('sha256').update(value).digest();

export const isSecretValid = (given: string | undefined, expected: string) =>
  given !== undefined && timingSafeEqual(digest(given), digest(expected));

/** The bare lowercase address from `Name <name@host>` or a plain address. */
export const toAddress = (value: string) =>
  (/<([^>]+)>/.exec(value)?.[1] ?? value).trim().toLowerCase();

const ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
};

export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h\d)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#?\w+);/g, (whole, name: string) => ENTITIES[name] ?? whole)
    .replace(/[ \t\r\f\v]+/g, ' ');
}

/** The text without the `[image: …]` marks a mail app writes where a picture was when it turns a forwarded email into plain text. */
export const withoutImageMarks = (text: string) =>
  text.replace(/\[image:[^\]\n]{0,300}\]/gi, ' ');

const CSS_AT_BLOCK =
  /@(?:media|supports|font-face|page|(?:-[a-z]+-)?keyframes)[^{};]{0,200}\{(?:[^{}]{0,2000}\{[^{}]{0,2000}\}){0,100}[^{}]{0,2000}\}|@(?:import|charset)[^;\n]{0,200};/gi;
const CSS_RULE =
  /[\w\s.#,:>*+~[\]="'()%-]{0,400}\{[^{}]{0,2000}:[^{}]{0,2000}\}/g;
const CSS_COMMENT = /\/\*[\s\S]*?\*\/|<!--|-->/g;

/** The text without the style sheet some senders write into their plain-text copy ("body, p{margin:0}"), which reads as noise. Same patterns as the app's copy, each scan capped so unclosed text stays quick; `check:a-list-email` runs both. */
export const withoutStyleRules = (text: string) =>
  text
    .replace(CSS_COMMENT, ' ')
    .replace(CSS_AT_BLOCK, ' ')
    .replace(CSS_RULE, ' ');

/** The start of an email's text with its line breaks kept: spaces collapsed in each line, blank runs folded to one empty line, cut at a word. */
export const excerptOf = (text: string, max = 1200) => {
  const tidy = text
    .split('\n')
    .map((line) => line.replace(/[ \t\r\f\v]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (tidy.length <= max) return tidy;
  const cut = tidy.slice(0, max);
  const lastBreak = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'));
  return `${(lastBreak > max * 0.8 ? cut.slice(0, lastBreak) : cut).trimEnd()}…`;
};

/** The start of an email's text with whitespace collapsed. */
export const snippetOf = (text: string, max = 200) =>
  text.replace(/\s+/g, ' ').trim().slice(0, max);

/** The text with every email address taken out, so a forwarded header's To: line leaves no one's address behind. */
export const withoutEmailAddresses = (text: string) =>
  text.replace(/<?[^\s<>(),;:"'[\]]+@[^\s<>(),;:"'[\]]+>?/g, ' ');

/** A stable document id for one message to one person, so a redelivery finds its first handling. */
export const eventIdFor = (uid: string, messageId: string) =>
  createHash('sha256').update(`${uid}:${messageId}`).digest('hex').slice(0, 32);

export const hourKey = (now: number) =>
  new Date(now).toISOString().slice(0, 13).replace(/\D/g, '');

/** Counts one email against an hour's cap at `ratePath`; false once the cap is reached. The counter document expires on its own. */
export async function takeRateSlot(
  firestore: Firestore,
  ratePath: string,
  now: number,
  maxPerHour: number,
) {
  const ref = firestore.doc(ratePath);
  return firestore.runTransaction(async (transaction) => {
    const count = ((await transaction.get(ref)).data()?.count as number) ?? 0;
    if (count >= maxPerHour) return false;
    transaction.set(ref, {
      count: count + 1,
      expiresAt: Timestamp.fromMillis(now + RATE_KEEP_MS),
    });
    return true;
  });
}

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The token in a `<prefix>-<token>@<domain>` address, or null for any other address. */
export const readAddressToken = (to: string, prefix: string, domain: string) =>
  new RegExp(
    `^${escapeRegExp(prefix)}-([a-z0-9_-]{12,32})@${escapeRegExp(domain)}$`,
  ).exec(to.trim().toLowerCase())?.[1] ?? null;
