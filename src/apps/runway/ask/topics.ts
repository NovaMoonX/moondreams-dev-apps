import { toComparable } from '@/utils/optionMatchUtils';
import {
  ASK_WORDS,
  MONEY_CARD_WORDS,
  PRIORITY_LABELS,
} from '@apps/runway/constants';
import { DAY_MS } from '@apps/runway/engine/dates';
import { describeEnvelopeFigure } from '@apps/runway/utils/purchaseText';
import type { Level } from '@apps/runway/types';

import {
  BILL_DAYS,
  day,
  describeMissed,
  describeStale,
  isNothing,
  listDoubts,
  listed,
  money,
  readSentences,
  readStanding,
  topTrouble,
  VERDICT,
  WHOLE_PLAN,
} from './standing';
import type { AskArea, StaleScope } from './standing';
import type {
  AskAnswer,
  AskBill,
  AskDoor,
  AskFacts,
  AskItemKind,
  AskMadeOfId,
  AskParams,
  AskTopic,
  AskWord,
} from './types';

const ALL_LEVELS: readonly Level[] = ['plan', 'track', 'link'];
const SPENDING_LEVELS: readonly Level[] = ['track', 'link'];

export const NO_PARAMS: AskParams = {
  amountCents: null,
  itemId: null,
  word: null,
  isAmountUnclear: false,
  isNameUnclear: false,
  partsCents: null,
  untilOn: null,
  isPastSight: false,
  isAboutBills: false,
  kindLabel: null,
  spendOn: null,
  words: [],
};

const DOORS = {
  start: { label: 'Start your plan', target: { view: 'start' } },
  free: { label: 'See Free to Spend', target: { view: 'freeToSpend' } },
  days: { label: 'See your paydays', target: { tab: 'days' } },
  fixes: { label: 'See things to fix', target: { view: 'fixes' } },
  history: { label: 'See History', target: { more: 'changeLog' } },
  horizon: { label: 'See Horizon', target: { section: 'horizon' } },
  home: { label: 'Open Home', target: { tab: 'home' } },
  plan: { label: 'Open Plan', target: { tab: 'plan' } },
  income: { label: 'See income', target: { section: 'income' } },
  bills: { label: 'See bills', target: { section: 'bills' } },
  envelopes: { label: 'See envelopes', target: { section: 'envelopes' } },
  goals: { label: 'See goals', target: { section: 'goals' } },
  cards: { label: 'See cards', target: { section: 'cards' } },
  accounts: { label: 'See accounts', target: { more: 'accounts' } },
  needsHome: { label: 'Open Needs a home', target: { view: 'needsHome' } },
} satisfies Record<string, AskDoor>;

const amountOf = ({
  lowCents,
  highCents,
}: {
  lowCents: number;
  highCents: number;
}) =>
  lowCents === highCents
    ? money(highCents)
    : `${money(lowCents)} to ${money(highCents)}`;
const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

const FIGURE_PATTERN =
  /\$[\d,]+(?:\.\d+)?|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s\d{1,2}(?:st|nd|rd|th)(?:,\s\d{4})?|\b\d+\b/g;

const say = (
  text: string,
  door: AskDoor | null,
  missing: string | null = null,
): AskAnswer => ({
  text,
  figures: text.match(FIGURE_PATTERN) ?? [],
  door,
  missing,
  choices: [],
  hidden: null,
  caveat: '',
});

const safely = (answer: AskAnswer, hidden: string): AskAnswer => ({
  ...answer,
  hidden,
});

const toItem = (
  section: 'bills' | 'envelopes' | 'goals' | 'horizon' | 'cards',
  itemId: string,
  name: string,
): AskDoor => ({ label: `See ${name}`, target: { section, itemId } });

const PICKED = 8;

const pickOne = (
  kind: string,
  entries: readonly { id: string; name: string }[],
): AskAnswer => ({
  ...say(
    `I don't see ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind} by that name.`,
    null,
    'which',
  ),
  choices: entries
    .filter(
      (entry, index, all) =>
        all.findIndex((other) => other.id === entry.id) === index,
    )
    .slice(0, kind === 'card' ? entries.length : PICKED)
    .map(({ id, name }) => ({ itemId: id, label: name })),
});

const isUnpicked = (params: AskParams) =>
  params.isNameUnclear && params.itemId === null;

const NOT_SET = "Free to Spend isn't set yet.";
const two = (...parts: string[]) => parts.filter(Boolean).join(' ');

// What Home knows is still said when it has no Free to Spend figure either.
const unknownFree = (facts: AskFacts) => {
  const trouble = topTrouble(facts, WHOLE_PLAN);
  const door = {
    label: MONEY_CARD_WORDS.addBalance,
    target: DOORS.start.target,
  };
  return say(
    trouble
      ? two(trouble, NOT_SET)
      : `${NOT_SET} Add your balance to fill it in.`,
    door,
    'starting money',
  );
};

const isPayDue = (facts: AskFacts) => facts.pays[0]?.on === facts.today;

// A pay due today is not money to count towards, so dates run to the one after it.
const nextPayOn = (facts: AskFacts) =>
  facts.pays.find((pay) => pay.on > facts.today)?.on ?? null;

const onDay = (facts: AskFacts, on: number) =>
  on === facts.today ? 'today' : `on ${day(on)}`;

const FREE_AREAS: readonly AskArea[] = [
  'bills',
  'cards',
  'pay',
  'envelopes',
  'fixes',
];

// Free to Spend is never offered as spare while something is late, short or counting on it.
const findCaveat = (
  facts: AskFacts,
  areas: readonly AskArea[] = FREE_AREAS,
) => {
  const trouble = topTrouble(facts, areas);
  if (trouble) return trouble;
  const names = facts.drawnNames;
  if (names.length === 0) return '';
  return `${listed(names, (name) => name)} ${names.length === 1 ? 'counts' : 'count'} on some of it.`;
};

// A yes or a "fits" owns up in the same breath.
const withBut = (text: string, caveat: string) =>
  caveat
    ? `${text.replace(/\.$/, '')}, but ${caveat.replace(/^(You|A bill|Things|It)/, (lead) => lead.toLowerCase())}`
    : text;

const describeFree = (facts: AskFacts): AskAnswer => {
  const free = facts.freeCents;
  if (free === null) return unknownFree(facts);
  const next = nextPayOn(facts);
  const nextLine = next === null ? '' : `Your next pay is ${day(next)}.`;
  const getThen = () => {
    const caveat = findCaveat(facts);
    if (caveat) return caveat;
    return isPayDue(facts) ? 'Your pay is due today.' : nextLine;
  };
  const hidden = two(`Free to Spend is ${money(Math.abs(free))}.`, nextLine);
  const getText = () => {
    if (free < 0)
      return two(`You're over-assigned by ${money(-free)}.`, getThen());
    if (free === 0)
      return two(
        `Free to Spend is ${money(0)}, so all your money has a job.`,
        getThen(),
      );
    return two(`You have ${money(free)} of Free to Spend.`, getThen());
  };
  return safely(say(getText(), DOORS.free), hidden);
};

const HELD_WORDS: Record<AskMadeOfId, string> = {
  envelopes: 'in envelopes',
  goals: 'in goals',
  horizon: 'for Horizon events',
  bills: 'for bills',
  cards: 'for cards',
};

const describeMadeOf = (facts: AskFacts): AskAnswer => {
  const { freeCents, allCents, madeOf } = facts;
  if (freeCents === null || allCents === null || madeOf === null)
    return unknownFree(facts);
  const held = madeOf
    .filter(
      (part) =>
        part.cents !== 0 && (facts.level !== 'plan' || part.id !== 'cards'),
    )
    .sort((a, b) => b.cents - a.cents);
  const figure =
    freeCents < 0
      ? `You're over-assigned by ${money(-freeCents)}`
      : `Free to Spend is ${money(freeCents)}`;
  const source = facts.isFromBank
    ? 'your bank balances'
    : 'everything you have';
  const hidden = `Free to Spend is ${money(Math.abs(freeCents))}, worked from ${source} with what your plan sets aside taken out.`;
  const parts = held.map(
    (part) => `${money(part.cents)} ${HELD_WORDS[part.id]}`,
  );
  const aside =
    held.length === 0
      ? `Nothing is set aside out of ${money(allCents)}.`
      : `${listed(parts, (part) => part)} ${held.length === 1 ? 'is' : 'are'} set aside from ${money(allCents)}.`;
  return safely(
    say(`${figure}, worked from ${source}. ${aside}`, DOORS.free),
    hidden,
  );
};

const describeUntil = (facts: AskFacts): AskAnswer => {
  const answer = sayUntil(facts);
  const next = nextPayOn(facts);
  if (facts.freeCents === null || next === null) return answer;
  return safely(
    answer,
    `Your ${money(Math.abs(facts.freeCents))} of Free to Spend has to last until your pay on ${day(next)}.`,
  );
};

const sayUntil = (facts: AskFacts): AskAnswer => {
  if (facts.freeCents === null) return unknownFree(facts);
  const next = nextPayOn(facts);
  if (next === null)
    return say(
      isPayDue(facts)
        ? 'Your pay is due today, and no pay after it is in your plan.'
        : 'No pay is coming up in your plan.',
      DOORS.income,
      'next pay',
    );
  const lead =
    facts.freeCents < 0
      ? `You're over-assigned by ${money(-facts.freeCents)} until your next pay on ${day(next)}.`
      : `Your ${money(facts.freeCents)} of Free to Spend has to last until your next pay on ${day(next)}.`;
  return say(
    two(lead, topTrouble(facts, ['bills', 'cards', 'pay'])),
    DOORS.free,
  );
};

