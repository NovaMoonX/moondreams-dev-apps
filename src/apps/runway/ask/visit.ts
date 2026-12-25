import type { AskAnswer, AskDoor } from './types';

export interface AskPair {
  id: string;
  topicId: string | null;
  question: string;
  /** Null when nothing matched. */
  answer: string | null;
  door: AskDoor | null;
  /** The answer says how things stand, so it is withheld while amounts are hidden. */
  isTelling: boolean;
  choices: AskAnswer['choices'];
}

/** What a turn's bubble says; only the newest turn still has choices under it to point at. */
export const getAnswerText = (pair: AskPair, isLatest: boolean) =>
  isLatest && pair.choices.length > 0
    ? `${pair.answer} Pick one below.`
    : (pair.answer ?? '');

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
