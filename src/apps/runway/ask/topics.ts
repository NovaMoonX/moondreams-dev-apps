import { formatDateOrdinalUTC, formatList } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { toComparable } from '@/utils/optionMatchUtils';
import { ASK_WORDS, PRIORITY_LABELS } from '@apps/runway/constants';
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
  AskMissedPay,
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
  untilOn: null,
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
  hidden: null,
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

const listDated = (entries: readonly { name: string; on: number }[]) =>
  listed(entries, (entry) => `${entry.name} (due ${day(entry.on)})`);

const lateDues = (facts: AskFacts) => [
  ...facts.bills
    .filter((bill) => bill.isOverdue && !bill.isPaid)
    .map(({ name, dueOn }) => ({ name, on: dueOn })),
  ...facts.costs
    .filter((cost) => cost.isOverdue)
    .map(({ name, dueOn }) => ({ name, on: dueOn })),
];

const lateCards = (facts: AskFacts) =>
  facts.cards.flatMap((card) =>
    card.isPastDue && card.dueOn !== null
      ? [{ name: card.name, on: card.dueOn }]
      : [],
  );

const PAY_LEADS: Record<AskMissedPay['state'], string> = {
  notArrived: 'Never arrived',
  unconfirmed: 'No sign yet of',
  atBank: 'Your bank shows it, but you have not confirmed',
};

const missedSentences = (facts: AskFacts) =>
  (['notArrived', 'unconfirmed', 'atBank'] as const).flatMap((state) => {
    const pays = facts.missedPays.filter((pay) => pay.state === state);
    if (pays.length === 0) return [];
    const names = listed(pays, (pay) => `${pay.name} (${day(pay.on)})`);
    const lead = PAY_LEADS[state];
    return [
      state === 'notArrived' ? `${lead}: ${names}.` : `${lead} ${names}.`,
    ];
  });

const lateSentences = (facts: AskFacts) => {
  const dues = lateDues(facts);
  const cards = lateCards(facts);
  return [
    ...(dues.length === 0
      ? facts.isLate
        ? ['A bill is still late.']
        : []
      : [`Overdue and not marked paid: ${listDated(dues)}.`]),
    ...(cards.length === 0
      ? []
      : [`Card payment past due: ${listDated(cards)}.`]),
    ...missedSentences(facts),
  ];
};

const LEADS = /^(Overdue|Card|Never|No sign|Your bank|Over|I can|A bill)/;

/** Several facts as one sentence, so a long list of trouble still reads in one breath. */
const inOne = (sentences: readonly string[]) =>
  sentences.length === 0
    ? ''
    : `${sentences
        .map((sentence, index) => {
          const bare = sentence.replace(/\.$/, '');
          return index > 0 && LEADS.test(bare)
            ? `${bare[0].toLowerCase()}${bare.slice(1)}`
            : bare;
        })
        .join('; ')}.`;

// Their bank figures are stale, so nothing can be said of them.
const staleCards = (facts: AskFacts) =>
  facts.cards
    .filter(
      (card) => card.nextStep === 'reconnect' || card.nextStep === 'share',
    )
    .map((card) => card.name);

const describeStale = (names: readonly string[]) =>
  `I can't tell about ${formatList([...names])} until the bank is reconnected or shared again.`;

