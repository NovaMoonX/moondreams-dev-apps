import { parseNaturalDate } from '@/utils/naturalDateUtils';
import {
  COMMON_WORDS,
  createOptionMatcher,
  toComparable,
  toSoundKey,
} from '@/utils/optionMatchUtils';

import { DAY_MS } from '@apps/runway/engine/dates';

import { readAskedAmount } from './amount';
import { BILL_DAYS } from './standing';
import { VERDICT } from './standing';
import { ASK_TOPICS, listItemNames, NO_PARAMS } from './topics';
import type {
  AskFacts,
  AskItemKind,
  AskParams,
  AskScreen,
  AskTopic,
  AskWord,
} from './types';

export interface AskRoute {
  topicId: string;
  params: AskParams;
  score: number;
  twins?: AskRoute[];
}

interface Rule {
  topicId: string;
  pattern: RegExp;
  score: number;
  word?: AskWord;
}

// Words a typo is corrected towards; everything the rules below read that is long enough to misspell.
const VOCABULARY = [
  'spend',
  'spending',
  'free',
  'afford',
  'payday',
  'paid',
  'paycheck',
  'bill',
  'bills',
  'overdue',
  'late',
  'envelope',
  'envelopes',
  'goal',
  'goals',
  'card',
  'cards',
  'account',
  'accounts',
  'balance',
  'balances',
  'short',
  'month',
  'covered',
  'cover',
  'covers',
  'waiting',
  'home',
  'mean',
  'means',
  'changed',
  'altogether',
  'saving',
  'saved',
  'savings',
  'checking',
  'left',
  'owe',
  'before',
  'next',
  'transfer',
  'invest',
  'stocks',
  'safe',
  'priority',
  'today',
  'money',
  'updated',
  'fresh',
  'aside',
];

const COMMON = new Set([
  'what',
  'when',
  'where',
  'which',
  'with',
  'this',
  'that',
  'them',
  'there',
  'have',
  'much',
  'many',
  'does',
  'into',
  'from',
  'about',
  'some',
  'money',
  'more',
  'than',
  'they',
  'week',
  'here',
  'your',
  'mine',
  'last',
  'show',
  'tell',
  'need',
  'want',
  'must',
  'should',
]);

const wordMatcher = createOptionMatcher<string>({ typos: 'loose' });

const SLANG: Readonly<Record<string, string>> = {
  payed: 'paid',
  wen: 'when',
  wat: 'what',
  wats: 'whats',
  gettin: 'getting',
  u: 'you',
  r: 'are',
};

// A short slip the matcher leaves alone ("fre", "spned") is taken when it sounds like just one word here.
const fixBySound = (word: string) => {
  if (word.length < 3 || COMMON_WORDS.has(word) || PLAIN_WORDS.has(word))
    return word;
  const key = toSoundKey(word);
  const alike = VOCABULARY.filter(
    (known) =>
      known[0] === word[0] &&
      Math.abs(known.length - word.length) <= 1 &&
      toSoundKey(known) === key,
  );
  return alike.length === 1 ? alike[0] : word;
};

const fixWord = (word: string, isBySound: boolean) => {
  if (COMMON.has(word) || VOCABULARY.includes(word)) return word;
  const typo = word.length < 4 ? null : wordMatcher.match(word, VOCABULARY);
  return typo ?? (isBySound ? fixBySound(word) : word);
};

const rule = (
  topicId: string,
  pattern: RegExp,
  score: number,
  word?: AskWord,
): Rule => ({ topicId, pattern, score, word });

// A question word in front ("when is my direct deposit") is not a request.
const ASKS =
  '^(?:(?:hey|ok|please|pls) )*(?:(?:can|could|will|would) (?:you|u) (?:please |pls )?|(?:i want|i need|id like|i would like|i wanna) (?:you )?to |how do i |lets |help me )?';
const asking = (verbs: string, rest = '') =>
  new RegExp(
    `${ASKS}(?:${verbs})\\b|\\b(?:can|could|will|would) (?:you|u) (?:please )?(?:${verbs})\\b${rest}`,
  );

