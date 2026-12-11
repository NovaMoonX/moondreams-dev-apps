// Generated from src/apps/runway/engine/cardNames.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { createOptionMatcher } from '../../../vendor/optionMatchUtils.js';
import type { OpenCard } from '../runwayTypes.js';

import { cleanBankName } from './openDocs.js';

export const issuerMatcher = createOptionMatcher({
  typos: true,
  casing: { style: 'title', keepAcronyms: true },
});

export const sameIssuer = (a: string, b: string) =>
  issuerMatcher.comparable(a) === issuerMatcher.comparable(b);

// What a bank's own short name or parent is often written as inside an account's name.
const BANK_ALIASES: Readonly<Record<string, readonly string[]>> = {
  'american express': ['amex'],
  'bank of america': ['bofa', 'boa'],
  chase: ['jpmorgan', 'jp morgan', 'jpmorgan chase'],
  citibank: ['citi'],
  'wells fargo': ['wf'],
  'navy federal credit union': ['navy federal', 'nfcu'],
  'u.s. bank': ['us bank', 'usbank'],
};

// An unmasked account number: "ending in 1234", "Acct 12345678", a run of five or more digits, or four that can't be a year.
const BARE_NUMBER =
  /\b(?:(?:ending(?:\s+in)?|acct\.?|account\s+(?:no\.?|number|#)|no\.|#)\s*\d{2,}|\d{5,}|(?!(?:19|20)\d\d\b)\d{4})\b/gi;
const FILLER = new Set(['it', 'card', 'bank', 'account', 'acct', 'the']);

const bankNames = (bank: string) => {
  const own = issuerMatcher.comparable(bank);
  const short = bank.trim().split(/\s+/)[0] ?? '';
  const aliases = Object.entries(BANK_ALIASES)
    .filter(([name]) => issuerMatcher.comparable(name) === own)
    .flatMap(([, names]) => names);
  // "Citibank" is also written "Citi": its first word less a trailing "bank".
  const stem = short.toLowerCase().replace(/bank$/, '');
  return [
    bank,
    ...aliases,
    ...(stem.length >= 4 && stem !== short.toLowerCase() ? [stem] : []),
  ]
    .map((name) => ({
      size: name.trim().split(/\s+/).length,
      target: issuerMatcher.comparable(name),
    }))
    .filter(({ target }) => target !== '');
};

const dropName = (
  words: readonly string[],
  { size, target }: { size: number; target: string },
): string[] => {
  const at = words.findIndex(
    (_, index) =>
      issuerMatcher.comparable(words.slice(index, index + size).join(' ')) ===
      target,
  );
  return at === -1
    ? [...words]
    : dropName([...words.slice(0, at), ...words.slice(at + size)], {
        size,
        target,
      });
};

/** A name with its account numbers and every mention of its bank taken out ("Joint" from "Chase Joint ••1234", "JPMorgan Chase Joint" or "Joint 6789"); empty when nothing of its own is left ("Discover it"). For a name a third party will see. */
export const withoutBank = (name: string, bank: string) => {
  const words = cleanBankName(name)
    .replace(BARE_NUMBER, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const kept = bankNames(bank)
    .sort((a, b) => b.size - a.size)
    .reduce(dropName, words)
    .join(' ')
    .replace(/^[\s•*#.…-]+|[\s•*#.…-]+$/g, '')
    .replace(/^[\d\s•*#.…-]*$/, '');
  const letters = kept.replace(/[^A-Za-z]/g, '');
  return letters.length < 3 || FILLER.has(kept.toLowerCase()) ? '' : kept;
};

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
