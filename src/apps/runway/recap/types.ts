import type { AskDoor, AskPay } from '@apps/runway/ask/types';
import type { HomeCardAction } from '@apps/runway/utils/homeCards';
import type { Cents, DateOnly, Level, RecapSnapshot } from '@apps/runway/types';

export type { RecapSnapshot };

export interface RecapCard {
  id: string;
  kind: string;
  need: 'act' | 'know';
  rank: number;
  title: string;
  line: string;
  door: AskDoor | null;
  action?: HomeCardAction;
  /** The questions that follow once this row's own is answered. */
  next?: HomeCardAction[];
}

export type RecapDoor =
  | HomeCardAction
  | { door: 'purchase'; purchaseId: string }
  | { door: 'history' };

export interface RecapChange {
  title: string;
  detail: string | null;
  action: RecapDoor | null;
}

export interface RecapFigures {
  freeCents: Cents | null;
  allCents: Cents | null;
  nextPay: AskPay | null;
  holders: { id: string; name: string; cents: Cents | null }[];
  envelopes: { id: string; name: string; cents: Cents }[];
  paidBills: {
    key: string;
    name: string;
    cents: Cents;
    holderId: string | null;
  }[];
}

export interface RecapPurchase {
  id: string;
  name: string | null;
  /** Below zero for money in. */
  cents: Cents;
  createdAt: number;
  /** The day the money moved, which a bank link backfills long after. */
  on: DateOnly;
  holderId: string | null;
  /** Its parts by the envelope that holds them; null comes straight out of Free to Spend. */
  lines: readonly { envelopeId: string | null; cents: Cents }[];
}

/** One recorded movement of money held; `cents` is what it did to Free to Spend. */
export interface RecapMovement {
  createdAt: number;
  /** The item, day or purchase it nets against. */
  key: string;
  cents: Cents;
  kind:
    | 'purchase'
    | 'overspent'
    | 'billPaid'
    | 'costPaid'
    | 'transfer'
    | 'pay'
    | 'correction';
  name: string;
  action: RecapDoor;
  /** The recorded move, and the one it undoes; absent for a pay or a purchase. */
  moveId?: string;
  reversesId?: string | null;
}

export interface RecapInput {
  now: number;
  /** The person's time zone; null reads the device's. */
  timeZone: string | null;
  cards: readonly RecapCard[];
  figures: RecapFigures;
  snapshots: readonly RecapSnapshot[];
  purchases: readonly RecapPurchase[];
  movements: readonly RecapMovement[];
  /** Purchases and paid bills are read from this day on, so an older comparison would undercount them. */
  loadedFrom: DateOnly | null;
  level: Level;
  /** What is late or short, named; shown when no card asks for anything, so there is no all-clear over it. */
  behind: readonly RecapCard[];
  areAmountsHidden: boolean;
  isOn: boolean;
  startDate: DateOnly | null;
  /** The day the recap was last seen on any device. */
  seenOn: DateOnly | null;
  /** The day Runway was last opened on this device before now. */
  openedOn: DateOnly | null;
  isLoaded: boolean;
  maxNeeds: number;
}

export type RecapHiddenReason =
  | 'turnedOff'
  | 'noStartingDay'
  | 'loading'
  | 'beforeMorning'
  | 'afterNoon'
  | 'firstDay'
  | 'nothingYet'
  | 'notFirstOpen'
  | 'alreadySeen';

export interface RecapNumber {
  id: 'free' | 'all' | 'nextPay';
  label: string;
  value: string;
  change: string | null;
}

export interface Recap {
  isShown: boolean;
  hiddenReason: RecapHiddenReason | null;
  headline: string;
  needsYou: RecapCard[];
  more: { count: number; label: string; rows: RecapCard[] } | null;
  numbers: RecapNumber[];
  changed: RecapChange[];
  /** "Since Dec 19th" heading the changes when the comparison is not with yesterday. */
  since: string | null;
  quiet: string | null;
  why: string[];
}
