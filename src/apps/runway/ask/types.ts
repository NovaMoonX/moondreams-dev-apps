import type { Cents, DateOnly, Level, Priority } from '@apps/runway/types';
import type { CardNextStep } from '@apps/runway/store/selectors/cardNextStepSelectors';

export type AskScreen = 'home' | 'days' | 'spend' | 'plan';

export type AskDoorTarget =
  | { tab: AskScreen }
  | { view: 'start' | 'freeToSpend' | 'needsHome' | 'fixes' }
  | {
      section: 'income' | 'bills' | 'envelopes' | 'goals' | 'horizon' | 'cards';
      itemId?: string;
    }
  | { more: 'accounts' | 'changeLog' };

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
  isSetAsideInFull: boolean;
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
  pendingCents: Cents;
  paidAheadCents: Cents;
  nextStep: CardNextStep;
  bankName: string | null;
  /** Still to move to the account that pays the card, named when it is just one. */
  moveCents: Cents;
  moveTo: string | null;
  dueOn: DateOnly | null;
  minimumCents: Cents | null;
  isDueSoon: boolean;
  isPastDue: boolean;
}

export interface AskCost {
  id: string;
  itemId: string;
  name: string;
  dueOn: DateOnly;
  cents: Cents | null;
  isOverdue: boolean;
}

export interface AskMissedPay {
  dayKey: string;
  name: string;
  on: DateOnly;
  state: 'notArrived' | 'unconfirmed' | 'atBank';
}

export interface AskSince {
  label: string;
  lines: string[];
  hiddenLines: string[];
  freeCents: Cents | null;
}

/** What one coming income day holds, for questions asked from it. */
export interface AskDay {
  on: DateOnly;
  covers: { name: string; cents: Cents }[];
  /** The bills this pay funds only part of, soonest due first. */
  parts: {
    itemId: string;
    name: string;
    cents: Cents;
    demandCents: Cents;
    totalCents: Cents;
    setAsideCents: Cents;
    shortCents: Cents;
    dueOn: DateOnly;
  }[];
  /** The Wants a light pay would take from, the first to give first. */
  wants: string[];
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
  costs: AskCost[];
  missedPays: AskMissedPay[];
  /** Things to fix rows that are no shortfall: a bank not shared, a failed payment, a bill with no date. */
  otherFixes: number;
  ends: { id: string; name: string; endsOn: DateOnly }[];
  /** Worked out only when asked for. */
  since: () => AskSince | null;
  /** Cards and accounts whose bank figures are stale, and since when. */
  unread: { id: string; name: string; since: DateOnly | null }[];
  /** Bills counting on Free to Spend, so none of it is called wholly spare. */
  drawnNames: string[];
  needsHomeCount: number;
  /** Set only when Ask was opened from a payday. */
  day: AskDay | null;
}

export type AskItemKind = 'bill' | 'envelope' | 'goal' | 'card' | 'account';

export type AskWord =
  'freeToSpend' | 'setAside' | 'priority' | 'safeToSpend' | 'onItsWay';

export interface AskParams {
  amountCents: Cents | null;
  /** The amounts one question added up into amountCents. */
  partsCents: Cents[] | null;
  itemId: string | null;
  word: AskWord | null;
  /** An amount was written that can't be read for certain. */
  isAmountUnclear: boolean;
  /** Something was named that is not exactly one of the person's items. */
  isNameUnclear: boolean;
  untilOn: DateOnly | null;
  /** The question reaches past what the plan can see, or to a time that can't be read. */
  isPastSight: boolean;
  isAboutBills: boolean;
  /** Said before an answer when one name belongs to two things. */
  kindLabel: string | null;
  spendOn: string | null;
  words: readonly string[];
}

export interface AskAnswer {
  text: string;
  figures: string[];
  door: AskDoor | null;
  missing: string | null;
  /** The items to pick from when the question could mean several. */
  choices: { itemId: string; label: string }[];
  /** What is said instead while amounts are hidden; null when the text is safe once masked. */
  hidden: string | null;
  /** The closing line about old bank figures, already part of the text; empty when none. */
  caveat: string;
}

export interface AskTopic {
  id: string;
  screens: readonly AskScreen[];
  levels: readonly Level[];
  question: string;
  /** The suggestion's words when they name something of the person's. */
  phrase?: (facts: AskFacts) => string;
  /** Its words say how things stand whatever figure they show, so hidden amounts hide the whole answer. */
  isTelling: boolean;
  /** How pressing it is to suggest now; 0 leaves it out. */
  urgency: (facts: AskFacts) => number;
  answer: (facts: AskFacts, params: AskParams) => AskAnswer | null;
}
