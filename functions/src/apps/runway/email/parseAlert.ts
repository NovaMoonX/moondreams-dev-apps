import type { BankNoticeKind } from '../runwayTypes.js';

const DAY_MS = 86_400_000;
export const MAX_CENTS = 100_000_000;
const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

const MONTH_NAME =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const NAMED_DATE = new RegExp(
  `\\b(${MONTH_NAME})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`,
  'gi',
);
const NUMERIC_DATE = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g;
const AMOUNT =
  '\\$\\s?(\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)';
const AMOUNT_ANYWHERE = new RegExp(AMOUNT, 'g');

const MERCHANT = '([A-Za-z0-9][^|]{1,60}?)';
const MERCHANT_END =
  '(?=\\s+(?:on|for|using|with|has|was|is|ending|charged|were|via|from|if|at|in)\\b|\\s+\\$|\\s+\\d{1,2}/\\d{1,2}|\\s*[,;(|]|\\.(?:\\s|$)|\\s*$)';

const MERCHANT_PATTERNS = [
  new RegExp(
    `\\bmerchant(?:\\s+name)?\\s*:\\s*${MERCHANT}${MERCHANT_END}`,
    'i',
  ),
  new RegExp(`\\bwhere\\s*:\\s*${MERCHANT}${MERCHANT_END}`, 'i'),
  new RegExp(
    `\\b(?:transaction|charge|purchase|payment|spend)\\s+(?:with|at|to|from)\\s+${MERCHANT}${MERCHANT_END}`,
    'i',
  ),
  new RegExp(
    `${AMOUNT}\\s+(?:at|to|with|from)\\s+${MERCHANT}${MERCHANT_END}`,
    'i',
  ),
];
const GENERIC_AT = new RegExp(`\\bat\\s+${MERCHANT}${MERCHANT_END}`, 'gi');

const AMOUNT_PATTERNS = [
  new RegExp(
    `${AMOUNT}\\s+(?:transaction|charge|purchase|payment|debit|authorization|at|to|with)\\b`,
    'i',
  ),
  new RegExp(
    `\\b(?:transaction|charge|purchase|spent|amount|total|payment|debit)(?:\\s+(?:of|for))?\\s*:?\\s*${AMOUNT}`,
    'i',
  ),
];

export const PURCHASE_SIGNAL =
  /\b(transaction|purchase|purchased|charge|charged|spent|spend|approved|authorization|authorized|debit card|card was used|card used)\b/i;
const HARD_NOT_PURCHASE_SIGNAL =
  /\b(declined|refund(?:ed)?|credit(?:ed)? (?:posted|to your)|(?:received|posted) your payment|payment (?:received|posted|was received|has been received)|thank you for your payment|revers(?:ed|al)|voided)\b/i;
const STRONG_PURCHASE_SUBJECT =
  /\$\s?\d[\d,.]*\s+(?:transaction|charge|purchase)\b|\b(?:you made|you spent|purchase (?:approved|of)|was charged)\b/i;
const NOT_PURCHASE_SIGNAL =
  /\b(payment (?:received|posted|scheduled|due|reminder|confirmation|was received|has been received|is due)|statement (?:is )?(?:ready|available)|password|verification code|security code|one-time|refund|credit (?:posted|to your)|deposit|low balance|balance (?:alert|summary)|declined|minimum payment|due date|thank you for your payment|(?:zelle|venmo|cash app)\b[^|]{0,40}\b(?:received|sent you|paid you)|sent you|transfer|unsubscribe from)\b/i;
const MERCHANT_STOP = /^(?:this|your|the|least|any|a|an|\d{1,2}:\d{2})\b/i;