// Free to Spend is never offered as spare while something is late, short or counting on it.
const findCaveat = (facts: AskFacts) => {
  const [first] = facts.problems ?? [];
  if (first) return `${first.name} is still ${money(first.shortCents)} short`;
  if (facts.isLate) return 'a bill is still late';
  const [card] = lateCards(facts);
  if (card) return `${card.name} is past due`;
  const [pay] = facts.missedPays;
  if (pay) return `your ${day(pay.on)} pay hasn't been confirmed`;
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
  const hidden = `Free to Spend is ${money(Math.abs(free))}.${next === null ? '' : ` Your next pay is ${day(next)}.`}`;
  const getText = () => {
    if (free < 0) return `You're over-assigned by ${money(-free)}.${then}`;
    if (free === 0)
      return `Free to Spend is ${money(0)}, so all your money has a job.${then}`;
    return `You have ${money(free)} of Free to Spend.${then}`;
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
  const hidden = `Free to Spend is ${money(Math.abs(freeCents))}, worked from ${source} with what your plan sets aside taken out.`;
  if (held.length === 0)
    return safely(
      say(
        `${figure}, worked from ${source}. Nothing is set aside out of ${money(allCents)}.`,
        DOORS.free,
      ),
      hidden,
    );
  const parts = held.map(
    (part) => `${money(part.cents)} ${HELD_WORDS[part.id]}`,
  );
  return safely(
    say(
      `${figure}, worked from ${source}: ${money(allCents)}. Set aside from it: ${formatList(parts)}.`,
      DOORS.free,
    ),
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
      `${money(amount)} is ${money(amount - free)} more than what's free.`,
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
  const missed = missedSentences(facts);
  if (!first)
    return missed.length === 0
      ? noPay()
      : say(
          `${missed.join(' ')} No pay after that is coming up in your plan.`,
          DOORS.days,
        );
  const amount =
    first.lowCents === first.highCents
      ? `of ${money(first.highCents)}`
      : `of ${money(first.lowCents)} to ${money(first.highCents)}`;
  const then = second ? ` Then ${second.name} on ${day(second.on)}.` : '';
  const verb = first.isConfirmed ? 'came in' : 'is expected';
  const when = first.on === facts.today ? 'today' : day(first.on);
  const coming = `${first.name} ${amount} ${verb} ${when}.${then}`;
  return say(
    missed.length === 0
      ? coming
      : `${missed.join(' ')} Your next one: ${coming}`,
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

const describeBillSafely = (bill: AskBill) =>
  `${bill.name}, ${amountOf(bill)}, ${bill.isOverdue ? 'was' : 'is'} due ${day(bill.dueOn)}.`;

const describeNextBill = (facts: AskFacts, params: AskParams): AskAnswer => {
  const late = lateSentences({ ...facts, missedPays: [] });
  const upcoming = facts.costs
    .filter((cost) => !cost.isOverdue)
    .sort((a, b) => a.dueOn - b.dueOn);
  if (facts.bills.length === 0 && late.length === 0 && upcoming.length === 0)
    return noBills();
  if (params.itemId !== null && facts.bills.length > 0)
    return describeCovered(facts, params);
  if (isUnpicked(params) && facts.bills.length > 0)
    return pickOne('bill', facts.bills);
  const bill = unpaid(facts).find((entry) => !entry.isOverdue);
  const [cost] = upcoming;
  const lead = late.length === 0 ? '' : `${inOne(late)} Next: `;
  if (cost && (!bill || cost.dueOn < bill.dueOn)) {
    const amount = cost.cents === null ? '' : `, ${money(cost.cents)},`;
    return say(
      `${lead}${cost.name}${amount} is due ${day(cost.dueOn)}.`,
      toItem('horizon', cost.itemId, cost.name),
    );
  }
  if (bill)
    return safely(
      say(
        `${lead}${late.length === 0 ? describeBill(bill) : describeBillSafely(bill)}`,
        toItem('bills', bill.id, bill.name),
      ),
      `${lead}${describeBillSafely(bill)}`,
    );
  return say(
    late.length === 0
      ? 'No bill is coming due in the next 45 days.'
      : inOne(late),
    late.length === 0 ? DOORS.bills : DOORS.home,
  );
};

const dueBefore = (facts: AskFacts, before: number) => [
  ...unpaid(facts)
    .filter((bill) => bill.dueOn < before)
    .map((bill) => ({
      name: bill.name,
      amount: amountOf(bill),
      dueOn: bill.dueOn,
    })),
  ...facts.costs
    .filter((cost) => cost.isOverdue || cost.dueOn < before)
    .map(({ name, cents, dueOn }) => ({
      name,
      amount: cents === null ? null : money(cents),
      dueOn,
    })),
  ...facts.cards.flatMap(({ name, owedCents, isPastDue, dueOn }) =>
    dueOn !== null && (isPastDue || (owedCents > 0 && dueOn < before))
      ? [{ name, amount: owedCents > 0 ? money(owedCents) : null, dueOn }]
      : [],
  ),
];

const describeDue = (lead: string, due: ReturnType<typeof dueBefore>) =>
  say(
    `${lead}: ${listed(
      [...due].sort((a, b) => a.dueOn - b.dueOn),
      ({ name, amount, dueOn }) =>
        `${name} (${amount === null ? '' : `${amount}, `}${day(dueOn)})`,
    )}.`,
    DOORS.bills,
  );

const describeBeforePay = (facts: AskFacts): AskAnswer => {
  const next = nextPayOn(facts);
  const due = dueBefore(facts, next ?? 0);
  if (facts.bills.length === 0 && due.length === 0) return noBills();
  if (next === null) return noPay();
  return due.length === 0
    ? say(`No bill is due before your ${day(next)} pay.`, DOORS.bills)
    : describeDue(`Due before your ${day(next)} pay`, due);
};

const isSameMonth = (a: number, b: number) =>
  new Date(a).getUTCFullYear() === new Date(b).getUTCFullYear() &&
  new Date(a).getUTCMonth() === new Date(b).getUTCMonth();

const describeThisMonth = (facts: AskFacts): AskAnswer => {
  const nextMonth = Date.UTC(
    new Date(facts.today).getUTCFullYear(),
    new Date(facts.today).getUTCMonth() + 1,
  );
  const due = dueBefore(facts, nextMonth);
  if (facts.bills.length === 0 && due.length === 0) return noBills();
  return due.length === 0
    ? say('No bill is left to pay this month.', DOORS.bills)
    : describeDue('Still to pay this month', due);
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
  const door = toItem('bills', bill.id, bill.name);
  return bill.isPaid
    ? say(`${bill.name} is paid for ${day(bill.dueOn)}.`, door)
    : safely(
        say(describeBill(bill), door),
        `${describeBillSafely(bill)} Show amounts to see whether it's covered.`,
      );
};

const describeOverdue = (facts: AskFacts): AskAnswer => {
  if (facts.problems === null)
    return say("I'm still working that out.", DOORS.home, 'forecast');
  const late = lateSentences(facts);
  const stale = staleCards(facts);
  if (late.length > 0) {
    const isPayOnly =
      lateDues(facts).length === 0 && lateCards(facts).length === 0;
    const unsure = stale.length === 0 ? [] : [describeStale(stale)];
    return say(
      [inOne(late), ...unsure].join(' '),
      isPayOnly ? DOORS.days : DOORS.home,
    );
  }
  if (stale.length > 0)
    return say(
      `${describeStale(stale)} Nothing else shows as overdue.`,
      DOORS.home,
    );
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
        `${listed(facts.envelopes, (entry) => describeHeld(facts.level, entry.name, entry.cents))}.`,
        DOORS.envelopes,
      ),
      `Your envelopes: ${listed(facts.envelopes, (entry) => entry.name)}. Show amounts to see what each has.`,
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
    `${envelope.name}: show amounts to see what it has.${next}`,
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
  const scope = { ...facts, cards: about };
  const late = lateCards(scope);
  const stale = staleCards(scope);
  const warnings = [
    ...(late.length === 0
      ? []
      : [`Card payment past due: ${listDated(late)}.`]),
    ...(stale.length === 0 ? [] : [describeStale(stale)]),
  ];
  const warned = inOne(warnings);
  const owing = about.filter((card) => card.owedCents > 0);
  const getOwed = () => {
    if (own && own.owedCents > 0)
      return `${money(own.owedCents)} is waiting on ${own.name}.`;
    // An all-clear is never said of a late or unreadable card.
    if (owing.length === 0 && warned !== '') return '';
    if (own) return `Nothing is waiting to be paid on ${own.name}.`;
    const each =
      owing.length === 0
        ? ''
        : ` ${listed(owing, (card) => `${card.name} ${money(card.owedCents)}`)}.`;
    return `${(facts.cardsOwedLine ?? 'Nothing is waiting on your cards').replace(/\.$/, '')}.${each}`;
  };
  const join = (text: string) => [warned, text].filter(Boolean).join(' ');
  return safely(
    say(join(getOwed()), own ? toItem('cards', own.id, own.name) : DOORS.cards),
    join(
      `Waiting on your cards: ${listed(about, (card) => `${card.name} ${money(card.owedCents)}`)}.`,
    ),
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
      ? `${entry.name} is overdue: it was due ${day(entry.dueOn ?? 0)}`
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
  if (isUnpicked(params) || (!own && facts.cards.length > 1))
    return pickOne('card', facts.cards);
  const card = own ?? facts.cards[0];
  return safely(
    say(describeCardCover(facts, card), toItem('cards', card.id, card.name)),
    `${card.name}: show amounts to see whether its payment is covered.`,
  );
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
  if (card.isPastDue && card.dueOn !== null) {
    const left = owedCents > 0 ? ` ${waiting}.` : '';
    return `No: ${name} is past due. It was due ${day(card.dueOn)}.${left}`;
  }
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
  const door = hasFixes(facts) ? DOORS.fixes : DOORS.home;
  if (!first) {
    if (freeCents === null) return { ...unknownFree(), door };
    const late = lateSentences(facts);
    if (late.length > 0)
      return say(`The plan isn't short, but: ${inOne(late)}`, door);
    return say(
      facts.otherFixes > 0
        ? "The plan isn't short. Things to fix lists something else to look at."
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
    rest.length === 0 ? '' : ' Things to fix lists what else is short.';
  return say(`${getLead()}${more}`, door);
};

const hasFixes = (facts: AskFacts) =>
  (facts.problems?.length ?? 0) > 0 || facts.otherFixes > 0;

const describeOk = (facts: AskFacts, params: AskParams): AskAnswer => {
  const { problems, freeCents, today } = facts;
  if (problems === null)
    return say("I'm still working that out.", DOORS.home, 'forecast');
  if (freeCents === null) return unknownFree();
  const over = overEnvelopes(facts);
  const stale = staleCards(facts);
  const wrong = [
    ...(freeCents < 0 ? [`You're over-assigned by ${money(-freeCents)}.`] : []),
    ...problems
      .slice(0, LISTED)
      .map(({ name, shortCents }) => `${name} is ${money(shortCents)} short.`),
    ...lateSentences(facts),
    ...(over.length === 0
      ? []
      : [`Over: ${listed(over, (entry) => entry.name)}.`]),
    ...(stale.length === 0 ? [] : [describeStale(stale)]),
    ...(facts.otherFixes > 0
      ? ['Things to fix lists something to look at.']
      : []),
  ];
  const door = hasFixes(facts) ? DOORS.fixes : DOORS.home;
  if (wrong.length > 0) return say(`Not quite: ${inOne(wrong)}`, door);
  const next = nextPayOn(facts);
  const then = next === null ? '' : ` Your next pay is ${day(next)}.`;
  const until = params.untilOn;
  const getDue = () => {
    if (until === null || until < today) return '';
    const due = dueBefore(facts, until + DAY_MS);
    return due.length === 0
      ? ` No bill or card payment is due by ${day(until)}.`
      : ` ${describeDue(`Due by ${day(until)}`, due).text}`;
  };
  return say(
    `Yes: nothing is late or short. You have ${money(freeCents)} of Free to Spend.${then}${getDue()}`,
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
    `Your ${day(pay.on)} pay: show amounts to see what's left of it.`,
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
  const caveat = findCaveat(facts);
  const but = caveat === null ? '' : `, but ${caveat}`;
  const spare =
    free === null
      ? ''
      : free < 0
        ? ` You're over-assigned by ${money(-free)}.`
        : ` Free to Spend has ${money(free)}${but}.`;
  const safeSpare =
    free === null ? '' : ` Free to Spend is ${money(Math.abs(free))}.`;
  if (found.length === 0) {
    const none = `I don't see an envelope for ${what}.`;
    return safely(say(`${none}${spare}`, DOORS.free), `${none}${safeSpare}`);
  }
  const [first] = found;
  return safely(
    say(
      `${listed(found, (entry) => describeHeld(facts.level, entry.name, entry.cents))}.${spare}`,
      found.length === 1
        ? toItem('envelopes', first.id, first.name)
        : DOORS.envelopes,
    ),
    `${listed(found, (entry) => entry.name)}: show amounts to see what ${found.length === 1 ? 'it has' : 'they have'}.${safeSpare}`,
  );
};

const PAYOFF_PLAIN = new Set(
  'when will be is am my the a i off paid pay paying payoff loan bill card debt'.split(
    ' ',
  ),
);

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
  const ends = facts.ends.filter(isMeant);
  const cards = facts.cards.filter(isMeant);
  const unknown = say(
    "I can't tell when that will be paid off. Your plan doesn't hold an end date for it.",
    null,
    'end date',
  );
  if (goals.length + ends.length + cards.length !== 1) return unknown;
  const [end] = ends;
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
  const { since, freeCents } = facts;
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
      `${lead}${since.label}: ${since.lines.join(' ')}${tail}`,
      DOORS.history,
    ),
    since.hiddenLines.length === 0
      ? ASK_WORDS.hidden
      : `${since.label}: ${since.hiddenLines.join(' ')}`,
  );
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
      level === 'plan'
        ? "On its way is money coming in that hasn't arrived, so it isn't counted yet."
        : "On its way is money coming in that your bank hasn't posted, so it isn't counted yet.",
  };
  return say(meanings[params.word ?? 'freeToSpend'], null);
};

const cannot = (text: string) => () => say(text, null);

// The answers that can say short, over, covered or fits; withheld whole unless they give their own safe words.
const TELLING = new Set([
  'free',
  'freeWhy',
  'freeUntil',
  'afford',
  'billsNext',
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
    return isWithheld ? { ...result, hidden: ASK_WORDS.hidden } : result;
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
    (facts) => (lateSentences(facts).length > 0 ? 100 : 0),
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

/** Several answers as one bubble, with the part that went unanswered said plainly. */
export const joinAnswers = (
  answers: readonly AskAnswer[],
  leftOut: string | null,
): AskAnswer | null => {
  const [first] = answers;
  if (!first) return null;
  const tail =
    leftOut === null
      ? []
      : [`I only answered part of that. I left out “${leftOut}”.`];
  const isAnyHidden = answers.some((answer) => answer.hidden !== null);
  return {
    ...first,
    text: [...answers.map((answer) => answer.text), ...tail].join(' '),
    hidden: isAnyHidden
      ? [
          ...answers.map((answer) => answer.hidden ?? answer.text),
          ...tail,
        ].join(' ')
      : null,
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
