// Generated from src/apps/runway/engine/cardNames.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { createOptionMatcher } from '../../../vendor/optionMatchUtils.js';
import type { OpenCard } from '../runwayTypes.js';

export const issuerMatcher = createOptionMatcher({
  typos: true,
  casing: { style: 'title', keepAcronyms: true },
});

export const sameIssuer = (a: string, b: string) =>
  issuerMatcher.comparable(a) === issuerMatcher.comparable(b);

const startsWithIssuer = (name: string, issuer: string) =>
  issuerMatcher
    .comparable(name)
    .startsWith(`${issuerMatcher.comparable(issuer)} `);

const ownName = (card: OpenCard) => {
  const name = card.name?.trim() ?? '';
  return name && !sameIssuer(name, card.issuer) ? name : null;
};

/** "Capital One Venture X" (a name that already starts with the bank keeps only its own words); "Chase" with no name (or a name that is only the bank), and "Chase 2" for a second such card from one issuer, by creation order. */
export function getCardName(card: OpenCard, cards: readonly OpenCard[]) {
  const name = ownName(card);
  if (name)
    return startsWithIssuer(name, card.issuer)
      ? name
      : `${card.issuer} ${name}`;
  const unnamed = cards
    .filter(
      (other) =>
        ownName(other) === null && sameIssuer(other.issuer, card.issuer),
    )
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  const position = unnamed.findIndex((other) => other.id === card.id);
  return position > 0 ? `${card.issuer} ${position + 1}` : card.issuer;
}
