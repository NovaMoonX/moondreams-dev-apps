import { createOptionMatcher, toComparable } from '@/utils/optionMatchUtils';

import { readAskedAmount } from './amount';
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

const fixWord = (word: string) =>
  word.length < 4 || COMMON.has(word) || VOCABULARY.includes(word)
    ? word
    : (wordMatcher.match(word, VOCABULARY) ?? word);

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
  rule('billsOverdue', /\b(overdue|late|missed|past due)\b/, 62),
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
    /\b(covered|cover)\b.*\bbills?\b|\bbills?\b.*\bcovered\b/,
    51,
  ),
  rule(
    'billsMonth',
    /\bbills?\b.*\bmonth\b|\bthis month\b.*\b(bills?|due)\b|\bdue\b.*\bmonth\b/,
    50,
  ),
  rule(
    'nextPay',
    /\b(next pay\w*|pay ?day|paid next|get paid|next check|paycheck)\b|when .*\bpaid?\b|\bwhens?\b.*\bdirect deposit\b/,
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
    /\b(altogether|in total|total money|all my money|accounts?|balances?|bank|how much money (do )?i have)\b|\b(in|my) (checking|savings)\b/,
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

const PAST_SPENDING = /\bdid i spend\b|\bhave i spent\b|\bi spent\b/;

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
  `a about after again ahead all already also altogether am amount an and any anything are around as at away back balance bank be been before being bill budget but by can card cash check checking come coming could cover covered covers currently date day days did do does doing done due each end enough envelope even ever every far for free from fully funded get gets getting give go goal goes going gonna good got had happen has have having hello help hey hi how hows i if im in into is it its ive just kind know last late later least left lemme like list lmk long look lot make many me mine miss money month monthly more most much mum my need needs new next no not now of off ok okay on one only or other our out over overdue owe owed owing paid pay payday paycheck paying payment pays please pls pretty problem r rn really right safe save saved saving savings see set short should show so some soon sorted spend spending still stuff tell than thank thanks that thats the their them then there these they thing things think this those through till time to today tomorrow tonight total totally u under until up upcoming us use used wait waiting wanna want was way we week weekend weekly well were what whats when whens where wheres which who why will with without wont would y yall yet you your yr`.split(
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
    rest: string[];
  } | null>((found, { start, size }) => {
    if (found !== null) return found;
    const span = words.slice(start, start + size).join(' ');
    if (size === 1 && (COMMON.has(span) || span.length < 3)) return null;
    const item = itemMatcher.match(span, items);
    return item === null
      ? null
      : {
          item,
          rest: [...words.slice(0, start), ...words.slice(start + size)],
        };
  }, null);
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

/** What a question names: its amount, the item and whether something else was named. */
export const readParams = (
  text: string,
  facts: AskFacts,
): { params: AskParams; rest: string } => {
  const amount = readAskedAmount(text);
  const words = toComparable(text.replace(/[’']/g, ''))
    .split(' ')
    .filter(Boolean);
  const found = findItem(words, facts);
  const fixed = (found?.rest ?? words).map((word) =>
    fixWord(SLANG[word] ?? word),
  );
  return {
    params: {
      ...NO_PARAMS,
      amountCents: amount.cents,
      isAmountUnclear: amount.isUnclear,
      itemId: found?.item.id ?? null,
      isNameUnclear: found === null && fixed.some(isNaming),
    },
    rest: fixed.join(' '),
  };
};

/** Which prepared topic a typed question means, by rules alone; null when none is clear. */
export function routeQuestion(
  text: string,
  facts: AskFacts,
  screen: AskScreen,
): AskRoute | null {
  const { params, rest } = readParams(text, facts);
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

  if (best && ITEM_BLIND.has(best.topicId))
    return toRoute(
      best.topicId,
      best.score,
      best.topicId === 'meaning' ? readWord(rest) : null,
    );
  if (hasAmount && AFFORD.test(rest)) return toRoute('afford', 80, null);
  if (found) {
    const { kind } = found;
    if (kind === 'card' && /\b(due|owe|when)\b/.test(rest))
      return toRoute(/\bowe\b/.test(rest) ? 'cardsOwe' : 'cardsNext', 75, null);
    return toRoute(ITEM_TOPICS[kind], 75, null);
  }
  if (/\bafford\b/.test(rest)) return toRoute('afford', 45, null);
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