const RULES: readonly Rule[] = [
  rule(
    'cantAdvice',
    /\b(invest\w*|stocks?|crypto|bitcoin|refinanc\w*|credit score|price of|news|weather|advice)\b|\bshould i\b|\b(pay|file|filing|save on|lower) .*\btax\w*|\btax\w* (advice|return|refund)\b|\b(get|take out|best) .*\b(loan|mortgage)\b/,
    100,
  ),
  rule(
    'payLight',
    /\b(pay|paycheck)\b.*\b(light|short|less|small|low)\b|\blight pay\b/,
    98,
  ),
  rule('payLine', /\bwhy\b.*\bonly\b|\bwhy\b.*\bthis pay\b/, 97),
  rule('dayCovers', /\bthis pay\w*\b.*\bcover|\bcover.*\bthis pay\b/, 96),
  rule(
    'cantMove',
    asking(
      'move|transfer|send|wire|withdraw|pay',
      '|\\b(?:move|transfer|send|wire|withdraw|deposit) (?:\\d|money|some|all|my money|it\\b|the money)',
    ),
    95,
  ),
  rule(
    'cantChange',
    asking(
      'change|edit|add|delete|remove|increase|raise|lower|reduce|rename|cancel|archive|create|set up',
      '|\\b(?:move|push back) (?:my |the )?(?:\\w+ )?due (?:date|day)\\b',
    ),
    90,
  ),
  rule(
    'meaning',
    /\b(what (does|is|are)|whats|what s)\b.*\b(mean|means)\b|^(what is|whats|what s) (a |an )?(free to spend|set aside|safe to spend|on its way|must|should|want)$|\bmeaning of\b|\bdefine\b/,
    85,
  ),
  rule('help', /^(help|help me)$|\bwhat can (you|i) (do|ask)\b/, 99),
  rule('payoff', /\bpaid off\b|\bpay(ing)?\b.*\boff\b|\bpayoff\b/, 65),
  rule(
    'afterPay',
    /\b(left|leftover|have)\b.*\bafter\b.*\bpay\w*|\bafter\b.*\bpay\w*.*\b(left|have)\b/,
    67,
  ),
  rule(
    'amOk',
    /\b(am i|are we) (ok|okay|good|alright|all right|fine)\b|\bam i in trouble\b|\b(is )?(everything|it all) (ok|okay|good|alright|all right|fine)\b/,
    57,
  ),
  rule(
    'spendOn',
    /\b(spend|budget) (on|for|at) (?!(today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|this|the week)\b)[a-z]/,
    39,
  ),
  rule(
    'whatChanged',
    /\bchanged\b|why did .*(go|drop|fall|went)|went down|\bdid .*\b(change|increase|drop)\b/,
    70,
  ),
  rule(
    'freeWhy',
    /\b(why|made of|breakdown|how .*worked out)\b.*\b(free|low|spend)\b|\bfree to spend\b.*\b(made of|why|low)\b|\bwhy so low\b/,
    68,
  ),
  rule(
    'freeUntil',
    /\bfree\b.*\b(until|last)\b|\bhow long\b.*\b(last|free|money)\b|until when/,
    66,
  ),
  rule(
    'billsBeforePay',
    /\b(before|by)\b.*\b(pay ?day|pay ?check|pay|paid)\b/,
    64,
  ),
  rule(
    'billsOverdue',
    /\b(overdue|late|missed|past due)\b|\bmiss(ed|ing)?\b.*\bpayments?\b/,
    62,
  ),
  rule(
    'needsHome',
    /\bneeds? (a )?home\b|\bunsorted\b|to sort\b|without (an )?envelope/,
    60,
  ),
  rule(
    'envelopesOver',
    /\b(envelopes?)\b.*\bover\b|\bover\b.*\b(envelopes?|budget)\b|\boverspen\w*/,
    58,
  ),
  rule(
    'short',
    /\bshort\b|\bproblems?\b|not enough|run out|anything wrong/,
    56,
  ),
  rule(
    'cardCovered',
    /\bcards?\b.*\b(covered|cover)\b|\bcover\b.*\bcards?\b/,
    55,
  ),
  rule('cardsNext', /\bcards?\b.*\b(due|next)\b|\bnext card\b/, 54),
  rule('cardsOwe', /\bowe\b|\bcards?\b/, 40),
  rule('payCovers', /\b(pay|paycheck|payday)\b.*\b(cover|covers|for|go)\b/, 52),
  rule(
    'billCovered',
    /\b(covered|cover)\b.*\bbills?\b|\bbills?\b.*\bcovered\b|\b(everything|all)\b.*\bcovered\b/,
    51,
  ),
  rule(
    'billsMonth',
    /\bbills?\b.*\bmonth\b|\bthis month\b.*\b(bills?|due)\b|\bdue\b.*\bmonth\b/,
    50,
  ),
  rule(
    'nextPay',
    /\b(next pay\w*|pay ?day|paid next|get paid|next check|paycheck)\b|when .*\bpaid?\b|\bwhens?\b.*\bdirect deposit\b|\bdid (my )?(pays?|paychecks?|checks?|direct deposits?) (come|arrive|land|show)|\bdid i get paid\b/,
    46,
  ),
  rule('billsNext', /\bbills?\b|\bdue\b/, 30),
  rule('goal', /\bgoals?\b|\bsaving\b|\bsaved\b/, 36),
  rule('envelope', /\benvelopes?\b|\bbudgets?\b/, 34),
  rule(
    'accountsFresh',
    /\b(fresh|updated|up to date|how old|how recent)\b/,
    48,
  ),
  rule(
    'accounts',
    /\b(altogether|in total|total money|all my money|accounts?|balances?|bank|how much money (do )?i have)\b|\b(in|my) (checking|savings)\b|^how much (money )?(do )?i (have|got)( now| right now| altogether)?$/,
    32,
  ),
  rule(
    'free',
    /\bfree to spend\b|\b(can|could) i spend\b|\bto spend\b|\bspend today\b|\bhow much .*\bfree\b|^free$|whats free|what s free/,
    38,
  ),
];

