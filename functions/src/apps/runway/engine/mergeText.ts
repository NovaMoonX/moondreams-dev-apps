// Generated from src/apps/runway/engine/mergeText.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { formatDateOrdinalUTC } from '../../../vendor/formatUtils.js';
import { DONE_FOR_YOU_ENGINE_WORDS } from './engineConstants.js';
import {
  formatSentenceMoney,
  getPurchaseTitle,
  toPurchaseSubject,
} from './doneText.js';
import type {
  DoneForYouSealed,
  MergedPurchase,
  OpenPurchase,
} from '../runwayTypes.js';

/** The change-log sentence for a bank purchase matched to the one typed by hand, or for an Undo that splits them again. */
export function describePurchaseMatch(
  bank: OpenPurchase,
  typed: OpenPurchase,
  nameOf: (envelopeId: string) => string,
  isSplit: boolean,
): string {
  const typedPart = `${getPurchaseTitle(typed, nameOf)}, ${formatSentenceMoney(typed.amountCents)} on ${formatDateOrdinalUTC(typed.date)}`;
  const bankPart = `${getPurchaseTitle(bank, nameOf)}, ${formatSentenceMoney(bank.amountCents)} on ${formatDateOrdinalUTC(bank.date)}`;
  return isSplit
    ? `Match undone: ${typedPart} is its own purchase again, and ${bankPart} waits in Needs a home.`
    : `Matched to your bank: ${typedPart} is ${bankPart}.`;
}

/** The Done for you entry id of a bank charge's merge with a typed purchase: the device and the server both can write it, so one merge is one entry whichever got there first. Both are as they were before the merge. */
export const getMergeEntryId = (
  bank: Pick<OpenPurchase, 'id' | 'updatedAt'>,
  typed: Pick<OpenPurchase, 'id' | 'updatedAt'>,
) => `merge-${bank.id}-${bank.updatedAt}-${typed.id}-${typed.updatedAt}`;

/** What a bank charge's merge with a purchase typed by hand records, in Done for you. */
export function toBankMergeSealed(
  merged: MergedPurchase,
  names: ReadonlyMap<string, { name: string; emoji: string | null }>,
): DoneForYouSealed {
  const { bank, typed } = merged;
  const nameOf = (envelopeId: string) =>
    names.get(envelopeId)?.name ?? 'An envelope';
  const envelopeId =
    typed.lines.find((line) => line.envelopeId !== null)?.envelopeId ?? null;
  const look = envelopeId ? (names.get(envelopeId) ?? null) : null;
  return {
    title: DONE_FOR_YOU_ENGINE_WORDS.matchedOne(
      getPurchaseTitle(typed, nameOf),
    ),
    detail: DONE_FOR_YOU_ENGINE_WORDS.matchedOneSub,
    why: null,
    undo: { kind: 'merge', merged, isEmailJoin: false },
    subject: toPurchaseSubject(bank, {
      merchant: bank.merchant ?? typed.label ?? null,
      itemId: envelopeId,
      toName: look?.name ?? null,
      toEmoji: look?.emoji ?? null,
    }),
  };
}
