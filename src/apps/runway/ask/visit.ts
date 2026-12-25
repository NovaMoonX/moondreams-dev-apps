import { ASK_WORDS } from '@apps/runway/constants';
import type { AskAnswer, AskDoor } from './types';

export interface AskPair {
  id: string;
  topicId: string | null;
  question: string;
  /** Null when nothing matched. */
  answer: string | null;
  door: AskDoor | null;
  /** What is said instead while amounts are hidden; null when the answer is safe once masked. */
  hiddenText: string | null;
  choices: AskAnswer['choices'];
}

/** What a turn's bubble says; only the newest turn still has choices under it to point at. */
export const getAnswerText = (pair: AskPair, isLatest: boolean) =>
  isLatest && pair.choices.length > 0
    ? `${pair.answer} Pick one below.`
    : (pair.answer ?? '');

/** The door as drawn: while amounts are hidden it names nothing the withheld answer doesn't. */
export const getShownDoor = (
  { door, hiddenText }: Pick<AskPair, 'door' | 'hiddenText'>,
  isHidden: boolean,
): AskDoor | null => {
  if (!isHidden || !door) return door;
  const { target } = door;
  // Things to fix says only that something needs a look then.
  if ('view' in target && target.view === 'fixes')
    return { label: 'Open Home', target: { tab: 'home' } };
  if (
    hiddenText === ASK_WORDS.hidden &&
    'section' in target &&
    target.itemId !== undefined
  )
    return {
      label: `See your ${target.section}`,
      target: { section: target.section },
    };
  return door;
};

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
