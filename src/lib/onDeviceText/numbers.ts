const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
const MONTH = `(${MONTHS})(?:uary|ruary|ch|il|e|y|ust|t(?:ember)?|ober|ember)?\\.?`;

const SMALL_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TENS_WORDS = [
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
];
const ORDINAL_WORDS = [
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
  'eleventh',
  'twelfth',
  'thirteenth',
  'fourteenth',
  'fifteenth',
  'sixteenth',
  'seventeenth',
  'eighteenth',
  'nineteenth',
  'twentieth',
];
const SCALES: Record<string, number> = {
  hundred: 100,
  thousand: 1_000,
  million: 1_000_000,
  billion: 1_000_000_000,
};
const SUFFIXES: Record<string, number> = {
  k: 1_000,
  m: 1_000_000,
  ...SCALES,
};

const NUMBER_WORD = [
  ...SMALL_WORDS,
  ...TENS_WORDS,
  ...Object.keys(SCALES),
].join('|');
const WORD_RUN = new RegExp(
  `\\b(?:(?:a|an)[\\s-]+(?=(?:hundred|thousand|million|billion|dozen)\\b))?(?:${NUMBER_WORD}|dozen)(?:(?:[\\s-]+|(?<=hundred|thousand|million|billion)\\s+and\\s+)(?:${NUMBER_WORD}))*\\b`,
  'gi',
);
// "one of them" and "no one" count nothing.
const UNCOUNTED_ONE =
  /\b(?:(?:no|this|that|the|which|each|every|any)[\s-]+one|one(?=\s+of\b))\b/gi;

const toWordValue = (word: string) => {
  const small = SMALL_WORDS.indexOf(word);
  if (small >= 0) return small;
  const tens = TENS_WORDS.indexOf(word);
  return tens >= 0 ? (tens + 2) * 10 : null;
};

const readWordRun = (run: string) => {
  const words = run.toLowerCase().split(/[\s-]+/);
  const { total, group } = words.reduce(
    (sum, word) => {
      if (word === 'dozen') {
        return { ...sum, group: (sum.group || 1) * 12 };
      }
      if (word === 'hundred') {
        return { ...sum, group: (sum.group || 1) * 100 };
      }
      if (SCALES[word] !== undefined) {
        return {
          total: sum.total + (sum.group || 1) * SCALES[word],
          group: 0,
        };
      }
      return { ...sum, group: sum.group + (toWordValue(word) ?? 0) };
    },
    { total: 0, group: 0 },
  );
  return String(total + group);
};

const toDigits = (text: string) =>
  text
    .replace(UNCOUNTED_ONE, ' ')
    .replace(WORD_RUN, readWordRun)
    .replace(
      new RegExp(
        `\\b(${MONTH}\\s+(?:the\\s+)?)(${ORDINAL_WORDS.join('|')})\\b`,
        'gi',
      ),
      (_match, lead: string, _month: string, word: string) =>
        `${lead}${ORDINAL_WORDS.indexOf(word.toLowerCase()) + 1}`,
    );

const monthNumber = (name: string) =>
  MONTHS.split('|').indexOf(name.toLowerCase().slice(0, 3)) + 1;

const toDate = (month: number, day: string) => `date:${month}-${Number(day)}`;

const yearClaim = (year: string | undefined) =>
  year === undefined ? [] : [`number:${Number(year)}`];

interface Reader {
  pattern: RegExp;
  read: (match: RegExpMatchArray) => string[];
}

// In order: each takes its matches out of the text before the next looks.
const READERS: Reader[] = [
  {
    pattern: /\b(\d{4})-(\d{2})-(\d{2})\b/g,
    read: ([, year, month, day]) => [
      toDate(Number(month), day),
      ...yearClaim(year),
    ],
  },
  {
    pattern: new RegExp(
      `\\b${MONTH}\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?(?![\\d,.]*\\d)(?:,?\\s+(\\d{4}))?`,
      'gi',
    ),
    read: ([, month, day, year]) => [
      toDate(monthNumber(month), day),
      ...yearClaim(year),
    ],
  },
  {
    pattern: new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?![a-z])(?:,?\\s+(\\d{4}))?`,
      'gi',
    ),
    read: ([, day, month, year]) => [
      toDate(monthNumber(month), day),
      ...yearClaim(year),
    ],
  },
  {
    pattern: /\b(1[0-2]|0?[1-9])\/(3[01]|[12]\d|0?[1-9])(?:\/(\d{2,4}))?\b/g,
    read: ([, month, day, year]) => [
      toDate(Number(month), day),
      ...yearClaim(year),
    ],
  },
  {
    pattern: /\b(\d{1,2}):(\d{2})\b/g,
    read: ([, hour, minute]) => [
      minute === '00'
        ? `number:${Number(hour)}`
        : `time:${Number(hour)}:${minute}`,
    ],
  },
  {
    // A month on its own; "may" and "march" are too often ordinary words to count.
    pattern:
      /\b(January|February|April|June|July|August|September|October|November|December)\b/g,
    read: ([, month]) => [`month:${monthNumber(month)}`],
  },
  {
    pattern:
      /([$€£]\s?)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)(?:\s?(k|thousand|million|billion|hundred)\b|(?<=[$€£]\s?[\d,.]+)(m)\b)?(\s?(?:%|percent\b)|\s?(?:dollars|bucks)\b)?/gi,
    read: ([, symbol, digits, scale, millions, unit]) => {
      const value =
        Number(digits.replaceAll(',', '')) *
        (SUFFIXES[(scale ?? millions ?? '').toLowerCase()] ?? 1);
      const amount = Number(value.toFixed(4));
      if (unit && /%|percent/i.test(unit)) return [`percent:${amount}`];
      return [`${symbol || unit ? 'money' : 'number'}:${amount}`];
    },
  },
];

const readClaims = (text: string) =>
  READERS.reduce(
    ({ rest, claims }, { pattern, read }) => ({
      rest: rest.replace(pattern, ' '),
      claims: [...claims, ...Array.from(rest.matchAll(pattern), read).flat()],
    }),
    { rest: toDigits(text), claims: [] as string[] },
  ).claims;

/** A fact also supports what it implies: a date its month and day, an amount said bare. */
const widen = (claim: string) => {
  const [kind, value] = claim.split(':');
  if (kind === 'money') return [claim, `number:${value}`];
  if (kind !== 'date') return [claim];
  const [month, day] = value.split('-');
  return [claim, `month:${month}`, `number:${day}`];
};

/**
 * Whether every number, amount, percent, date and count in a text is one the facts supply, so a sentence that made
 * one up can be thrown away. It checks that each figure exists, not that it is said about the right thing.
 */
export const hasOnlyKnownNumbers = (text: string, facts: string[]) => {
  const known = new Set(facts.flatMap(readClaims).flatMap(widen));
  return readClaims(text).every((claim) => known.has(claim));
};