const INSTITUTIONS: [RegExp, string][] = [
  [/american express|amex|americanexpress/i, 'American Express'],
  [/capital ?one/i, 'Capital One'],
  [/bank ?of ?america|bofa|bankofamerica/i, 'Bank of America'],
  [/wells ?fargo|wellsfargo/i, 'Wells Fargo'],
  [/apple card|card\.apple\.com|apple\.com/i, 'Apple Card'],
  [/discover/i, 'Discover'],
  [/\bciti(?:bank|card|group)?\b/i, 'Citi'],
  [/\bchase\b/i, 'Chase'],
];

export interface ParsedAlert {
  isPurchase: boolean;
  amountCents: number | null;
  merchant: string | null;
  lastFour: string | null;
  /** UTC midnight of the spending day. */
  date: number | null;
  institution: string | null;
}

/** Who an email came from: a bank or card issuer, a merchant's own receipt, order or refund, or anything else. */
export type SenderKind = 'bank' | 'store' | 'other';

export const NOT_A_PURCHASE: ParsedAlert = {
  isPurchase: false,
  amountCents: null,
  merchant: null,
  lastFour: null,
  date: null,
  institution: null,
};

const collapse = (value: string) => value.replace(/\s+/g, ' ').trim();

/** Subject with amounts, dates and digit runs replaced, so one bank's alerts share one shape whatever they charge. */
export function subjectTemplate(subject: string): string {
  return collapse(
    subject
      .toLowerCase()
      .replace(new RegExp(NAMED_DATE.source, 'gi'), '{date}')
      .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, '{date}')
      .replace(/\$\s?[\d,]+(?:\.\d+)?/g, '{amount}')
      .replace(/\d+/g, '{n}'),
  );
}

export {
  isProtonInvitation,
  readProtonLink,
} from '../../../email/forwardingConfirmation.js';
export { htmlToText } from '../../../email/emailUtils.js';

const BODY_MAX = 4000;
const EXCERPT_LINES = 6;
const EXCERPT_MAX = 600;
const BOILERPLATE_LINE =
  /^(?:\[[^\]]*\]|[\W_]+|(?:view|open|read)\b.{0,40}\b(?:browser|online)\b.*|.{0,60}\bunsubscribe\b.{0,60})$/i;

// Preheader filler a mail client hides (soft hyphens, joiners, combining grapheme joiners) fills the top of a forwarded text part.
const INVISIBLE =
  /\u034F|\u115F|\u1160|\u17B4|\u17B5|\u180B|\u180C|\u180D|\u180E|\u180F|\u200C|\u200D|[\u00AD\u061C\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0]/g;

/** The text with the characters a mail client hides removed, nothing else changed. */
export const withoutInvisible = (text: string) => text.replace(INVISIBLE, '');

