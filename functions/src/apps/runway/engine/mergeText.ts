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
  MergedSplit,
  OpenPurchase,
} from '../runwayTypes.js';

type EnvelopeLooks = ReadonlyMap<
  string,
  { name: string; emoji: string | null }
>;

export const EMAIL_MATCH_WORDS = {
  joined: 'Joined two emails about one purchase',
  joinedWhy:
    'The store’s email named no card, and your bank’s email was the only one with the same amount from the same store.',
  one: 'Matched a purchase from your email with your bank',
  split: (count: number) =>
    `Matched an order from your email with its ${count} charges from your bank`,
  many: (count: number) =>
    `Matched ${count} purchases from your email with your bank`,
};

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

const getEnvelopeId = (purchase: Pick<OpenPurchase, 'lines'>) =>
  purchase.lines.find((line) => line.envelopeId !== null)?.envelopeId ?? null;

/** The Done for you entry id of two emails' join, from both as they were before it. */
export const getEmailJoinEntryId = (
  kept: Pick<OpenPurchase, 'id' | 'updatedAt'>,
  dropped: Pick<OpenPurchase, 'id' | 'updatedAt'>,
) => `join-${kept.id}-${kept.updatedAt}-${dropped.id}-${dropped.updatedAt}`;

/** The Done for you entry id of an order's merge with the charges it posted as, from each as it was before. */
export const getSplitEntryId = (
  banks: readonly Pick<OpenPurchase, 'id' | 'updatedAt'>[],
  email: Pick<OpenPurchase, 'id' | 'updatedAt'>,
) =>
  `split-${banks.map((bank) => `${bank.id}-${bank.updatedAt}`).join('-')}-${email.id}-${email.updatedAt}`;

/** The change-log sentence for two emails about one purchase joined, or for an Undo that keeps them apart. */
export function describeEmailJoin(
  kept: OpenPurchase,
  dropped: OpenPurchase,
  nameOf: (envelopeId: string) => string,
  isSplit: boolean,
): string {
  const keptPart = `${getPurchaseTitle(kept, nameOf)}, ${formatSentenceMoney(kept.amountCents)} on ${formatDateOrdinalUTC(kept.date)}`;
  const droppedName = getPurchaseTitle(dropped, nameOf);
  return isSplit
    ? `Emails kept apart: ${droppedName} is its own purchase again, apart from ${keptPart}.`
    : `Two emails about one purchase: ${droppedName} joined ${keptPart}.`;
}

/** The change-log sentence for an order from a store's email matched to the several charges it posted as, or for an Undo that splits them again. */
export function describeSplitMatch(
  merged: { banks: readonly OpenPurchase[]; typed: OpenPurchase },
  nameOf: (envelopeId: string) => string,
  isSplit: boolean,
): string {
  const typedPart = `${getPurchaseTitle(merged.typed, nameOf)}, ${formatSentenceMoney(merged.typed.amountCents)} on ${formatDateOrdinalUTC(merged.typed.date)}`;
  const charges = merged.banks
    .map((bank) => formatSentenceMoney(bank.amountCents))
    .join(', ');
  return isSplit
    ? `Match undone: ${typedPart} is its own purchase again, and its ${merged.banks.length} bank charges (${charges}) wait in Needs a home.`
    : `Matched to your bank: ${typedPart} is ${merged.banks.length} bank charges (${charges}).`;
}

/** What a charge's merge with the purchase read from its email records, in Done for you. */
export function toEmailTwinSealed(
  merged: MergedPurchase,
  names: EnvelopeLooks,
): DoneForYouSealed {
  const { bank, typed } = merged;
  const nameOf = (envelopeId: string) =>
    names.get(envelopeId)?.name ?? 'An envelope';
  const envelopeId = getEnvelopeId(typed);
  const look = envelopeId ? (names.get(envelopeId) ?? null) : null;
  return {
    title: EMAIL_MATCH_WORDS.one,
    detail: getPurchaseTitle(typed, nameOf),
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

/** What a join of a store's order email and the bank's alert email records, in Done for you; `merged.bank` is the one kept. */
export function toEmailJoinSealed(
  merged: MergedPurchase,
  names: EnvelopeLooks,
): DoneForYouSealed {
  const { bank, typed } = merged;
  const nameOf = (envelopeId: string) =>
    names.get(envelopeId)?.name ?? 'An envelope';
  const envelopeId = getEnvelopeId(bank);
  const look = envelopeId ? (names.get(envelopeId) ?? null) : null;
  return {
    title: EMAIL_MATCH_WORDS.joined,
    detail: getPurchaseTitle(bank, nameOf),
    why: EMAIL_MATCH_WORDS.joinedWhy,
    undo: { kind: 'merge', merged, isEmailJoin: true },
    subject: toPurchaseSubject(bank, {
      merchant: bank.merchant ?? typed.merchant ?? null,
      itemId: envelopeId,
      toName: look?.name ?? null,
      toEmoji: look?.emoji ?? null,
    }),
  };
}

/** What an order's merge with the several charges it posted as records, in Done for you. */
export function toEmailSplitSealed(
  merged: MergedSplit,
  names: EnvelopeLooks,
): DoneForYouSealed {
  const { banks, typed } = merged;
  const nameOf = (envelopeId: string) =>
    names.get(envelopeId)?.name ?? 'An envelope';
  const envelopeId = getEnvelopeId(typed);
  const look = envelopeId ? (names.get(envelopeId) ?? null) : null;
  return {
    title: EMAIL_MATCH_WORDS.split(banks.length),
    detail: getPurchaseTitle(typed, nameOf),
    why: null,
    undo: { kind: 'mergeSplit', merged },
    subject: toPurchaseSubject(banks[0], {
      merchant: banks[0].merchant ?? typed.label ?? null,
      itemId: envelopeId,
      toName: look?.name ?? null,
      toEmoji: look?.emoji ?? null,
    }),
  };
}