const describeAfford = (facts: AskFacts, params: AskParams): AskAnswer => {
  const free = facts.freeCents;
  const amount = params.amountCents;
  // Without a bank behind Free to Spend, the envelope named is what the person asked against.
  const named =
    facts.level === 'track' || free === null
      ? findSpendEnvelopes(facts, params)
      : [];
  if (amount !== null && !params.isAmountUnclear && named.length === 1)
    return describeFromEnvelope(facts, params, named[0], amount);
  if (free === null) {
    const unknown = unknownFree(facts);
    const trouble = topTrouble(facts, WHOLE_PLAN);
    if (!trouble || amount === null) return unknown;
    return say(
      two(
        trouble,
        `${NOT_SET.slice(0, -1)}, so I can't say whether ${money(amount)} fits.`,
      ),
      unknown.door,
      'starting money',
    );
  }
  if (params.isAmountUnclear)
    return say(
      "I'm not sure of the amount. Type it as one number, for example 1200.",
      null,
      'amount',
    );
  if (amount === null)
    return say(
      "Tell me an amount and I'll compare it with Free to Spend.",
      null,
      'amount',
    );
  const parts = params.partsCents ?? [amount];
  const together = parts.length > 1 ? ' together' : '';
  if (free < 0)
    return say(
      `Free to Spend is already below zero, so ${money(amount)} is more than what's free.`,
      DOORS.free,
    );
  const trouble = findCaveat(facts);
  const has = `Free to Spend has ${money(free)}`;
  if (amount > free) {
    const isEachWithin =
      parts.length > 1 && parts.every((part) => part <= free) && !trouble;
    return say(
      two(
        `${has}, so ${money(amount)}${together} is ${money(amount - free)} more than that.`,
        isEachWithin ? 'On its own, each one fits.' : trouble,
      ),
      DOORS.free,
    );
  }
  return say(
    two(
      `${has}, and ${money(amount)}${together} leaves ${money(free - amount)}.`,
      trouble,
    ),
    DOORS.free,
  );
};

const describeFromEnvelope = (
  facts: AskFacts,
  params: AskParams,
  envelope: AskFacts['envelopes'][number],
  amount: number,
) => {
  const { name, cents } = envelope;
  const together = (params.partsCents?.length ?? 0) > 1 ? ' together' : '';
  const held = describeHeld(facts.level, name, cents);
  const asked = `${money(amount)}${together}`;
  const getLead = () => {
    if (amount <= cents)
      return `${held}, and ${asked} leaves ${money(cents - amount)}.`;
    return cents < 0
      ? `${held} already, so ${asked} doesn't fit in it.`
      : `${held}, so ${asked} is ${money(amount - cents)} short.`;
  };
  const lead = getLead();
  const getSpare = () => {
    if (amount <= cents) return '';
    return facts.freeCents === null
      ? NOT_SET
      : `Free to Spend has ${money(facts.freeCents)}.`;
  };
  return say(
    two(lead, topTrouble(facts, WHOLE_PLAN, lead) || getSpare()),
    toItem('envelopes', envelope.id, name),
  );
};

const noPay = () =>
  say('No pay is coming up in your plan.', DOORS.income, 'next pay');

const describeNextPay = (facts: AskFacts): AskAnswer => {
  const [first, second] = facts.pays;
  const [missed = ''] = describeMissed(facts.missedPays);
  if (!first)
    return missed
      ? say(`${missed} No pay after that is in your plan.`, DOORS.days)
      : noPay();
  const amount =
    first.lowCents === first.highCents
      ? money(first.highCents)
      : `${money(first.lowCents)} to ${money(first.highCents)}`;
  const verb = first.isConfirmed ? 'came in' : 'is expected';
  const when = first.on === facts.today ? 'today' : day(first.on);
  const getThen = () => {
    if (!second) return '';
    return second.name === first.name
      ? `Then again on ${day(second.on)}.`
      : `Then ${second.name} on ${day(second.on)}.`;
  };
  const coming = `${amount} from ${first.name} ${verb} ${when}.`;
  return say(
    missed
      ? two(missed, `Next, ${money(first.highCents)} ${verb} ${when}.`)
      : two(coming, getThen()),
    DOORS.days,
  );
};

const describePayLines = (
  facts: AskFacts,
  on: number,
  covers: readonly { name: string; cents: number }[],
) => {
  const pay = on === facts.today ? "Today's pay" : `Your ${day(on)} pay`;
  if (covers.length === 0)
    return say(`${pay} has nothing to set aside yet.`, DOORS.days);
  return say(
    `${pay} covers ${listed(covers, (line) => `${line.name} (${money(line.cents)})`)}.`,
    DOORS.days,
  );
};

const describeCovers = (facts: AskFacts): AskAnswer => {
  const [first] = facts.pays;
  if (!first) return noPay();
  if (first.covers === null)
    return say("I'm still working that out.", DOORS.days, 'forecast');
  return describePayLines(facts, first.on, first.covers);
};

const findPart = (facts: AskFacts, itemId: string | null) =>
  facts.day?.parts.find((part) => itemId === null || part.itemId === itemId) ??
  null;

const describePart = (facts: AskFacts, params: AskParams) => {
  if (!facts.day) return null;
  const part = findPart(facts, params.itemId);
  if (!part) {
    const doubts = listDoubts(
      readStanding(facts, { areas: ['bills', 'banks'] }),
    );
    return say(
      two('No bill is only part funded by this pay.', doubts[0] ?? ''),
      DOORS.bills,
    );
  }
  const left = part.totalCents - part.setAsideCents - part.cents;
  const getThis = () => {
    if (left <= 0)
      return `This pay adds ${money(part.cents)}, which finishes it.`;
    if (part.shortCents > 0)
      return `This pay can only cover ${money(part.cents)} of the ${money(part.demandCents)} it asked for.`;
    return `This pay adds ${money(part.cents)}, and later pays add the rest.`;
  };
  const already =
    part.setAsideCents > 0
      ? `, and ${money(part.setAsideCents)} is already set aside`
      : '';
  return say(
    `${part.name} is ${money(part.totalCents)}, due ${day(part.dueOn)}${already}. ${getThis()}`,
    DOORS.bills,
  );
};

const describeLight = (facts: AskFacts) => {
  if (!facts.day) return null;
  const [first] = facts.day.wants;
  return say(
    first === undefined
      ? 'No Want on this pay can give, so Runway suggests Free to Spend. Nothing changes until you save it.'
      : `Runway suggests taking it from your Wants first, starting with ${first}. Nothing changes until you save it.`,
    null,
  );
};

const describeDayCovers = (facts: AskFacts) =>
  facts.day ? describePayLines(facts, facts.day.on, facts.day.covers) : null;

const noBills = () =>
  say("You haven't added a bill yet.", DOORS.bills, 'bills');

const unpaid = (facts: AskFacts) =>
  facts.bills
    .filter((bill) => !bill.isPaid)
    .sort((a, b) => a.dueOn - b.dueOn || a.name.localeCompare(b.name));

const byName = (entry: { name: string }) => entry.name;

const describeBillLead = (bill: AskBill) => {
  const { name, shortCents, setAsideCents } = bill;
  const due = `${amountOf(bill)} due ${day(bill.dueOn)}`;
  const auto = bill.isAutopay ? ' on autopay' : '';
  if (bill.isOverdue)
    return `${name} was due ${day(bill.dueOn)} and isn't marked paid.`;
  if (bill.isSetAsideInFull && shortCents === 0)
    return `${name} is set aside in full${bill.isAutopay ? ' and on autopay' : ''}, ${due}.`;
  if (setAsideCents > 0)
    return `${money(setAsideCents)} of ${money(bill.highCents)} is set aside for ${name}, due ${day(bill.dueOn)}.`;
  if (bill.isCoveredByFree && shortCents === 0)
    return `Free to Spend covers ${name}, ${due}.`;
  return `No money is set aside yet for ${name}, ${due}${auto}.`;
};

const describeBillSafely = (bill: AskBill) =>
  `${bill.name}, ${amountOf(bill)}, ${bill.isOverdue ? 'was' : 'is'} due ${day(bill.dueOn)}.`;

// A bill is only called fine when nothing about it is wrong.
const describeBillStanding = (facts: AskFacts, bill: AskBill) => {
  const lead = describeBillLead(bill);
  if (bill.shortCents > 0)
    return `${lead} It's ${money(bill.shortCents)} short.`;
  const { wrong } = readStanding(facts, {
    areas: bill.isCoveredByFree ? ['bills', 'free'] : ['bills'],
    billName: bill.name,
  });
  const [first = ''] = wrong;
  if (bill.isOverdue) return lead;
  // A shortfall on a later payment of it is not said of this one.
  const later = facts.problems?.find(
    (problem) => problem.name === bill.name && problem.on > bill.dueOn,
  );
  if (later)
    return `${lead} Later, the plan leaves it ${money(later.shortCents)} short on ${day(later.on)}.`;
  return withBut(lead, first.replace(`${bill.name} is`, "It's"));
};

const describeNextBill = (facts: AskFacts, params: AskParams): AskAnswer => {
  const { late } = readStanding(facts, { areas: ['bills', 'cards'] });
  const upcoming = facts.costs
    .filter((cost) => !cost.isOverdue)
    .sort((a, b) => a.dueOn - b.dueOn);
  if (facts.bills.length === 0 && late.length === 0 && upcoming.length === 0)
    return noBills();
  if (params.itemId !== null && facts.bills.length > 0)
    return describeCovered(facts, params);
  if (isUnpicked(params) && facts.bills.length > 0)
    return pickOne('bill', facts.bills);
  const [past = ''] = late;
  const bill = unpaid(facts).find(
    (entry) => !entry.isOverdue && !past.includes(entry.name),
  );
  const [cost] = upcoming;
  const next = past ? 'Next is ' : '';
  if (cost && (!bill || cost.dueOn < bill.dueOn)) {
    const amount = cost.cents === null ? '' : `, ${money(cost.cents)},`;
    return say(
      two(
        past,
        `${next}${cost.name}${amount}${past ? '' : ' is'} due ${day(cost.dueOn)}.`,
      ),
      toItem('horizon', cost.itemId, cost.name),
    );
  }
  if (bill) {
    const short =
      bill.shortCents > 0 ? `, and ${money(bill.shortCents)} short` : '';
    const getLine = (tail: string) =>
      two(
        past,
        `${next}${bill.name}, ${amountOf(bill)}${past ? '' : ', is'} due ${day(bill.dueOn)}${tail}.`,
      );
    const text = past ? getLine(short) : describeBillStanding(facts, bill);
    return safely(say(text, toItem('bills', bill.id, bill.name)), getLine(''));
  }
  return say(
    two(
      `No bill is coming due in the next ${BILL_DAYS} days.`,
      topTrouble(facts, ['bills', 'cards', 'fixes']),
    ),
    DOORS.bills,
  );
};

