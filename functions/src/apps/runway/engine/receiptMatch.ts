// Generated from src/apps/runway/engine/receiptMatch.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { DAY_MS } from './dates.js';
import { getMerchantWords, isSameStore } from './storeNames.js';
import { isOwnMoveKind } from './matching.js';
import type { DateOnly, OpenPurchase } from '../runwayTypes.js';

/** What a receipt says about the purchase it is for. */
export interface ReceiptFacts {
  totalCents: number | null;
  merchant: string | null;
  day: DateOnly | null;
}

/** A card can post a few days before an order page's date and well after it (a store charges when it ships). */
const DAYS_BEFORE = 3;
const DAYS_AFTER = 14;
/** With no day read, how far back a purchase can be. */
const DAYS_BACK_UNDATED = 60;

// A bank's name for a store adds a processor code ("AMAZON MKTPL*AB12C") or drops to one word, so then a shared first word of four letters
// or more is the same store; two full names that only share a first word ("Home Depot", "Home Goods") are not.
const hasProcessorCode = (name: string | null) => /[*#]/.test(name ?? '');
const isLikelySameStore = (a: string | null, b: string | null) => {
  if (isSameStore(a, b)) return true;
  const words = getMerchantWords(a);
  const others = getMerchantWords(b);
  const isLoose =
    hasProcessorCode(a) ||
    hasProcessorCode(b) ||
    words.length === 1 ||
    others.length === 1;
  return isLoose && words[0] !== undefined && words[0].length >= 4 && words[0] === others[0];
};

/** A purchase a receipt can go on: spending, never money in or a move between the person's own accounts. */
export const canTakeReceipt = (purchase: OpenPurchase) =>
  purchase.amountCents > 0 &&
  purchase.pairedWithId === null &&
  !isOwnMoveKind(purchase);

/** Purchases a receipt could belong to, best first: the same amount, near the receipt's day, the same store ahead of any other. A refund is never matched. */
export function findReceiptMatches(
  purchases: readonly OpenPurchase[],
  facts: ReceiptFacts,
  today: DateOnly,
): OpenPurchase[] {
  if (facts.totalCents === null || facts.totalCents <= 0) return [];
  const from =
    facts.day === null
      ? today - DAYS_BACK_UNDATED * DAY_MS
      : facts.day - DAYS_BEFORE * DAY_MS;
  const to = facts.day === null ? today : facts.day + DAYS_AFTER * DAY_MS;
  const anchor = facts.day ?? today;
  const storeOf = (purchase: OpenPurchase) =>
    isLikelySameStore(purchase.merchant, facts.merchant) ||
    isLikelySameStore(purchase.bankName ?? null, facts.merchant)
      ? 0
      : 1;
  return purchases
    .filter(
      (purchase) =>
        canTakeReceipt(purchase) &&
        purchase.amountCents === facts.totalCents &&
        purchase.date >= from &&
        purchase.date <= to,
    )
    .sort(
      (a, b) =>
        storeOf(a) - storeOf(b) ||
        Math.abs(a.date - anchor) - Math.abs(b.date - anchor),
    );
}

/** Whether the best match is the only one worth asking about: the same store, and no other purchase of the same store and amount. */
export const isClearMatch = (
  matches: readonly OpenPurchase[],
  facts: ReceiptFacts,
) =>
  matches.length > 0 &&
  (isLikelySameStore(matches[0].merchant, facts.merchant) ||
    isLikelySameStore(matches[0].bankName ?? null, facts.merchant)) &&
  matches.length === 1;
