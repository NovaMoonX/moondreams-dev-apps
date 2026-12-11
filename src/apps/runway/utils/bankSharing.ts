import { getCardName } from '@apps/runway/engine/cardNames';
import type { BankSharingDoc, OpenCard, OpenLink } from '@apps/runway/types';

/** Whether the bank has stopped sharing this card or account: its note says so, still on the link it is bound to, and that link is not unlinked. */
export const isNotShared = (
  sharing: Pick<BankSharingDoc, 'linkId' | 'stoppedAt'> | null | undefined,
  linkId: string | null,
  link: Pick<OpenLink, 'status'> | null | undefined,
) =>
  sharing !== null &&
  sharing !== undefined &&
  sharing.stoppedAt !== null &&
  linkId !== null &&
  sharing.linkId === linkId &&
  link !== null &&
  link !== undefined &&
  link.status !== 'revoked';

/** A card as a sentence that already names its bank says it: its own name ("Quicksilver"), else the usual name. */
export const getCardOwnName = (card: OpenCard, cards: readonly OpenCard[]) =>
  card.name?.trim() || getCardName(card, cards);
