import assert from 'node:assert/strict';

import {
  buildRoutePrompt,
  readRoute,
  routeQuestion,
  suggestQuestions,
} from '../../src/apps/runway/ask/route.ts';
import {
  ASK_TOPICS,
  listItemNames,
  NO_PARAMS,
} from '../../src/apps/runway/ask/topics.ts';
import type {
  AskBill,
  AskFacts,
  AskScreen,
} from '../../src/apps/runway/ask/types.ts';
import {
  acceptAnswer,
  buildAnswerPrompt,
} from '../../src/apps/runway/ask/wording.ts';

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
      dueOn: on(1, 5, 2027),
      minimumCents: 3500,
      isDueSoon: false,
      isPastDue: false,
    },
    {
      id: 'c2',
      name: 'Savor',
      owedCents: 11250,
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
  needsHomeCount: 3,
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

const flat = (text: string) => text.replace(/\u00a0/g, ' ');
const sentences = (text: string) =>
  text.split(/[.!?]+(?:\s+|$)/).filter((part) => part.trim() !== '').length;

// Every topic at every level it names, in every state, and at none it does not.
ASK_TOPICS.forEach((topic) => {
  (['plan', 'track', 'link'] as const).forEach((level) => {
    [FACTS, EMPTY, UNKNOWN, OVER].forEach((base) => {
      const answer = topic.answer({ ...base, level }, NO_PARAMS);
      if (!topic.levels.includes(level)) {
        assert.equal(answer, null, `${topic.id} at ${level}`);
        return;
      }
      assert.ok(answer, `${topic.id} at ${level}`);
      const { text } = answer;
      assert.ok(sentences(text) <= 2, `${topic.id}: ${text}`);
      assert.ok(!/\b(lines?|drafts?)\b|undefined|NaN|null/.test(text), text);
      if (level === 'plan')
        assert.ok(!/purchase|\bcards?\b/i.test(text), `plan: ${text}`);
      assert.ok(acceptAnswer(text, answer, []).isModel, `own words: ${text}`);
    });
  });
});

const says = (id: string, facts: AskFacts, text: RegExp, params = {}) =>
  assert.match(flat(ask(id, facts, params)?.text ?? ''), text);

says('free', UNKNOWN, /don't know what's free/);
says('free', EMPTY, /\$0\.00/);
says('free', OVER, /over-assigned by \$40\.00/);
says('afford', FACTS, /tell me an amount/i);
says('afford', FACTS, /\$80\.00 fits.*\$152\.00 .*until Jan 2nd, 2027/, {
  amountCents: 8000,
});
says('afford', FACTS, /\$40\.00 more than what's free/, { amountCents: 27200 });
says('afford', FACTS, /\$0\.00 of Free to Spend left/, { amountCents: 23200 });
says('afford', OVER, /already below zero/, { amountCents: 100 });
says(
  'free',
  FACTS,
  /\$232\.00 of Free to Spend\. Rent is still \$40\.00 short\./,
);
says('afford', FACTS, /, but Rent is still \$40\.00 short\./, {
  amountCents: 8000,
});
says(
  'short',
  { ...FACTS, problems: [], isLate: true },
  /Nothing is short .* still late/,
);
says('nextPay', EMPTY, /No pay is coming up/);
says('payCovers', EMPTY, /No pay is coming up/);
says('billsNext', EMPTY, /haven't added a bill/);
says('billsOverdue', FACTS, /Goal gym \(due Dec 18th\)/);
says('billCovered', FACTS, /Rent.*\$40\.00 short/, { itemId: 'b2' });
says('billCovered', FACTS, /set aside in full/, { itemId: 'b1' });
says('billCovered', FACTS, /Free to Spend covers it.*autopay/, {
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
  ['bills', 'billsNext'],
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
  ['how are my goals going', 'goal'],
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
  ),
  null,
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
  reasonOf(`Rent of $1,250.00 is due ${due}, and it's $40.00 short.`),
  null,
);
assert.equal(reasonOf(''), 'empty');
assert.equal(reasonOf(null), 'empty');
assert.equal(reasonOf('a'.repeat(241)), 'too long');
assert.equal(reasonOf('One. Two. Three.'), 'too many sentences');
assert.equal(
  reasonOf(`Rent of $1,250.00 is due ${due} and $50.00 short.`),
  'a figure that is not in the answer',
);
assert.equal(reasonOf('Rent is short.'), 'a figure was left out');
assert.equal(
  reasonOf(`Rent and Phone, $1,250.00, due ${due}, $40.00 short.`),
  'names do not match',
);
assert.equal(
  reasonOf(`Rent of $1,250.00 is due ${due} with $40.00 to go.`),
  'changes how things stand',
);
assert.equal(
  reasonOf(`Rent of $1,250.00 is due ${due}, $40.00 short and not paid.`),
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

console.log('runway ask checks passed');
