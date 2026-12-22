import { createOptionMatcher, toComparable } from '@/utils/optionMatchUtils';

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

const RULES: readonly Rule[] = [
  rule(
    'cantAdvice',
    /\b(invest\w*|stocks?|crypto|bitcoin|tax\w*|loan|mortgage|refinanc\w*|credit score|price of|news|weather|advice)\b|\bshould i\b/,
    100,
  ),
  rule(
    'cantMove',
    /\b(move|transfer|send|wire|withdraw|deposit)\b|^(can you )?pay\b|\bpay (off|my|the)\b/,
    95,
  ),
  rule(
    'cantChange',
    /\b(change|edit|add|delete|remove|increase|raise|lower|reduce|rename|cancel|archive|create|set up)\b(?!d)/,
    90,
  ),
  rule(
    'meaning',
    /\b(what (does|is|are)|whats|what s)\b.*\b(mean|means)\b|^(what is|whats|what s) (a |an )?(free to spend|set aside|safe to spend|on its way|must|should|want)$|\bmeaning of\b|\bdefine\b/,
    85,
  ),
  rule(
    'whatChanged',
    /\bchanged\b|why did .*(go|drop|fall|went)|went down/,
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
    /\b(next pay\w*|pay ?day|paid next|get paid|next check|paycheck)\b|when .*\bpaid?\b/,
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
    /\b(altogether|in total|total money|all my money|accounts?|balances?|bank|how much money (do )?i have)\b/,
    32,
  ),
  rule(
    'free',
    /\bfree to spend\b|\b(can|could) i spend\b|\bto spend\b|\bspend today\b|\bhow much .*\bfree\b|^free$|whats free|what s free/,
    38,
  ),
];

const AFFORD = /\b(afford|spend|buy|buying|purchase|get)\b/;

const readAmount = (text: string) => {
  const found =
    /\$\s?(\d[\d,]*(?:\.\d{1,2})?)/.exec(text) ??
    /(\d[\d,]*(?:\.\d{1,2})?)\s?(?:dollars|bucks)\b/i.exec(text) ??
    /\b(?:afford|spend|buy)\s+(\d[\d,]*(?:\.\d{1,2})?)\b/i.exec(text);
  return found === null
    ? null
    : Math.round(Number(found[1].replaceAll(',', '')) * 100);
};

const readWord = (text: string): AskWord => {
  if (/set aside/.test(text)) return 'setAside';
  if (/\b(must|should|want|priority)\b/.test(text)) return 'priority';
  if (/safe to spend|envelope|assigned|left/.test(text)) return 'safeToSpend';
  if (/on its way|pending/.test(text)) return 'onItsWay';
  return 'freeToSpend';
};

const itemMatcher = createOptionMatcher<
  ReturnType<typeof listItemNames>[number]
>({ names: (item) => [item.name], foldPlurals: true });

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

const REFUSALS = new Set(['cantAdvice', 'cantMove', 'cantChange', 'meaning']);

const isOffered = (topicId: string, facts: AskFacts) =>
  ASK_TOPICS.some(
    (topic) => topic.id === topicId && topic.levels.includes(facts.level),
  );

/** Which prepared topic a typed question means, by rules alone; null when none is clear. */
export function routeQuestion(
  text: string,
  facts: AskFacts,
  screen: AskScreen,
): AskRoute | null {
  const amountCents = readAmount(text);
  const words = toComparable(text.replace(/[’']/g, ''))
    .split(' ')
    .filter(Boolean);
  const found = findItem(words, facts);
  const itemId = found?.item.id ?? null;
  const rest = (found?.rest ?? words).map(fixWord).join(' ');
  const params = { ...NO_PARAMS, amountCents, itemId };
  const matches = RULES.filter(
    (entry) => entry.pattern.test(rest) && isOffered(entry.topicId, facts),
  ).sort((a, b) => b.score - a.score);
  const [best] = matches;
  const toRoute = (topicId: string, score: number, word: AskWord | null) => ({
    topicId,
    score,
    params: { ...params, word },
  });

  if (best && REFUSALS.has(best.topicId))
    return toRoute(
      best.topicId,
      best.score,
      best.topicId === 'meaning' ? readWord(rest) : null,
    );
  if (amountCents !== null && AFFORD.test(rest))
    return toRoute('afford', 80, null);
  if (found) {
    const { kind } = found.item;
    if (kind === 'card' && /\b(due|owe)\b/.test(rest))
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

const offeredTopics = (facts: AskFacts) =>
  ASK_TOPICS.filter((topic) => topic.levels.includes(facts.level));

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

/** Up to three questions with a real answer now, the most pressing first, never one just asked. */
export function suggestQuestions(
  screen: AskScreen,
  facts: AskFacts,
  asked: readonly string[],
): AskTopic[] {
  const ranked = offeredTopics(facts)
    .filter((topic) => !asked.includes(topic.id))
    .map((topic) => ({ topic, urgency: topic.urgency(facts) }))
    .filter(
      ({ topic, urgency }) =>
        urgency > 0 && topic.answer(facts, NO_PARAMS)?.missing === null,
    )
    .sort((a, b) => b.urgency - a.urgency);
  const onScreen = ranked.filter(({ topic }) => topic.screens.includes(screen));
  // Something urgent leads from any screen; the rest are the screen's own.
  const urgent = ranked.filter(({ urgency }) => urgency >= 70);
  const picked = [...urgent, ...onScreen, ...ranked]
    .map(({ topic }) => topic)
    .filter((topic, index, all) => all.indexOf(topic) === index);
  return picked.slice(0, SUGGESTED);
}
