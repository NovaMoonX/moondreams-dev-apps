import { formatDateOrdinalUTC, formatList } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';

import type { AskFacts, AskMissedPay } from './types';

export const BILL_DAYS = 45;
export const LISTED = 3;

export const money = (cents: number) => formatCents(cents);
export const day = (on: number) => formatDateOrdinalUTC(on);

export const listed = <T>(
  entries: readonly T[],
  describe: (entry: T) => string,
) => {
  const shown = entries.slice(0, LISTED).map(describe);
  const rest = entries.length - shown.length;
  return formatList(rest > 0 ? [...shown, `${rest} more`] : shown);
};

export const listDated = (entries: readonly { name: string; on: number }[]) =>
  listed(entries, (entry) => `${entry.name} (due ${day(entry.on)})`);

export type AskArea =
  'free' | 'bills' | 'cards' | 'pay' | 'envelopes' | 'banks' | 'fixes';

export const WHOLE_PLAN: readonly AskArea[] = [
  'free',
  'bills',
  'cards',
  'pay',
  'envelopes',
  'banks',
  'fixes',
];

export interface AskScope {
  areas: readonly AskArea[];
  billName?: string;
  cardId?: string;
}

const PAY_LEADS: Record<AskMissedPay['state'], string> = {
  notArrived: 'Never arrived',
  unconfirmed: 'No sign yet of',
  atBank: 'Your bank shows it, but you have not confirmed',
};

export const describeMissed = (pays: readonly AskMissedPay[]) =>
  (['notArrived', 'unconfirmed', 'atBank'] as const).flatMap((state) => {
    const found = pays.filter((pay) => pay.state === state);
    if (found.length === 0) return [];
    const names = listed(found, (pay) => `${pay.name} (${day(pay.on)})`);
    const lead = PAY_LEADS[state];
    return [
      state === 'notArrived' ? `${lead}: ${names}.` : `${lead} ${names}.`,
    ];
  });

export const describeStale = (names: readonly string[]) =>
  `I can't tell about ${formatList([...names])} until the bank is reconnected or shared again.`;

// Bank figures that are stale: nothing that leans on them can be called fine.
const findStale = (facts: AskFacts, { areas, cardId }: AskScope) => {
  if (facts.level === 'plan') return [];
  const isCards = areas.includes('cards') || areas.includes('banks');
  const cards = isCards
    ? facts.cards.filter(
        (card) =>
          (card.nextStep === 'reconnect' || card.nextStep === 'share') &&
          (cardId === undefined || card.id === cardId),
      )
    : [];
  const others = facts.unread.filter((entry) => {
    const isCard = facts.cards.some((card) => card.id === entry.id);
    if (isCard) return isCards && (cardId ?? entry.id) === entry.id;
    return areas.includes('banks');
  });
  return [...new Set([...cards, ...others].map((entry) => entry.name))];
};

export interface AskStanding {
  wrong: string[];
  unknown: string | null;
  late: string[];
}

/** The one reading of how the plan stands, limited to what a question covers; every all-clear comes through here. */
export function readStanding(facts: AskFacts, scope: AskScope): AskStanding {
  const { areas, billName, cardId } = scope;
  const has = (area: AskArea) => areas.includes(area);
  const isPlan = facts.level === 'plan';
  const isMeant = (name: string) => billName === undefined || name === billName;
  const free = facts.freeCents;
  const overAssigned =
    has('free') && free !== null && free < 0
      ? [`You're over-assigned by ${money(-free)}.`]
      : [];
  const problems = has('bills')
    ? (facts.problems ?? []).filter((problem) => isMeant(problem.name))
    : [];
  const short = [
    ...problems
      .slice(0, LISTED)
      .map(({ name, shortCents }) => `${name} is ${money(shortCents)} short.`),
    ...(problems.length > LISTED
      ? [`${problems.length - LISTED} more are short.`]
      : []),
  ];
  const dues = has('bills')
    ? [
        ...facts.bills
          .filter((bill) => bill.isOverdue && !bill.isPaid)
          .map(({ name, dueOn }) => ({ name, on: dueOn })),
        ...facts.costs
          .filter((cost) => cost.isOverdue)
          .map(({ name, dueOn }) => ({ name, on: dueOn })),
      ].filter((entry) => isMeant(entry.name))
    : [];
  const cards =
    has('cards') && !isPlan
      ? facts.cards.flatMap((card) =>
          card.isPastDue &&
          card.dueOn !== null &&
          (cardId ?? card.id) === card.id
            ? [{ name: card.name, on: card.dueOn }]
            : [],
        )
      : [];
  const getLateBills = () => {
    if (dues.length > 0)
      return [`Overdue and not marked paid: ${listDated(dues)}.`];
    return has('bills') && billName === undefined && facts.isLate
      ? ['A bill is still late.']
      : [];
  };
  const late = [
    ...getLateBills(),
    ...(cards.length === 0
      ? []
      : [`Card payment past due: ${listDated(cards)}.`]),
    ...(has('pay') ? describeMissed(facts.missedPays) : []),
  ];
  const over = has('envelopes')
    ? facts.envelopes.filter((envelope) => envelope.cents < 0)
    : [];
  const fixes =
    has('fixes') && billName === undefined && facts.otherFixes > 0
      ? ['Things to fix lists something to look at.']
      : [];
  const stale = findStale(facts, scope);
  const getUnknown = () => {
    if (stale.length > 0) return describeStale(stale);
    return has('bills') && facts.problems === null
      ? "I can't tell what's short yet, because I'm still working it out."
      : null;
  };
  return {
    wrong: [
      ...overAssigned,
      ...short,
      ...late,
      ...(over.length === 0
        ? []
        : [`Over: ${listed(over, (entry) => entry.name)}.`]),
      ...fixes,
    ],
    unknown: getUnknown(),
    late,
  };
}

/** Everything in the way of an all-clear, empty only when one can be given. */
export const listDoubts = ({ wrong, unknown }: AskStanding) =>
  unknown === null ? wrong : [...wrong, unknown];

const LEADS = /^(Overdue|Card|Never|No sign|Your bank|Over|A bill)/;

/** Several facts as one sentence, so a long list of trouble still reads in one breath. */
export const inOne = (sentences: readonly string[]) =>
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
