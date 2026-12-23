import type { AskDoor } from './types';

export interface AskPair {
  id: string;
  topicId: string | null;
  question: string;
  /** Null when nothing matched. */
  answer: string | null;
  door: AskDoor | null;
}

const EARLIER_PAIRS = 3;

const visit: { uid: string | null; pairs: AskPair[] } = {
  uid: null,
  pairs: [],
};

/** The questions of this visit, kept in memory only. */
export const readAskPairs = (uid: string) =>
  visit.uid === uid ? visit.pairs : [];

export const keepAskPair = (uid: string, pair: AskPair) => {
  visit.pairs = [...readAskPairs(uid), pair].slice(-(EARLIER_PAIRS + 1));
  visit.uid = uid;
  return visit.pairs;
};

export const clearAskVisit = () => {
  visit.uid = null;
  visit.pairs = [];
};
