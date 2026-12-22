import type { AskDoor, AskPay } from '@apps/runway/ask/types';
import type { Cents, DateOnly, Level } from '@apps/runway/types';

export interface RecapCard {
  id: string;
  kind: string;
  need: 'act' | 'know';
  rank: number;
  title: string;
  line: string;
  door: AskDoor | null;
}

/** The figures as the person last saw them on a day, which the next morning is compared with. */
export interface RecapSnapshot {
  on: DateOnly;
  takenAt: number;
  freeCents: Cents | null;
  allCents: Cents | null;
  balances: Record<string, Cents>;
  overIds: string[];
  /** `billId:dueOn` of each payment marked paid. */
  paidKeys: string[];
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
  name: string;
  /** Below zero for money in. */
  cents: Cents;
  createdAt: number;
  holderId: string | null;
}

export interface RecapInput {
  now: number;
  /** The person's time zone; null reads the device's. */
  timeZone: string | null;
  cards: readonly RecapCard[];
  figures: RecapFigures;
  snapshots: readonly RecapSnapshot[];
  purchases: readonly RecapPurchase[];
  level: Level;
  areAmountsHidden: boolean;
  isOn: boolean;
  startDate: DateOnly | null;
  /** The day the recap was last seen on any device. */
  seenOn: DateOnly | null;
  /** The day Runway was last opened on this device before now. */
  openedOn: DateOnly | null;
  isLoaded: boolean;
}

export type RecapHiddenReason =
  | 'turnedOff'
  | 'noStartingDay'
  | 'loading'
  | 'afterNoon'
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
  more: { count: number; label: string; door: AskDoor } | null;
  numbers: RecapNumber[];
  changed: string[];
  /** "Since Dec 19th" when the comparison is not with yesterday. */
  since: string | null;
  quiet: string | null;
  why: string[];
}
