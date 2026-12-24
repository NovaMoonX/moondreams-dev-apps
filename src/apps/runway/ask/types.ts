import type { Cents, DateOnly, Level, Priority } from '@apps/runway/types';

export type AskScreen = 'home' | 'days' | 'spend' | 'plan';

export type AskDoorTarget =
  | { tab: AskScreen }
  | { view: 'start' | 'freeToSpend' | 'needsHome' }
  | {
      section: 'income' | 'bills' | 'envelopes' | 'goals' | 'horizon' | 'cards';
    }
  | { more: 'accounts' };

export interface AskDoor {
  label: string;
  target: AskDoorTarget;
}

export type AskMadeOfId = 'envelopes' | 'goals' | 'horizon' | 'bills' | 'cards';

export interface AskAccount {
  id: string;
  name: string;
  balanceCents: Cents | null;
  /** How old the balance is, in the words the account's row uses. */
  freshness: string | null;
}

export interface AskPay {
  dayKey: string;
  name: string;
  on: DateOnly;
  lowCents: Cents;
  highCents: Cents;
  isConfirmed: boolean;
  /** Null while the forecast is still being worked out. */
  covers: { name: string; cents: Cents }[] | null;
}

export interface AskBill {
  id: string;
  name: string;
  dueOn: DateOnly;
  lowCents: Cents;
  highCents: Cents;
  setAsideCents: Cents;
  shortCents: Cents;
  isCoveredByFree: boolean;
  isAutopay: boolean;
  isPaid: boolean;
  isOverdue: boolean;
}

export interface AskEnvelope {
  id: string;
  name: string;
  cents: Cents;
  priority: Priority;
  nextFillOn: DateOnly | null;
  nextFillCents: Cents | null;
}

export interface AskGoal {
  id: string;
  name: string;
  savedCents: Cents;
  targetCents: Cents;
  targetOn: DateOnly | null;
  state: 'done' | 'idle' | 'behind' | null;
  reachedOn: DateOnly | null;
}

export interface AskCard {
  id: string;
  name: string;
  owedCents: Cents;
  dueOn: DateOnly | null;
  minimumCents: Cents | null;
  isDueSoon: boolean;
  isPastDue: boolean;
}

export interface AskProblem {
  name: string;
  shortCents: Cents;
  on: DateOnly;
  hasNoIncome: boolean;
  isLate: boolean;
}

/** What the app already shows, as values; null where the app says it does not know. */
export interface AskFacts {
  level: Level;
  today: DateOnly;
  freeCents: Cents | null;
  isFromBank: boolean;
  allCents: Cents | null;
  madeOf: { id: AskMadeOfId; cents: Cents }[] | null;
  accounts: AskAccount[];
  pays: AskPay[];
  bills: AskBill[];
  envelopes: AskEnvelope[];
  goals: AskGoal[];
  cards: AskCard[];
  cardsOwedLine: string | null;
  problems: AskProblem[] | null;
  isLate: boolean;
  /** Bills counting on Free to Spend, so none of it is called wholly spare. */
  drawnNames: string[];
  needsHomeCount: number;
}

export type AskItemKind = 'bill' | 'envelope' | 'goal' | 'card' | 'account';

export type AskWord =
  'freeToSpend' | 'setAside' | 'priority' | 'safeToSpend' | 'onItsWay';

export interface AskParams {
  amountCents: Cents | null;
  itemId: string | null;
  word: AskWord | null;
}

export interface AskAnswer {
  text: string;
  figures: string[];
  door: AskDoor | null;
  missing: string | null;
}

export interface AskTopic {
  id: string;
  screens: readonly AskScreen[];
  levels: readonly Level[];
  question: string;
  /** How pressing it is to suggest now; 0 leaves it out. */
  urgency: (facts: AskFacts) => number;
  answer: (facts: AskFacts, params: AskParams) => AskAnswer | null;
}
