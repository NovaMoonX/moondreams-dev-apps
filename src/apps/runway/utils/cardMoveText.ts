import { CARD_MOVE_WORDS } from '@apps/runway/constants';

const SHOWN_NAMES = 3;

/** The envelope names a card move lists: up to three, then "and N more". */
export const describeMoveEnvelopes = (names: readonly string[]) =>
  names.length <= SHOWN_NAMES
    ? names.join(', ')
    : CARD_MOVE_WORDS.andMore(
        names.slice(0, SHOWN_NAMES).join(', '),
        names.length - SHOWN_NAMES,
      );

/** What a card's transfer is for, as its line in a move reads: the card, then the envelopes. */
export const getCardMoveLabel = (cardName: string, names: readonly string[]) =>
  names.length === 0
    ? cardName
    : CARD_MOVE_WORDS.label(cardName, describeMoveEnvelopes(names));