interface Due {
  name: string;
  cents: number;
  isRange: boolean;
  dueOn: number;
  isPast: boolean;
}

const listDue = (facts: AskFacts, before: number): Due[] =>
  [
    ...unpaid(facts).map((bill) => ({
      name: bill.name,
      cents: bill.highCents,
      isRange: bill.lowCents !== bill.highCents,
      dueOn: bill.dueOn,
      isPast: bill.isOverdue,
    })),
    ...facts.costs.map((cost) => ({
      name: cost.name,
      cents: cost.cents ?? 0,
      isRange: cost.cents === null,
      dueOn: cost.dueOn,
      isPast: cost.isOverdue,
    })),
    ...(facts.level === 'plan' ? [] : facts.cards).flatMap((card) =>
      card.dueOn !== null && (card.isPastDue || card.owedCents > 0)
        ? [
            {
              name: card.name,
              cents: card.owedCents,
              isRange: false,
              dueOn: card.dueOn,
              isPast: card.isPastDue,
            },
          ]
        : [],
    ),
  ]
    .filter((entry) => entry.isPast || entry.dueOn < before)
    .sort((a, b) => Number(b.isPast) - Number(a.isPast) || a.dueOn - b.dueOn);

// What is due in a stretch of time: anything late first, then one total and two names.
const describeWindow = (
  facts: AskFacts,
  before: number,
  when: string,
  isPastSight = false,
): AskAnswer => {
  const due = listDue(facts, before);
  const past = due.filter((entry) => entry.isPast);
  const ahead = due.filter((entry) => !entry.isPast);
  const [late = ''] = readStanding(facts, { areas: ['bills', 'cards'] }).late;
  const total = ahead.reduce((sum, entry) => sum + entry.cents, 0);
  const about = ahead.some((entry) => entry.isRange) ? 'About ' : '';
  const names = listed(ahead, byName);
  const more = past.length > 0 ? ' more' : '';
  const next = listDue(facts, Infinity).find((entry) => !entry.isPast);
  const trouble = late ? '' : topTrouble(facts, WHOLE_PLAN);
  // A name the second sentence says is left out of the first.
  const isNamedTwice = ahead.some((entry) => trouble.includes(entry.name));
  const getAhead = (hasFigures: boolean) => {
    if (isPastSight)
      return `${SIGHT_LEAD} ${day(facts.today + BILL_DAYS * DAY_MS)}${hasFigures ? `, with ${money(total)} due by then` : ''}.`;
    if (ahead.length > 0)
      return hasFigures
        ? `${about}${money(total)}${more} is due ${when}${isNamedTwice ? '' : `, for ${names}`}.`
        : `${names} ${ahead.length === 1 ? 'is' : 'are'} due ${when}.`;
    return `Nothing ${past.length > 0 ? 'else ' : ''}is due ${when}.`;
  };
  const getSecond = (hasFigures: boolean) => {
    if (hasFigures && (ahead.length > 0 || past.length > 0))
      if (trouble) return trouble;
    if (ahead.length > 0 || past.length > 0 || !next) return '';
    return `Next is ${next.name} on ${day(next.dueOn)}.`;
  };
  const getText = (hasFigures: boolean) =>
    past.length > 0 || late
      ? two(late, getAhead(hasFigures))
      : two(getAhead(hasFigures), getSecond(hasFigures));
  return safely(say(getText(true), DOORS.bills), getText(false));
};

const describeDueBy = (facts: AskFacts, params: AskParams): AskAnswer => {
  const horizon = facts.today + BILL_DAYS * DAY_MS;
  const until = Math.min(
    Math.max(params.untilOn ?? readWeekEnd(facts, params), facts.today),
    horizon,
  );
  const when =
    until === facts.today
      ? 'today'
      : until === facts.today + DAY_MS
        ? 'by tomorrow'
        : `by ${day(until)}`;
  return describeWindow(facts, until + DAY_MS, when, params.isPastSight);
};

// "This week" runs through Sunday.
const readWeekEnd = (facts: AskFacts, params: AskParams) =>
  /\bweek\b/.test(params.words.join(' '))
    ? facts.today + ((7 - new Date(facts.today).getUTCDay()) % 7) * DAY_MS
    : facts.today;

const describeBillList = (facts: AskFacts): AskAnswer => {
  const due = unpaid(facts);
  if (due.length === 0)
    return say('Nothing is waiting to be paid on your bills.', DOORS.bills);
  const list = listed(due, (bill) => `${bill.name} on ${day(bill.dueOn)}`);
  const lead = `Your bills include ${list}.`;
  const [past = ''] = readStanding(facts, { areas: ['bills'] }).late;
  if (!past)
    return safely(
      say(two(lead, topTrouble(facts, ['bills'], lead)), DOORS.bills),
      lead,
    );
  // A late bill is said once, first, and left out of the list after it.
  const rest = due.filter((bill) => !past.includes(bill.name));
  const also =
    rest.length === 0
      ? ''
      : `Also waiting ${rest.length === 1 ? 'is' : 'are'} ${listed(rest, (bill) => `${bill.name} on ${day(bill.dueOn)}`)}.`;
  return safely(say(two(past, also), DOORS.bills), lead);
};

const readLimit = (facts: AskFacts, params: AskParams) => {
  if (params.untilOn !== null)
    return { before: params.untilOn + DAY_MS, on: params.untilOn };
  const pay = /\b(before|by)\b.*\b(pay\w*|paid)\b/.test(params.words.join(' '))
    ? nextPayOn(facts)
    : null;
  return pay === null ? null : { before: pay, on: pay };
};

// "Any cards due": the ones that match, or that none of that kind do.
const describeMatching = (facts: AskFacts, params: AskParams): AskAnswer => {
  const said = params.words.join(' ');
  const [, kind] = /\b(bill|card|envelope|goal)s?\b/.exec(said) ?? [];
  if (!kind) return describeOk(facts, params);
  const isDue =
    /\bdue\b/.test(said) && !/\b(over ?due|past due|late)\b/.test(said);
  const isShort = /\bshort\b/.test(said);
  const limit = readLimit(facts, params);
  const inTime = (on: number | null) =>
    limit === null || (on !== null && on < limit.before);
  const getWhen = () => {
    if (limit === null) return '';
    if (limit.before === limit.on || /\bbefore\b/.test(said))
      return ` before ${day(limit.on)}`;
    return limit.on === facts.today ? ' today' : ` by ${day(limit.on)}`;
  };
  const when = getWhen();
  const shortOf = (name: string) =>
    facts.problems?.find((problem) => problem.name === name)?.shortCents ?? 0;
  const dueWords = (on: number | null) =>
    on === null ? '' : ` due ${day(on)}`;
  const found = () => {
    if (kind === 'card') {
      const cards = byDue(facts).filter((card) => {
        if (isShort) return shortOf(card.name) > 0;
        if (!isDue) return card.isPastDue;
        return (card.isPastDue || card.owedCents > 0) && inTime(card.dueOn);
      });
      return {
        none: isShort
          ? 'are short'
          : isDue
            ? `have a payment due${when}`
            : 'are past due',
        door: DOORS.cards,
        rows: cards.map((card) => ({
          name: card.name,
          text: `${card.name} has ${money(isShort ? shortOf(card.name) : card.owedCents)}${dueWords(card.dueOn)}`,
          safe: `${card.name}${dueWords(card.dueOn)}`,
        })),
      };
    }
    if (kind === 'envelope')
      return {
        none: 'are over',
        door: DOORS.envelopes,
        rows: overEnvelopes(facts).map((entry) => ({
          name: entry.name,
          text: `${entry.name} is ${money(-entry.cents)} over`,
          safe: entry.name,
        })),
      };
    if (kind === 'goal')
      return {
        none: 'are behind',
        door: DOORS.goals,
        rows: facts.goals
          .filter((goal) => goal.state === 'behind')
          .map((goal) => ({
            name: goal.name,
            text: `${goal.name} is behind`,
            safe: goal.name,
          })),
      };
    const bills = unpaid(facts).filter((bill) => {
      if (isShort) return bill.shortCents > 0;
      if (!isDue) return bill.isOverdue;
      return inTime(bill.dueOn);
    });
    return {
      none: isShort
        ? 'are short'
        : isDue
          ? `are due${when || ` in the next ${BILL_DAYS} days`}`
          : 'are past due',
      door: DOORS.bills,
      rows: bills.map((bill) => ({
        name: bill.name,
        text: isShort
          ? `${bill.name} is ${money(bill.shortCents)} short`
          : `${bill.name} on ${day(bill.dueOn)}`,
        safe: `${bill.name} on ${day(bill.dueOn)}`,
      })),
    };
  };
  const { none, door, rows } = found();
  if (rows.length === 0) return say(`None of your ${kind}s ${none}.`, door);
  const intro =
    isDue && kind === 'bill'
      ? `Due next ${rows.length === 1 ? 'is' : 'are'} `
      : '';
  const lead = `${intro}${listed(rows, (row) => row.text)}.`;
  const [marked = ''] =
    kind === 'bill' && isDue ? [topTrouble(facts, ['bills'], lead)] : [];
  const answer = say(two(lead, marked), door);
  return isDue ? safely(answer, `${listed(rows, (row) => row.safe)}.`) : answer;
};