const AFFORD = /\b(afford|spend|buy|buying|purchase)\b|\b(can|could) i get\b/;

// "What does X mean" is answered only for a word the app has a meaning for.
const TERMS =
  /free to spend|set aside|safe to spend|envelope|assigned|left|must|should|want|priority|on its way|pending/;

const PAST_SPENDING =
  /\bdid my money go\b|\bdid i spend\b|\bhave i spent\b|\bi spent\b/;

const readWord = (text: string): AskWord => {
  if (/set aside/.test(text)) return 'setAside';
  if (/\b(must|should|want|priority)\b/.test(text)) return 'priority';
  if (/safe to spend|envelope|assigned|left/.test(text)) return 'safeToSpend';
  if (/on its way|pending/.test(text)) return 'onItsWay';
  return 'freeToSpend';
};

const LAST_FOUR = /\s*••\s?\d{4}$/;

const itemMatcher = createOptionMatcher<
  ReturnType<typeof listItemNames>[number]
>({
  names: (item) => [item.name, item.name.replace(LAST_FOUR, '')],
  foldPlurals: true,
});

// Words that ask without naming anything; whatever else is left in a question may be a name.
const PLAIN_WORDS = new Set(
  `a fine alright off payoff friday monday tuesday wednesday thursday saturday sunday about after again ahead all already also altogether am amount an and any anything are around as at away back balance bank be been before being bill budget but by can card cash check checking come coming could cover covered covers currently date day days did do does doing done due each end enough envelope even ever every everything far for free from fully funded get gets getting give go goal goes going gonna good got had happen has have having hello help hey hi how hows i if im in into is it its ive just kind know last late later least left lemme like list lmk long look lot make many me mine miss money month monthly more most much mum my need needs new next no not now of off ok okay on one only or other our out over overdue owe owed owing paid pay payday paycheck paying payment pays please pls pretty problem r rn really right safe save saved saving savings see set short should show so some soon sorted spend spending still stuff tell than thank thanks that thats the their them then there these they thing things think this those through till time to today tomorrow tonight total totally u under until up upcoming us use used wait waiting wanna want was way we week weekend weekly well were what whats when whens where wheres which who why will with without wont would y yall yet you your yr`.split(
    ' ',
  ),
);

const isNaming = (word: string) =>
  word.length > 1 &&
  !/\d/.test(word) &&
  !PLAIN_WORDS.has(word) &&
  !VOCABULARY.includes(word) &&
  !PLAIN_WORDS.has(word.replace(/s$/, ''));

const SPAN_WORDS = 4;

// Every item that goes by exactly these words, so two that share a name are both answered.
const findNamesakes = (
  span: string,
  items: ReturnType<typeof listItemNames>,
) => {
  const wanted = toComparable(span, true);
  return items.filter((item) =>
    [item.name, item.name.replace(LAST_FOUR, '')].some(
      (name) => toComparable(name, true) === wanted,
    ),
  );
};

const findItem = (words: readonly string[], facts: AskFacts) => {
  const items = listItemNames(facts);
  const spans = Array.from(
    { length: Math.min(SPAN_WORDS, words.length) },
    (_, index) => Math.min(SPAN_WORDS, words.length) - index,
  ).flatMap((size) =>
    words
      .slice(0, words.length - size + 1)
      .map((_, start) => ({ start, size })),
  );
  return spans.reduce<{
    item: (typeof items)[number];
    namesakes: typeof items;
    rest: string[];
  } | null>((found, { start, size }) => {
    if (found !== null) return found;
    const span = words.slice(start, start + size).join(' ');
    if (size === 1 && (COMMON.has(span) || span.length < 3)) return null;
    const namesakes = findNamesakes(span, items);
    const item =
      namesakes.length > 1 ? namesakes[0] : itemMatcher.match(span, items);
    return item === null
      ? null
      : {
          item,
          namesakes: namesakes.length > 1 ? namesakes : [],
          rest: [...words.slice(0, start), ...words.slice(start + size)],
        };
  }, null);
};

