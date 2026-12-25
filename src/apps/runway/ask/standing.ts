import { formatDateOrdinalUTC, formatList } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';

import type { AskFacts, AskMissedPay } from './types';

export const BILL_DAYS = 45;
export const LISTED = 2;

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

/** A question asking how things stand, whose every answer is a verdict on the figures. */
export const VERDICT =
  /\b(ok|okay|okey|oke|fine|good|gud|alright|alrite|safe(?! to\b)|worry|worried|covered|coverd|all clear|clear|all set|we set|am i set|on track|in trouble)\b/;

/** Which bank figures could change an answer. */
export interface StaleScope {
  cards?: boolean;
  accounts?: boolean;
  cardId?: string;
  accountId?: string;
}

const PAY_STATES: Record<AskMissedPay['state'], string> = {
  notArrived: 'never arrived',
  unconfirmed: "hasn't been confirmed",
  atBank: "is at your bank but hasn't been confirmed",
};

export const describeMissed = (pays: readonly AskMissedPay[]) => {
  const [first, ...rest] = pays;
  if (!first) return [];
  if (rest.length === 0)
    return [
      `Your ${first.name} pay on ${day(first.on)} ${PAY_STATES[first.state]}.`,
    ];
  const names = [...new Set(pays.map((pay) => pay.name))];
  return names.length === 1
    ? [`${pays.length} ${first.name} pays haven't been confirmed.`]
    : [`Pays from ${listed(names, (name) => name)} haven't been confirmed.`];
};

const isStaleCard = (card: AskFacts['cards'][number]) =>
  card.nextStep === 'reconnect' || card.nextStep === 'share';

// One card and its bank connection are one thing, so both are folded by id.
const findStale = (facts: AskFacts, scope: StaleScope) => {
  if (facts.level === 'plan') return [];
  const fromCards = facts.cards
    .filter(isStaleCard)
    .map(({ id, name }) => ({ id, name, since: null }));
  return [...fromCards, ...facts.unread]
    .reduce<AskFacts['unread']>((all, entry) => {
      const found = all.find((other) => other.id === entry.id);
      if (!found) return [...all, entry];
      return all.map((other) =>
        other === found
          ? { ...found, since: found.since ?? entry.since }
          : other,
      );
    }, [])
    .flatMap((entry) => {
      const card = facts.cards.find((other) => other.id === entry.id);
      const isMeant = card
        ? scope.cards && (scope.cardId ?? card.id) === card.id
        : scope.accounts && (scope.accountId ?? entry.id) === entry.id;
      return isMeant ? [{ ...entry, name: card?.name ?? entry.name }] : [];
    });
};

/** The short line saying which figures are old, or null when none that matter are. */
export const describeStale = (facts: AskFacts, scope: StaleScope) => {
  const stale = findStale(facts, scope);
  if (stale.length === 0) return null;
  const names = listed(stale, (entry) => entry.name);
  const dates = stale.flatMap((entry) =>
    entry.since === null ? [] : [entry.since],
  );
  const verb = stale.length === 1 ? "hasn't" : "haven't";
  const since =
    dates.length === 0 ? 'lately' : `since ${day(Math.min(...dates))}`;
  return `${names} ${verb} updated ${since}, so this could be off.`;
};

const listPast = (
  entries: readonly { name: string; on: number }[],
  shortOf: (name: string) => number,
) => {
  const names = [
    ...new Set([...entries].sort((a, b) => a.on - b.on).map((e) => e.name)),
  ];
  if (names.length === 0) return [];
  if (names.length === 1) {
    const short = shortOf(names[0]);
    return [
      short > 0
        ? `${names[0]} is past due and ${money(short)} short.`
        : `${names[0]} is past due.`,
    ];
  }
  return [`${listed(names, (name) => name)} are past due.`];
};

export interface AskStanding {
  wrong: string[];
  unknown: string | null;
  late: string[];
}

/** The one reading of how the plan stands, most pressing first, limited to what a question covers. */
export function readStanding(facts: AskFacts, scope: AskScope): AskStanding {
  const { areas, billName, cardId } = scope;
  const has = (area: AskArea) => areas.includes(area);
  const isPlan = facts.level === 'plan';
  const isMeant = (name: string) => billName === undefined || name === billName;
  const free = facts.freeCents;
  const problems = has('bills')
    ? (facts.problems ?? [])
        .filter((problem) => isMeant(problem.name))
        .sort((a, b) => Number(b.isLate) - Number(a.isLate) || a.on - b.on)
    : [];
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
  const shortOf = (name: string) =>
    problems.find((problem) => problem.name === name)?.shortCents ?? 0;
  const past = listPast([...dues, ...cards], shortOf);
  const stillLate =
    past.length === 0 && has('bills') && billName === undefined && facts.isLate
      ? ['A bill is still late.']
      : [];
  const late = [
    ...past,
    ...stillLate,
    ...(has('pay') ? describeMissed(facts.missedPays) : []),
  ];
  // A short bill already said to be past due is not named a second time.
  const short = problems.filter(
    (problem) => !past.some((line) => line.includes(problem.name)),
  );
  const [first] = short;
  const getShort = () => {
    if (!first) return [];
    return short.length === 1
      ? [`${first.name} is ${money(first.shortCents)} short.`]
      : [`${listed(short, (problem) => problem.name)} are short.`];
  };
  const over = has('envelopes')
    ? facts.envelopes.filter((envelope) => envelope.cents < 0)
    : [];
  const getOver = () => {
    if (over.length === 0) return [];
    return over.length === 1
      ? [`${over[0].name} is ${money(-over[0].cents)} over.`]
      : [`${listed(over, (envelope) => envelope.name)} are over.`];
  };
  const getUnknown = () =>
    has('bills') && facts.problems === null
      ? "I can't tell what's short yet, because I'm still working it out."
      : null;
  return {
    wrong: [
      ...late,
      ...(has('free') && free !== null && free < 0
        ? [`You're over-assigned by ${money(-free)}.`]
        : []),
      ...getShort(),
      ...getOver(),
      ...(has('fixes') && billName === undefined && facts.otherFixes > 0
        ? ['Things to fix lists something to look at.']
        : []),
    ],
    unknown: getUnknown(),
    late,
  };
}

/** Everything in the way of an all-clear, empty only when one can be given. */
export const listDoubts = ({ wrong, unknown }: AskStanding) =>
  unknown === null ? wrong : [...wrong, unknown];

/** The one thing that matters most beside what an answer already named. */
export const topTrouble = (
  facts: AskFacts,
  areas: readonly AskArea[],
  said = '',
) => {
  const names = [...facts.bills, ...facts.cards, ...facts.envelopes]
    .map((entry) => entry.name)
    .filter((name) => said.includes(name));
  return (
    listDoubts(readStanding(facts, { areas })).find(
      (line) =>
        !said.includes(line) && !names.some((name) => line.includes(name)),
    ) ?? ''
  );
};

export const readSentences = (text: string) =>
  text.split(/(?<=[.?!])\s+(?=[A-Z$])/).filter(Boolean);

/** Whether a sentence says there is none of something, which can be heard as an all-clear. */
export const isNothing = (sentence: string) =>
  /\bnothing\b(?! changes)|\bnone\b|^(As an? \w+, )?(no (bill|card|payment|pay)\b|I see no\b)/i.test(
    sentence,
  );