// A question about one kind of thing speaks of it first, then of the one thing wrong elsewhere.
const describeKind = (facts: AskFacts, params: AskParams): AskAnswer => {
  const said = params.words.join(' ');
  const [, kind] = /\b(card|envelope|goal)s\b/.exec(said) ?? [];
  if (!kind) return describeOk(facts, params);
  if (kind === 'card' && facts.cards.length === 0) return noCards();
  if (kind === 'envelope' && facts.envelopes.length === 0) return noEnvelopes();
  if (kind === 'goal' && facts.goals.length === 0)
    return say("You haven't added a goal yet.", DOORS.goals, 'goals');
  const getOwn = () => {
    if (kind === 'card') {
      const cards = [...facts.cards].sort(
        (a, b) =>
          Number(b.isPastDue) - Number(a.isPastDue) ||
          (a.dueOn ?? Infinity) - (b.dueOn ?? Infinity),
      );
      const describe = (card: AskFacts['cards'][number]) => {
        const due = card.dueOn === null ? '' : ` due ${day(card.dueOn)}`;
        const when = card.isPastDue
          ? ` past due since ${day(card.dueOn ?? 0)}`
          : due;
        return `${card.name} has ${money(card.owedCents)}${when}`;
      };
      return {
        text: `${listed(cards, describe)}.`,
        hidden: `Your cards are ${listed(cards, byName)}.`,
        door: DOORS.cards,
      };
    }
    if (kind === 'envelope') {
      const over = overEnvelopes(facts);
      return {
        text:
          over.length === 0
            ? 'None of your envelopes are over.'
            : `${listed(over, (entry) => `${entry.name} is ${money(-entry.cents)} over`)}.`,
        hidden: `Your envelopes include ${listed(facts.envelopes, byName)}.`,
        door: DOORS.envelopes,
      };
    }
    const describe = (goal: AskFacts['goals'][number]) =>
      `${goal.name} has ${money(goal.savedCents)} of ${money(goal.targetCents)}${goal.state === 'behind' ? ' and is behind' : ''}`;
    const goals = [...facts.goals].sort(
      (a, b) => Number(b.state === 'behind') - Number(a.state === 'behind'),
    );
    const behind = goals.filter((goal) => goal.state === 'behind');
    const getText = () => {
      if (behind.length < 2) return `${listed(goals, describe)}.`;
      return `${behind.length} of your ${goals.length} goals are behind, including ${behind[0].name} and ${behind[1].name}.`;
    };
    return {
      text: getText(),
      hidden: `Your goals include ${listed(goals, byName)}.`,
      door: DOORS.goals,
    };
  };
  const { text, hidden, door } = getOwn();
  // The kind's own trouble is already marked above.
  const trouble = topTrouble(
    facts,
    WHOLE_PLAN.filter((area) => area !== `${kind}s`),
    text,
  );
  const also = trouble
    ? `Also, ${trouble.replace(/^(Things|A bill)/, (lead) => lead.toLowerCase())}`
    : '';
  return safely(say(two(text, also), door), hidden);
};

// Paid off, for a card, means what it holds now and whether that money is set aside.
const describeMovesFirst = (cards: AskFacts['cards']) => {
  const moving = cards.filter((card) => card.moveCents > 0);
  if (moving.length === 0) return '';
  const total = moving.reduce((sum, card) => sum + card.moveCents, 0);
  return moving.length === 1
    ? `${money(total)} still has to move first.`
    : `${money(total)} still has to move first, for ${listed(moving, byName)}.`;
};

const describeCardsPaid = (facts: AskFacts, params: AskParams): AskAnswer => {
  if (facts.cards.length === 0) return noCards();
  const own = facts.cards.filter((card) => card.id === params.itemId);
  const about = own.length > 0 ? own : facts.cards;
  const { freeCents } = facts;
  const owing = about
    .filter((card) => card.owedCents > 0)
    .sort((a, b) => Number(b.isPastDue) - Number(a.isPastDue));
  const hidden = `Your cards are ${listed(about, byName)}.`;
  if (owing.length === 0)
    return safely(
      say(
        two(
          `Nothing is waiting to be paid on ${about.length === 1 ? about[0].name : 'your cards'}.`,
          topTrouble(facts, ['cards']),
        ),
        DOORS.cards,
      ),
      hidden,
    );
  const held =
    freeCents !== null && freeCents >= 0
      ? 'set aside out of Free to Spend'
      : 'not all set aside';
  const list = listed(
    owing,
    (card) =>
      `${card.name} has ${money(card.owedCents)} ${card.isPastDue ? 'past due' : 'to pay'}`,
  );
  const getSecond = () => {
    const trouble = topTrouble(facts, ['cards', 'free']);
    // A late card already says so beside its amount.
    if (trouble && !owing.some((card) => trouble.includes(card.name)))
      return trouble;
    return describeMovesFirst(owing);
  };
  return safely(
    say(two(`${list}, ${held}.`, getSecond()), DOORS.cards),
    hidden,
  );
};

const describeBeforePay = (facts: AskFacts): AskAnswer => {
  const next = nextPayOn(facts);
  if (facts.bills.length === 0 && listDue(facts, next ?? 0).length === 0)
    return noBills();
  if (next === null) return noPay();
  return describeWindow(facts, next, `before your pay on ${day(next)}`);
};

const isSameMonth = (a: number, b: number) =>
  new Date(a).getUTCFullYear() === new Date(b).getUTCFullYear() &&
  new Date(a).getUTCMonth() === new Date(b).getUTCMonth();

const describeThisMonth = (facts: AskFacts): AskAnswer => {
  const nextMonth = Date.UTC(
    new Date(facts.today).getUTCFullYear(),
    new Date(facts.today).getUTCMonth() + 1,
  );
  if (facts.bills.length === 0 && listDue(facts, nextMonth).length === 0)
    return noBills();
  return describeWindow(facts, nextMonth, 'this month');
};

const isAboutAll = (params: AskParams) =>
  params.itemId === null &&
  params.words.length > 0 &&
  !/\bnext (bill|payment)\b/.test(params.words.join(' '));

// Said only once nothing anywhere is wrong or unknown.
const describeAllCovered = (facts: AskFacts): AskAnswer => {
  const due = unpaid(facts);
  const waiting = due.filter(
    (bill) => !bill.isSetAsideInFull && !bill.isCoveredByFree,
  );
  const getText = () => {
    if (waiting.length > 0)
      return `${listed(waiting, byName)} ${waiting.length === 1 ? "isn't" : "aren't"} set aside in full yet.`;
    if (due.length === 0) return 'Nothing is waiting to be paid on your bills.';
    return due.every((bill) => bill.isSetAsideInFull)
      ? `Every bill in the next ${BILL_DAYS} days is set aside in full.`
      : `Every bill in the next ${BILL_DAYS} days is set aside or covered by Free to Spend.`;
  };
  return safely(
    say(getText(), DOORS.bills),
    due.length === 0
      ? 'Show amounts to see where your bills stand.'
      : `Your bills include ${listed(due, byName)}.`,
  );
};

const describeCovered = (facts: AskFacts, params: AskParams): AskAnswer => {
  if (facts.bills.length === 0) return noBills();
  if (isAboutAll(params) && !isUnpicked(params))
    return describeAllCovered(facts);
  if (isUnpicked(params)) return pickOne('bill', facts.bills);
  const own = facts.bills
    .filter((bill) => bill.id === params.itemId)
    .sort((a, b) => a.dueOn - b.dueOn);
  const bill =
    params.itemId === null
      ? unpaid(facts)[0]
      : (own.find((entry) => !entry.isPaid) ?? own[0]);
  if (!bill)
    return say(
      'I see no payment of it coming in the next 45 days.',
      DOORS.bills,
    );
  const door = toItem('bills', bill.id, bill.name);
  return bill.isPaid
    ? say(`${bill.name} is paid for ${day(bill.dueOn)}.`, door)
    : safely(
        say(describeBillStanding(facts, bill), door),
        `${describeBillSafely(bill)} Show amounts to see whether it's covered.`,
      );
};

const describeOverdue = (facts: AskFacts): AskAnswer => {
  if (facts.problems === null)
    return say("I'm still working that out.", DOORS.home, 'forecast');
  const { late } = readStanding(facts, { areas: ['bills', 'cards', 'pay'] });
  if (late.length > 0) {
    const isPayOnly = late.length === describeMissed(facts.missedPays).length;
    return say(two(...late.slice(0, 2)), isPayOnly ? DOORS.days : DOORS.home);
  }
  if (facts.bills.length === 0 && facts.cards.length === 0) return noBills();
  return say('Nothing is overdue.', DOORS.home);
};

const noEnvelopes = () =>
  say("You haven't added an envelope yet.", DOORS.envelopes, 'envelopes');

const describeHeld = (level: Level, name: string, cents: number) => {
  const figure = describeEnvelopeFigure(level, cents);
  if (figure.word === 'over') return `${name} is ${money(-cents)} over`;
  if (level === 'plan') return `${money(cents)} is assigned to ${name}`;
  return level === 'link'
    ? `${name} has ${money(cents)} safe to spend`
    : `${name} has ${money(cents)} left`;
};

const describeEnvelope = (facts: AskFacts, params: AskParams): AskAnswer => {
  if (facts.envelopes.length === 0) return noEnvelopes();
  if (isUnpicked(params)) return pickOne('envelope', facts.envelopes);
  const envelope = facts.envelopes.find((entry) => entry.id === params.itemId);
  if (!envelope)
    return safely(
      say(
        `${listed(
          [...facts.envelopes].sort(
            (a, b) => Number(b.cents < 0) - Number(a.cents < 0),
          ),
          (entry) => describeHeld(facts.level, entry.name, entry.cents),
        )}.`,
        DOORS.envelopes,
      ),
      `Your envelopes include ${listed(facts.envelopes, byName)}.`,
    );
  const next =
    envelope.nextFillOn === null || envelope.nextFillCents === null
      ? ''
      : ` It gets ${money(envelope.nextFillCents)} ${onDay(facts, envelope.nextFillOn)}.`;
  return safely(
    say(
      `${describeHeld(facts.level, envelope.name, envelope.cents)}.${next}`,
      toItem('envelopes', envelope.id, envelope.name),
    ),
    `Show amounts to see what ${envelope.name} has.${next}`,
  );
};