// "Discover" for "Discover it": a word of a name, looked for in every kind of thing.
const findByWord = (words: readonly string[], facts: AskFacts) => {
  const items = listItemNames(facts);
  const scored = items.map((item) => ({
    item,
    hits: words.filter(
      (word) =>
        word.length > 3 &&
        isNaming(word) &&
        toComparable(item.name, true)
          .split(' ')
          .includes(toComparable(word, true)),
    ),
  }));
  const best = Math.max(0, ...scored.map(({ hits }) => hits.length));
  return best === 0 ? [] : scored.filter(({ hits }) => hits.length === best);
};

const ITEM_TOPICS: Record<AskItemKind, string> = {
  bill: 'billCovered',
  envelope: 'envelope',
  goal: 'goal',
  card: 'cardCovered',
  account: 'accounts',
};

// These mean the same whatever item the question names.
const ITEM_BLIND = new Set([
  'cantAdvice',
  'cantMove',
  'cantChange',
  'meaning',
  'whatChanged',
  'payLight',
  'payLine',
  'dayCovers',
  'help',
  'payoff',
  'afterPay',
  'amOk',
  'spendOn',
]);

// Asked only from a payday.
const DAY_TOPICS = new Set(['payLight', 'payLine', 'dayCovers']);

const isOffered = (topicId: string, facts: AskFacts) =>
  offeredTopics(facts).some((topic) => topic.id === topicId);

const offeredTopics = (facts: AskFacts) =>
  ASK_TOPICS.filter(
    (topic) =>
      topic.levels.includes(facts.level) &&
      (facts.day !== null || !DAY_TOPICS.has(topic.id)),
  );

// Topics that answer about one item, so a name that matches none is asked about.
const NAMING_TOPICS = new Set([
  'cardCovered',
  'cardsNext',
  'cardsOwe',
  'billCovered',
  'billsNext',
  'envelope',
  'goal',
  'accounts',
]);

const ASKING_WORDS = ['ok', 'okay', 'good', 'fine', 'set', 'alright'];
const GENERAL_WORDS = [...ASKING_WORDS, 'covered', 'paid'];
const REFUSALS = new Set(['cantAdvice', 'cantMove', 'cantChange', 'help']);
const CARD_COVER = /\b(covered|cover|coverd)\b/;
const BESIDE_CARDS =
  /\b(bills?|everything|envelopes?|goals?|pay|paycheck|payday)\b/;
const CARD_PAYMENT = /\b(my|the) (credit )?cards? payments?\b/;
const SCOPE_WORDS = [
  'everything',
  'anything',
  'bills',
  'bill',
  'cards',
  'card',
  'envelopes',
  'envelope',
  'goals',
  'accounts',
];
const ASKING_SLIPS: Readonly<Record<string, string>> = {
  gud: 'good',
  okey: 'okay',
  oky: 'okay',
  oke: 'ok',
  alrite: 'alright',
  allright: 'alright',
  bils: 'bills',
  payed: 'paid',
};

const toGeneralWord = (word: string) => {
  const known = [...GENERAL_WORDS, ...SCOPE_WORDS];
  const plain = ASKING_SLIPS[word] ?? word;
  if (known.includes(plain) || PLAIN_WORDS.has(plain) || plain.length < 4)
    return plain;
  return wordMatcher.match(plain, known) ?? plain;
};

// Where a question stops talking about things and starts talking about when.
const LIMIT =
  /\b(?:until|till|til|through|thru|by|before|up to(?! date))\s+(.+)$/i;
const PAY_LIMIT =
  /^(?:(?:my|the|our)\s+)?(?:next\s+)?(?:pay\s?(?:day|check)?\b|(?:(?:i|we)\s+)?(?:am |are |get |got )?paid\b|im paid\b|free to spend)/i;
const FAR_WORDS =
  /\b(january|february|april|june|july|august|september|october|november|december|christmas|summer|20\d\d|next (year|month|spring|summer|fall|winter)|(end|rest) of (the )?(year|month)|(\d+|a|few|two|three|six) (months?|years?))\b/i;
const OTHER_PAID =
  /\b(get|got|getting|be|am i) paid\b|\bpaid (off|ahead|next)\b|\bdid (i|my|we)\b.*\bpaid\b/;
const ASKS_FOR_FACT =
  /^(?:(?:hey|so|ok|and) )?(what|whats|which|why|how|where|when)\b/;
const NOT_GENERAL = new Set([
  'cantAdvice',
  'cantMove',
  'cantChange',
  'meaning',
  'whatChanged',
  'help',
  'payoff',
  'spendOn',
  'afterPay',
  'payLight',
  'payLine',
  'dayCovers',
  'needsHome',
  'freeWhy',
]);

