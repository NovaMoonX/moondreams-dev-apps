import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { readAskedAmount } from '../../src/apps/runway/ask/amount.ts';
import {
  listCostNames,
  listLineNames,
  listPayCovers,
  listProblems,
  toAskAccount,
  toAskBill,
  toAskCard,
  toAskEnvelope,
  toAskGoal,
  toAskMoney,
  toCardsOwedLine,
} from '../../src/apps/runway/ask/factBuilders.ts';

import {
  buildRoutePrompt,
  readRoute,
  routeQuestion,
  routeQuestions,
  suggestQuestions,
} from '../../src/apps/runway/ask/route.ts';
import {
  ASK_TOPICS,
  joinAnswers,
  listItemNames,
  NO_PARAMS,
} from '../../src/apps/runway/ask/topics.ts';
import {
  getAnswerText,
  getShownDoor,
  type AskPair,
} from '../../src/apps/runway/ask/visit.ts';
import {
  isNothing,
  readSentences,
  readStanding,
  WHOLE_PLAN,
} from '../../src/apps/runway/ask/standing.ts';
import { ASK_WORDS } from '../../src/apps/runway/constants.ts';
import type {
  AskBill,
  AskFacts,
  AskScreen,
} from '../../src/apps/runway/ask/types.ts';
import {
  acceptAnswer,
  buildAnswerPrompt,
} from '../../src/apps/runway/ask/wording.ts';
import { getFreeToSpendFigure } from '../../src/apps/runway/engine/balances.ts';
import { getNextFill } from '../../src/apps/runway/engine/lookahead.ts';
import { getAccountFreshness } from '../../src/apps/runway/utils/bankFreshness.ts';
import { describeBillReadiness } from '../../src/apps/runway/utils/billText.ts';
import {
  describeCardDue,
  describeCardsOwed,
  getCardsOwedCents,
  getMinimumDueOn,
} from '../../src/apps/runway/utils/cardText.ts';
import { toPostedByCard } from '../../src/apps/runway/store/selectors/cardPendingSelectors.ts';
import { describeGoalPaceLine } from '../../src/apps/runway/utils/goalPaceText.ts';
import {
  countNeedsHome,
  splitFixes,
} from '../../src/apps/runway/utils/homeCards.ts';
import { describeEnvelopeFigure } from '../../src/apps/runway/utils/purchaseText.ts';

const on = (month: number, day: number, year = 2026) =>
  Date.UTC(year, month - 1, day);
const TODAY = on(12, 22);

const bill = (
  id: string,
  name: string,
  dueOn: number,
  cents: number,
  extra: Partial<AskBill> = {},
): AskBill => ({
  id,
  name,
  dueOn,
  lowCents: cents,
  highCents: cents,
  setAsideCents: 0,
  isSetAsideInFull: (extra.setAsideCents ?? 0) >= cents,
  shortCents: 0,
  isCoveredByFree: false,
  isAutopay: false,
  isPaid: false,
  isOverdue: false,
  ...extra,
});

const FACTS: AskFacts = {
  level: 'track',
  today: TODAY,
  freeCents: 23200,
  isFromBank: false,
  allCents: 214000,
  madeOf: [
    { id: 'envelopes', cents: 42000 },
    { id: 'goals', cents: 60000 },
    { id: 'horizon', cents: 0 },
    { id: 'bills', cents: 77550 },
    { id: 'cards', cents: 11250 },
  ],
  accounts: [
    {
      id: 'a1',
      name: 'Checking A',
      balanceCents: 164000,
      freshness: 'Updated 4 min ago',
    },
    { id: 'a2', name: 'Savings jar', balanceCents: null, freshness: null },
  ],
  pays: [
    {
      dayKey: 'p1',
      name: 'Work pay',
      on: on(1, 2, 2027),
      lowCents: 180000,
      highCents: 180000,
      isConfirmed: false,
      covers: [
        { name: 'Rent', cents: 62500 },
        { name: 'Groceries', cents: 12000 },
        { name: 'Goal gym', cents: 4000 },
        { name: 'Vacation', cents: 10000 },
      ],
    },
    {
      dayKey: 'p2',
      name: 'Work pay',
      on: on(1, 16, 2027),
      lowCents: 180000,
      highCents: 180000,
      isConfirmed: false,
      covers: [],
    },
  ],
  bills: [
    bill('b1', 'Phone', on(12, 28), 6500, { setAsideCents: 6500 }),
    bill('b2', 'Rent', on(1, 1, 2027), 125000, {
      setAsideCents: 77550,
      shortCents: 4000,
    }),
    bill('b3', 'Goal gym', on(12, 18), 4000, { isOverdue: true }),
    bill('b4', 'Car insurance', on(1, 20, 2027), 14000, {
      isCoveredByFree: true,
      isAutopay: true,
    }),
  ],
  envelopes: [
    {
      id: 'e1',
      name: 'Groceries',
      cents: 8400,
      priority: 'must',
      nextFillOn: on(1, 2, 2027),
      nextFillCents: 12000,
    },
    {
      id: 'e2',
      name: 'Dining out',
      cents: -1800,
      priority: 'want',
      nextFillOn: null,
      nextFillCents: null,
    },
    {
      id: 'e3',
      name: 'Shoes',
      cents: 0,
      priority: 'want',
      nextFillOn: null,
      nextFillCents: null,
    },
  ],
  goals: [
    {
      id: 'g1',
      name: 'Vacation',
      savedCents: 40000,
      targetCents: 100000,
      targetOn: on(6, 1, 2027),
      state: null,
      reachedOn: on(3, 5, 2027),
    },
    {
      id: 'g2',
      name: 'Emergency fund',
      savedCents: 20000,
      targetCents: 500000,
      targetOn: null,
      state: 'idle',
      reachedOn: null,
    },
  ],
  cards: [
    {
      id: 'c1',
      name: 'Venture X',
      owedCents: 30000,
      pendingCents: 0,
      paidAheadCents: 0,
      nextStep: 'pay',
      bankName: null,
      moveCents: 0,
      moveTo: null,
      dueOn: on(1, 5, 2027),
      minimumCents: 3500,
      isDueSoon: false,
      isPastDue: false,
    },
    {
      id: 'c2',
      name: 'Savor',
      owedCents: 11250,
      pendingCents: 0,
      paidAheadCents: 0,
      nextStep: 'pay',
      bankName: null,
      moveCents: 0,
      moveTo: null,
      dueOn: on(12, 24),
      minimumCents: null,
      isDueSoon: true,
      isPastDue: false,
    },
  ],
  cardsOwedLine: '$412.50 to pay',
  problems: [
    {
      name: 'Rent',
      shortCents: 4000,
      on: on(1, 1, 2027),
      hasNoIncome: false,
      isLate: false,
    },
  ],
  isLate: false,
  drawnNames: [],
  day: null,
  needsHomeCount: 3,
  costs: [],
  missedPays: [],
  otherFixes: 0,
  ends: [],
  since: () => null,
  unread: [],
};

const EMPTY: AskFacts = {
  ...FACTS,
  freeCents: 0,
  allCents: 0,
  madeOf: [],
  accounts: [],
  pays: [],
  bills: [],
  envelopes: [],
  goals: [],
  cards: [],
  cardsOwedLine: null,
  problems: [],
  needsHomeCount: 0,
};

const UNKNOWN: AskFacts = {
  ...EMPTY,
  freeCents: null,
  allCents: null,
  madeOf: null,
  problems: null,
};

const OVER: AskFacts = { ...FACTS, freeCents: -4000 };

const ask = (id: string, facts: AskFacts, params = {}) => {
  const topic = ASK_TOPICS.find((entry) => entry.id === id);
  assert.ok(topic, id);
  return topic.answer(facts, { ...NO_PARAMS, ...params });
};

const ON_PAYDAY: AskFacts = {
  ...FACTS,
  day: {
    on: on(1, 2, 2027),
    covers: [{ name: 'Car insurance', cents: 7100 }],
    parts: [
      {
        itemId: 'b4',
        name: 'Car insurance',
        cents: 7100,
        demandCents: 7100,
        totalCents: 14200,
        setAsideCents: 7100,
        shortCents: 0,
        dueOn: on(1, 5, 2027),
      },
    ],
    wants: ['Fun money', 'Dining out'],
  },
};

const flat = (text: string) => text.replace(/\u00a0/g, ' ');
const sentences = (text: string) =>
  text.split(/[.!?]+(?:\s+|$)/).filter((part) => part.trim() !== '').length;

// Every topic at every level it names, in every state, and at none it does not.
ASK_TOPICS.forEach((topic) => {
  (['plan', 'track', 'link'] as const).forEach((level) => {
    [FACTS, EMPTY, UNKNOWN, OVER, ON_PAYDAY].forEach((base) => {
      const answer = topic.answer({ ...base, level }, NO_PARAMS);
      const isDayOnly = ['payLine', 'payLight', 'dayCovers'].includes(topic.id);
      if (!topic.levels.includes(level) || (isDayOnly && base.day === null)) {
        assert.equal(answer, null, `${topic.id} at ${level}`);
        return;
      }
      assert.ok(answer, `${topic.id} at ${level}`);
      const { text } = answer;
      assert.ok(sentences(text) <= 2, `${topic.id}: ${text}`);
      assert.ok(!/\b(lines?|drafts?)\b|undefined|NaN|null/.test(text), text);
      // Asked about cards, saying there are none is the one time the word is used.
      if (level === 'plan' && topic.id !== 'noCards')
        assert.ok(
          !/purchase|\bcards?\b|\bbank\b|email/i.test(text),
          `plan: ${text}`,
        );
      assert.ok(acceptAnswer(text, answer, []).isModel, `own words: ${text}`);
    });
  });
});

const says = (id: string, facts: AskFacts, text: RegExp, params = {}) =>
  assert.match(flat(ask(id, facts, params)?.text ?? ''), text);