const overEnvelopes = (facts: AskFacts) =>
  facts.envelopes.filter((envelope) => envelope.cents < 0);

const describeOver = (facts: AskFacts): AskAnswer => {
  if (facts.envelopes.length === 0) return noEnvelopes();
  const over = overEnvelopes(facts);
  return say(
    over.length === 0
      ? 'No envelope is over.'
      : `${listed(over, (entry) => `${entry.name} is ${money(-entry.cents)} over`)}.`,
    DOORS.envelopes,
  );
};

const describeGoal = (facts: AskFacts, params: AskParams): AskAnswer => {
  if (facts.goals.length === 0)
    return say("You haven't added a goal yet.", DOORS.goals, 'goals');
  if (isUnpicked(params)) return pickOne('goal', facts.goals);
  const goal = facts.goals.find((entry) => entry.id === params.itemId);
  const describeSaved = (entry: (typeof facts.goals)[number]) =>
    `${entry.name} has ${money(entry.savedCents)} of ${money(entry.targetCents)} saved`;
  if (!goal) {
    const all = `${listed(facts.goals, describeSaved)}.`;
    return safely(say(all, DOORS.goals), all);
  }
  const getRest = () => {
    if (goal.state === 'done') return " It's reached.";
    if (goal.state === 'idle') return " You're not saving for it yet.";
    if (goal.state === 'behind' && goal.targetOn !== null)
      return ` The plan has it behind for ${day(goal.targetOn)}.`;
    return goal.reachedOn === null
      ? ''
      : ` The plan reaches it on ${day(goal.reachedOn)}.`;
  };
  return safely(
    say(
      `${describeSaved(goal)}.${getRest()}`,
      toItem('goals', goal.id, goal.name),
    ),
    `${describeSaved(goal)}.`,
  );
};

const noCards = () =>
  say("You haven't added a card yet.", DOORS.cards, 'cards');

const describeOwed = (facts: AskFacts, params: AskParams): AskAnswer => {
  if (facts.cards.length === 0) return noCards();
  if (isUnpicked(params)) return pickOne('card', facts.cards);
  const own = facts.cards.find((entry) => entry.id === params.itemId);
  const about = own ? [own] : facts.cards;
  const [warned = ''] = readStanding(facts, {
    areas: ['cards'],
    cardId: own?.id,
  }).wrong;
  const owing = about.filter((card) => card.owedCents > 0);
  const each = listed(
    owing,
    (card) => `${money(card.owedCents)} on ${card.name}`,
  );
  const getOwed = () => {
    if (own && own.owedCents > 0)
      return `${money(own.owedCents)} is waiting on ${own.name}.`;
    // An all-clear is never said of a late card.
    if (owing.length === 0 && warned) return '';
    if (own) return `Nothing is waiting to be paid on ${own.name}.`;
    const line = (
      facts.cardsOwedLine ?? 'Nothing is waiting on your cards'
    ).replace(/\.$/, '');
    const isNamed = owing.some((card) => warned.includes(card.name));
    return owing.length === 0 || isNamed ? `${line}.` : `${line}, ${each}.`;
  };
  const main = getOwed();
  const second = warned && !main.includes(own?.name ?? '\n') ? warned : '';
  return safely(
    say(
      owing.length === 0 ? two(warned, main) : two(main, second || warned),
      own ? toItem('cards', own.id, own.name) : DOORS.cards,
    ),
    `Your cards are ${listed(about, byName)}.`,
  );
};

const byDue = (facts: AskFacts) =>
  facts.cards
    .filter((card) => card.dueOn !== null)
    .sort(
      (a, b) =>
        Number(b.isPastDue) - Number(a.isPastDue) ||
        (a.dueOn ?? 0) - (b.dueOn ?? 0),
    );

const describeCardsNext = (facts: AskFacts, params: AskParams): AskAnswer => {
  if (facts.cards.length === 0) return noCards();
  if (isUnpicked(params)) return pickOne('card', facts.cards);
  const own = facts.cards.find((entry) => entry.id === params.itemId);
  const dated = byDue(facts);
  const card = own ?? dated.find((entry) => entry.owedCents > 0) ?? dated[0];
  if (!card?.dueOn)
    return say(
      own ? `${own.name} has no due day.` : 'None of your cards has a due day.',
      DOORS.cards,
      'due day',
    );
  const waiting =
    card.owedCents > 0
      ? `, with ${money(card.owedCents)} waiting`
      : ', with nothing waiting';
  const getLead = (entry: typeof card) =>
    entry.isPastDue
      ? `${entry.name} is past due since ${day(entry.dueOn ?? 0)}`
      : `${entry.name} is due ${day(entry.dueOn ?? 0)}`;
  // Hidden, the card is chosen by its date alone, never by what it owes.
  const soonest = own ?? dated[0];
  const door = own ? toItem('cards', own.id, own.name) : DOORS.cards;
  return safely(
    say(`${getLead(card)}${waiting}.`, door),
    `${getLead(soonest)}.`,
  );
};

const describeCardCovered = (facts: AskFacts, params: AskParams): AskAnswer => {
  if (facts.cards.length === 0) return noCards();
  const own = facts.cards.find((entry) => entry.id === params.itemId);
  // Never by what is owed: hidden amounts would still show it in who is offered.
  if (isUnpicked(params)) return pickOne('card', facts.cards);
  if (!own && facts.cards.length > 1) return describeEveryCard(facts);
  const card = own ?? facts.cards[0];
  return safely(
    say(describeCardCover(facts, card), toItem('cards', card.id, card.name)),
    `Show amounts to see whether the payment for ${card.name} is covered.`,
  );
};

type CardCover = 'covered' | 'not' | 'unknown';

// The same reading of one card as its own sentence gives.
const readCardCover = (
  facts: AskFacts,
  card: AskFacts['cards'][number],
): CardCover => {
  const { nextStep, owedCents, paidAheadCents } = card;
  const isMoving = nextStep === 'move';
  if (nextStep === 'reconnect' || nextStep === 'share') return 'unknown';
  if (card.isPastDue && card.dueOn !== null) return 'not';
  if (!isMoving && (paidAheadCents > 0 || owedCents === 0)) return 'covered';
  if (nextStep === null) return 'covered';
  if (facts.freeCents === null) return 'unknown';
  if (facts.freeCents < 0 || owedCents === 0) return 'not';
  return 'covered';
};

const describeEveryCard = (facts: AskFacts) => {
  const read = facts.cards.map((card) => ({
    ...card,
    cover: readCardCover(facts, card),
  }));
  const not = read.filter((card) => card.cover === 'not');
  const unsure = read.filter((card) => card.cover === 'unknown');
  const names = (cards: typeof read) => listed(cards, byName);
  const getText = () => {
    if (not.length > 0) {
      const lead =
        not.length === 1
          ? `The payment for ${names(not)} isn't covered.`
          : `Payments for ${names(not)} aren't covered.`;
      const [first] = not;
      const getWhy = () => {
        if (facts.freeCents !== null && facts.freeCents < 0)
          return `You're over-assigned by ${money(-facts.freeCents)}.`;
        if (not.length > 1) return '';
        return first.isPastDue && first.dueOn !== null
          ? `It's past due since ${day(first.dueOn)}.`
          : `${money(first.moveCents)} still has to move first.`;
      };
      return two(lead, getWhy());
    }
    if (unsure.length > 0)
      return facts.freeCents === null
        ? "Free to Spend isn't set yet, so I can't say whether your card payments are covered."
        : `I can't say yet whether ${names(unsure)} ${unsure.length === 1 ? 'is' : 'are'} covered.`;
    return two(
      'All your card payments are covered.',
      describeMovesFirst(read) || topTrouble(facts, WHOLE_PLAN),
    );
  };
  return safely(
    say(getText(), DOORS.cards),
    'Show amounts to see whether your card payments are covered.',
  );
};

const describeCardCover = (
  facts: AskFacts,
  card: AskFacts['cards'][number],
) => {
  const { name, owedCents, pendingCents, paidAheadCents, nextStep } = card;
  const waiting = `${money(owedCents)} waiting on ${name}`;
  // The bank's figures are stale in both, so only the last one is given.
  if (nextStep === 'reconnect' || nextStep === 'share')
    return owedCents > 0
      ? `At the last update there was ${waiting}.`
      : `At the last update, nothing was waiting on ${name}.`;
  const isMoving = nextStep === 'move';
  if (card.isPastDue && card.dueOn !== null) {
    const left = owedCents > 0 ? `, with ${money(owedCents)} waiting` : '';
    return `No, ${name} is past due since ${day(card.dueOn)}${left}.`;
  }
  if (paidAheadCents > 0 && !isMoving)
    return `No money is needed, ${name} is paid ahead by ${money(paidAheadCents)}.`;
  if (owedCents === 0 && !isMoving)
    return pendingCents > 0
      ? `No money is needed yet, the ${money(pendingCents)} on ${name} is still pending.`
      : `No money is needed, nothing is waiting to be paid on ${name}.`;
  if (nextStep === null)
    return `Yes, a payment for ${name} is on its way. ${money(owedCents)} is still waiting until it lands.`;
  const to = `still has to move to ${card.moveTo ?? 'the paying account'} first`;
  const move = isMoving ? `${money(card.moveCents)} ${to}.` : '';
  if (facts.freeCents === null)
    return two(`There is ${waiting}, and Free to Spend isn't set yet.`, move);
  if (facts.freeCents < 0)
    return two(
      `Not fully, you're over-assigned by ${money(-facts.freeCents)}.`,
      move || `There is ${waiting}.`,
    );
  if (!isMoving)
    return `Yes, the ${waiting} is already held out of Free to Spend.`;
  if (owedCents === 0) return `Not yet, ${money(card.moveCents)} ${to}.`;
  const amount = card.moveCents === owedCents ? 'it' : money(card.moveCents);
  return `Yes, the ${waiting} is covered, but ${amount} ${to}.`;
};