const WHOLE_SCOPE = /\b(bills|cards|everything|envelopes|goals|my money)\b/;
const ONLY_NEXT =
  /\b(soonest|earliest|first(?! of)|next(?! (week|month|year|pay\w*|few|\d)))\b/;
const WANTS_LIST = /\b(what|whats|which|list|show|how much|how many)\b/;
const BANK_WORDS = /\b(bank|account|balance|sync|connect)\w*/;
const DOING =
  /\b(am i|are we) (behind|on track)\b|\bhow (am i|are we) doing\b|\bhow are things\b|\b(is )?anything missing\b|\b(am i|are we|is (it|everything)) safe\b(?! to\b)|\b(anything|something) to worry\b|\bshould i( be)? worr(y|ied)\b|\ball clear\b/;
const ANY_OF =
  /^(?=.*\bany\b)(?=.*\b(bills?|cards?|envelopes?|goals?)\b)(?=.*\b(due|over|late|overdue|short)\b)/;
const PAID_OFF = /^(?!.*\b(when|how long)\b)(?=.*\bcards?\b).*\bpaid off\b/;
// Lists that already cover their whole scope.
const SCOPE_LISTS = new Set([
  'billsOverdue',
  'billsBeforePay',
  'billsMonth',
  'envelopesOver',
  'cardsOwe',
  'payCovers',
  'accounts',
  'free',
  'freeUntil',
  'short',
  'amOk',
]);

// The next one only when asked for, a list only when asked for, else how the scope stands.
const readWhole = (said: string, bestId: string | null) => {
  const [, scope] = WHOLE_SCOPE.exec(said) ?? [];
  if (!scope) return null;
  if (scope === 'my money' && bestId === 'freeUntil')
    return { topicId: bestId, isAboutBills: false };
  const isBills = scope === 'bills';
  if (WANTS_LIST.test(said)) {
    if (bestId !== null && SCOPE_LISTS.has(bestId))
      return { topicId: bestId, isAboutBills: false };
    const lists: Record<string, string> = {
      bills: 'billsAll',
      cards: 'cardsOwe',
      envelopes: 'envelope',
      goals: 'goal',
    };
    return { topicId: lists[scope] ?? 'amOk', isAboutBills: false };
  }
  const isKind = ['cards', 'envelopes', 'goals'].includes(scope);
  return { topicId: isKind ? 'kind' : 'amOk', isAboutBills: isBills };
};

// A question about a stretch of time, and the ones that only mention a day.
const TIMED_ASK = /\b(due|owe|pay|paying|bills?|payments?|need)\b/;
const TIMED_OTHER =
  /\b(cards?|envelopes?|goals?|spend|afford|buy|free|last|changed?|paid|pay ?day|paycheck|move|send|transfer|delete|add|change|next pay)\b/;

// "Are we all set": no one thing is meant, so the whole plan answers.
const readGeneral = (words: readonly string[]) => {
  const text = words.join(' ').replace(LIMIT, '').trim();
  const fixed = text.split(' ').map(toGeneralWord);
  const said = fixed.join(' ');
  const isGeneral =
    fixed.some((word) => GENERAL_WORDS.includes(word)) &&
    !ASKS_FOR_FACT.test(said) &&
    !OTHER_PAID.test(said) &&
    !/\bnext (bill|card|payment)\b/.test(said) &&
    !fixed.some(
      (word) =>
        !SCOPE_WORDS.includes(word) &&
        !GENERAL_WORDS.includes(word) &&
        isNaming(word) &&
        !FAR_WORDS.test(word),
    );
  return isGeneral ? { isAboutBills: /\bbills?\b/.test(said) } : null;
};

const readSight = (text: string, today: number, untilOn: number | null) => {
  const [, limit = null] = LIMIT.exec(text) ?? [];
  const isLimited = limit !== null && !PAY_LIMIT.test(limit);
  if (untilOn !== null) return untilOn > today + BILL_DAYS * DAY_MS;
  return isLimited || FAR_WORDS.test(text);
};

