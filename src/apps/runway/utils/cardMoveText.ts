import { CARD_MOVE_WORDS } from '@apps/runway/constants';

const SHOWN_NAMES = 3;

/** The envelope names a card move lists: up to three, then "and N more", ending in "other charges" when part of it has no envelope. */
export const describeMoveEnvelopes = (
  names: readonly string[],
  hasOther = false,
) => {
  const all = hasOther ? [...names, CARD_MOVE_WORDS.otherCharges] : names;
  if (all.length > SHOWN_NAMES) {
    return CARD_MOVE_WORDS.andMore(
      all.slice(0, SHOWN_NAMES).join(', '),
      all.length - SHOWN_NAMES,
    );
  }
  return all.length <= 1
    ? all.join('')
    : CARD_MOVE_WORDS.andLast(all.slice(0, -1).join(', '), all[all.length - 1]);
};

/** What a ticked move's note held for one card, by the line its name heads. */
export const getNotedCardCents = (
  parts: readonly { name: string; cents: number }[],
  cardName: string,
) =>
  parts.reduce(
    (total, part) =>
      part.name === cardName ||
      part.name.startsWith(CARD_MOVE_WORDS.label(cardName, ''))
        ? total + part.cents
        : total,
    0,
  );

/** What a card's transfer is for, as its line in a move reads: the card, then the envelopes. */
export const getCardMoveLabel = (
  cardName: string,
  names: readonly string[],
  hasOther = false,
) =>
  names.length === 0
    ? cardName
    : CARD_MOVE_WORDS.label(cardName, describeMoveEnvelopes(names, hasOther));