const noAccounts = () =>
  say("You haven't added an account yet.", DOORS.accounts, 'accounts');

const describeAccounts = (facts: AskFacts, params: AskParams): AskAnswer => {
  if (facts.accounts.length === 0) return noAccounts();
  if (isUnpicked(params)) return pickOne('account', facts.accounts);
  const describeBalance = (account: (typeof facts.accounts)[number]) =>
    account.balanceCents === null
      ? `${account.name} with no balance yet`
      : `${account.name} at ${money(account.balanceCents)}`;
  const own = facts.accounts.find((entry) => entry.id === params.itemId);
  if (own)
    return own.balanceCents === null
      ? say(`${own.name} has no balance yet.`, DOORS.accounts, 'balance')
      : say(`${own.name} has ${money(own.balanceCents)}.`, DOORS.accounts);
  // "Checking" alone means every account called that, and their own balances come first.
  const meant = facts.accounts.filter((account) =>
    params.words.some(
      (word) =>
        ['checking', 'savings'].includes(word) &&
        account.name.toLowerCase().includes(word),
    ),
  );
  if (meant.length > 0) {
    const each = listed(meant, (account) =>
      account.balanceCents === null
        ? `${account.name} has no balance yet`
        : `${account.name} has ${money(account.balanceCents)}`,
    );
    return say(`${each}.`, DOORS.accounts);
  }
  const list = listed(facts.accounts, describeBalance);
  return say(
    facts.allCents === null
      ? `You have ${list}.`
      : `All your money is ${money(facts.allCents)}. That includes ${list}.`,
    DOORS.accounts,
  );
};

const describeFresh = (facts: AskFacts): AskAnswer => {
  if (facts.accounts.length === 0) return noAccounts();
  const dated = facts.accounts.filter((account) => account.freshness !== null);
  return dated.length === 0
    ? say(
        'None of your balances has a date yet.',
        DOORS.accounts,
        'balance date',
      )
    : say(
        `${listed(dated, (account) => `${account.name}, ${account.freshness?.replace(' · ', ', ')}`)}.`,
        DOORS.accounts,
      );
};

const describeShort = (facts: AskFacts): AskAnswer => {
  const { problems, freeCents } = facts;
  // One door whatever the answer, so it says nothing while amounts are hidden.
  if (freeCents !== null && freeCents < 0)
    return say(`You're over-assigned by ${money(-freeCents)}.`, DOORS.home);
  if (problems === null)
    return say("I'm still working that out.", DOORS.home, 'forecast');
  const [first, ...rest] = [...problems].sort(
    (a, b) => Number(b.isLate) - Number(a.isLate) || a.on - b.on,
  );
  const door = hasFixes(facts) ? DOORS.fixes : DOORS.home;
  if (!first) {
    if (freeCents === null) return { ...unknownFree(facts), door };
    const [late] = readStanding(facts, { areas: WHOLE_PLAN }).late;
    if (late) return say(two(late, 'Nothing else is short.'), door);
    const trouble = topTrouble(facts, WHOLE_PLAN);
    return say(
      trouble
        ? two('Nothing is short in the plan.', trouble)
        : 'Nothing is short in the plan right now.',
      door,
    );
  }
  const getLead = () => {
    if (first.isLate)
      return `${first.name} is ${money(first.shortCents)} short, and it was due ${day(first.on)}.`;
    return first.hasNoIncome
      ? `No income comes before ${first.name} is due on ${day(first.on)}, so it's ${money(first.shortCents)} short.`
      : `The plan leaves ${first.name} ${money(first.shortCents)} short on ${day(first.on)}.`;
  };
  // Home counts these its own way, so no number is given here.
  const more =
    rest.length === 0 ? '' : 'Things to fix lists what else is short.';
  return say(two(getLead(), more), door);
};

const hasFixes = (facts: AskFacts) =>
  (facts.problems?.length ?? 0) > 0 || facts.otherFixes > 0;

const describeOk = (facts: AskFacts, params: AskParams): AskAnswer => {
  const { problems, freeCents } = facts;
  if (problems === null)
    return say("I'm still working that out.", DOORS.home, 'forecast');
  const doubts = listDoubts(readStanding(facts, { areas: WHOLE_PLAN }));
  const door = hasFixes(facts) ? DOORS.fixes : DOORS.home;
  if (doubts.length > 0)
    return say(
      two(doubts[0], freeCents === null ? NOT_SET : (doubts[1] ?? '')),
      door,
    );
  if (freeCents === null)
    return say(`Nothing is late or short. ${NOT_SET}`, door);
  if (params.isAboutBills && facts.bills.length > 0)
    return describeAllCovered(facts);
  return say(
    `Nothing is late or short. You have ${money(freeCents)} of Free to Spend.`,
    door,
  );
};

const describeHelp = () =>
  say(
    "Ask me what you can spend, what's due or overdue, whether anything is short, when you're paid, or what's in an envelope.",
    null,
  );

const describeAfterPay = (facts: AskFacts): AskAnswer => {
  const pay = facts.pays.find((entry) => entry.on > facts.today);
  if (!pay) return describeNextPay(facts);
  if (pay.covers === null)
    return say("I'm still working that out.", DOORS.days, 'forecast');
  const used = pay.covers.reduce((sum, line) => sum + line.cents, 0);
  const left = pay.lowCents - used;
  const result =
    left < 0
      ? `which is ${money(-left)} more than the pay`
      : `leaving ${money(left)} of it`;
  const now =
    facts.freeCents === null
      ? ''
      : ` Free to Spend is ${money(facts.freeCents)} now.`;
  return safely(
    say(
      `Your ${day(pay.on)} pay of ${money(pay.lowCents)} has ${money(used)} going to your plan, ${result}.${now}`,
      DOORS.days,
    ),
    `Show amounts to see what's left of your ${day(pay.on)} pay.`,
  );
};

const SPEND_GROUPS: readonly (readonly string[])[] = [
  ['food', 'grocery', 'dining', 'restaurant', 'eating', 'takeout', 'lunch'],
  ['gas', 'fuel', 'transport', 'transit'],
  ['fun', 'entertainment', 'hobby'],
  ['clothes', 'clothing', 'shopping'],
  ['pet', 'cat', 'dog'],
];

const findSpendEnvelopes = (facts: AskFacts, params: AskParams) => {
  const own = facts.envelopes.filter((entry) => entry.id === params.itemId);
  if (own.length > 0 || params.spendOn === null) return own;
  const word = toComparable(params.spendOn, true);
  const fold = (text: string) => toComparable(text, true);
  const related = SPEND_GROUPS.find((group) =>
    group.map(fold).includes(word),
  )?.map(fold);
  return facts.envelopes.filter(({ name }) =>
    fold(name)
      .split(' ')
      .some((part) => (related ?? [word]).includes(part)),
  );
};

const describeSpendOn = (facts: AskFacts, params: AskParams): AskAnswer => {
  const found = findSpendEnvelopes(facts, params);
  const free = facts.freeCents;
  const what = params.spendOn ?? 'that';
  const getSpare = () => {
    if (free === null) return NOT_SET;
    if (free < 0) return `You're over-assigned by ${money(-free)}.`;
    return withBut(`Free to Spend has ${money(free)}.`, findCaveat(facts));
  };
  const safeSpare =
    free === null ? '' : `Free to Spend is ${money(Math.abs(free))}.`;
  if (found.length === 0) {
    const none = `I don't see an envelope for ${what}.`;
    return safely(say(two(none, getSpare()), DOORS.free), two(none, safeSpare));
  }
  const [first] = found;
  return safely(
    say(
      two(
        `${listed(found, (entry) => describeHeld(facts.level, entry.name, entry.cents))}.`,
        getSpare(),
      ),
      found.length === 1
        ? toItem('envelopes', first.id, first.name)
        : DOORS.envelopes,
    ),
    two(
      `${listed(found, byName)} ${found.length === 1 ? 'is' : 'are'} the envelope${found.length === 1 ? '' : 's'} for that.`,
      safeSpare,
    ),
  );
};

const PAYOFF_PLAIN = new Set(
  'when will be is am my the a i off paid pay paying payoff loan bill card debt'.split(
    ' ',
  ),
);

const LOAN_LIKE =
  /\b(loans?|mortgage|financing|finance|(car|auto|house) (payment|note))\b/i;
const NOT_A_LOAN = /\b(insurance|rent|subscription)\b/i;

const isLoan = ({ name }: { name: string }) =>
  LOAN_LIKE.test(name) && !NOT_A_LOAN.test(name);

const describePayoff = (facts: AskFacts, params: AskParams): AskAnswer => {
  const words = params.words.filter(
    (word) => word.length > 2 && !PAYOFF_PLAIN.has(word),
  );
  const isMeant = ({ id, name }: { id: string; name: string }) =>
    params.itemId === null
      ? toComparable(name)
          .split(' ')
          .some((part) => words.includes(part))
      : id === params.itemId;
  const goals = facts.goals.filter(isMeant);
  const loans = [...facts.ends, ...facts.bills]
    .filter(isMeant)
    .filter(isLoan)
    .filter(
      (entry, index, all) =>
        all.findIndex((other) => other.id === entry.id) === index,
    );
  const unknown = say(
    "I can't tell when that will be paid off. Your plan doesn't hold an end date for it.",
    null,
    'end date',
  );
  if (goals.length + loans.length !== 1) return unknown;
  const end = facts.ends.find((entry) => entry.id === loans[0]?.id);
  if (end)
    return say(
      `${end.name}'s last day in your plan is ${day(end.endsOn)}.`,
      toItem('bills', end.id, end.name),
    );
  const [goal] = goals;
  const on = goal?.reachedOn ?? goal?.targetOn ?? null;
  if (!goal || on === null) return unknown;
  const lead =
    goal.reachedOn === null
      ? `${goal.name} is set for ${day(on)}.`
      : `The plan reaches ${goal.name} on ${day(on)}.`;
  return say(lead, toItem('goals', goal.id, goal.name));
};