/** What a question names: its amount, the item and whether something else was named. */
export const readParams = (
  text: string,
  facts: AskFacts,
  isBySound = false,
): {
  params: AskParams;
  rest: string;
  namesakes: ReturnType<typeof listItemNames>;
  isSeveral: boolean;
} => {
  const amount = readAskedAmount(text);
  const words = toComparable(text.replace(/[’']/g, ''))
    .split(' ')
    .filter(Boolean);
  const exact = findItem(words, facts);
  const partial = exact ? [] : findByWord(words, facts);
  const found =
    exact ??
    (partial.length === 1
      ? {
          item: partial[0].item,
          namesakes: [],
          rest: words.filter((word) => !partial[0].hits.includes(word)),
        }
      : null);
  const fixed = (found?.rest ?? words).map((word) =>
    fixWord(SLANG[word] ?? word, isBySound),
  );
  const rest = fixed.join(' ');
  const untilOn = readUntil(text, facts.today);
  return {
    namesakes: found?.namesakes ?? [],
    isSeveral: partial.length > 1,
    params: {
      ...NO_PARAMS,
      untilOn,
      isPastSight: readSight(text.replace(/[’']/g, ''), facts.today, untilOn),
      spendOn:
        /\b(?:spend|budget) (?:on|for|at) (?:my |the |a )?([a-z]+)/.exec(
          rest,
        )?.[1] ?? null,
      words: fixed,
      amountCents: amount.cents,
      isAmountUnclear: amount.isUnclear,
      itemId: found?.item.id ?? null,
      isNameUnclear: found === null && fixed.some(isNaming),
    },
    rest,
  };
};

// "march" and "may" are dates only when capitalised, which "until march 1" plainly means.
const BOUND_MONTH = /\b(until|till|by|through|before) (ma)(r|rch|y)\b/i;

const readUntil = (text: string, today: number) => {
  const [found] = parseNaturalDate(text.replace(BOUND_MONTH, '$1 Ma$3'), {
    now: today + DAY_MS / 2,
    timeZone: 'UTC',
  });
  return found?.due.kind === 'day' ? found.due.date : null;
};

/** Which prepared topic a typed question means, by rules alone; null when none is clear. */
export function routeQuestion(
  text: string,
  facts: AskFacts,
  screen: AskScreen,
): AskRoute | null {
  // Short slips are only guessed at when the words as typed say nothing.
  return (
    routeWords(text, facts, screen, false) ??
    routeWords(text, facts, screen, true)
  );
}

function routeWords(
  text: string,
  facts: AskFacts,
  screen: AskScreen,
  isBySound: boolean,
): AskRoute | null {
  const { params, rest, namesakes, isSeveral } = readParams(
    text,
    facts,
    isBySound,
  );
  // Nothing here says what was already spent.
  if (PAST_SPENDING.test(rest)) return null;
  const found =
    listItemNames(facts).find((item) => item.id === params.itemId) ?? null;
  const hasAmount = params.amountCents !== null || params.isAmountUnclear;
  const matches = RULES.filter(
    (entry) =>
      entry.pattern.test(rest) &&
      isOffered(entry.topicId, facts) &&
      (entry.topicId !== 'meaning' || TERMS.test(rest)),
  ).sort((a, b) => b.score - a.score);
  const [best] = matches;
  const toRoute = (topicId: string, score: number, word: AskWord | null) => ({
    topicId,
    score,
    params: {
      ...params,
      word,
      isNameUnclear: params.isNameUnclear && NAMING_TOPICS.has(topicId),
    },
  });

  const said = toComparable(text.replace(/[’']/g, ''))
    .split(' ')
    .map(toGeneralWord)
    .join(' ');
  const isAboutCards = found === null && !hasAmount && /\bcards?\b/.test(said);
  if (
    isAboutCards &&
    isOffered('noCards', facts) &&
    !REFUSALS.has(best?.topicId ?? '')
  )
    return toRoute('noCards', 75, null);
  if (isSeveral && !NOT_GENERAL.has(best?.topicId ?? '')) {
    const route = toRoute('which', 75, null);
    return { ...route, params: { ...route.params, isNameUnclear: false } };
  }
  const isAboutTime =
    params.untilOn !== null ||
    /\b(this week|today|tonight|tomorrow)\b/.test(said);
  if (
    found === null &&
    !hasAmount &&
    isAboutTime &&
    (TIMED_ASK.test(said) || VERDICT.test(said)) &&
    !TIMED_OTHER.test(said)
  )
    return toRoute('dueBy', 60, null);
  if (PAID_OFF.test(said) && isOffered('cardsPaid', facts))
    return toRoute('cardsPaid', 75, null);
  if (
    isAboutCards &&
    CARD_COVER.test(said) &&
    !BESIDE_CARDS.test(said) &&
    isOffered('cardCovered', facts)
  ) {
    const route = toRoute('cardCovered', 60, null);
    const isNameUnclear = params.isNameUnclear && !CARD_PAYMENT.test(said);
    return { ...route, params: { ...route.params, isNameUnclear } };
  }
  const isUnnamed =
    found === null && !hasAmount && !NOT_GENERAL.has(best?.topicId ?? '');
  if (isUnnamed && ANY_OF.test(said)) return toRoute('matching', 60, null);
  if (isUnnamed && ONLY_NEXT.test(said)) {
    const [, kind] = /\b(bill|card)s?\b/.exec(said) ?? [];
    const topicId = kind === 'card' ? 'cardsNext' : 'billsNext';
    if (kind && isOffered(topicId, facts)) {
      const route = toRoute(topicId, 60, null);
      return { ...route, params: { ...route.params, isNameUnclear: false } };
    }
  }
  const whole = isUnnamed ? readWhole(said, best?.topicId ?? null) : null;
  if (whole && isOffered(whole.topicId, facts)) {
    const route = toRoute(whole.topicId, 57, null);
    const { isAboutBills } = whole;
    return {
      ...route,
      params: { ...route.params, isAboutBills, isNameUnclear: false },
    };
  }
  const isStanding =
    found === null &&
    (DOING.test(said) ||
      (best?.topicId === 'accountsFresh' && !BANK_WORDS.test(said)));
  if (isStanding) return toRoute('amOk', 57, null);
  const general =
    found === null && !hasAmount && !NOT_GENERAL.has(best?.topicId ?? '')
      ? readGeneral(toComparable(text.replace(/[’']/g, '')).split(' '))
      : null;
  if (general) {
    const route = toRoute('amOk', 57, null);
    return { ...route, params: { ...route.params, ...general } };
  }
  // Affording something stays that question, whatever it is for.
  if (/\bafford\b/.test(rest) && best?.topicId !== 'cantAdvice' && !found)
    return toRoute('afford', hasAmount ? 80 : 45, null);
  if (best && ITEM_BLIND.has(best.topicId))
    return toRoute(
      best.topicId,
      best.score,
      best.topicId === 'meaning' ? readWord(rest) : null,
    );
  if (hasAmount && AFFORD.test(rest)) return toRoute('afford', 80, null);
  if (found) {
    const toItemRoute = ({ id, kind }: typeof found) => {
      const getTopicId = () => {
        if (kind === 'card' && /\b(due|owe|when)\b/.test(rest))
          return /\bowe\b/.test(rest) ? 'cardsOwe' : 'cardsNext';
        return ITEM_TOPICS[kind];
      };
      const route = toRoute(getTopicId(), 75, null);
      return { ...route, params: { ...route.params, itemId: id } };
    };
    if (namesakes.length < 2) return toItemRoute(found);
    const twins = namesakes.map((item) => {
      const route = toItemRoute(item);
      // A card's own digits already tell it apart.
      const kindLabel = LAST_FOUR.test(item.name)
        ? null
        : `${/^[aeiou]/.test(item.kind) ? 'an' : 'a'} ${item.kind}`;
      return { ...route, params: { ...route.params, kindLabel } };
    });
    return { ...twins[0], twins };
  }
  // Two topics that fit equally are settled by the screen the question was asked from.
  const onScreen = matches.find(
    (entry) =>
      entry.score === best?.score &&
      ASK_TOPICS.some(
        (topic) => topic.id === entry.topicId && topic.screens.includes(screen),
      ),
  );
  const chosen = onScreen ?? best;
  return chosen ? toRoute(chosen.topicId, chosen.score, null) : null;
}

const SPLIT =
  /\s+(?:and|also|plus|or)\s+|\s*[;&+]\s*|\?\s+|,\s+(?=(?:and |also )?(?:what|when|how|is|am|can|do|did|why)\b)|,\s+(?=(?:a |an )?\$)/i;
// A part that is only a priced thing: "a $100 bag".
const PRICE_ONLY = /^(?:(?:a|an|the|some) )?\$?\d/i;
const ANSWERED = 2;

export function routeQuestions(
  text: string,
  facts: AskFacts,
  screen: AskScreen,
): { routes: AskRoute[]; leftOut: string | null } {
  const whole = routeQuestion(text, facts, screen);
  const single = {
    routes: whole ? (whole.twins ?? [whole]) : [],
    leftOut: null,
  };
  const parts = text
    .split(SPLIT)
    .map((part) => part.replace(/[?.!,\s]+$/, '').trim())
    .filter(Boolean);
  // "Phone and internet" is one name, not two questions.
  const isOneName = listItemNames(facts).some(
    ({ name }) =>
      /\band\b|&|\+/i.test(name) &&
      toComparable(text).includes(toComparable(name)),
  );
  if (parts.length < 2 || isOneName) return single;
  // Beside another question, a priced thing ("$300 jacket") asks whether it fits.
  const readPrice = (part: string): AskRoute | null => {
    const { params } = readParams(part, facts);
    return params.amountCents !== null &&
      (/\s/.test(part) || PRICE_ONLY.test(part))
      ? { topicId: 'afford', params, score: 40 }
      : null;
  };
  const read = parts.map((part) => {
    const asked = () => routeQuestion(part, facts, screen);
    const route = PRICE_ONLY.test(part)
      ? (readPrice(part) ?? asked())
      : (asked() ?? readPrice(part));
    return { part, route };
  });
  const found = read.flatMap(({ part, route }) =>
    route ? [{ part, route }] : [],
  );
  const priced = found.filter(
    ({ route }) =>
      route.topicId === 'afford' && route.params.amountCents !== null,
  );
  // Things bought together are judged by what they cost together.
  const isAddedUp = priced.length > 1 && !/\sor\s/i.test(text);
  const sum = (): { part: string; route: AskRoute } => {
    const partsCents = priced.map(({ route }) => route.params.amountCents ?? 0);
    const [first] = priced;
    return {
      part: first.part,
      route: {
        ...first.route,
        params: {
          ...first.route.params,
          itemId: null,
          partsCents,
          amountCents: partsCents.reduce((total, cents) => total + cents, 0),
        },
      },
    };
  };
  const merged = isAddedUp
    ? found.flatMap((entry) => {
        if (entry === priced[0]) return [sum()];
        return priced.includes(entry) ? [] : [entry];
      })
    : found;
  const routed = merged.filter(
    ({ route }, index, all) =>
      all.findIndex(
        ({ route: other }) =>
          other.topicId === route.topicId &&
          other.params.itemId === route.params.itemId &&
          other.params.amountCents === route.params.amountCents,
      ) === index,
  );
  const missed = read
    .filter(({ route }) => route === null)
    .map(({ part }) => part)
    .filter(
      (part) => /\d|\s/.test(part) || !PLAIN_WORDS.has(part.toLowerCase()),
    );
  if (
    routed.length === 0 ||
    (!isAddedUp && routed.length === 1 && missed.length === 0)
  )
    return single;
  const leftOut = [
    ...missed,
    ...routed.slice(ANSWERED).map(({ part }) => part),
  ].join('” and “');
  return {
    routes: routed.slice(0, ANSWERED).map(({ route }) => route),
    leftOut: leftOut === '' ? null : leftOut,
  };
}

/** Asks the model to pick one topic id from the closed list, for a question the rules could not place. */
export const buildRoutePrompt = (question: string, facts: AskFacts) => ({
  system:
    'You sort a question into one topic. Reply with one topic id from the list and nothing else. Reply none if no topic fits.',
  prompt: `${offeredTopics(facts)
    .map((topic) => `${topic.id}: ${topic.question}`)
    .join('\n')}\n\nQuestion: ${question}\nTopic id:`,
});

export const readRoute = (
  reply: string | null,
  facts: AskFacts,
): string | null => {
  const id = (reply ?? '').trim().replace(/[."'`]/g, '');
  return offeredTopics(facts).find((topic) => topic.id === id)?.id ?? null;
};

const SUGGESTED = 3;

// Offered while amounts are hidden: questions whose being offered says nothing about how things stand.
const STEADY = new Set([
  'free',
  'freeWhy',
  'nextPay',
  'payCovers',
  'billsNext',
  'envelope',
  'goal',
  'accounts',
  'payLight',
  'dayCovers',
]);

/** Up to three questions with a real answer now, the most pressing first, never one just asked. */
export function suggestQuestions(
  screen: AskScreen,
  facts: AskFacts,
  asked: readonly string[],
  isHidden = false,
): AskTopic[] {
  const ranked = offeredTopics(facts)
    .filter((topic) => !asked.includes(topic.id))
    .filter((topic) => !isHidden || STEADY.has(topic.id))
    .map((topic) => ({
      topic,
      urgency: isHidden ? 1 : topic.urgency(facts),
    }))
    .filter(
      ({ topic, urgency }) =>
        urgency > 0 && topic.answer(facts, NO_PARAMS)?.missing === null,
    )
    .sort((a, b) => b.urgency - a.urgency);
  const ofDay = ranked.filter(({ topic }) => DAY_TOPICS.has(topic.id));
  if (ofDay.length > 0)
    return ofDay.map(({ topic }) => ({
      ...topic,
      question: topic.phrase?.(facts) ?? topic.question,
    }));
  const onScreen = ranked.filter(({ topic }) => topic.screens.includes(screen));
  // Something urgent leads from any screen; the rest are the screen's own.
  const urgent = ranked.filter(({ urgency }) => urgency >= 70);
  const picked = [...urgent, ...onScreen, ...ranked]
    .map(({ topic }) => topic)
    .filter((topic, index, all) => all.indexOf(topic) === index);
  return picked.slice(0, SUGGESTED);
}
