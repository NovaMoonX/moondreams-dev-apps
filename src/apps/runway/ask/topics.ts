import { formatDateOrdinalUTC, formatList } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { PRIORITY_LABELS } from '@apps/runway/constants';
import { DAY_MS } from '@apps/runway/engine/dates';
import { describeEnvelopeFigure } from '@apps/runway/utils/purchaseText';
import type { Level } from '@apps/runway/types';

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
const LISTED = 3;

export const NO_PARAMS: AskParams = {
  amountCents: null,
  itemId: null,
  word: null,
  isAmountUnclear: false,
  isNameUnclear: false,
};

const DOORS = {
  start: { label: 'Start your plan', target: { view: 'start' } },
  free: { label: 'See Free to Spend', target: { view: 'freeToSpend' } },
  days: { label: 'See your paydays', target: { tab: 'days' } },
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

const money = (cents: number) => formatCents(cents);
const day = (on: number) => formatDateOrdinalUTC(on);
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

const listed = <T>(entries: readonly T[], describe: (entry: T) => string) => {
  const shown = entries.slice(0, LISTED).map(describe);
  const rest = entries.length - shown.length;
  return formatList(rest > 0 ? [...shown, `${rest} more`] : shown);
};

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
});

const PICKED = 8;

const pickOne = (
  kind: string,
  entries: readonly { id: string; name: string }[],
): AskAnswer => ({
  ...say(`Which ${kind} do you mean?`, null, 'which'),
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

const unknownFree = () =>
  say(
    "I don't know what's free yet, because your plan has no starting money.",
    DOORS.start,
    'starting money',
  );

const isPayDue = (facts: AskFacts) => facts.pays[0]?.on === facts.today;

// A pay due today is not money to count towards, so dates run to the one after it.
const nextPayOn = (facts: AskFacts) =>
  facts.pays.find((pay) => pay.on > facts.today)?.on ?? null;

const onDay = (facts: AskFacts, on: number) =>
  on === facts.today ? 'today' : `on ${day(on)}`;

// Free to Spend is never offered as spare while something is late, short or counting on it.
const findCaveat = (facts: AskFacts) => {
  const [first] = facts.problems ?? [];
  if (first) return `${first.name} is still ${money(first.shortCents)} short`;
  if (facts.isLate) return 'a bill is still late';
  const names = facts.drawnNames;
  if (names.length === 0) return null;
  return `${listed(names, (name) => name)} ${names.length === 1 ? 'counts' : 'count'} on some of it`;
};

const describeFree = (facts: AskFacts): AskAnswer => {
  const free = facts.freeCents;
  if (free === null) return unknownFree();
  const next = nextPayOn(facts);
  const caveat = findCaveat(facts);
  const getThen = () => {
    if (caveat !== null)
      return ` ${caveat[0].toUpperCase()}${caveat.slice(1)}.`;
    if (isPayDue(facts)) return ' Your pay is due today.';
    return next === null ? '' : ` Your next pay is ${day(next)}.`;
  };
  const then = getThen();
  if (free < 0)
    return say(`You're over-assigned by ${money(-free)}.${then}`, DOORS.free);
  if (free === 0)
    return say(
      `Free to Spend is ${money(0)}, so all your money has a job.${then}`,
      DOORS.free,
    );
  return say(`You have ${money(free)} of Free to Spend.${then}`, DOORS.free);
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
    return unknownFree();
  const held = madeOf.filter(
    (part) =>
      part.cents !== 0 && (facts.level !== 'plan' || part.id !== 'cards'),
  );
  const figure =
    freeCents < 0
      ? `You're over-assigned by ${money(-freeCents)}`
      : `Free to Spend is ${money(freeCents)}`;
  const source = facts.isFromBank
    ? 'your bank balances'
    : 'everything you have';
  if (held.length === 0)
    return say(
      `${figure}, worked from ${source}. Nothing is set aside out of ${money(allCents)}.`,
      DOORS.free,
    );
  const parts = held.map(
    (part) => `${money(part.cents)} ${HELD_WORDS[part.id]}`,
  );
  return say(
    `${figure}, worked from ${source}: ${money(allCents)}. Set aside from it: ${formatList(parts)}.`,
    DOORS.free,
  );
};

const describeUntil = (facts: AskFacts): AskAnswer => {
  if (facts.freeCents === null) return unknownFree();
  const next = nextPayOn(facts);
  if (next === null)
    return say(
      isPayDue(facts)
        ? 'Your pay is due today, and no pay after it is coming up in your plan.'
        : 'No pay is coming up in your plan, so there is no next date for Free to Spend to reach.',
      DOORS.income,
      'next pay',
    );
  if (isPayDue(facts)) {
    const lead =
      facts.freeCents < 0
        ? `You're over-assigned by ${money(-facts.freeCents)}`
        : `Your ${money(facts.freeCents)} of Free to Spend has to last`;
    return say(
      `Your pay is due today. ${lead} until the one after, on ${day(next)}.`,
      DOORS.free,
    );
  }
  return facts.freeCents < 0
    ? say(
        `You're over-assigned by ${money(-facts.freeCents)} until your next pay on ${day(next)}.`,
        DOORS.free,
      )
    : say(
        `Your ${money(facts.freeCents)} of Free to Spend has to last until your next pay on ${day(next)}.`,
        DOORS.free,
      );
};

const describeAfford = (facts: AskFacts, params: AskParams): AskAnswer => {
  const free = facts.freeCents;
  const amount = params.amountCents;
  if (free === null) return unknownFree();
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
  if (free < 0)
    return say(
      `Free to Spend is already below zero, so ${money(amount)} is more than what's free.`,
      DOORS.free,
    );
  if (amount > free)
    return say(
      `That's ${money(amount - free)} more than what's free.`,
      DOORS.free,
    );
  const next = nextPayOn(facts);
  const until = next === null ? '' : ` until ${day(next)}`;
  const caveat = findCaveat(facts);
  const but = caveat === null ? '' : `, but ${caveat}`;
  return say(
    `${money(amount)} fits: you'd have ${money(free - amount)} of Free to Spend left${until}${but}.`,
    DOORS.free,
  );
};

const noPay = () =>
  say('No pay is coming up in your plan.', DOORS.income, 'next pay');

const describeNextPay = (facts: AskFacts): AskAnswer => {
  const [first, second] = facts.pays;
  if (!first) return noPay();
  const amount =
    first.lowCents === first.highCents
      ? `of ${money(first.highCents)}`
      : `of ${money(first.lowCents)} to ${money(first.highCents)}`;
  const then = second ? ` Then ${second.name} on ${day(second.on)}.` : '';
  const verb = first.isConfirmed ? 'came in' : 'is expected';
  const when = first.on === facts.today ? 'today' : day(first.on);
  return say(`${first.name} ${amount} ${verb} ${when}.${then}`, DOORS.days);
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
  if (!part)
    return say('No bill is only part funded by this pay.', DOORS.bills);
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
      ? 'No Want on this pay can give, so Runway suggests Free to Spend, and you choose the rest. Nothing changes until you save it.'
      : `Runway suggests taking it from your Wants first, starting with ${first}, then from Free to Spend. Nothing changes until you save it.`,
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

const describeBillState = (bill: AskBill) => {
  const auto = bill.isAutopay ? " It's on autopay." : '';
  if (bill.shortCents > 0)
    return `It's ${money(bill.shortCents)} short.${auto}`;
  if (bill.isSetAsideInFull)
    return `It's set aside in full${bill.isAutopay ? ' and on autopay' : ''}.`;
  if (bill.setAsideCents > 0)
    return `${money(bill.setAsideCents)} is set aside so far.${auto}`;
  if (bill.isCoveredByFree) return `Free to Spend covers it.${auto}`;
  return `Nothing is set aside for it yet.${auto}`;
};

const describeBill = (bill: AskBill) =>
  `${bill.name}, ${amountOf(bill)}, ${bill.isOverdue ? 'was' : 'is'} due ${day(bill.dueOn)}. ${describeBillState(bill)}`;

const describeDueList = (lead: string, bills: readonly AskBill[]) =>
  say(
    `${lead}: ${listed(bills, (bill) => `${bill.name} (${amountOf(bill)}, ${day(bill.dueOn)})`)}.`,
    DOORS.bills,
  );

const describeNextBill = (facts: AskFacts, params: AskParams): AskAnswer => {
  if (facts.bills.length === 0) return noBills();
  if (isUnpicked(params)) return pickOne('bill', facts.bills);
  if (params.itemId !== null) return describeCovered(facts, params);
  const next = unpaid(facts).find((bill) => !bill.isOverdue);
  return next
    ? say(describeBill(next), DOORS.bills)
    : say('No bill is coming due in the next 45 days.', DOORS.bills);
};

const describeBeforePay = (facts: AskFacts): AskAnswer => {
  if (facts.bills.length === 0) return noBills();
  const next = nextPayOn(facts);
  if (next === null) return noPay();
  const due = unpaid(facts).filter((bill) => bill.dueOn < next);
  return due.length === 0
    ? say(`No bill is due before your ${day(next)} pay.`, DOORS.bills)
    : describeDueList(`Due before your ${day(next)} pay`, due);
};

const isSameMonth = (a: number, b: number) =>
  new Date(a).getUTCFullYear() === new Date(b).getUTCFullYear() &&
  new Date(a).getUTCMonth() === new Date(b).getUTCMonth();

const describeThisMonth = (facts: AskFacts): AskAnswer => {
  if (facts.bills.length === 0) return noBills();
  const due = unpaid(facts).filter((bill) =>
    isSameMonth(bill.dueOn, facts.today),
  );
  return due.length === 0
    ? say('No bill is left to pay this month.', DOORS.bills)
    : describeDueList('Still to pay this month', due);
};

const describeCovered = (facts: AskFacts, params: AskParams): AskAnswer => {
  if (facts.bills.length === 0) return noBills();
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
  return bill.isPaid
    ? say(`${bill.name} is paid for ${day(bill.dueOn)}.`, DOORS.bills)
    : say(describeBill(bill), DOORS.bills);
};

const describeOverdue = (facts: AskFacts): AskAnswer => {
  if (facts.bills.length === 0) return noBills();
  const late = unpaid(facts).filter((bill) => bill.isOverdue);
  if (late.length === 0) return say('Nothing is overdue.', DOORS.home);
  const names = listed(late, (bill) => `${bill.name} (due ${day(bill.dueOn)})`);
  return say(`Overdue and not marked paid: ${names}.`, DOORS.home);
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
    return say(
      `${listed(facts.envelopes, (entry) => describeHeld(facts.level, entry.name, entry.cents))}.`,
      DOORS.envelopes,
    );
  const next =
    envelope.nextFillOn === null || envelope.nextFillCents === null
      ? ''
      : ` It gets ${money(envelope.nextFillCents)} ${onDay(facts, envelope.nextFillOn)}.`;
  return say(
    `${describeHeld(facts.level, envelope.name, envelope.cents)}.${next}`,
    DOORS.envelopes,
  );
};

const overEnvelopes = (facts: AskFacts) =>
  facts.envelopes.filter((envelope) => envelope.cents < 0);

const describeOver = (facts: AskFacts): AskAnswer => {
  if (facts.envelopes.length === 0) return noEnvelopes();
  const over = overEnvelopes(facts);
  return over.length === 0
    ? say('No envelope is over.', DOORS.envelopes)
    : say(
        `Over right now: ${listed(over, (entry) => `${entry.name} by ${money(-entry.cents)}`)}.`,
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
  if (!goal) return say(`${listed(facts.goals, describeSaved)}.`, DOORS.goals);
  const getRest = () => {
    if (goal.state === 'done') return " It's reached.";
    if (goal.state === 'idle') return " You're not saving for it yet.";
    if (goal.state === 'behind' && goal.targetOn !== null)
      return ` The plan has it behind for ${day(goal.targetOn)}.`;
    return goal.reachedOn === null
      ? ''
      : ` The plan reaches it on ${day(goal.reachedOn)}.`;
  };
  return say(`${describeSaved(goal)}.${getRest()}`, DOORS.goals);
};

const noCards = () =>
  say("You haven't added a card yet.", DOORS.cards, 'cards');

const describeOwed = (facts: AskFacts, params: AskParams): AskAnswer => {
  if (facts.cards.length === 0) return noCards();
  if (isUnpicked(params)) return pickOne('card', facts.cards);
  const own = facts.cards.find((entry) => entry.id === params.itemId);
  if (own)
    return say(
      own.owedCents > 0
        ? `${money(own.owedCents)} is waiting on ${own.name}.`
        : `Nothing is waiting to be paid on ${own.name}.`,
      DOORS.cards,
    );
  const owing = facts.cards.filter((card) => card.owedCents > 0);
  const each =
    owing.length === 0
      ? ''
      : ` ${listed(owing, (card) => `${card.name} ${money(card.owedCents)}`)}.`;
  return say(
    `${(facts.cardsOwedLine ?? 'Nothing is waiting on your cards').replace(/\.$/, '')}.${each}`,
    DOORS.cards,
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
  return card.isPastDue
    ? say(
        `${card.name} is overdue: it was due ${day(card.dueOn)}${waiting}.`,
        DOORS.cards,
      )
    : say(`${card.name} is due ${day(card.dueOn)}${waiting}.`, DOORS.cards);
};

const describeCardCovered = (facts: AskFacts, params: AskParams): AskAnswer => {
  if (facts.cards.length === 0) return noCards();
  const own = facts.cards.find((entry) => entry.id === params.itemId);
  // Never by what is owed: hidden amounts would still show it in who is offered.
  if (isUnpicked(params) || (!own && facts.cards.length > 1))
    return pickOne('card', facts.cards);
  const card = own ?? facts.cards[0];
  return say(describeCardCover(facts, card), DOORS.cards);
};

const describeCardCover = (
  facts: AskFacts,
  card: AskFacts['cards'][number],
) => {
  const { name, owedCents, pendingCents, paidAheadCents, nextStep } = card;
  const waiting = `${money(owedCents)} is waiting on ${name}`;
  // The bank's figures are stale in both, so nothing below can be trusted.
  if (nextStep === 'reconnect' || nextStep === 'share') {
    const bank = card.bankName ?? 'your bank';
    const why =
      nextStep === 'reconnect'
        ? `${bank} needs you to sign in again`
        : `${bank} stopped sharing ${name}`;
    const last =
      owedCents > 0
        ? ` At the last update, ${waiting.replace(' is ', ' was ')}.`
        : '';
    return `I can't tell yet: ${why}.${last}`;
  }
  const isMoving = nextStep === 'move';
  if (paidAheadCents > 0 && !isMoving)
    return `No money is needed: ${name} is paid ahead by ${money(paidAheadCents)}.`;
  if (owedCents === 0 && !isMoving)
    return pendingCents > 0
      ? `No money is needed yet: the ${money(pendingCents)} on ${name} is still pending.`
      : `No money is needed: nothing is waiting to be paid on ${name}.`;
  if (nextStep === null)
    return `Yes, it's covered: a payment for ${name} is on its way. ${money(owedCents)} is still waiting until it lands.`;
  const to = `still has to move to ${card.moveTo ?? 'the paying account'} first`;
  const rest = [
    owedCents > 0 ? `${waiting}.` : '',
    isMoving ? `${money(card.moveCents)} ${to}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  if (facts.freeCents === null)
    return `I can't tell yet, because your plan has no starting money. ${rest}`;
  if (facts.freeCents < 0)
    return `Not fully: you're over-assigned by ${money(-facts.freeCents)}. ${rest}`;
  if (!isMoving)
    return `Yes, it's covered: ${waiting}, already held out of Free to Spend.`;
  if (owedCents === 0) return `Not yet: ${money(card.moveCents)} ${to}.`;
  const amount = card.moveCents === owedCents ? 'it' : money(card.moveCents);
  return `Yes, it's covered: ${waiting}, but ${amount} ${to}.`;
};

const noAccounts = () =>
  say("You haven't added an account yet.", DOORS.accounts, 'accounts');

const describeAccounts = (facts: AskFacts, params: AskParams): AskAnswer => {
  if (facts.accounts.length === 0) return noAccounts();
  if (isUnpicked(params)) return pickOne('account', facts.accounts);
  const describeBalance = (account: (typeof facts.accounts)[number]) =>
    account.balanceCents === null
      ? `${account.name} with no balance yet`
      : `${account.name} ${money(account.balanceCents)}`;
  const own = facts.accounts.find((entry) => entry.id === params.itemId);
  if (own)
    return own.balanceCents === null
      ? say(`${own.name} has no balance yet.`, DOORS.accounts, 'balance')
      : say(`${own.name} has ${money(own.balanceCents)}.`, DOORS.accounts);
  const all =
    facts.allCents === null
      ? ''
      : `All your money is ${money(facts.allCents)}. `;
  return say(
    `${all}In accounts: ${listed(facts.accounts, describeBalance)}.`,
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
        `${listed(dated, (account) => `${account.name}: ${account.freshness}`)}.`,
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
  const [first, ...rest] = problems;
  if (!first) {
    if (freeCents === null) return { ...unknownFree(), door: DOORS.home };
    return say(
      facts.isLate
        ? 'Nothing is short in the plan, but a bill is still late.'
        : 'Nothing is short in the plan right now.',
      DOORS.home,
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
  const more = rest.length === 0 ? '' : ' Home lists what else is short.';
  return say(`${getLead()}${more}`, DOORS.home);
};

const describeNeedsHome = (facts: AskFacts): AskAnswer => {
  const count = facts.needsHomeCount;
  return count === 0
    ? say('Nothing is waiting for a home.', DOORS.needsHome)
    : say(
        `${plural(count, 'thing is', 'things are')} waiting in Needs a home.`,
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
    priority: `${PRIORITY_LABELS.must}, ${PRIORITY_LABELS.should} and ${PRIORITY_LABELS.want} say what gets money first. ${PRIORITY_LABELS.must} comes first and ${PRIORITY_LABELS.want} comes last.`,
    safeToSpend: envelope,
    onItsWay:
      "On its way is money coming in that your bank hasn't posted, so it isn't counted yet.",
  };
  return say(meanings[params.word ?? 'freeToSpend'], null);
};

const cannot = (text: string) => () => say(text, null);

// The answers that say short, over, late, covered or waiting.
const TELLING = new Set([
  'free',
  'freeWhy',
  'freeUntil',
  'afford',
  'payCovers',
  'billsNext',
  'billCovered',
  'billsOverdue',
  'envelope',
  'envelopesOver',
  'goal',
  'cardsOwe',
  'cardsNext',
  'cardCovered',
  'short',
  'payLine',
  'dayCovers',
]);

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
  answer: (facts, params) =>
    levels.includes(facts.level) ? answer(facts, params) : null,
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
  topic('afford', 'Can I afford something?', ['home', 'spend'], describeAfford),
  topic(
    'whatChanged',
    'What changed?',
    ['home'],
    cannot(
      "I can't tell what changed from here. The History on each item shows it.",
    ),
  ),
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
    (facts) => (unpaid(facts).some((bill) => bill.isOverdue) ? 100 : 0),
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