const describeChanged = (facts: AskFacts): AskAnswer => {
  const { freeCents } = facts;
  const since = facts.since();
  const unknown =
    "I can't tell why from here. History shows the changes to your plan.";
  if (since === null || since.lines.length === 0)
    return say(unknown, DOORS.history, 'cause');
  const before = since.freeCents;
  const isLower = before !== null && freeCents !== null && freeCents < before;
  const lead = isLower
    ? ''
    : "Free to Spend isn't lower than it was then, as far as I can see. ";
  const onlyFigure =
    isLower &&
    since.lines.length === 1 &&
    since.lines[0].startsWith('Free to Spend');
  const tail = onlyFigure
    ? ' I can’t tell what caused it. History shows the changes to your plan.'
    : '';
  return safely(
    say(
      two(
        lead,
        `${since.label}, ${since.lines[0]}`,
        lead ? '' : (since.lines[1] ?? tail),
      ),
      DOORS.history,
    ),
    since.hiddenLines.length === 0
      ? ASK_WORDS.hidden
      : `${since.label}, ${since.hiddenLines[0]}`,
  );
};

const describeNeedsHome = (facts: AskFacts): AskAnswer => {
  const count = facts.needsHomeCount;
  return say(
    count === 0
      ? 'Nothing is waiting for a home.'
      : `${plural(count, 'thing is', 'things are')} waiting in Needs a home.`,
    DOORS.needsHome,
  );
};

const describeWord = (facts: AskFacts, params: AskParams): AskAnswer => {
  const { level } = facts;
  const envelope =
    level === 'plan'
      ? 'An envelope shows what is assigned to it.'
      : level === 'track'
        ? 'An envelope shows what it has left.'
        : 'Safe to spend is what an envelope still has for you.';
  const meanings: Record<AskWord, string> = {
    freeToSpend:
      'Free to Spend is the money you have that has no job yet. Bills, envelopes and goals already have theirs.',
    setAside:
      'Set aside is money your plan is holding for something, so it is left out of Free to Spend.',
    priority: `${PRIORITY_LABELS.must}, ${PRIORITY_LABELS.should} and ${PRIORITY_LABELS.want} say what gets money first, in that order.`,
    safeToSpend: envelope,
    onItsWay:
      level === 'plan'
        ? "On its way is money coming in that hasn't arrived, so it isn't counted yet."
        : "On its way is money coming in that your bank hasn't posted, so it isn't counted yet.",
  };
  return say(meanings[params.word ?? 'freeToSpend'], null);
};

// The items a named word belongs to, when more than one does.
const describeWhich = (facts: AskFacts, params: AskParams): AskAnswer => {
  // A tapped choice is answered as its own kind would be.
  const picked = listItemNames(facts).find(({ id }) => id === params.itemId);
  if (picked) {
    const answers = {
      bill: describeCovered,
      envelope: describeEnvelope,
      goal: describeGoal,
      card: describeCardsNext,
      account: describeAccounts,
    };
    return answers[picked.kind](facts, params);
  }
  const said = new Set(params.words);
  const found = listItemNames(facts).filter(({ name }) =>
    toComparable(name, true)
      .split(' ')
      .some((part) => part.length > 3 && said.has(part)),
  );
  return {
    ...say('Which one do you mean?', null, 'which'),
    choices: found.map(({ id, name }) => ({ itemId: id, label: name })),
  };
};

const cannot = (text: string) => () => say(text, null);

// The answers that can say short, over, covered or fits; withheld whole unless they give their own safe words.
const TELLING = new Set([
  'free',
  'freeWhy',
  'freeUntil',
  'afford',
  'billsNext',
  'billsAll',
  'dueBy',
  'which',
  'matching',
  'cardsPaid',
  'kind',
  'billCovered',
  'envelope',
  'envelopesOver',
  'goal',
  'cardsOwe',
  'cardsNext',
  'cardCovered',
  'short',
  'payLine',
  'amOk',
  'spendOn',
  'afterPay',
]);

const ALL_BANKS: StaleScope = { cards: true, accounts: true };
const BANK_ONLY = new Set([
  'free',
  'freeWhy',
  'freeUntil',
  'afford',
  'amOk',
  'short',
  'spendOn',
  'afterPay',
  'whatChanged',
  'billsBeforePay',
  'billsMonth',
  'dueBy',
  'envelope',
  'envelopesOver',
  'needsHome',
]);
const BILL_TOPICS = new Set([
  'billsNext',
  'billCovered',
  'billsAll',
  'billsOverdue',
  'payLine',
]);
const CARD_TOPICS = new Set([
  'cardsOwe',
  'cardsNext',
  'cardCovered',
  'cardsPaid',
]);

// Only the bank figures that could change this answer.
const findStaleScope = (id: string, params: AskParams): StaleScope => {
  const { itemId } = params;
  const own = itemId ?? undefined;
  if (BANK_ONLY.has(id)) return ALL_BANKS;
  if (BILL_TOPICS.has(id))
    return id === 'billsOverdue' ? ALL_BANKS : { accounts: true };
  if (CARD_TOPICS.has(id)) return { cards: true, cardId: own };
  if (id === 'accounts') return { accounts: true, accountId: own };
  if (id === 'goal') return { accounts: true };
  if (id === 'matching' || id === 'kind') {
    const [, kind] = /\b(bill|card|envelope|goal)s?\b/.exec(
      params.words.join(' '),
    ) ?? [null, 'all'];
    const scopes: Record<string, StaleScope> = {
      bill: { accounts: true },
      card: { cards: true },
      goal: { accounts: true },
    };
    return scopes[kind] ?? ALL_BANKS;
  }
  return {};
};

const SIGHT_LEAD = 'I can only see bills up to';

const firstSentence = (text: string) => readSentences(text)[0] ?? '';

const TROUBLE_WORDS = /short|\bover|past due|overdue|\blate\b|behind/i;

const hasNothing = (text: string) => readSentences(text).some(isNothing);

// "Nothing" never goes out alone while the plan has trouble, whichever builder said it.
const withTrouble = (facts: AskFacts, text: string) => {
  if (!hasNothing(text)) return text;
  const lead = firstSentence(text);
  const trouble =
    topTrouble(facts, WHOLE_PLAN, lead) ||
    (isNothing(lead) ? topTrouble(facts, WHOLE_PLAN) : '');
  const isSaid = text.toLowerCase().includes(trouble.toLowerCase());
  return trouble && !isSaid ? two(lead, trouble) : text;
};

// Hidden, "nothing" is a verdict: only a plain date statement stays in front of saying so.
const toDatesOnly = (said: string, isVerdict: boolean) => {
  const lead = firstSentence(said);
  const isDateOnly =
    !isVerdict &&
    /\bdue\b/.test(lead) &&
    !/past due|short|\bover|behind|\blate\b|waiting/i.test(lead);
  return isDateOnly ? two(lead, ASK_WORDS.datesOnly) : ASK_WORDS.datesOnly;
};

// What every answer owes beside its own words: how far the plan reaches, and old figures last.
const addNotes = (
  id: string,
  facts: AskFacts,
  params: AskParams,
  answer: AskAnswer,
): AskAnswer => {
  const isVerdict = VERDICT.test(params.words.join(' '));
  const isNone = [answer.text, answer.hidden ?? ''].some(hasNothing);
  const getWithheld = () => {
    if (isNone) return toDatesOnly(answer.hidden ?? answer.text, isVerdict);
    // With amounts hidden, no verdict is given: names and dates alone can read as an all-clear.
    return isVerdict ? ASK_WORDS.hidden : answer.hidden;
  };
  if (answer.missing !== null && answer.missing !== 'starting money')
    return isNone
      ? {
          ...answer,
          text: withTrouble(facts, answer.text),
          hidden: getWithheld(),
        }
      : answer;
  const withheld = getWithheld();
  const caveat = describeStale(facts, findStaleScope(id, params)) ?? '';
  const lead = params.kindLabel === null ? '' : `As ${params.kindLabel}, `;
  const wrap = (text: string) => {
    const sighted =
      params.isPastSight && id !== 'dueBy'
        ? two(
            firstSentence(text),
            `${SIGHT_LEAD} ${day(facts.today + BILL_DAYS * DAY_MS)}.`,
          )
        : text;
    return sighted;
  };
  const close = (main: string) => two(`${lead}${main}`, caveat);
  const text = close(withTrouble(facts, wrap(answer.text)));
  return {
    ...answer,
    text,
    caveat,
    figures: text.match(FIGURE_PATTERN) ?? [],
    hidden:
      withheld === null ? null : close(isNone ? withheld : wrap(withheld)),
  };
};

const DUE_SOON_DAYS = 7;

const hasDueSoon = (facts: AskFacts) =>
  unpaid(facts).some(
    (bill) =>
      !bill.isOverdue && bill.dueOn - facts.today <= DUE_SOON_DAYS * DAY_MS,
  );

const isShort = (facts: AskFacts) =>
  (facts.problems?.length ?? 0) > 0 ||
  (facts.freeCents !== null && facts.freeCents < 0);

const never = () => 0;
const always = (weight: number) => () => weight;

const topic = (
  id: string,
  question: string,
  screens: AskTopic['screens'],
  answer: (facts: AskFacts, params: AskParams) => AskAnswer | null,
  urgency: AskTopic['urgency'] = never,
  levels: readonly Level[] = ALL_LEVELS,
): AskTopic => ({
  id,
  question,
  screens,
  levels,
  urgency,
  isTelling: TELLING.has(id),
  answer: (facts, params) => {
    if (!levels.includes(facts.level)) return null;
    const result = answer(facts, params);
    const isWithheld =
      result !== null &&
      TELLING.has(id) &&
      result.hidden === null &&
      result.missing === null;
    if (result === null) return null;
    return addNotes(
      id,
      facts,
      params,
      isWithheld ? { ...result, hidden: ASK_WORDS.hidden } : result,
    );
  },
});

