// Generated from src/apps/runway/engine/pairing.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { formatDateOrdinalUTC } from '../../../vendor/formatUtils.js';
import { getCardName } from './cardNames.js';
import { toDayStamp } from './dates.js';
import { formatSentenceMoney, toPurchaseSubject } from './doneText.js';
import {
  CASH_OR_DEBIT_NAME,
  DEPOSIT_ENGINE_WORDS,
  PAIR_ENGINE_WORDS,
} from './engineConstants.js';
import type {
  CardPaymentCovers,
  Cents,
  DateOnly,
  DoneForYouSealed,
  OpenAccount,
  OpenCard,
  OpenPurchase,
  PurchasePairKind,
} from '../runwayTypes.js';

/** Payments to one card on one day, the nth being `_<n>`; several in a day are real (a part payment, then the rest). */
export const getCardPaymentMoveId = (
  cardId: string,
  date: DateOnly,
  count: number,
) => `cardpay_${cardId}_${toDayStamp(date)}_${count}`;

/** Takes back one card payment by naming it, so a second undo of it is the same id. */
export const getUndoCardPaymentMoveId = (moveId: string) =>
  `uncardpay_${moveId}`;

/** Names a card by id for a sentence: the card's name, or "Cash or debit" for none. */
export const getCardNamer =
  (cards: readonly OpenCard[]) => (cardId: string | null) => {
    const found = cards.find((card) => card.id === cardId);
    return found ? getCardName(found, cards) : CASH_OR_DEBIT_NAME;
  };

/** A payment covers the card in full when it is at least what the card owes now. */
export const getCardPaymentCovers = (
  paymentCents: Cents,
  cardId: string | null,
  reserveByCard: Readonly<Record<string, Cents>>,
): CardPaymentCovers =>
  paymentCents >= Math.max(0, reserveByCard[cardId ?? ''] ?? 0)
    ? 'full'
    : 'part';

/** What a deposit linked to an income day is called in a sentence: the day's pay, by its date. */
export const describePayDay = (on: number) =>
  `${formatDateOrdinalUTC(on)}’s pay`;

/** The change-log sentence for a deposit linked to an income day, or sent back to Needs a home. */
export function describeDepositLinked(
  deposit: OpenPurchase,
  dayOn: number,
  isUnlinked: boolean,
): string {
  const deposited = `deposit of ${formatSentenceMoney(deposit.amountCents)} on ${formatDateOrdinalUTC(deposit.date)}`;
  return isUnlinked
    ? `Money in put back in Needs a home: ${deposited}, no longer linked to ${describePayDay(dayOn)}.`
    : `Money in linked to pay: ${deposited} is ${describePayDay(dayOn)}.`;
}

/** The account or card one side of a pair sits on, in the person's words. */
export const getPairSideName = (
  purchase: OpenPurchase,
  accounts: readonly OpenAccount[],
  cardNameOf: (cardId: string | null) => string,
) =>
  purchase.paidByCardId
    ? cardNameOf(purchase.paidByCardId)
    : (accounts.find((account) => account.id === purchase.accountId)?.name ??
      'An account');

/** The change-log sentence for money out and money in paired as a move between the person's own accounts, or sent back to Needs a home. */
export function describeAccountPair(
  out: OpenPurchase,
  into: OpenPurchase,
  kind: PurchasePairKind,
  names: { from: string; to: string },
  isUnpaired: boolean,
): string {
  const what =
    kind === 'cardPayment'
      ? `card payment of ${formatSentenceMoney(out.amountCents)} from ${names.from} to ${names.to} on ${formatDateOrdinalUTC(into.date)}`
      : `move of ${formatSentenceMoney(out.amountCents)} from ${names.from} to ${names.to} on ${formatDateOrdinalUTC(out.date)}`;
  return isUnpaired
    ? `Money out and in put back in Needs a home: the ${what}, no longer paired.`
    : `Money out and in paired: the ${what}.`;
}

/** The Done for you entry id of a deposit's link: the device and the server both can write it, so one link is one entry whichever got there first. The deposit is as it was before the link. */
export const getDepositEntryId = (
  deposit: Pick<OpenPurchase, 'id' | 'updatedAt'>,
  dayKey: string,
) => `deposit-${deposit.id}-${deposit.updatedAt}-${dayKey}`;

/** What a deposit's link to an income day records, in Done for you. */
export const toDepositSealed = (
  deposit: OpenPurchase,
  linked: OpenPurchase,
  dayOn: DateOnly,
): DoneForYouSealed => ({
  title: DEPOSIT_ENGINE_WORDS.linkedOne(
    formatSentenceMoney(-deposit.amountCents),
    describePayDay(dayOn),
  ),
  detail: DEPOSIT_ENGINE_WORDS.depositLinked,
  why: null,
  undo: { kind: 'deposit', deposit, linked, dayOn },
  subject: toPurchaseSubject(deposit, { toName: describePayDay(dayOn) }),
});

/** The Done for you entry id of an account pair: both purchases as they were before the pairing. */
export const getPairEntryId = (
  out: Pick<OpenPurchase, 'id' | 'updatedAt'>,
  into: Pick<OpenPurchase, 'id' | 'updatedAt'>,
) => `pair-${out.id}-${out.updatedAt}-${into.id}-${into.updatedAt}`;

/** What an account pair records, in Done for you; `paired` is both sides as written, the tick included. */
export function toPairSealed(
  out: OpenPurchase,
  into: OpenPurchase,
  kind: PurchasePairKind,
  names: { from: string; to: string },
  paired: { out: OpenPurchase; into: OpenPurchase },
): DoneForYouSealed {
  const amount = formatSentenceMoney(out.amountCents);
  return {
    title:
      kind === 'cardPayment'
        ? PAIR_ENGINE_WORDS.paidCard(amount, names.to, names.from)
        : PAIR_ENGINE_WORDS.transferred(amount, names.from, names.to),
    detail:
      kind === 'cardPayment'
        ? PAIR_ENGINE_WORDS.cardPaid
        : PAIR_ENGINE_WORDS.moved,
    why: null,
    undo: { kind: 'pair', out, into, pairKind: kind, names, paired },
    subject: toPurchaseSubject(out, {
      fromName: names.from,
      toName: names.to,
    }),
  };
}