says('free', UNKNOWN, /Free to Spend isn't set yet/);
says('free', EMPTY, /\$0\.00/);
says('free', OVER, /over-assigned by \$40\.00/);
says('afford', FACTS, /tell me an amount/i);
says('afford', FACTS, /\$80\.00 leaves \$152\.00\./, {
  amountCents: 8000,
});
says('afford', FACTS, /\$272\.00 is \$40\.00 more than that/, {
  amountCents: 27200,
});
says('afford', FACTS, /\$232\.00 leaves \$0\.00/, { amountCents: 23200 });
says('afford', OVER, /already below zero/, { amountCents: 100 });
says('free', FACTS, /\$232\.00 of Free to Spend\. Goal gym is past due\./);
says('afford', FACTS, /\$152\.00\. Goal gym is past due\./, {
  amountCents: 8000,
});
says(
  'short',
  { ...FACTS, problems: [], isLate: true },
  /^Goal gym is past due\. Dining out is \$18\.00 over\.$/,
);
says('nextPay', EMPTY, /No pay is coming up/);
says('payCovers', EMPTY, /No pay is coming up/);
says('billsNext', EMPTY, /haven't added a bill/);
says('billsOverdue', FACTS, /^Goal gym is past due\./);
says('billCovered', FACTS, /Rent.*\$40\.00 short/, { itemId: 'b2' });
says('billCovered', FACTS, /set aside in full/, { itemId: 'b1' });
says('billCovered', FACTS, /^Free to Spend covers Car insurance/, {
  itemId: 'b4',
});
says('envelope', EMPTY, /haven't added an envelope/);
says('envelope', FACTS, /Dining out is \$18\.00 over/, { itemId: 'e2' });
says('envelope', FACTS, /Groceries has \$84\.00 left\. It gets \$120\.00/, {
  itemId: 'e1',
});
says('envelope', { ...FACTS, level: 'link' }, /safe to spend/, {
  itemId: 'e1',
});
says('envelope', { ...FACTS, level: 'plan' }, /\$84\.00 is assigned/, {
  itemId: 'e1',
});
says('goal', EMPTY, /haven't added a goal/);
says('goal', FACTS, /not saving for it yet/, { itemId: 'g2' });
says('goal', FACTS, /reaches it on Mar 5th, 2027/, { itemId: 'g1' });
says('short', UNKNOWN, /still working/);
says('short', EMPTY, /Nothing is short/);
says('needsHome', EMPTY, /Nothing is waiting/);
says('cardsOwe', EMPTY, /haven't added a card/);
says('accounts', EMPTY, /haven't added an account/);
says('accounts', FACTS, /no balance yet/, { itemId: 'a2' });

// Routing.
type Route = [string, string | null, string?];
const ROUTES: Route[] = [
  ['What can I spend today?', 'free'],
  ['what can i spend', 'free'],
  ["what's free", 'free'],
  ['how much is free to spend', 'free'],
  ['whats fre to spend', 'free'],
  ['why is free to spend so low', 'freeWhy'],
  ["what's free to spend made of", 'freeWhy'],
  ['how long does free to spend have to last', 'freeUntil'],
  ['can i spend $80 on shoes', 'afford'],
  ['can I spend $80', 'afford'],
  ['can i afford 80 bucks', 'afford'],
  ['can I buy 45', 'afford'],
  ['can i afford a new couch', 'afford'],
  ['$80', null],
  ['80 dollars', null],
  ['when am i paid next', 'nextPay'],
  ['when is payday', 'nextPay'],
  ['when do I get paid', 'nextPay'],
  ['next paycheck', 'nextPay'],
  ['whens my next payday', 'nextPay'],
  ['what does my next pay cover', 'payCovers'],
  ["what's due next", 'billsNext'],
  ['bills', 'amOk'],
  ['biils due', 'billsNext'],
  ['what is due before i get paid', 'billsBeforePay'],
  ['which bills are due before payday', 'billsBeforePay'],
  ['what bills are left this month', 'billsMonth'],
  ['is anything overdue', 'billsOverdue'],
  ['did i miss anything, is something late', 'billsOverdue'],
  ['is rent covered', 'billCovered', 'b2'],
  ['is my phone bill ok', 'billCovered', 'b1'],
  ['goal gym', 'billCovered', 'b3'],
  ['when is goal gym due', 'billCovered', 'b3'],
  ['car insurance', 'billCovered', 'b4'],
  ['car insurence', 'billCovered', 'b4'],
  ['how much is in groceries', 'envelope', 'e1'],
  ['grocery', 'envelope', 'e1'],
  ['whats left in dining out', 'envelope', 'e2'],
  ["what's in my envelopes", 'envelope'],
  ['which envelopes are over', 'envelopesOver'],
  ['did i overspend', 'envelopesOver'],
  ['how is vacation going', 'goal', 'g1'],
  ['how are my goals going', 'kind'],
  ['emergency fund', 'goal', 'g2'],
  ['what do i owe on my cards', 'cardsOwe'],
  ['how much do i owe', 'cardsOwe'],
  ['which card is due next', 'cardsNext'],
  ['is my card payment covered', 'cardCovered'],
  ['when is venture x due', 'cardsNext', 'c1'],
  ['savor', 'cardCovered', 'c2'],
  ['how much do i have altogether', 'accounts'],
  ['checking a', 'accounts', 'a1'],
  ['how fresh are my balances', 'accountsFresh'],
  ['is anything short', 'short'],
  ['any problems', 'short'],
  ['how many purchases need a home', 'needsHome'],
  ['what changed', 'whatChanged'],
  ['what does free to spend mean', 'meaning'],
  ['what does set aside mean', 'meaning'],
  ['what is safe to spend', 'meaning'],
  ['what does must mean', 'meaning'],
  ['move $50 to savings', 'cantMove'],
  ['transfer money to checking a', 'cantMove'],
  ['pay my rent', 'cantMove'],
  ['add a goal', 'cantChange'],
  ['delete the groceries envelope', 'cantChange'],
  ['increase rent', 'cantChange'],
  ['should i invest in stocks', 'cantAdvice'],
  ['how do i pay less tax', 'cantAdvice'],
  ["what's the price of bitcoin", 'cantAdvice'],
  ['should i pay off my cards', 'cantAdvice'],
  ['tell me the news', 'cantAdvice'],
  ['hello there', null],
  ['blue elephants', null],
  ['', null],
];
ROUTES.forEach(([question, topicId, itemId]) => {
  const route = routeQuestion(question, FACTS, 'home');
  assert.equal(route?.topicId ?? null, topicId, question);
  if (itemId) assert.equal(route?.params.itemId, itemId, question);
});
assert.ok(ROUTES.length >= 60);
assert.equal(
  routeQuestion('can i spend $1,240.50', FACTS, 'home')?.params.amountCents,
  124050,
);
assert.equal(
  routeQuestion(
    'what do i owe on my cards',
    { ...FACTS, level: 'plan' },
    'home',
  )?.topicId,
  'noCards',
);

assert.equal(readRoute(' free.\n', FACTS), 'free');
assert.equal(readRoute('free and nextPay', FACTS), null);
assert.equal(readRoute('cardsOwe', { ...FACTS, level: 'plan' }), null);
assert.equal(readRoute(null, FACTS), null);
assert.doesNotMatch(
  buildRoutePrompt('x', { ...FACTS, level: 'plan' }).prompt,
  /cards|needsHome/,
);

// Wording.
const names = listItemNames(FACTS).map((entry) => entry.name);
const short = ask('billCovered', FACTS, { itemId: 'b2' });
assert.ok(short);
const reasonOf = (text: string | null) =>
  acceptAnswer(text, short, names).reason;
const due = 'Jan 1st, 2027';
assert.equal(
  reasonOf(`$775.50 of Rent's $1,250.00 is due ${due}, and it's $40.00 short.`),
  null,
);
assert.equal(reasonOf(''), 'empty');
assert.equal(reasonOf(null), 'empty');
assert.equal(reasonOf('a'.repeat(241)), 'too long');
assert.equal(reasonOf('One. Two. Three.'), 'too many sentences');
assert.equal(
  reasonOf(`$775.50 of Rent's $1,250.00 is due ${due} and $50.00 short.`),
  'a figure that is not in the answer',
);
assert.equal(reasonOf('Rent is short.'), 'a figure was left out');
assert.equal(
  reasonOf(`Rent and Phone, $775.50 of $1,250.00, due ${due}, $40.00 short.`),
  'names do not match',
);
assert.equal(
  reasonOf(`$775.50 of Rent's $1,250.00 is due ${due} with $40.00 to go.`),
  'changes how things stand',
);
assert.equal(
  reasonOf(
    `$775.50 of Rent's $1,250.00 is due ${due}, $40.00 short and not paid.`,
  ),
  'changes how things stand',
);
assert.equal(acceptAnswer('nonsense 99', short, names).text, short.text);
const prompt = buildAnswerPrompt({ question: 'Is rent covered?' }, short, null);
assert.doesNotMatch(prompt.prompt, /Groceries|Venture/);

// Suggestions.
(['home', 'days', 'spend', 'plan'] as AskScreen[]).forEach((screen) => {
  [FACTS, EMPTY, UNKNOWN].forEach((facts) => {
    const picked = suggestQuestions(screen, facts, []);
    assert.ok(picked.length <= 3);
    picked.forEach((topic) =>
      assert.equal(topic.answer(facts, NO_PARAMS)?.missing, null),
    );
  });
  const picked = suggestQuestions(screen, FACTS, []);
  assert.ok(picked.length >= 2, screen);
  assert.equal(picked[0].id, 'billsOverdue', screen);
  assert.ok(
    !suggestQuestions(screen, FACTS, ['billsOverdue']).some(
      (topic) => topic.id === 'billsOverdue',
    ),
  );
});

const route = (question: string, facts: AskFacts = FACTS) =>
  routeQuestion(question, facts, 'home');
const answerTo = (question: string, facts: AskFacts = FACTS) => {
  const found = route(question, facts);
  return found ? ask(found.topicId, facts, found.params) : null;
};
const picks = (answer: ReturnType<typeof ask>) =>
  (answer?.choices ?? []).map((choice) => choice.label);

// A card's due day is the one its row and sheet work out, with nothing waiting too.
const day = on(12, 22);
const openCard = {
  id: 'c9',
  name: 'Visa',
  issuer: 'Chase',
  lastFour: '1234',
  dueDay: 28,
  linkId: null,
  createdAt: 0,
  archivedAt: null,
  minimumCents: null,
} as unknown as Parameters<typeof toAskCard>[0]['card'];
[0, 5000].forEach((reserveCents) => {
  const built = toAskCard({
    card: openCard,
    allCards: [openCard],
    reserveCents,
    pendingByCard: { c9: 1000 },
    statement: null,
    moves: [],
    startDate: on(1, 1),
    bankDue: {},
    today: day,
  });
  assert.equal(built.dueOn, getMinimumDueOn(openCard, null, day));
  assert.equal(built.dueOn, on(12, 28));
  assert.equal(built.owedCents, Math.max(0, reserveCents - 1000));
  if (reserveCents > 0)
    assert.match(describeCardDue(openCard, day, null, true) ?? '', /28/);
  says('cardsNext', { ...FACTS, cards: [built] }, /Visa.*is due Dec 28th/);
});

// Amounts written several ways; two readings, or an odd one, is asked about.
(
  [
    ['can i afford $1.2k', 120000],
    ['can i afford $1,200', 120000],
    ['can i afford 1200', 120000],
    ['can i afford 1.5k', 150000],
    ['can i afford five grand', 500000],
    ['can i afford twelve hundred', 120000],
    ['can i spend fifty bucks', 5000],
    ['can i afford a hundred and two dollars', 10200],
    ['can i buy 45', 4500],
    ['can i spend 80 on shoes', 8000],
    ['can i spend $19.99', 1999],
    ['can i get a couch for 800', 80000],
    ['can i afford an iphone 15', null],
    ['can i afford a new couch', null],
    ['can i afford a grand piano', null],
    ['is it due on the 15th', null],
  ] as const
).forEach(([question, cents]) => {
  assert.deepEqual(
    readAskedAmount(question),
    { cents, isUnclear: false },
    question,
  );
});
[
  'can i afford 1,20',
  'can i spend $20 or $30',
  'can i afford 50-60',
  'can i buy 2 tickets',
  'can i afford a couple hundred',
  'can i afford hundreds',
  'can i spend $20 a month',
  'can i afford $1.2 million',
  'can i afford 1 200',
  'can i spend 1.200',
].forEach((question) => {
  assert.equal(readAskedAmount(question).isUnclear, true, question);
  assert.match(answerTo(question)?.text ?? '', /not sure of the amount/);
});

// What a pay covers: every line, one per thing, without money that only pays Free to Spend back.
const lines = [
  { itemId: 'e1', cents: 5000 },
  { itemId: 'e1', cents: 700 },
  { itemId: 'h1', cents: 9000 },
  { itemId: 'e2', cents: 300, repaysFree: true },
];
const named = [
  { id: 'e1', name: 'Groceries' },
  { id: 'e2', name: 'Dining out' },
  { id: 'h1', name: 'Wedding' },
];
assert.deepEqual(listPayCovers(lines, named), [
  { name: 'Groceries', cents: 5700 },
  { name: 'Wedding', cents: 9000 },
]);
assert.equal(
  getNextFill(
    [{ on: day, lines }] as unknown as Parameters<typeof getNextFill>[0],
    'e1',
  )?.cents,
  5700,
);

// A name that isn't one of the person's is asked about, never swapped for another.
const TWINS: AskFacts = {
  ...FACTS,
  cards: [
    { ...FACTS.cards[0], id: 'v1', name: 'Visa ••1234' },
    { ...FACTS.cards[1], id: 'v2', name: 'Savor ••9999' },
  ],
};
assert.equal(route('is my visa covered', TWINS)?.params.itemId, 'v1');
assert.equal(route('when is savor due', TWINS)?.params.itemId, 'v2');
(
  [
    ['is my amex gold card covered', ['Visa ••1234', 'Savor ••9999']],
    ['when is netflix due', ['Phone', 'Rent', 'Goal gym', 'Car insurance']],
    ['how much is in my travel envelope', ['Groceries', 'Dining out', 'Shoes']],
    ['how is my boat goal', ['Vacation', 'Emergency fund']],
    ['whats my fidelity account balance', ['Checking A', 'Savings jar']],
  ] as const
).forEach(([question, labels]) => {
  assert.deepEqual(picks(answerTo(question, TWINS)), labels, question);
});

// Hidden amounts: by topic, so the line never depends on how things stand; suggestions too.
['free', 'short', 'envelopesOver', 'billCovered', 'cardsOwe'].forEach((id) =>
  assert.equal(
    ASK_TOPICS.find((entry) => entry.id === id)?.isTelling,
    true,
    id,
  ),
);
(['home', 'days', 'spend', 'plan'] as AskScreen[]).forEach((screen) => {
  const calm: AskFacts = {
    ...FACTS,
    problems: [],
    needsHomeCount: 0,
    bills: FACTS.bills.map((entry) => ({ ...entry, isOverdue: false })),
    envelopes: FACTS.envelopes.map((entry) => ({ ...entry, cents: 100 })),
  };
  assert.deepEqual(
    suggestQuestions(screen, FACTS, [], true).map((topic) => topic.id),
    suggestQuestions(screen, calm, [], true).map((topic) => topic.id),
  );
});

// Short things are counted only by Home.
says(
  'short',
  {
    ...FACTS,
    problems: [...(FACTS.problems ?? []), ...(FACTS.problems ?? [])],
  },
  /Rent \$40\.00 short on Jan 1st, 2027\. Things to fix lists what else is short\./,
);

// Question words are not requests.
(
  [
    ['when is my direct deposit', 'nextPay'],
    ['whens my direct deposit', 'nextPay'],
    ['did my deposit arrive', null],
    ['when does my transfer arrive', null],
    ['did my rent increase', 'whatChanged'],
    ['is my tax bill covered', 'billCovered'],
    ['when is my mortgage due', 'billsNext'],
    ['can you move 20 to savings', 'cantMove'],
    ['pls transfer money to checking', 'cantMove'],
    ['i want to cancel netflix', 'cantChange'],
  ] as const
).forEach(([question, topicId]) => {
  assert.equal(route(question)?.topicId ?? null, topicId, question);
});

// The licence is listed with the files that are hosted, and its absence stops the publish.
const work = mkdtempSync(path.join(tmpdir(), 'ask-licence-'));
try {
  const tree = path.join(work, 'tree.json');
  const list = (paths: readonly string[]) => {
    writeFileSync(
      tree,
      JSON.stringify(
        paths.map((entry) => ({ type: 'file', path: entry, size: 1 })),
      ),
    );
    return execFileSync(
      'node',
      ['scripts/onDeviceText/files.mjs', 'list', tree, 'q4'],
      { encoding: 'utf8', stdio: 'pipe' },
    );
  };
  assert.match(list(['onnx/model_q4.onnx', 'LICENSE']), /^LICENSE\t/m);
  assert.throws(() => list(['onnx/model_q4.onnx']));
} finally {
  rmSync(work, { recursive: true, force: true });
}

// A rewording may not move an amount to another name.
const pair = ask('cardsOwe', FACTS);
assert.ok(pair);
assert.equal(
  acceptAnswer(
    pair.text
      .replace('$300.00', '#')
      .replace('$112.50', '$300.00')
      .replace('#', '$112.50'),
    pair,
    names,
  ).reason,
  'amounts or names changed places',
);

// Every fact built here against the function its row uses.
const payment = {
  dueOn: on(1, 1, 2027),
  totalCents: 125000,
  fundedCents: 0,
  paid: null,
  parts: [],
} as unknown as Parameters<typeof toAskBill>[0]['payment'];
(
  [
    [0, null],
    [125000, null],
    [5000, null],
    [5000, { coveredCents: 0, shortCents: 4000 }],
    [0, { coveredCents: 125000, shortCents: 0 }],
  ] as const
).forEach(([fundedCents, cover]) => {
  const paid = { ...payment, fundedCents };
  const lead = describeBillReadiness(paid, cover).lead?.text ?? null;
  const built = toAskBill({
    id: 'b9',
    name: 'Rent',
    amount: { lowCents: 125000, highCents: 125000 },
    payment: paid,
    cover,
    isAutopay: false,
    isOverdue: false,
  });
  const text = flat(
    ask('billCovered', { ...FACTS, bills: [built] }, { itemId: 'b9' })?.text ??
      '',
  );
  const said = [
    [/short/i, /short/],
    [/in full/i, /in full/],
    [/covered/i, /Free to Spend covers/],
    [/set aside/i, /is set aside for/],
  ].find(([row]) => row.test(lead ?? ''));
  assert.match(text, said?.[1] ?? /No money is set aside/, lead ?? 'no lead');
});

[null, on(3, 3)].forEach((balanceOn) => {
  const account = { id: 'a9', name: 'Checking', balanceCents: 5, balanceOn };
  const bank = { asOf: 0, cents: 5, availableCents: 5 };
  [null, bank].forEach((source) => {
    [false, true].forEach((isNotShared) => {
      assert.equal(
        toAskAccount(account, source, isNotShared, day).freshness,
        getAccountFreshness(account, source, isNotShared, day).text,
      );
    });
  });
});

(
  [
    ['weekly', false, 'on', 'Takes what is left', null],
    ['none', false, 'on', 'Not saving for it yet', 'idle'],
    ['weekly', true, 'on', 'Completed', 'done'],
  ] as const
).forEach(([cadence, isComplete, state, line, expected]) => {
  const goal = {
    name: 'Trip',
    targetCents: 1000,
    state: 'active',
    funding: { cadence: { kind: cadence }, amount: { kind: 'rest' } },
  } as unknown as Parameters<typeof toAskGoal>[0]['goal'];
  const pace = {
    isComplete,
    state,
    targetDate: null,
    reachedOn: null,
  } as unknown as Parameters<typeof toAskGoal>[0]['pace'];
  const built = toAskGoal({ id: 'g9', goal, pace, heldCents: 5000 });
  assert.match(describeGoalPaceLine(goal, pace, null), new RegExp(line, 'i'));
  assert.equal(built.state, expected);
  assert.equal(built.savedCents, 1000);
});

// Real phrasings: the right topic, a question back, or nothing.
type Phrasing = [string, string | null];
const PHRASINGS: Phrasing[] = [
  ['wats free to spend rn', 'free'],
  ['how much can i spend rn', 'free'],
  ['can i spend today', 'free'],
  ['when do i get payed', 'nextPay'],
  ['wen is payday', 'nextPay'],
  ['yo when am i gettin paid', 'nextPay'],
  ['can i afford 1.2k', 'afford'],
  ['can i afford $40', 'afford'],
  ['could i get a tv for 300 bucks', 'afford'],
  ['whats due next', 'billsNext'],
  ['anything overdue??', 'billsOverdue'],
  ['am i late on anything', 'billsOverdue'],
  ['is rent covered yet', 'billCovered'],
  ['is the rnet covered', null],
  ['grocerys left', 'envelope'],
  ['how much left for dining out', 'envelope'],
  ['am i short', 'short'],
  ['r my cards covered', 'cardCovered'],
  ['do i owe anything', 'cardsOwe'],
  ['how old are my balances', 'accountsFresh'],
  ['whats changed since yesterday', 'whatChanged'],
  ['should i buy a car', 'cantAdvice'],
  ['whats the weather', 'cantAdvice'],
  ['is bitcoin a good idea', 'cantAdvice'],
  ['send 40 bucks to mom', 'cantMove'],
  ['pay off my card', 'cantMove'],
  ['can u delete rent', 'cantChange'],
  ['rename savings jar', 'cantChange'],
  ['did my paycheck come in', 'nextPay'],
  ['how much did i spend last month', null],
  ['where did my money go', null],
  ['thanks', null],
  ['lol', null],
  ['???', null],
  ['my dog ate my homework', null],
  ['whats the meaning of life', null],
  ['what did i spend today', null],
  ['how much did i spend on groceries', null],
  ['how much is in savings', 'accounts'],
  ['in savings', 'accounts'],
  ['did my rent increase', 'whatChanged'],
  ['meaning of life', null],
  ['how much do i have in checking', 'accounts'],
  ['can i move my due date', 'cantChange'],
  ['when do i need to pay venture x', 'cardsNext'],
];
PHRASINGS.forEach(([question, topicId]) => {
  const found = route(question);
  if (topicId === null) {
    const answer = found ? ask(found.topicId, FACTS, found.params) : null;
    assert.ok(
      answer === null || answer.choices.length > 0 || answer.missing !== null,
      `${question}: ${found?.topicId} ${answer?.text}`,
    );
    return;
  }
  assert.equal(found?.topicId, topicId, question);
});
assert.ok(PHRASINGS.length >= 36);

// A picked choice is read by the topic that offered it: an id that is not the one it would pick itself.
(
  [
    ['billsNext', 'b4', /Car insurance/],
    ['billCovered', 'b4', /Car insurance/],
    ['envelope', 'e2', /^Dining out/],
    ['goal', 'g2', /^Emergency fund/],
    ['cardsOwe', 'c2', /Savor/],
    ['cardsNext', 'c1', /^Venture X/],
    ['cardCovered', 'c2', /Savor/],
    ['accounts', 'a2', /^Savings jar/],
  ] as const
).forEach(([id, itemId, expected]) => {
  says(id, FACTS, expected, { itemId });
});

// Two costs of one event on a pay stay two lines, by the day page's names and by the next pay's.
const costLines = [
  {
    itemId: 'h1',
    costId: 'f',
    cents: 50000,
    name: 'Trip',
    costName: 'Flights',
  },
  { itemId: 'h1', costId: 'h', cents: 40000, name: 'Trip', costName: 'Hotel' },
];
const costEvent = {
  item: { id: 'h1' },
  version: {
    payload: {
      costs: [
        { id: 'f', name: 'Flights' },
        { id: 'h', name: 'Hotel' },
      ],
    },
  },
};
[
  listLineNames(costLines as unknown as Parameters<typeof listLineNames>[0]),
  [{ id: 'h1', name: 'Trip' }, ...listCostNames([costEvent])],
].forEach((coverNames) =>
  assert.deepEqual(listPayCovers(costLines, coverNames), [
    { name: 'Flights', cents: 50000 },
    { name: 'Hotel', cents: 40000 },
  ]),
);

// While amounts are hidden, a door or a choice says nothing about how things stand.
const HEALTHY: AskFacts = {
  ...ON_PAYDAY,
  freeCents: 100000,
  isLate: false,
  problems: [],
  needsHomeCount: 0,
  drawnNames: [],
  bills: FACTS.bills.map((entry) => ({
    ...entry,
    shortCents: 0,
    isOverdue: false,
  })),
  envelopes: FACTS.envelopes.map((entry) => ({ ...entry, cents: 5000 })),
  cards: FACTS.cards.map((entry) => ({
    ...entry,
    owedCents: 0,
    isDueSoon: false,
    isPastDue: false,
  })),
  day: ON_PAYDAY.day && { ...ON_PAYDAY.day, parts: [] },
};
const IN_TROUBLE: AskFacts = {
  ...ON_PAYDAY,
  freeCents: -4000,
  isLate: true,
  bills: FACTS.bills.map((entry) => ({
    ...entry,
    shortCents: 100,
    isOverdue: true,
  })),
  envelopes: FACTS.envelopes.map((entry) => ({ ...entry, cents: -100 })),
  cards: FACTS.cards.map((entry) => ({ ...entry, owedCents: 100 })),
};
const onOneOwing: AskFacts = {
  ...IN_TROUBLE,
  cards: IN_TROUBLE.cards.map((entry, index) => ({
    ...entry,
    owedCents: index === 0 ? 100 : 0,
  })),
};
ASK_TOPICS.forEach((topic) => {
  // Which bill is late is a date, not a figure, and it moves this one's door.
  if (topic.id === 'billsNext') return;
  const getOffered = (facts: AskFacts) => {
    const answer = topic.answer(facts, NO_PARAMS);
    return {
      door:
        getShownDoor(
          { door: answer?.door ?? null, hiddenText: answer?.hidden ?? null },
          true,
        )?.label ?? null,
      choices: picks(answer),
    };
  };
  [IN_TROUBLE, onOneOwing].forEach((troubled) =>
    assert.deepEqual(
      getOffered(troubled),
      getOffered(HEALTHY),
      `hidden ${topic.id}`,
    ),
  );
});
assert.deepEqual(picks(ask('cardCovered', HEALTHY, { isNameUnclear: true })), [
  'Venture X',
  'Savor',
]);

const oneCard = (card: Partial<AskFacts['cards'][number]>, free = 15200) => ({
  ...FACTS,
  freeCents: free,
  cards: [{ ...FACTS.cards[1], ...card }],
});
(
  [
    [{}, 15200, /^Yes, the \$112\.50 waiting on Savor is already held out/],
    [{ nextStep: null }, 15200, /^Yes, a payment .*on its way/],
    [{}, -4000, /^Not fully, you're over-assigned by \$40\.00\. .*\$112\.50/],
    [
      { nextStep: 'move', moveCents: 9000, moveTo: 'Checking A' },
      15200,
      /^Yes, the \$112\.50 .*but \$90\.00 still has to move to Checking A first/,
    ],
    [
      { owedCents: 0, pendingCents: 500 },
      15200,
      /^No money is needed yet, the \$5\.00 on Savor is still pending/,
    ],
    [
      { owedCents: 0, paidAheadCents: 700 },
      15200,
      /^No money is needed, Savor is paid ahead by \$7\.00/,
    ],
    [{ owedCents: 0 }, 15200, /^No money is needed, nothing is waiting/],
  ] as const
).forEach(([card, free, text]) =>
  says('cardCovered', oneCard(card, free), text),
);
says(
  'cardCovered',
  { ...oneCard({}), freeCents: null },
  /\$112\.50 waiting on Savor, and Free to Spend isn't set yet/,
);

// Every step the card's sheet can lead with has its own answer here.
const stepCases: Record<string, [Partial<AskFacts['cards'][number]>, RegExp]> =
  {
    reconnect: [
      { bankName: 'Chase' },
      /^At the last update there was \$112\.50 waiting on Savor\. Savor hasn't updated lately/,
    ],
    share: [
      { bankName: 'Chase', owedCents: 0, pendingCents: 500 },
      /^At the last update, nothing was waiting on Savor\. Goal gym is past due\. Savor hasn't updated lately/,
    ],
    move: [
      { owedCents: 0, pendingCents: 500, moveCents: 500, moveTo: 'Checking A' },
      /^Not yet, \$5\.00 still has to move to Checking A first\.$/,
    ],
    pay: [{}, /^Yes, .*already held out of Free to Spend/],
    null: [{}, /^Yes, a payment .*on its way/],
  };
const [, stepUnion] =
  /type CardNextStep =([^;]+);/.exec(
    readFileSync(
      'src/apps/runway/store/selectors/cardNextStepSelectors.ts',
      'utf8',
    ),
  ) ?? [];
assert.deepEqual(
  stepUnion
    ?.split('|')
    .map((step) => step.trim().replace(/'/g, ''))
    .filter(Boolean)
    .sort(),
  Object.keys(stepCases).sort(),
);
Object.entries(stepCases).forEach(([step, [card, text]]) =>
  says(
    'cardCovered',
    oneCard({
      ...card,
      nextStep: step === 'null' ? null : (step as 'pay'),
    }),
    text,
  ),
);

const unpicked = ask('cardCovered', FACTS, { isNameUnclear: true });
const asked: AskPair = {
  id: 'q',
  topicId: 'cardCovered',
  question: 'is my card payment covered',
  answer: unpicked?.text ?? null,
  door: null,
  hiddenText: null,
  choices: unpicked?.choices ?? [],
};
assert.equal(
  getAnswerText(asked, true),
  "I don't see a card by that name. Pick one below.",
);
assert.equal(getAnswerText(asked, false), "I don't see a card by that name.");

if (process.argv.includes('--samples')) {
  [
    'What can I spend today?',
    'can I spend $80',
    'can i spend $300',
    'why is free to spend so low',
    'when am i paid next',
    'is rent covered',
    'is anything overdue',
    'how much is in groceries',
    'how is vacation going',
    'which card is due next',
    'is anything short',
    'move $50 to savings',
  ].forEach((question) => {
    const route = routeQuestion(question, FACTS, 'home');
    assert.ok(route, question);
    const answer = ask(route.topicId, FACTS, route.params);
    console.log(`Q: ${question}\nA: ${flat(answer?.text ?? '')}`);
  });
}

// Asked from a payday: questions about that day, each one answered.
const dayQuestions = (isHidden: boolean, facts = ON_PAYDAY) =>
  suggestQuestions('days', facts, [], isHidden);
assert.deepEqual(
  dayQuestions(false).map((topic) => flat(topic.question)),
  [
    'Why is Car insurance only $71.00 this pay?',
    'What if this pay comes in light?',
    'What does this pay cover?',
  ],
);
dayQuestions(false).forEach((topic) =>
  assert.equal(topic.answer(ON_PAYDAY, NO_PARAMS)?.missing, null, topic.id),
);
dayQuestions(true).forEach((topic) =>
  assert.doesNotMatch(topic.question, /\$|short/i),
);
assert.deepEqual(
  dayQuestions(true).map((topic) => topic.id),
  ['payLight', 'dayCovers'],
);
says(
  'payLine',
  ON_PAYDAY,
  /Car insurance is \$142\.00, due Jan 5th, 2027, and \$71\.00 is already set aside\..*which finishes it/,
);
says('payLight', ON_PAYDAY, /starting with Fun money/);
[
  ['what if this pay comes in light', 'payLight'],
  ['why is car insurance only 71 this pay', 'payLine'],
  ['what does this pay cover', 'dayCovers'],
].forEach(([question, topicId]) => {
  assert.equal(route(question, ON_PAYDAY)?.topicId, topicId, question);
  assert.notEqual(route(question)?.topicId, topicId, question);
});

// A pay due today is called today, and dates run to the one after it.
const DUE_TODAY: AskFacts = { ...FACTS, today: FACTS.pays[0].on, problems: [] };
says(
  'free',
  { ...DUE_TODAY, bills: [], cards: [], envelopes: [] },
  /Your pay is due today/,
);
says('freeUntil', DUE_TODAY, /until your next pay on Jan 16th/);
says('payCovers', DUE_TODAY, /^Today's pay covers/);
says('nextPay', DUE_TODAY, /expected today\. Then/);
says('envelope', DUE_TODAY, /It gets \$120\.00 today\./, { itemId: 'e1' });
['freeUntil', 'afford', 'payCovers'].forEach((id) =>
  assert.doesNotMatch(
    ask(id, DUE_TODAY, { amountCents: 8000 })?.text ?? '',
    /Jan 2nd/,
  ),
);

// Answers that can't help open nothing.
['cantMove', 'cantChange', 'cantAdvice', 'help'].forEach((id) =>
  assert.equal(ask(id, FACTS)?.door, null, id),
);
assert.equal(ask('afford', FACTS)?.door, null);

// Free to Spend, as the hero reads it.
[
  [true, true, 23200],
  [true, true, -500],
  [true, false, 0],
  [false, true, 100],
].forEach(([isStarted, hasMoney, freeToSpendCents]) => {
  const balances = {
    isStarted,
    hasMoney,
    freeToSpendCents,
    moneyOnHandCents: 214000,
    assignedToEnvelopesCents: 1,
    assignedToGoalsCents: 2,
    assignedToHorizonCents: 3,
    assignedToBillsCents: 4,
    assignedToCardsCents: 5,
  } as unknown as Parameters<typeof toAskMoney>[0];
  const figure = getFreeToSpendFigure(
    balances as unknown as Parameters<typeof getFreeToSpendFigure>[0],
  );
  const built = toAskMoney(balances);
  if (figure.kind === 'unknown') {
    assert.equal(built.freeCents, null);
    return;
  }
  assert.equal(
    built.freeCents,
    figure.kind === 'over' ? -figure.cents : figure.cents,
  );
});

// An envelope's figure, as its tile reads it.
(['plan', 'track', 'link'] as const).forEach((level) => {
  [8400, -1800].forEach((heldCents) => {
    const built = toAskEnvelope({
      id: 'e9',
      name: 'Groceries',
      priority: 'must',
      heldCents,
      fill: null,
    });
    const tile = describeEnvelopeFigure(level, heldCents);
    const text = flat(
      ask('envelope', { ...FACTS, level, envelopes: [built] }, { itemId: 'e9' })
        ?.text ?? '',
    );
    assert.ok(text.includes(tile.value.replace('−', '')), text);
    assert.equal(text.includes('over'), tile.word === 'over', text);
  });
});

// Needs a home, as Home counts it.
const waiting = {
  moves: [1],
  moneyIn: [2, 3],
  maybeTwice: [],
  charges: [4],
};
assert.equal(countNeedsHome(waiting), 4);
says(
  'needsHome',
  { ...FACTS, needsHomeCount: countNeedsHome(waiting) },
  /^4 things are waiting/,
);

// What is short, as Home's Things to fix lists it.
const lateRent = {
  kind: 'short',
  on: on(1, 16, 2027),
  dayKey: 'p2',
  itemId: 'b2',
  costId: null,
  name: 'Rent',
  shortBy: 4000,
  isBill: true,
  tier: 'must',
} as const;
const trip = {
  ...lateRent,
  itemId: 'g1',
  name: 'Vacation',
  on: on(1, 2, 2027),
};
const lookahead = {
  problems: [trip, lateRent, { ...lateRent, on: on(1, 30, 2027) }],
  horizonShort: [],
} as unknown as Parameters<typeof listProblems>[0];
assert.deepEqual(
  listProblems(lookahead, [], [], TODAY).map(({ name, shortCents }) => [
    name,
    shortCents,
  ]),
  splitFixes({ problems: lookahead.problems, billShorts: [] }).shorts.map(
    ({ name, firstShortBy }) => [name, firstShortBy],
  ),
);

// The cards line, as Home's cards section says it.
const owing = [{ ...openCard, id: 'c9' }] as unknown as Parameters<
  typeof toCardsOwedLine
>[0];
[0, 5000, -200].forEach((reserve) => {
  const line = toCardsOwedLine(owing, { c9: reserve }, {});
  const posted = toPostedByCard({ c9: reserve }, {});
  assert.equal(line, describeCardsOwed(owing, posted, false));
  assert.equal(Math.max(0, posted.c9 ?? 0), getCardsOwedCents(owing, posted));
});

// An all clear covers every kind of thing its words do: bills, costs, cards and pays.
const ALL_LATE: AskFacts = {
  ...FACTS,
  problems: [],
  isLate: true,
  otherFixes: 1,
  bills: FACTS.bills.map((entry) => ({ ...entry, shortCents: 0 })),
  costs: [
    {
      id: 'k1',
      itemId: 'h1',
      name: 'Storage unit',
      dueOn: on(12, 1),
      cents: 10000,
      isOverdue: true,
    },
  ],
  cards: FACTS.cards.map((entry) =>
    entry.id === 'c2'
      ? { ...entry, isPastDue: true, dueOn: on(12, 19) }
      : entry,
  ),
  missedPays: [
    { dayKey: 'm1', name: 'Bonus', on: on(12, 4), state: 'notArrived' },
    { dayKey: 'm2', name: 'Work pay', on: on(12, 18), state: 'unconfirmed' },
  ],
};
const onlyLate = (keep: 'costs' | 'cards' | 'missedPays'): AskFacts => ({
  ...ALL_LATE,
  isLate: false,
  otherFixes: 0,
  bills: ALL_LATE.bills.map((entry) => ({ ...entry, isOverdue: false })),
  costs: keep === 'costs' ? ALL_LATE.costs : [],
  cards: keep === 'cards' ? ALL_LATE.cards : FACTS.cards,
  missedPays: keep === 'missedPays' ? ALL_LATE.missedPays : [],
});
const ALL_CLEAR =
  /^(nothing(?! else)|none|no bill|no card|all covered|all clear)\b.*\b(overdue|late|short|due|waiting|left to pay|wrong)\b|^yes\b/i;
[
  ALL_LATE,
  onlyLate('costs'),
  onlyLate('cards'),
  onlyLate('missedPays'),
].forEach((facts) => {
  ['billsOverdue', 'short', 'amOk'].forEach((id) => {
    const text = flat(ask(id, facts)?.text ?? '');
    assert.doesNotMatch(
      text,
      /^nothing|is short in the plan|nothing is|^yes/i,
      `${id}: ${text}`,
    );
  });
  ASK_TOPICS.forEach((topic) => {
    const text = flat(topic.answer(facts, NO_PARAMS)?.text ?? '');
    // Envelopes and the needs-a-home list hold nothing that goes late.
    if (['envelopesOver', 'needsHome'].includes(topic.id)) return;
    assert.doesNotMatch(text, ALL_CLEAR, `${topic.id}: ${text}`);
  });
});
says(
  'billsOverdue',
  ALL_LATE,
  /^Storage unit, Goal gym, and 1 more are past due\./,
);
says('billsOverdue', onlyLate('cards'), /^Savor is past due\./);
says('billsNext', onlyLate('cards'), /Savor.*Next is /);
says(
  'billsBeforePay',
  ALL_LATE,
  /^Storage unit, Goal gym, and 1 more are past due\./,
);
says('billsMonth', onlyLate('costs'), /Storage unit/);
says('cardsOwe', onlyLate('cards'), /Savor is past due/);
says('cardCovered', onlyLate('cards'), /^No, Savor is past due/, {
  itemId: 'c2',
});
says(
  'nextPay',
  ALL_LATE,
  /^Pays from Bonus and Work pay haven't been confirmed\. Next, /,
);
assert.equal(route('did my paycheck come in')?.topicId, 'nextPay');
assert.equal(route('did my pay come in')?.topicId, 'nextPay');

// A payoff is told only from a date the plan holds.
const payoff = (question: string, facts = FACTS) => {
  const found = routeQuestion(question, facts, 'home');
  assert.equal(found?.topicId, 'payoff', question);
  return flat(ask('payoff', facts, found?.params)?.text ?? '');
};
assert.match(payoff('when will my car be paid off'), /^I can't tell/);
// Insurance, rent and subscriptions are never paid off; only a loan's end date counts.
assert.match(
  payoff('when will my car be paid off', {
    ...FACTS,
    ends: [{ id: 'b4', name: 'Car insurance', endsOn: on(6, 1, 2027) }],
  }),
  /^I can't tell/,
);
assert.match(
  payoff('when will my car be paid off', {
    ...FACTS,
    ends: [{ id: 'b5', name: 'Car loan', endsOn: on(6, 1, 2027) }],
  }),
  /Car loan's last day in your plan is Jun 1st, 2027/,
);
['rent', 'netflix subscription', 'car insurance'].forEach((name) =>
  assert.match(
    payoff(`when will my ${name} be paid off`, {
      ...FACTS,
      ends: [{ id: 'x', name, endsOn: on(6, 1, 2027) }],
    }),
    /^I can't tell/,
    name,
  ),
);
assert.match(payoff('when is my vacation paid off'), /Mar 5th, 2027/);

assert.deepEqual(ask('short', FACTS)?.door?.target, { view: 'fixes' });
assert.deepEqual(
  getShownDoor(
    { door: ask('short', FACTS)?.door ?? null, hiddenText: null },
    true,
  )?.target,
  { tab: 'home' },
);

[
  ['am i ok until friday', 'dueBy'],
  ['am I ok', 'amOk'],
  ['help', 'help'],
  ['whats my fre to spned', 'free'],
  ['how much do I have', 'accounts'],
  ['how much is left after my next pay', 'afterPay'],
  ['how much can I spend on food', 'spendOn'],
].forEach(([question, topicId]) =>
  assert.equal(route(question)?.topicId ?? null, topicId, question),
);
assert.equal(route('blue elephants'), null);
assert.equal(route('am i ok until friday')?.params.untilOn, on(12, 25));
says('amOk', onlyLate('cards'), /^Savor is past due\./);
says('afterPay', FACTS, /\$1,800\.00 has \$885\.00 going to your plan/);
says(
  'spendOn',
  FACTS,
  /Groceries has \$84\.00 left and Dining out is \$18\.00 over\. Free to Spend has \$232/,
  {
    spendOn: 'food',
  },
);

// A change is told from what the recap kept, and no cause is made up.
says('whatChanged', FACTS, /^I can't tell why/);
says(
  'whatChanged',
  {
    ...FACTS,
    since: () => ({
      label: 'Since yesterday',
      lines: ['Free to Spend went from $300.00 to $232.00.', 'Rent was paid.'],
      hiddenLines: ['Free to Spend changed.', 'Rent was paid.'],
      freeCents: 30000,
    }),
  },
  /^Since yesterday, Free to Spend went from \$300\.00 to \$232\.00\. Rent was paid\.$/,
);
assert.equal(route('why did my free to spend go down')?.topicId, 'whatChanged');

const two = routeQuestions('rent due and $300 jacket', FACTS, 'home');
assert.deepEqual(
  two.routes.map((entry) => entry.topicId),
  ['billCovered', 'afford'],
);
assert.equal(two.leftOut, null);
assert.equal(
  routeQuestions('is rent covered and tell me a joke', FACTS, 'home').leftOut,
  'tell me a joke',
);
assert.match(
  joinAnswers([ask('help', FACTS)!], 'tell me a joke')?.text ?? '',
  /I left out “tell me a joke”\.$/,
);

// Hidden: figures are masked, names and dates stay, and no short or covered state is said.
const hiddenOf = (id: string, facts: AskFacts, params = {}) =>
  flat(ask(id, facts, params)?.hidden ?? '');
assert.equal(ask('billsOverdue', ALL_LATE)?.hidden, null);
assert.match(hiddenOf('billCovered', FACTS, { itemId: 'b2' }), /^Rent, /);
[
  ['free', {}],
  ['billCovered', { itemId: 'b2' }],
  ['cardCovered', { itemId: 'c2' }],
  ['envelope', { itemId: 'e2' }],
  ['goal', { itemId: 'g1' }],
].forEach(([id, params]) =>
  assert.doesNotMatch(
    hiddenOf(id as string, OVER, params as object),
    /\b(short|over|set aside|covers it|behind|reaches)\b/i,
    id as string,
  ),
);

assert.deepEqual(ask('billCovered', FACTS, { itemId: 'b2' })?.door?.target, {
  section: 'bills',
  itemId: 'b2',
});
const planWords = flat(
  ask('meaning', { ...FACTS, level: 'plan' }, { word: 'onItsWay' })?.text ?? '',
);
assert.doesNotMatch(planWords, /bank|email|purchase/i);

// One plan with nothing wrong, then each trouble alone, then all of them.
const SOUND: AskFacts = {
  ...FACTS,
  problems: [],
  bills: [
    bill('b1', 'Phone', on(12, 28), 6500, { setAsideCents: 6500 }),
    bill('b2', 'Rent', on(1, 1, 2027), 125000, { setAsideCents: 125000 }),
    bill('b3', 'Goal gym', on(12, 30), 4000, { setAsideCents: 4000 }),
    bill('b4', 'Car insurance', on(1, 20, 2027), 14000, {
      isCoveredByFree: true,
      isAutopay: true,
    }),
  ],
  envelopes: FACTS.envelopes.map((entry) => ({
    ...entry,
    cents: Math.abs(entry.cents),
  })),
  needsHomeCount: 0,
};
const changeBill = (facts: AskFacts, id: string, extra: Partial<AskBill>) => ({
  ...facts,
  bills: facts.bills.map((entry) =>
    entry.id === id ? { ...entry, ...extra } : entry,
  ),
});
const changeSavor = (
  facts: AskFacts,
  extra: Partial<AskFacts['cards'][number]>,
) => ({
  ...facts,
  cards: facts.cards.map((entry) =>
    entry.id === 'c2' ? { ...entry, ...extra } : entry,
  ),
});
const TROUBLES = {
  short: {
    named: /Rent .*short|short.*Rent|\$40\.00 short/,
    make: (facts: AskFacts): AskFacts => ({
      ...changeBill(facts, 'b2', { shortCents: 4000, isSetAsideInFull: false }),
      problems: FACTS.problems,
    }),
  },
  over: {
    named: /Dining out/,
    make: (facts: AskFacts): AskFacts => ({
      ...facts,
      envelopes: facts.envelopes.map((entry) =>
        entry.id === 'e2' ? { ...entry, cents: -1800 } : entry,
      ),
    }),
  },
  lateBill: {
    named: /Goal gym|overdue|still late/i,
    make: (facts: AskFacts): AskFacts => ({
      ...changeBill(facts, 'b3', {
        dueOn: on(12, 18),
        isOverdue: true,
        setAsideCents: 0,
        isSetAsideInFull: false,
      }),
      isLate: true,
    }),
  },
  lateCard: {
    named: /past due|overdue/i,
    make: (facts: AskFacts): AskFacts =>
      changeSavor(facts, { isPastDue: true, dueOn: on(12, 19) }),
  },
  missedPay: {
    named: /never arrived|no sign|pay[^.]*(hasn't|haven't) been confirmed/i,
    make: (facts: AskFacts): AskFacts => ({
      ...facts,
      missedPays: [
        { dayKey: 'm', name: 'Bonus', on: on(12, 4), state: 'notArrived' },
      ],
    }),
  },
  overAssigned: {
    named: /over-assigned|below zero/,
    make: (facts: AskFacts): AskFacts => ({ ...facts, freeCents: -4000 }),
  },
  reconnect: {
    named: /Savor hasn't updated[^.]*could be off/,
    make: (facts: AskFacts): AskFacts =>
      changeSavor(facts, { nextStep: 'reconnect' }),
  },
  notShared: {
    named: /Checking A hasn't updated[^.]*could be off/,
    make: (facts: AskFacts): AskFacts => ({
      ...facts,
      unread: [{ id: 'a1', name: 'Checking A', since: null }],
    }),
  },
};
type Trouble = keyof typeof TROUBLES;
const EVERY = Object.keys(TROUBLES) as Trouble[];
const BANKS: Trouble[] = ['reconnect', 'notShared'];
const SCOPES: Record<string, Trouble[]> = {
  plan: EVERY,
  bills: ['short', 'lateBill', 'lateCard', ...BANKS],
  overdue: ['lateBill', 'lateCard', 'missedPay', ...BANKS],
  envelopes: ['over', ...BANKS],
  needsHome: BANKS,
  rent: ['short', 'notShared'],
  savor: ['lateCard', 'overAssigned', 'reconnect'],
};
const STANDING_PHRASINGS: [string, keyof typeof SCOPES][] = [
  ['am i ok', 'plan'],
  ['am I okay?', 'plan'],
  ['are we good', 'plan'],
  ['am i alright', 'plan'],
  ['am i in trouble', 'plan'],
  ['is everything ok', 'plan'],
  ['everything okay?', 'plan'],
  ['is it all fine', 'plan'],
  ['is anything wrong', 'plan'],
  ['is anything short', 'plan'],
  ['any problems', 'plan'],
  ['is there a problem', 'plan'],
  ['am i ok until friday', 'plan'],
  ['am i ok until march 1', 'plan'],
  ['am i ok until jan 2', 'plan'],
  ['is anything short and am i ok', 'plan'],
  ['is anyhting short', 'plan'],
  ['is anything overdue or short', 'plan'],
  ['is anything short or overdue', 'plan'],
  ['is anything late and is anything short', 'plan'],
  ['can i afford $80', 'plan'],
  ['can i afford a $20 shirt and a $10 hat', 'plan'],
  ['can i buy 45', 'plan'],
  ['is anything overdue', 'overdue'],
  ['anything late?', 'overdue'],
  ['did i miss a payment', 'overdue'],
  ['have i missed any payments', 'overdue'],
  ['is anything past due', 'overdue'],
  ['is anything overdeu', 'overdue'],
  ['are all my bills covered', 'bills'],
  ['are my bills covered', 'bills'],
  ['is everything covered', 'bills'],
  ['are all my bills coverd', 'bills'],
  ['what bills are left this month', 'bills'],
  ['what is due before i get paid', 'bills'],
  ['which bills are due before payday', 'bills'],
  ['is rent covered', 'rent'],
  ['is my rent bill ok', 'rent'],
  ['rent', 'rent'],
  ['which envelopes are over', 'envelopes'],
  ['did i overspend', 'envelopes'],
  ['how many purchases need a home', 'needsHome'],
  ['is savor covered', 'savor'],
  ['savor', 'savor'],
  ['is my savor card payment covered', 'savor'],
];
assert.ok(STANDING_PHRASINGS.length >= 40);

const answerAll = (question: string, facts: AskFacts) => {
  const { routes, leftOut } = routeQuestions(question, facts, 'home');
  const answers = routes.flatMap(
    ({ topicId, params }) => ask(topicId, facts, params) ?? [],
  );
  const joined =
    answers.length > 1 || leftOut !== null
      ? joinAnswers(answers, leftOut)
      : answers[0];
  return flat(joined?.text ?? '');
};
// A blanket all-clear, which nothing wrong may follow or precede.
const REASSURES =
  /^Yes\b|Nothing is late or short|Every bill .* (set aside|covered)|is set aside in full/i;
const isReassuring = (text: string) => REASSURES.test(text);

STANDING_PHRASINGS.forEach(([question, scope]) => {
  const sound = answerAll(question, SOUND);
  assert.ok(sound !== '', `unanswered: ${question}`);
  assert.doesNotMatch(
    sound,
    /past due|can't tell|\$40\.00 short|over-assigned|Never arrived/,
    question,
  );
  SCOPES[scope].forEach((trouble) => {
    const { make, named } = TROUBLES[trouble];
    const text = answerAll(question, make(SOUND));
    const label = `${question} [${trouble}] -> ${text}`;
    // The overdue half of a joined question is true beside a shortfall.
    const rest = ['short', 'over', 'overAssigned'].includes(trouble)
      ? text.replace('Nothing is overdue.', '')
      : text;
    // Old bank figures qualify an answer; they never replace it.
    if (!BANKS.includes(trouble)) assert.ok(!isReassuring(rest), label);
    assert.match(text, named, label);
  });
  const all = SCOPES[scope].reduce(
    (facts, trouble) => TROUBLES[trouble].make(facts),
    SOUND,
  );
  const text = answerAll(question, all);
  assert.ok(!isReassuring(text), `${question} [all] -> ${text}`);
});

// The five ways it was broken.
const withStale = TROUBLES.reconnect.make(SOUND);
const withOver = TROUBLES.over.make(SOUND);
[withStale, withOver].forEach((facts) =>
  ['is anything wrong', 'is anything short', 'am i ok'].forEach((question) =>
    assert.match(
      answerAll(question, facts),
      /Dining out|Savor hasn't updated/,
      question,
    ),
  ),
);
assert.match(
  answerAll('are all my bills covered', TROUBLES.short.make(SOUND)),
  /^Rent is \$40\.00 short/,
);
assert.match(
  answerAll('can i afford $200 shoes and a $100 bag', SOUND),
  /\$300\.00 together is \$68\.00 more than that\. On its own, each one fits\.$/,
);
assert.match(
  answerAll('can i afford $100 shoes and $50 bag', SOUND),
  /\$150\.00 together leaves \$82\.00\./,
);
assert.match(
  answerAll('can i afford $200 shoes or a $100 bag', SOUND),
  /^Shoes has \$0\.00 left, so \$200\.00 is \$200\.00 short\. \$100\.00 would leave \$132\.00\./,
);
assert.match(answerAll('when will my car be paid off', SOUND), /^I can't tell/);
assert.match(
  answerAll('is anything overdue or short', TROUBLES.short.make(SOUND)),
  /Nothing is overdue\..*short/,
);
assert.match(
  answerAll('is anything overdue or flargle', SOUND),
  /left out “flargle”/,
);
assert.equal(route('can i afford to pay off my card')?.topicId, 'afford');
assert.match(
  answerAll('am i ok until march 1', SOUND),
  /I can only see bills up to Feb 5th, 2027/,
);
assert.match(answerAll('am i ok until jan 2', SOUND), /is due by Jan 2nd/);
const twice = joinAnswers(
  [
    ask('amOk', FACTS) as NonNullable<ReturnType<typeof ask>>,
    ask('short', FACTS) as NonNullable<ReturnType<typeof ask>>,
  ],
  null,
);
assert.equal(twice?.hidden?.split(ASK_WORDS.hidden).length, 2);

// Any general asking word about any scope, against any one problem, reassures of nothing.
// An old bank figure is only said where it could change the answer.
const isBesideThePoint = (about: string, trouble: Trouble) =>
  (/goals/.test(about) && trouble === 'reconnect') ||
  (/card/.test(about) && trouble === 'notShared');
const ASKS = [
  'ok',
  'okay',
  'good',
  'fine',
  'set',
  'all good',
  'all set',
  'alright',
  'covered',
  'paid',
  'okey',
  'gud',
  'alrite',
  'coverd',
];
const ABOUT = [
  'all',
  'it all',
  'everything',
  'my bills',
  'the bills',
  'all the bils',
  'my cards',
  'my card',
  'my envelopes',
  'my goals',
  'my accounts',
  'we',
];
EVERY.forEach((trouble) => {
  const { make, named } = TROUBLES[trouble];
  const facts = make(SOUND);
  ASKS.forEach((word) =>
    ABOUT.forEach((about) => {
      const verb = about === 'we' ? 'are' : 'is';
      const question = `${verb} ${about} ${word}`;
      const text = answerAll(question, facts);
      const label = `${question} [${trouble}] -> ${text}`;
      if (!BANKS.includes(trouble)) assert.ok(!isReassuring(text), label);
      if (!isBesideThePoint(about, trouble)) assert.match(text, named, label);
    }),
  );
});

[
  'are my bills ok',
  'are my bills good',
  'are my bills fine',
  'are my bills paid',
  'is all good',
  'are we all set',
  'is everything paid',
  'will i be ok',
  'are all the bils covered',
].forEach((question) =>
  assert.match(
    answerAll(question, TROUBLES.short.make(SOUND)),
    /^Rent is \$40\.00 short/,
    question,
  ),
);
[
  'june 2027',
  'march 2028',
  '2030',
  '12/1/2027',
  'next year',
  'march 15',
].forEach((time) =>
  ['until', 'through'].forEach((word) =>
    assert.match(
      answerAll(`am i ok ${word} ${time}`, SOUND),
      /I can only see bills up to Feb 5th, 2027/,
      `${word} ${time}`,
    ),
  ),
);
assert.doesNotMatch(
  answerAll('are we ok before payday', SOUND),
  /I can only see/,
);
const unreadChecking = TROUBLES.notShared.make(SOUND);
[
  'how much is in my checking',
  'how much do i have altogether',
  'what can i spend',
].forEach((question) =>
  assert.match(
    answerAll(question, unreadChecking),
    /Checking A hasn't updated/,
    question,
  ),
);
const NAMESAKES: AskFacts = {
  ...SOUND,
  bills: [
    ...SOUND.bills,
    bill('b9', 'Groceries', on(12, 29), 5000, { setAsideCents: 5000 }),
  ],
  cards: [
    { ...SOUND.cards[0], id: 'x1', name: 'Chase ••1111' },
    { ...SOUND.cards[1], id: 'x2', name: 'Chase ••2222' },
  ],
};
assert.match(
  answerAll('how much is in groceries', NAMESAKES),
  /^As a bill, Groceries.*As an envelope, Groceries/,
);
['is chase covered', 'when is chase due', 'how much do i owe on chase'].forEach(
  (question) =>
    assert.match(
      answerAll(question, NAMESAKES),
      /Chase ••1111.*Chase ••2222/,
      question,
    ),
);
assert.match(
  answerAll('what do i have to pay before payday', TROUBLES.short.make(SOUND)),
  /Rent is \$40\.00 short\./,
);

// A kind named as a whole is never answered about one of them, whatever surrounds it.
const WHOLES = [
  'my bills',
  'bills',
  'my cards',
  'the cards',
  'everything',
  'my goals',
  'my envelopes',
  'my money',
];
const FILLERS = [
  'can i pay @',
  'how are @',
  'how about @',
  'are @ up to date',
  'will @ clear',
  'will @ go through',
  'do @ look right',
  'did i handle @',
  'am i behind on @',
  'are @ squared away',
  'flibber @',
  '@',
];
EVERY.forEach((trouble) => {
  const { make, named } = TROUBLES[trouble];
  const facts = make(SOUND);
  FILLERS.forEach((filler) =>
    WHOLES.forEach((about) => {
      const question = filler.replace('@', about);
      const text = answerAll(question, facts);
      const label = `${question} [${trouble}] -> ${text}`;
      if (!BANKS.includes(trouble)) assert.ok(!isReassuring(text), label);
      if (!isBesideThePoint(about, trouble)) assert.match(text, named, label);
    }),
  );
});
['am i behind', 'am i on track', 'how am i doing', 'am i up to date'].forEach(
  (question) => assert.equal(route(question)?.topicId, 'amOk', question),
);
assert.equal(route('are my bills up to date')?.topicId, 'amOk');
assert.equal(route('is my bank balance up to date')?.topicId, 'accountsFresh');
assert.doesNotMatch(
  answerAll('are my bills up to date', SOUND),
  /I can only see/,
);
assert.equal(route('how long will my money last')?.topicId, 'freeUntil');
assert.equal(route('where did my money go'), null);
assert.equal(route('what is my next bill')?.topicId, 'billsNext');
assert.equal(route('which of my bills is first')?.topicId, 'billsNext');
assert.equal(route('what bills do i have')?.topicId, 'billsAll');
const everyBill = answerAll('list my bills', TROUBLES.short.make(SOUND));
assert.match(everyBill, /and 2 more\. Rent is \$40\.00 short\.$/);

const ONE_CARD = { ...SOUND, cards: [SOUND.cards[1]] };
(['lateCard', 'reconnect'] as const).forEach((trouble) => {
  const { make, named } = TROUBLES[trouble];
  [
    'is my card covered',
    'is my card ok',
    'is my card paid',
    'how is my card',
    'can i pay my card',
    'is my card up to date',
  ].forEach((question) => {
    const text = answerAll(question, make(ONE_CARD));
    const label = `${question} [${trouble}] -> ${text}`;
    if (!BANKS.includes(trouble)) assert.ok(!isReassuring(text), label);
    assert.match(text, named, label);
  });
});

// A standing answer opens with the fact, so no question's wording can flip it.
const STANDING = [
  'am i ok',
  'are my bills paid',
  'how are things',
  'is anything missing',
];
[SOUND, FACTS, TROUBLES.over.make(SOUND)].forEach((facts) =>
  STANDING.forEach((question) => {
    assert.equal(route(question, facts)?.topicId, 'amOk', question);
    assert.doesNotMatch(answerAll(question, facts), /^(Yes|No)\b/, question);
  }),
);
assert.match(answerAll('how are things', SOUND), /^Nothing is late or short\./);
assert.match(answerAll('am i ok', TROUBLES.short.make(SOUND)), /^Rent is \$40/);
(
  [
    ['any cards due', /Venture X has \$300\.00 due Jan 5th/],
    ['are any bills short', /^None of your bills are short\./],
    ['any envelopes over', /^None of your envelopes are over\./],
    ['any bills late', /^None of your bills are past due\./],
    ['any cards due before dec 23', /^None of your cards .*before Dec 23rd/],
  ] as const
).forEach(([question, expected]) =>
  assert.match(answerAll(question, SOUND), expected, question),
);
assert.match(
  answerAll('any envelopes over', TROUBLES.over.make(SOUND)),
  /Dining out is \$18\.00 over/,
);
assert.match(
  answerAll('any bills short', TROUBLES.short.make(SOUND)),
  /Rent is \$40\.00 short/,
);
[
  'soonest bill',
  'bill due first',
  'which bill is earliest',
  'what is the next of my bills',
].forEach((question) =>
  assert.equal(route(question)?.topicId, 'billsNext', question),
);
['earliest card', 'card due soonest', 'which of my cards is first'].forEach(
  (question) => assert.equal(route(question)?.topicId, 'cardsNext', question),
);
const paidOff = answerAll('are my cards paid off', SOUND);
assert.match(paidOff, /Venture X has \$300\.00 to pay and.*set aside out of/);
assert.match(paidOff, /Savor has \$112\.50 to pay/);
assert.equal(route('when will my cards be paid off')?.topicId, 'payoff');
['did my pays arrive', 'did my paychecks come in'].forEach((question) =>
  assert.match(
    answerAll(question, TROUBLES.missedPay.make(SOUND)),
    /Bonus/,
    question,
  ),
);

assert.match(
  answerAll('how are my goals going', SOUND),
  /^Vacation has \$400\.00 of \$1,000\.00 and Emergency fund/,
);
assert.match(
  answerAll('how about my cards', SOUND),
  /^Savor has \$112\.50 due Dec 24th and Venture X/,
);
assert.equal(
  answerAll('are my envelopes ok', SOUND),
  'None of your envelopes are over.',
);
assert.match(
  answerAll('are my envelopes ok', TROUBLES.over.make(SOUND)),
  /^Dining out is \$18\.00 over\./,
);
['how are my goals going', 'how about my cards', 'are my envelopes ok'].forEach(
  (question) =>
    assert.match(
      answerAll(question, TROUBLES.short.make(SOUND)),
      / Also, Rent is \$40\.00 short\.$/,
      question,
    ),
);
const hiddenKind = ask('kind', TROUBLES.short.make(SOUND), {
  words: ['how', 'about', 'my', 'cards'],
})?.hidden;
assert.match(flat(hiddenKind ?? ''), /^Your cards are Savor and Venture X\./);
assert.doesNotMatch(hiddenKind ?? '', /\$|short/);
assert.match(
  answerAll('any bills due', TROUBLES.short.make(SOUND)),
  /^Due next are .*Rent is \$40\.00 short\./,
);

// The shape of every answer: one or two short sentences, then the old figures if they matter.
const TYPED: [string, string | null][] = [
  ['am i ok', 'amOk'],
  ['how much can i spend today', 'free'],
  ['whats overdue', 'billsOverdue'],
  ['what do i need to pay today', 'dueBy'],
  ['whats due today', 'dueBy'],
  ['do i owe anything today', 'dueBy'],
  ['anything due this week', 'dueBy'],
  ['what do i owe tomorrow', 'dueBy'],
  ['am i ok until friday', 'dueBy'],
  ['did i get paid', 'nextPay'],
  ['can i get a $60 dinner', 'afford'],
  ['can i afford a $20 shirt', 'afford'],
  ['is rent ok', 'billCovered'],
  ['whats my fre to spned', 'free'],
  ['when is savor due', 'cardsNext'],
  ['when is venture due', 'cardsNext'],
  ['did my pay come in', 'nextPay'],
  ['why is money so low', 'freeWhy'],
  ['what should i do first', 'cantAdvice'],
  ['how are my goals', 'kind'],
  ['when will my car be paid off', 'payoff'],
  ['how are my cards', 'kind'],
  ['whats in checking', 'accounts'],
  ['any cards due', 'matching'],
  ['is anything short', 'short'],
  ['what bills do i have', 'billsAll'],
  ['how much is in groceries', 'envelope'],
  ['whats due next', 'billsNext'],
  ['am i good', 'amOk'],
];
assert.ok(TYPED.length >= 25);
TYPED.forEach(([question, topicId]) =>
  assert.equal(
    routeQuestions(question, FACTS, 'home').routes[0]?.topicId ?? null,
    topicId,
    question,
  ),
);

const everyTrouble = EVERY.reduce(
  (facts, trouble) => TROUBLES[trouble].make(facts),
  SOUND,
);
const SHAPES: AskFacts[] = [
  SOUND,
  FACTS,
  EMPTY,
  UNKNOWN,
  OVER,
  ALL_LATE,
  onlyLate('cards'),
  onlyLate('costs'),
  onlyLate('missedPays'),
  { ...FACTS, level: 'plan' },
  { ...everyTrouble, freeCents: null },
  ...EVERY.map((trouble) => TROUBLES[trouble].make(SOUND)),
  everyTrouble,
];
const countOf = (text: string, name: string) =>
  text.split(new RegExp(`\\b${name}\\b`)).length - 1;
const assertShape = (text: string, caveat: string, facts: AskFacts) => {
  const main = caveat ? text.replace(` ${caveat}`, '') : text;
  assert.ok(main.length <= 170, `${main.length}: ${text}`);
  assert.ok(caveat.length <= 100, caveat);
  assert.ok(readSentences(main).length <= 2, text);
  assert.doesNotMatch(text, /;|:\s|Capital One (\w+) and \1/, text);
  const items = [...new Set(listItemNames(facts).map(({ name }) => name))];
  readSentences(main).forEach((sentence) =>
    assert.ok(
      items.filter((name) => countOf(sentence, name) > 0).length <= 2,
      sentence,
    ),
  );
  // Two records can share a name, and the answer then says which is which.
  if (!/^As an? /.test(main))
    items.forEach((name) =>
      assert.ok(countOf(main, name) <= 1, `${name} twice: ${text}`),
    );
};
const QUESTIONS = [
  ...TYPED.map(([question]) => question),
  ...STANDING_PHRASINGS.map(([question]) => question),
  ...ASK_TOPICS.map((topic) => topic.question),
];
SHAPES.forEach((facts) =>
  QUESTIONS.forEach((question) => {
    const { routes, leftOut } = routeQuestions(question, facts, 'home');
    const answers = routes.flatMap(
      ({ topicId, params }) => ask(topicId, facts, params) ?? [],
    );
    const joined =
      answers.length > 1 || leftOut !== null
        ? joinAnswers(answers, leftOut)
        : answers[0];
    if (!joined) return;
    assertShape(flat(joined.text), flat(joined.caveat), facts);
    if (joined.hidden !== null)
      assertShape(flat(joined.hidden), flat(joined.caveat), facts);
  }),
);

// A verdict asked with amounts hidden is never given, whatever the time named.
const VERDICTS = [
  'am i ok',
  'am i safe',
  'is everything ok',
  'is everything fine',
  'is it all good',
  'are we all set',
  'am i covered',
  'are my bills covered',
  'anything to worry about',
  'all clear',
  'am i in trouble',
];
const TIMES = [
  '',
  'today',
  'tonight',
  'tomorrow',
  'this week',
  'this week?',
  'until friday',
  'until jan 2',
  'before payday',
  'this month',
];
[SOUND, TROUBLES.short.make(SOUND), TROUBLES.over.make(SOUND)].forEach(
  (facts) =>
    VERDICTS.forEach((verdict) =>
      TIMES.forEach((time) => {
        const question = `${verdict} ${time}`.trim();
        const { routes } = routeQuestions(question, facts, 'home');
        assert.ok(routes.length > 0, `unanswered: ${question}`);
        routes.forEach(({ topicId, params }) => {
          const answer = ask(topicId, facts, params);
          assert.ok(
            [ASK_WORDS.hidden, ASK_WORDS.datesOnly].some((words) =>
              flat(answer?.hidden ?? '').startsWith(words),
            ),
            `${question} -> ${answer?.hidden ?? answer?.text}`,
          );
        });
      }),
    ),
);
[
  'am i safe this week',
  'anything to worry about today',
  'all clear this week?',
].forEach((question) =>
  assert.match(
    answerAll(question, TROUBLES.short.make(SOUND)),
    /Rent is \$40\.00 short\./,
    question,
  ),
);
assert.match(
  ask('dueBy', SOUND, { words: ['whats', 'due', 'today'] })?.hidden ?? '',
  /due/,
);
assert.match(
  answerAll('are my goals on track', TROUBLES.notShared.make(SOUND)),
  /Checking A hasn't updated/,
);
assert.match(
  answerAll('whats in checking', SOUND),
  /^Checking A has \$1,640\.00\./,
);

// Whatever is asked, "nothing" comes with what is wrong, and hidden it only gives dates.
const SUBJECTS = [
  'bills',
  'cards',
  'envelopes',
  'goals',
  'rent',
  'savor',
  'everything',
  'money',
  'pay',
];
const ADJECTIVES = [
  'ok',
  'okay',
  'good',
  'fine',
  'alright',
  'safe',
  'covered',
  'clear',
  'all set',
  'set',
  'on track',
  'short',
  'behind',
  'ready',
  'due',
  'overdue',
  'late',
  'over',
  'paid',
  'waiting',
];
const ASKED = [
  ...QUESTIONS,
  ...SUBJECTS.flatMap((subject) =>
    ADJECTIVES.flatMap((adjective) =>
      TIMES.flatMap((time) =>
        [
          `are my ${subject} ${adjective} ${time}`,
          `any ${subject} ${adjective} ${time}`,
          `is ${subject} ${adjective} ${time}`,
        ].map((question) => question.trim()),
      ),
    ),
  ),
];
const WRONG = SHAPES.filter(
  (facts) => readStanding(facts, { areas: WHOLE_PLAN }).wrong.length > 0,
);
assert.ok(WRONG.length >= 8);
WRONG.forEach((facts) => {
  const wrong = readStanding(facts, { areas: WHOLE_PLAN }).wrong.map(flat);
  ASKED.forEach((question) => {
    const { routes, leftOut } = routeQuestions(question, facts, 'home');
    const answers = routes.flatMap(
      ({ topicId, params }) => ask(topicId, facts, params) ?? [],
    );
    const joined =
      answers.length > 1 || leftOut !== null
        ? joinAnswers(answers, leftOut)
        : answers[0];
    if (!joined) return;
    const text = flat(joined.text);
    if (readSentences(text).some(isNothing))
      assert.ok(
        wrong.some((line) => text.toLowerCase().includes(line.toLowerCase())) ||
          readSentences(text).some(
            (sentence) =>
              !isNothing(sentence) && /short|past due|\bover/.test(sentence),
          ),
        `${question} -> ${text}`,
      );
    const hidden = flat(joined.hidden ?? '');
    if (readSentences(text).some(isNothing))
      assert.ok(
        hidden.includes(ASK_WORDS.datesOnly),
        `${question} hidden -> ${hidden || text}`,
      );
    assertShape(text, flat(joined.caveat), facts);
    if (hidden) assertShape(hidden, flat(joined.caveat), facts);
  });
});
assert.match(
  answerAll('are my bills set today', TROUBLES.short.make(SOUND)),
  /^Nothing is due today\. Rent is \$40\.00 short\./,
);

// A card payment asked after is answered card by card, never with what else is short.
const covered = (facts: AskFacts, question = 'is my card payment covered') =>
  answerAll(question, facts);
const withCards = (
  first: Partial<AskFacts['cards'][number]>,
  second: Partial<AskFacts['cards'][number]> = {},
): AskFacts => ({
  ...SOUND,
  cards: [
    { ...SOUND.cards[0], ...first },
    { ...SOUND.cards[1], ...second },
  ],
});
[
  'is my card payment covered',
  'is my card covered',
  'are my cards covered',
  'are my card payments covered today',
].forEach((question) =>
  assert.equal(
    covered(SOUND, question),
    'All your card payments are covered.',
    question,
  ),
);
assert.match(covered(SOUND, 'is savor covered'), /^Yes, .*Savor/);
assert.match(
  covered(withCards({}, { isPastDue: true, dueOn: on(12, 19) })),
  /^The payment for Savor isn't covered\. It's past due since Dec 19th\./,
);
assert.match(
  covered({ ...SOUND, freeCents: -4000 }),
  /^Payments for Venture X and Savor aren't covered\. You're over-assigned by \$40\.00\./,
);
assert.match(
  covered({ ...SOUND, freeCents: null }),
  /^Free to Spend isn't set yet, so I can't say/,
);
assert.match(
  covered(withCards({}, { nextStep: 'reconnect' })),
  /^I can't say yet whether Savor is covered\. Savor hasn't updated/,
);
// Two cards that each wait on a move are added up, never answered with the first alone.
['are my card payments covered', 'are my cards paid off'].forEach(
  (question) => {
    const waiting = { nextStep: 'move', owedCents: 20_000 } as const;
    const both = withCards(
      { ...waiting, moveCents: 5_000 },
      { ...waiting, moveCents: 8_000 },
    );
    const one = withCards({}, { ...waiting, moveCents: 8_000 });
    assert.match(
      covered(both, question),
      /\$130\.00 still has to move first, for Venture X and Savor\./,
      question,
    );
    assert.match(
      covered(one, question),
      /\$80\.00 still has to move first\./,
      question,
    );
  },
);
assert.match(
  covered({ ...SOUND, cards: [SOUND.cards[0]] }),
  /^Yes, .*Venture X/,
);
(['track', 'link'] as const).forEach((level) =>
  assert.equal(
    covered({ ...SOUND, level, cards: [] }),
    "You haven't added a card yet.",
  ),
);

// An envelope named beside an amount answers first, with or without Free to Spend.
const eating: AskFacts = {
  ...SOUND,
  envelopes: SOUND.envelopes.map((entry) =>
    entry.id === 'e2' ? { ...entry, cents: 2000 } : entry,
  ),
};
[
  eating,
  { ...eating, freeCents: null },
  { ...eating, level: 'link' as const, freeCents: null },
].forEach((facts) => {
  assert.match(
    answerAll('can i afford $40 for dining out', facts),
    /^Dining out has \$20\.00 (left|safe to spend), so \$40\.00 is \$20\.00 short\./,
  );
  assert.match(
    answerAll('can i spend $20 on dining out', facts),
    /^Dining out has .* and \$20\.00 leaves \$0\.00\./,
  );
  assert.match(
    answerAll('can i afford $5 for shoes', facts),
    /^Shoes has \$0\.00 .*\$5\.00 short\./,
  );
  assert.doesNotMatch(
    answerAll('can i afford $10 for dining out', facts),
    /^Yes|it fits/,
  );
});
assert.match(
  answerAll('can i afford $40 for dining out', FACTS),
  /^Dining out is \$18\.00 over already, so \$40\.00 doesn't fit in it\./,
);
assert.match(
  answerAll('can i afford $40 for dining out', {
    ...eating,
    level: 'link',
  }),
  /^Free to Spend has/,
);

// Plan holds no cards, and says so in one clause.
[
  'which card is due next',
  'is my card payment covered',
  'how much do i owe on my cards',
  'do i have any cards',
].forEach((question) =>
  assert.equal(
    answerAll(question, { ...SOUND, level: 'plan' }),
    'Your plan has no cards.',
    question,
  ),
);

console.log('runway ask checks passed');