/** The email's readable text: hidden filler removed, line breaks kept, runs of blank lines collapsed, every web link shortened to its host name, capped at 4,000 characters. */
export function readableBody(text: string): string {
  return withoutInvisible(text)
    .replace(
      /<?https?:\/\/([^\s/?#"'<>)\]]+)[^\s"'<>)\]]*>?/gi,
      (_whole, host: string) => host,
    )
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .reduce<string[]>(
      (lines, line) =>
        line === '' && (lines.length === 0 || lines.at(-1) === '')
          ? lines
          : [...lines, line],
      [],
    )
    .join('\n')
    .trim()
    .slice(0, BODY_MAX);
}

/** Up to six lines of the readable text centred on the line holding the amount (or the merchant), else the first lines after the header clutter. */
export function excerptOf(
  body: string,
  found: { amountCents: number | null; merchant: string | null },
): string {
  const lines = body
    .split('\n')
    .filter((line) => line !== '' && !BOILERPLATE_LINE.test(line));
  const hasAmount = (line: string) =>
    found.amountCents !== null &&
    [...line.matchAll(AMOUNT_ANYWHERE)].some(
      (match) => toCents(match[1]) === found.amountCents,
    );
  const merchant = found.merchant?.toLowerCase() ?? null;
  const hasMerchant = (line: string) =>
    merchant !== null && line.toLowerCase().includes(merchant);
  const firstProse = lines.findIndex((line) => line.split(' ').length >= 4);
  const hit = [hasAmount, hasMerchant]
    .map((test) => lines.findIndex(test))
    .find((index) => index >= 0);
  const center = hit !== undefined ? hit - 2 : Math.max(0, firstProse);
  const start = Math.max(0, Math.min(center, lines.length - EXCERPT_LINES));
  return lines
    .slice(start, start + EXCERPT_LINES)
    .join('\n')
    .slice(0, EXCERPT_MAX);
}

export function toCents(value: string): number | null {
  const [whole, fraction = ''] = value.replace(/[,\s]/g, '').split('.');
  if (!/^\d+$/.test(whole) || !/^\d{0,2}$/.test(fraction)) return null;
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return cents > 0 && cents <= MAX_CENTS ? cents : null;
}

const cleanMerchant = (value: string) =>
  collapse(value).replace(/[\s.:,*-]+$/, '');

const readMerchant = (text: string): string | null => {
  const found = MERCHANT_PATTERNS.map((pattern) => {
    const match = pattern.exec(text);
    return match ? match[match.length - 1] : null;
  })
    .concat(
      [...text.matchAll(GENERIC_AT)].map(
        (match) => match[match.length - 1] ?? null,
      ),
    )
    .map((value) => (value === null ? null : cleanMerchant(value)))
    .find(
      (value) =>
        value !== null &&
        value.length >= 2 &&
        !MERCHANT_STOP.test(value) &&
        !/^\$/.test(value),
    );
  return found ?? null;
};

const readAmount = (text: string): number | null => {
  const explicit = AMOUNT_PATTERNS.map((pattern) => pattern.exec(text)).find(
    (match) => match !== null,
  );
  if (explicit) return toCents(explicit[1]);
  const all = [
    ...new Set([...text.matchAll(AMOUNT_ANYWHERE)].map((match) => match[1])),
  ];
  return all.length === 1 ? toCents(all[0]) : null;
};

const readLastFour = (text: string): string | null => {
  const match =
    /(?:ending(?:\s+in|\s+with)?|\.{2,}|…|\*+|•+|x{2,}|card\s*#|account\s*#)\s*:?\s*(\d{4})\b/i.exec(
      text,
    );
  return match ? match[1] : null;
};

const dayOf = (year: number, month: number, day: number) =>
  Date.UTC(year, month, day);

/** The day an email arrived, shifted six hours back so a US evening keeps that evening's date; the plan's time zone is not known here. */
export function arrivalDay(receivedAt: number): number {
  const received = new Date(receivedAt - 6 * 3_600_000);
  return dayOf(
    received.getUTCFullYear(),
    received.getUTCMonth(),
    received.getUTCDate(),
  );
}

/** The spending day written in the email, or the day it arrived; never a day after it arrived. */
function readDate(text: string, receivedAt: number): number {
  const received = new Date(receivedAt - 6 * 3_600_000);
  const arrivedOn = arrivalDay(receivedAt);
  const withYear = (month: number, day: number, year: number | null) => {
    const base = year ?? received.getUTCFullYear();
    const candidate = dayOf(base < 100 ? 2000 + base : base, month, day);
    return year === null && candidate > arrivedOn + DAY_MS
      ? dayOf(base - 1, month, day)
      : candidate;
  };
  const named = [...text.matchAll(NAMED_DATE)].map((match) =>
    withYear(
      MONTHS.indexOf(match[1].slice(0, 3).toLowerCase()),
      Number(match[2]),
      match[3] ? Number(match[3]) : null,
    ),
  );
  const numeric = [...text.matchAll(NUMERIC_DATE)]
    .filter((match) => Number(match[1]) <= 12 && Number(match[2]) <= 31)
    .map((match) =>
      withYear(
        Number(match[1]) - 1,
        Number(match[2]),
        match[3] ? Number(match[3]) : null,
      ),
    );
  const plausible = [...named, ...numeric].find(
    (date) => date <= arrivedOn + DAY_MS && date >= arrivedOn - 45 * DAY_MS,
  );
  return plausible ?? arrivedOn;
}

const INSTITUTION_HOST_LABELS: Record<string, string[]> = {
  'American Express': ['americanexpress', 'aexp', 'amex'],
  'Bank of America': ['bankofamerica', 'bofa'],
  'Apple Card': ['apple'],
  Citi: ['citi', 'citibank', 'citicards'],
};

const MAIL_PROVIDERS =
  /^(?:gmail|googlemail|yahoo|outlook|hotmail|live|icloud|me|proton|protonmail|aol)$/;

const COMPANY_SUFFIXES = new Set([
  'com',
  'net',
  'org',
  'co',
  'us',
  'bank',
  'io',
]);

/** The registrable name of an address's host ("alerts@email.chase.com" is "chase"); empty when there is no host, its ending is not a common company one (so `chase.xyz` and `chase.co.uk` name nobody) or it is a mailbox provider's. */
const readHostLabel = (address: string) => {
  const [label = '', suffix = ''] = (address.split('@')[1] ?? '')
    .split('.')
    .slice(-2);
  return COMPANY_SUFFIXES.has(suffix) && !MAIL_PROVIDERS.test(label)
    ? label
    : '';
};

/** Whether an address is the bank's own: its host's name is the bank's name (no spaces) or one it is known by. A name that only appears in a subject, body or display name proves nothing. */
export const isInstitutionHost = (address: string, institution: string) => {
  const label = readHostLabel(address);
  const compact = institution.toLowerCase().replace(/[^a-z0-9]/g, '');
  return (
    label !== '' &&
    (label === compact ||
      (Object.hasOwn(INSTITUTION_HOST_LABELS, institution) &&
        INSTITUTION_HOST_LABELS[institution].includes(label)))
  );
};

/** Whether an address's host names the shop: its name is the shop's (no spaces) or the start of it ("bluebottle" for Blue Bottle Coffee), at least four letters. */
export const isMerchantHost = (address: string, merchant: string) => {
  const label = readHostLabel(address);
  return (
    label.length >= 4 &&
    merchant
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .startsWith(label)
  );
};

/** The company an address's own host names ("auto-confirm@amazon.com" is "Amazon"); null for a mailbox provider's or an unusual ending. */
export const companyFromAddress = (address: string): string | null => {
  const label = readHostLabel(address);
  return label.length >= 3
    ? label.charAt(0).toUpperCase() + label.slice(1)
    : null;
};

/** Whether a name is one of the known banks or card issuers the patterns read, as against a name guessed from a sender's host. */
export const isKnownInstitution = (name: string) =>
  INSTITUTIONS.some(([, known]) => known === name);

/** Whether the sender's address belongs to one of the known banks or card issuers. */
export const isKnownInstitutionSender = (from: string) =>
  INSTITUTIONS.some(([pattern]) => pattern.test(from));

// A store's order, refund or cancellation reads to the patterns like a bank alert or nothing, so the AI reads it instead.
const STORE_SIGNAL =
  /\b(order (?:#|no\.?|number|confirm\w*|cancel\w*)|your orders?|ordered(?: \d+ items?)?(?=:)|refund(?:ed)?|return (?:received|processed)|cancel(?:led|ed|lation))\b/i;

/** A store writing about its own order, refund or cancellation, read from the cleaned text. */
export const isStoreLike = (mail: {
  from: string;
  subject: string;
  text: string;
}) =>
  !isKnownInstitutionSender(mail.from) &&
  STORE_SIGNAL.test(`${mail.subject} ${mail.text.slice(0, 600)}`);

const readInstitution = (
  from: string,
  subject: string,
  text: string,
): string | null => {
  const named = (value: string) =>
    INSTITUTIONS.find(([pattern]) => pattern.test(value))?.[1] ?? null;
  const host = from.split('@')[1]?.toLowerCase() ?? '';
  const label = host.split('.').slice(-2, -1)[0] ?? '';
  const fromHost =
    label === '' ||
    /^(gmail|yahoo|outlook|hotmail|icloud|googlemail)$/.test(label)
      ? null
      : label.charAt(0).toUpperCase() + label.slice(1);
  return named(from) ?? named(subject) ?? fromHost ?? named(text.slice(0, 600));
};

const flattenBody = (text: string) =>
  text
    .replace(/\s*\n\s*/g, ' | ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\$ \| (?=\d)/g, '$');

const SENT_TO_PERSON = [
  new RegExp(
    `\\byou(?:['’]ve)? sent\\s+${AMOUNT}\\s+to\\s+${MERCHANT}${MERCHANT_END}`,
    'i',
  ),
  new RegExp(`\\byou paid\\s+${MERCHANT}\\s+${AMOUNT}`, 'i'),
];

const PERSON_TO_PERSON = /\b(?:zelle|venmo|cash ?app)\b/i;
const OWN_ACCOUNT_NAME =
  /^(?:your|my|the)\b|\baccount\b|\bsavings\b|\bchecking\b|american express|amex|capital ?one|discover|citi|apple card/i;

/** Money the person sent to another person (Zelle, Venmo, Cash App) is a purchase named by the person it went to. */
function readSentToPerson(
  text: string,
): { amountCents: number; merchant: string } | null {
  const [toPerson, paid] = SENT_TO_PERSON;
  const sent = toPerson.exec(text);
  const paidTo = paid.exec(text);
  const found = sent
    ? { amount: sent[1], name: sent[2] }
    : paidTo
      ? { amount: paidTo[2], name: paidTo[1] }
      : null;
  const cents = found === null ? null : toCents(found.amount);
  const merchant = found === null ? null : cleanMerchant(found.name);
  return cents !== null &&
    merchant !== null &&
    merchant.length >= 2 &&
    !OWN_ACCOUNT_NAME.test(merchant)
    ? { amountCents: cents, merchant }
    : null;
}

/** Reads a bank's purchase alert by pattern. `null` when it cannot be sure (the caller asks the AI); `isPurchase: false` only when it has no number at all or its subject or opening plainly says it is something else. */
export function parseAlertEmail({
  from,
  subject,
  text,
  receivedAt,
}: {
  from: string;
  subject: string;
  text: string;
  receivedAt: number;
}): ParsedAlert | null {
  const body = flattenBody(text);
  const all = `${subject} | ${body}`;
  if (!/\d/.test(all)) return NOT_A_PURCHASE;
  if (!/\$\s?\d/.test(all)) return null;
  // Only a person-to-person service's "you sent": a bank's own "you sent $500 to your savings" or "you paid Capital One" is a move or a payment.
  const sent =
    !PERSON_TO_PERSON.test(`${from} ${all}`) ||
    /\b(?:declined|failed|could(?:n['’]t| not)|unable|cancell?ed|returned|expired)\b/i.test(
      all,
    )
      ? null
      : readSentToPerson(all);
  if (sent !== null) {
    return {
      isPurchase: true,
      amountCents: sent.amountCents,
      merchant: sent.merchant,
      lastFour: readLastFour(all),
      date: readDate(all, receivedAt),
      institution: readInstitution(from, subject, body),
    };
  }
  if (NOT_PURCHASE_SIGNAL.test(subject) && !PURCHASE_SIGNAL.test(subject)) {
    return NOT_A_PURCHASE;
  }
  const bodyHead = body.slice(0, 300);
  if (HARD_NOT_PURCHASE_SIGNAL.test(`${subject} | ${bodyHead}`)) {
    return NOT_A_PURCHASE;
  }
  if (
    NOT_PURCHASE_SIGNAL.test(bodyHead) &&
    !STRONG_PURCHASE_SUBJECT.test(subject)
  ) {
    return NOT_A_PURCHASE;
  }
  const amountCents = readAmount(all);
  const merchant = readMerchant(all);
  // A footer's "unsubscribe from" or "transfer" proves nothing, so an email with an amount the patterns can't place goes to the AI.
  if (amountCents === null || merchant === null || !PURCHASE_SIGNAL.test(all)) {
    return null;
  }
  return {
    isPurchase: true,
    amountCents,
    merchant,
    lastFour: readLastFour(all),
    date: readDate(all, receivedAt),
    institution: readInstitution(from, subject, body),
  };
}

/** What a bank's email that is not a purchase is about: a notice kind, or a bank's refund or reversal of a charge. */
export type PatternNotice = BankNoticeKind | 'refund' | 'reversal';

const NOTICE_PATTERNS: [PatternNotice, RegExp][] = [
  ['declined', /\bdeclined\b/i],
  [
    'paymentFailed',
    /\bpayments?\b[^|]{0,40}\b(?:failed|returned|unsuccessful|rejected|didn['’]?t go through|did not go through|could not be (?:processed|sent|completed)|couldn['’]?t be (?:processed|sent|completed)|was not processed|not processed)\b|\b(?:failed|returned|unsuccessful) (?:ach )?payment\b|\binsufficient funds\b|\bunable to process (?:your )?payment\b/i,
  ],
  [
    'paymentCancelled',
    /\bpayments?\b[^|]{0,40}\bcancell?ed\b|\bcancell?ed payment\b/i,
  ],
  [
    'paymentScheduled',
    /\b(?:payment|autopay)\b[^|]{0,40}\b(?:scheduled|set up|will be (?:made|sent|processed|debited|withdrawn))\b|\b(?:scheduled|upcoming) payment\b/i,
  ],
  [
    'paymentSent',
    /\b(?:received|posted) your (?:[a-z]+ )?payment\b|\bpayment (?:received|posted|was received|was posted|has been received|has been posted|was made|was sent|has been (?:made|sent|processed)|successful|confirmation)\b|\bthank you for your payment\b|\byour payment (?:went through|is complete|was successful)\b/i,
  ],
  [
    'reversal',
    /\brevers(?:ed|al)\b|\bvoided\b|\bhold (?:was |has been )?released\b|\b(?:pending )?(?:charge|transaction|authorization)[^|]{0,30}\b(?:removed|released)\b/i,
  ],
  [
    'refund',
    /\brefund(?:ed)?\b|\bcredit(?:ed)? (?:posted|to your)\b|\bstatement credit\b/i,
  ],
  [
    'deposit',
    /\bdeposit(?:ed)?\b|\b(?:zelle|venmo|cash app)\b[^|]{0,40}\b(?:received|sent you|paid you)\b|\b(?:sent|paid) you \$|\byou(?:['’]ve| have)? received (?:money|a payment|\$)/i,
  ],
  [
    'statement',
    /\bstatement\b[^|]{0,30}\b(?:ready|available|is here)\b|\bnew statement\b|\be-?statement\b/i,
  ],
  [
    'balance',
    /\blow balance\b|\bbalance (?:alert|summary|is low|below|fell|dropped)\b|\baccount balance\b/i,
  ],
  [
    'paymentDue',
    /\bpayment (?:is )?due\b|\bpayment reminder\b|\bminimum payment\b|\bdue date\b|\bbill is due\b|\bdue (?:on|in|soon|tomorrow|today)\b/i,
  ],
  [
    'transfer',
    /\btransfer(?:red)?\b[^|]{0,40}\b(?:between|complete|completed|scheduled|processed)\b|\b(?:account|funds|money) transfer\b|\btransfer (?:confirmation|complete|completed)\b/i,
  ],
  [
    'security',
    /\b(?:verification|security|one-time|login|sign-in|access) (?:code|passcode|pin)\b|\bpasscode\b|\bpassword\b|\bsign[- ]?in (?:attempt|alert)\b|\bnew sign[- ]?in\b|\bunusual (?:sign[- ]?in|activity)\b|\bverify your (?:identity|email|device)\b/i,
  ],
];

/** Labels a bank email that is not a purchase by pattern: the subject decides first, then the opening of the body. Null when nothing matches. */
export function readNoticeKind(
  subject: string,
  text: string,
): PatternNotice | null {
  const bodyHead = text.replace(/\s+/g, ' ').slice(0, 300);
  const named = (haystack: string) =>
    haystack === ''
      ? null
      : (NOTICE_PATTERNS.find(([, pattern]) => pattern.test(haystack))?.[0] ??
        null);
  return named(subject) ?? named(bodyHead);
}

const CARD_ISSUER =
  /american express|amex|capital ?one|discover|citi|apple card/i;
const CARD_PAYMENT_WORDS =
  /\b(?:credit card|card (?:payment|balance|account)|your [\w ]{0,20} card)\b/i;

/** Whether a payment notice is toward a credit card's balance: its sender is a card issuer or it says so. */
export const isCardPaymentMail = (
  from: string,
  subject: string,
  text: string,
) =>
  CARD_ISSUER.test(from) ||
  CARD_PAYMENT_WORDS.test(`${subject} ${text.slice(0, 300)}`);

/** The day a notice names (a payment's scheduled, due or posted day), future days allowed; null when none is written. */
function readNoticeDate(text: string, receivedAt: number): number | null {
  const arrivedOn = arrivalDay(receivedAt);
  const year = new Date(arrivedOn).getUTCFullYear();
  const withYear = (month: number, day: number, written: number | null) => {
    const base = written ?? year;
    const candidate = dayOf(base < 100 ? 2000 + base : base, month, day);
    return written === null && candidate < arrivedOn - 60 * DAY_MS
      ? dayOf(base + 1, month, day)
      : candidate;
  };
  const named = [...text.matchAll(NAMED_DATE)].map((match) => ({
    at: match.index ?? 0,
    date: withYear(
      MONTHS.indexOf(match[1].slice(0, 3).toLowerCase()),
      Number(match[2]),
      match[3] ? Number(match[3]) : null,
    ),
  }));
  const numeric = [...text.matchAll(NUMERIC_DATE)]
    .filter((match) => Number(match[1]) <= 12 && Number(match[2]) <= 31)
    .map((match) => ({
      at: match.index ?? 0,
      date: withYear(
        Number(match[1]) - 1,
        Number(match[2]),
        match[3] ? Number(match[3]) : null,
      ),
    }));
  const first = [...named, ...numeric].sort((a, b) => a.at - b.at)[0];
  return first?.date ?? null;
}

/** What the patterns can read from a bank notice without the AI: the amount, the day it names, the last four and the bank. Never a payee. */
export function readNoticeFacts({
  from,
  subject,
  text,
  receivedAt,
}: {
  from: string;
  subject: string;
  text: string;
  receivedAt: number;
}): ParsedAlert {
  const body = flattenBody(text);
  const all = `${subject} | ${body}`;
  return {
    isPurchase: false,
    amountCents: /\$\s?\d/.test(all) ? readAmount(all) : null,
    merchant: null,
    lastFour: readLastFour(all),
    date: readNoticeDate(all, receivedAt),
    institution: readInstitution(from, subject, body),
  };
}

const WEB_ADDRESS =
  /^\s*(?:https?:\/\/)?(?:www\.)?([^\s.]+)\.(?:com|net|org|co|io|shop|store|us|ca|co\.uk|com\.au)\b\/?/i;

/** A shop named by its website ("Amazon.com") is shown by its name ("Amazon"); any words after the address stay. */
export const toShopName = (merchant: string) =>
  merchant
    .replace(WEB_ADDRESS, (_, label: string) =>
      label === label.toLowerCase()
        ? label.charAt(0).toUpperCase() + label.slice(1)
        : label,
    )
    .trim() || merchant;