export const ASK_TOPICS: readonly AskTopic[] = [
  topic(
    'free',
    'What can I spend today?',
    ['home', 'spend'],
    describeFree,
    always(30),
  ),
  topic(
    'freeWhy',
    "What's Free to Spend made of?",
    ['home'],
    describeMadeOf,
    always(8),
  ),
  topic(
    'freeUntil',
    'How long does Free to Spend have to last?',
    ['home', 'days'],
    describeUntil,
    always(6),
  ),
  topic(
    'noCards',
    'Which card is due next?',
    [],
    () => say('Your plan has no cards.', null, 'cards'),
    never,
    ['plan'],
  ),
  topic('afford', 'Can I afford something?', ['home', 'spend'], describeAfford),
  topic('whatChanged', 'What changed?', ['home'], describeChanged),
  topic('amOk', 'Am I okay?', ['home'], describeOk),
  topic('help', 'What can you answer?', [], describeHelp),
  topic(
    'afterPay',
    'What is left after my next pay?',
    ['days'],
    describeAfterPay,
  ),
  topic('spendOn', 'What can I spend on something?', [], describeSpendOn),
  topic('payoff', 'When will something be paid off?', [], describePayoff),
  topic(
    'nextPay',
    'When am I paid next?',
    ['home', 'days', 'plan'],
    describeNextPay,
    (facts) => (facts.pays.length > 0 ? 20 : 0),
  ),
  topic(
    'payCovers',
    'What does my next pay cover?',
    ['days', 'plan'],
    describeCovers,
    (facts) => (facts.pays[0]?.covers?.length ? 15 : 0),
  ),
  topic(
    'billsNext',
    "What's due next?",
    ['home', 'days', 'plan'],
    describeNextBill,
    (facts) => (hasDueSoon(facts) ? 70 : unpaid(facts).length > 0 ? 12 : 0),
  ),
  topic(
    'billsBeforePay',
    "What's due before I'm paid?",
    ['days', 'home'],
    describeBeforePay,
    (facts) =>
      unpaid(facts).some((bill) => bill.dueOn < (nextPayOn(facts) ?? 0))
        ? 25
        : 0,
  ),
  topic(
    'billsMonth',
    'What bills are left this month?',
    ['plan', 'days'],
    describeThisMonth,
    (facts) =>
      unpaid(facts).some((bill) => isSameMonth(bill.dueOn, facts.today))
        ? 10
        : 0,
  ),
  topic(
    'billCovered',
    'Is my next bill covered?',
    ['plan'],
    describeCovered,
    (facts) => (unpaid(facts).length > 0 ? 9 : 0),
  ),
  topic(
    'billsOverdue',
    'Is anything overdue?',
    ['home', 'days'],
    describeOverdue,
    (facts) =>
      readStanding(facts, { areas: ['bills', 'cards', 'pay'] }).late.length > 0
        ? 100
        : 0,
  ),
  topic(
    'envelope',
    "What's in my envelopes?",
    ['spend', 'plan', 'home'],
    describeEnvelope,
    (facts) => (facts.envelopes.length > 0 ? 18 : 0),
  ),
  topic(
    'envelopesOver',
    'Which envelopes are over?',
    ['spend', 'home'],
    describeOver,
    (facts) => (overEnvelopes(facts).length > 0 ? 60 : 0),
    SPENDING_LEVELS,
  ),
  topic('goal', 'How are my goals going?', ['plan'], describeGoal, (facts) =>
    facts.goals.length > 0 ? 14 : 0,
  ),
  topic(
    'cardsOwe',
    'What do I owe on my cards?',
    ['spend', 'home'],
    describeOwed,
    (facts) => (facts.cards.some((card) => card.owedCents > 0) ? 22 : 0),
    SPENDING_LEVELS,
  ),
  topic(
    'cardsNext',
    'Which card is due next?',
    ['spend', 'days', 'home'],
    describeCardsNext,
    (facts) => (facts.cards.some((card) => card.isDueSoon) ? 80 : 0),
    SPENDING_LEVELS,
  ),
  topic(
    'cardCovered',
    'Is my card payment covered?',
    ['spend'],
    describeCardCovered,
    (facts) => (facts.cards.some((card) => card.owedCents > 0) ? 7 : 0),
    SPENDING_LEVELS,
  ),
  topic(
    'accounts',
    'How much do I have altogether?',
    ['home', 'plan'],
    describeAccounts,
    (facts) => (facts.accounts.length > 0 ? 11 : 0),
  ),
  topic(
    'accountsFresh',
    'How fresh are my balances?',
    ['home'],
    describeFresh,
    (facts) =>
      facts.accounts.some((account) => account.freshness !== null) ? 4 : 0,
  ),
  topic('billsAll', 'What bills do I have?', [], describeBillList),
  topic('dueBy', "What's due today?", [], describeDueBy),
  topic('which', 'Which one do you mean?', [], describeWhich),
  topic('matching', 'Is anything due?', [], describeMatching),
  topic('kind', 'How are my goals going?', [], describeKind),
  topic(
    'cardsPaid',
    'Are my cards paid off?',
    [],
    describeCardsPaid,
    never,
    SPENDING_LEVELS,
  ),
  topic(
    'short',
    'Is anything short?',
    ['home', 'days', 'plan'],
    describeShort,
    (facts) => (isShort(facts) ? 90 : 0),
  ),
  topic(
    'needsHome',
    'How many things need a home?',
    ['spend', 'home'],
    describeNeedsHome,
    (facts) => (facts.needsHomeCount > 0 ? 40 : 0),
    SPENDING_LEVELS,
  ),
  topic(
    'meaning',
    'What does Free to Spend mean?',
    ['home'],
    describeWord,
    always(1),
  ),
  {
    ...topic(
      'payLine',
      'Why is this bill only part funded this pay?',
      [],
      describePart,
      (facts) => (findPart(facts, null) ? 3 : 0),
    ),
    phrase: (facts) => {
      const part = findPart(facts, null);
      return part
        ? `Why is ${part.name} only ${money(part.cents)} this pay?`
        : 'Why is this bill only part funded this pay?';
    },
  },
  topic(
    'payLight',
    'What if this pay comes in light?',
    [],
    describeLight,
    (facts) => (facts.day && facts.day.covers.length > 0 ? 2 : 0),
  ),
  topic(
    'dayCovers',
    'What does this pay cover?',
    [],
    describeDayCovers,
    (facts) => (facts.day ? 1 : 0),
  ),
  topic(
    'cantMove',
    'Can you move money?',
    [],
    cannot("I can't move money. You can record a move from your accounts."),
  ),
  topic(
    'cantChange',
    'Can you change my plan?',
    [],
    cannot(
      "I can't change your plan. You can make the change yourself in Plan.",
    ),
  ),
  topic(
    'cantAdvice',
    'Can you give advice?',
    [],
    cannot(
      "I can't give advice, news or prices. I can tell you what your plan shows.",
    ),
  ),
];

/** Several answers as one bubble, with the part that went unanswered said plainly. */
export const joinAnswers = (
  answers: readonly AskAnswer[],
  leftOut: string | null,
): AskAnswer | null => {
  const [first] = answers;
  if (!first) return null;
  const tail = leftOut === null ? '' : `I left out “${leftOut}”.`;
  // Each part gives its first sentence; a lone one keeps its own two.
  const join = (read: (answer: AskAnswer) => string) => {
    const bare = answers.map((answer) =>
      read(answer).replace(answer.caveat ? ` ${answer.caveat}` : '', ''),
    );
    const [lead, next] = [...new Set(bare.map(firstSentence))];
    const trouble = bare
      .map((text) => text.slice(firstSentence(text).length).trim())
      .find(Boolean);
    // A second answer with nothing new in it would only say a name again.
    const figures = next?.match(FIGURE_PATTERN) ?? [];
    const isRepeat =
      figures.length > 0 && figures.every((figure) => lead.includes(figure));
    const getBoth = () => {
      if (!next || isRepeat) return bare[0];
      if (lead.startsWith('Nothing ') && next.startsWith('Nothing '))
        return two(
          `${lead.replace(/\.$/, '')} and n${next.slice(1)}`,
          trouble ?? '',
        );
      return two(
        lead,
        next.replace(
          /^Free to Spend has [^,]+, and (.+) leaves /,
          '$1 would leave ',
        ),
      );
    };
    // A "nothing" keeps the trouble said with it.
    const guarded = bare.find(
      (text) => isNothing(firstSentence(text)) && readSentences(text)[1],
    );
    const getMain = () => {
      const warning = guarded ? readSentences(guarded)[1] : '';
      if (tail) return warning || firstSentence(bare[0]);
      const other = bare.map(firstSentence).find((text) => !isNothing(text));
      // Beside a sentence that is itself the trouble, the usual joining keeps it.
      return warning && other && !TROUBLE_WORDS.test(other)
        ? two(other, warning)
        : getBoth();
    };
    const parts = [getMain()];
    const caveats = new Set(answers.map((answer) => answer.caveat));
    const [caveat = ''] = [...caveats].filter(Boolean);
    return two(...parts, tail, caveat);
  };
  const isAnyHidden = answers.some((answer) => answer.hidden !== null);
  return {
    ...first,
    text: join((answer) => answer.text),
    hidden: isAnyHidden ? join((answer) => answer.hidden ?? answer.text) : null,
    figures: answers.flatMap((answer) => answer.figures),
    choices: answers.find((answer) => answer.choices.length > 0)?.choices ?? [],
  };
};

/** The person's own names a question or an answer may use, with what each one is. */
export const listItemNames = (facts: AskFacts) => {
  const named = (
    kind: AskItemKind,
    entries: readonly { id: string; name: string }[],
  ) => entries.map(({ id, name }) => ({ id, name, kind }));
  const result = [
    ...named('bill', facts.bills),
    ...named('envelope', facts.envelopes),
    ...named('goal', facts.goals),
    ...named('card', facts.level === 'plan' ? [] : facts.cards),
    ...named('account', facts.accounts),
  ].filter(
    (entry, index, all) =>
      all.findIndex((other) => other.id === entry.id) === index,
  );
  return result;
};
