// Generated from src/apps/runway/engine/autoPayWrite.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { formatDateOrdinalUTC } from '../../../vendor/formatUtils.js';
import type {
  AutoPaidMark,
  BillPaidSealed,
  Cents,
  ChangeSealed,
  ChargeMatchResult,
  DateOnly,
  DoneForYouSealed,
  Level,
  OpenPurchase,
  OpenVersion,
  WrittenPaidMark,
} from '../runwayTypes.js';

import { toPurchaseSubject, toSubject } from './doneText.js';
import type { BillPayment } from './demands.js';
import {
  AUTO_PAY_DAYS,
  AUTO_PAY_ENGINE_WORDS,
  DONE_FOR_YOU_ENGINE_WORDS,
  PAID_HISTORY_ENGINE_WORDS,
} from './engineConstants.js';
import { isTrackingLevel } from './level.js';
import { countMarks, getPaidMoveId, type PaidPayment } from './progress.js';
import { resolveVersion } from './resolve.js';

/** How many marks of one payment a mark's index is looked for among. */
export const MARK_INDEX_LIMIT = 12;

/** What a payment of `amountCents` would use from what the bill holds; the rest comes out of Free to Spend. */
export const getHeldFor = (payment: BillPayment, amountCents: Cents) =>
  amountCents === payment.totalCents
    ? payment.heldNowCents
    : Math.min(amountCents, payment.heldMostCents);

/** The card a bill is usually charged to on a due date: the version in force then. */
export function getBillCardId(
  versions: readonly OpenVersion[],
  billId: string,
  dueOn: number,
): string | null {
  const version = resolveVersion(
    versions.filter((entry) => entry.kind === 'bill'),
    billId,
    dueOn,
  );
  return version && version.kind === 'bill'
    ? (version.payload.paidByCardId ?? null)
    : null;
}

/** The card a bill payment marked now is charged to: only while tracking, since cards are part of it. */
export const getMarkCardId = (
  level: Level,
  versions: readonly OpenVersion[],
  billId: string,
  dueOn: number,
): string | null =>
  isTrackingLevel(level) ? getBillCardId(versions, billId, dueOn) : null;

/** A payment marked paid by hand, as it is written. */
export const toHandMark = (input: {
  level: Level;
  versions: readonly OpenVersion[];
  moves: Parameters<typeof countMarks>[0];
  billId: string;
  payment: BillPayment;
  amountCents: Cents;
  today: DateOnly;
}) => ({
  billId: input.billId,
  dueOn: input.payment.dueOn,
  amountCents: input.amountCents,
  fundedCents: getHeldFor(input.payment, input.amountCents),
  paidOn: input.today,
  cardId: getMarkCardId(
    input.level,
    input.versions,
    input.billId,
    input.payment.dueOn,
  ),
  marks: countMarks(input.moves, input.billId, input.payment.dueOn),
});

export const toWrittenMark = (
  billId: string,
  paid: PaidPayment,
): WrittenPaidMark => ({
  moveId: paid.moveId,
  billId,
  dueOn: paid.dueOn,
  amountCents: paid.amountCents,
  paidOn: paid.paidOn,
  fromFreeCents: paid.fromFreeCents,
  cardId: paid.cardId,
  auto: paid.auto ?? null,
});

/** Which mark of its payment a written mark is, by its id. */
export const getMarkIndex = (mark: WrittenPaidMark) => {
  const index = Array.from({ length: MARK_INDEX_LIMIT }, (_, at) => at).find(
    (at) => getPaidMoveId(mark.billId, mark.dueOn, at) === mark.moveId,
  );
  if (index === undefined)
    throw new Error(AUTO_PAY_ENGINE_WORDS.changedElsewhere);
  return index;
};

export const toPaidPayload = (mark: WrittenPaidMark): BillPaidSealed => ({
  amountCents: mark.amountCents,
  paidOn: mark.paidOn,
  fromFreeCents: mark.fromFreeCents,
  cardId: mark.cardId ?? null,
  auto: mark.auto ?? null,
});

/** The sealed payload of a new mark: what Free to Spend pays is what the bill has not set aside. */
export const toMarkPayload = (input: {
  amountCents: Cents;
  fundedCents: Cents;
  paidOn: DateOnly;
  cardId: string | null;
  auto: AutoPaidMark | null;
}): BillPaidSealed => ({
  amountCents: input.amountCents,
  paidOn: input.paidOn,
  fromFreeCents: Math.max(0, input.amountCents - input.fundedCents),
  cardId: input.cardId,
  auto: input.auto,
});

export const toReplacement = (
  old: WrittenPaidMark,
  amountCents: Cents,
  auto: BillPaidSealed['auto'],
): Omit<WrittenPaidMark, 'moveId'> => ({
  billId: old.billId,
  dueOn: old.dueOn,
  amountCents,
  paidOn: old.paidOn,
  fromFreeCents: Math.max(
    0,
    amountCents - (old.amountCents - old.fromFreeCents),
  ),
  cardId: old.cardId ?? null,
  auto,
});

/** The mark a matched charge writes for a payment nothing had marked. */
export const toMatchedMark = (
  purchase: Pick<OpenPurchase, 'id' | 'amountCents'>,
  billId: string,
  dueOn: DateOnly,
  fundedCents: Cents,
  cardId: string | null,
): Omit<WrittenPaidMark, 'moveId'> => ({
  billId,
  dueOn,
  ...toMarkPayload({
    amountCents: purchase.amountCents,
    fundedCents,
    paidOn: dueOn,
    cardId,
    auto: { isEstimate: false, purchaseId: purchase.id },
  }),
});

/** The mark matching a charge writes: a payment already marked keeps its mark's date, card and set-aside money. */
export const toMatchNext = (input: {
  purchase: Pick<OpenPurchase, 'id' | 'amountCents'>;
  billId: string;
  dueOn: DateOnly;
  replace: WrittenPaidMark | null;
  fundedCents: Cents;
  cardId: string | null;
}): Omit<WrittenPaidMark, 'moveId'> =>
  input.replace
    ? toReplacement(input.replace, input.purchase.amountCents, {
        isEstimate: false,
        purchaseId: input.purchase.id,
      })
    : toMatchedMark(
        input.purchase,
        input.billId,
        input.dueOn,
        input.fundedCents,
        input.cardId,
      );

/** Names a bill learns from a charge, newest first, kept to the most a bill remembers. */
export const mergeKeys = (added: readonly string[], kept: readonly string[]) =>
  [...new Set([...added, ...kept])].slice(0, AUTO_PAY_DAYS.maxLearnedNames);

/** What one payment marked paid or taken back writes to the change log; its `move` carries what the Undo needs. */
export function toPaymentChangeSealed(
  paid: WrittenPaidMark,
  billName: string,
  isUndo: boolean,
  summary: string,
): ChangeSealed {
  const due = formatDateOrdinalUTC(paid.dueOn);
  const undoText = PAID_HISTORY_ENGINE_WORDS.undoText(billName, due);
  return {
    summary: isUndo ? `${undoText}.` : summary,
    note: null,
    move: {
      moveId: paid.moveId,
      date: paid.dueOn,
      fromId: null,
      toId: null,
      cents: paid.amountCents,
      note: null,
      isOutside: false,
      route: null,
      undoText,
      isUndo,
      bill: {
        billId: paid.billId,
        name: billName,
        dueOn: paid.dueOn,
        paidOn: paid.paidOn,
        amountCents: paid.amountCents,
        fromFreeCents: paid.fromFreeCents,
        cardId: paid.cardId ?? null,
      },
    },
  };
}

/** The sentence of a mark the app wrote for a bill that pays itself. */
export const describeAutoMark = (
  billName: string,
  dueOn: DateOnly,
  amount: string,
) =>
  AUTO_PAY_ENGINE_WORDS.autoSummary(
    billName,
    formatDateOrdinalUTC(dueOn),
    amount,
  );

/** The sentence of a charge matched to a payment. */
export const describeChargeMatch = (
  billName: string,
  dueOn: DateOnly,
  amount: string,
  merchant: string | null,
) =>
  AUTO_PAY_ENGINE_WORDS.matchedSummary(
    billName,
    formatDateOrdinalUTC(dueOn),
    amount,
    merchant,
  );

/** The server's Done for you entry id of an automatic mark; a mark's move id is made once. */
export const getAutoMarkEntryId = (moveId: string) => `autoMark-${moveId}`;

/** The Done for you entry id of a payment marked from a bank's email. */
export const getNoticeEntryId = (moveId: string) => `emailPaid-${moveId}`;

/** The sentence of a payment marked from a bank's email. */
export const describeNoticeMark = (
  billName: string,
  dueOn: DateOnly,
  amount: string,
) =>
  AUTO_PAY_ENGINE_WORDS.emailSummary(
    billName,
    formatDateOrdinalUTC(dueOn),
    amount,
  );

/** What a payment marked from a bank's email records, with the Undo that marks it not paid. */
export const toNoticeSealed = (
  mark: { billId: string; billName: string; dueOn: DateOnly; eventId: string },
  emoji: string | null,
  senderLogo: string | null = null,
): DoneForYouSealed => ({
  title: DONE_FOR_YOU_ENGINE_WORDS.emailPaid(mark.billName),
  detail: null,
  why: DONE_FOR_YOU_ENGINE_WORDS.emailPaidWhy,
  undo: {
    kind: 'emailPaid',
    billId: mark.billId,
    dueOn: mark.dueOn,
    emailEventId: mark.eventId,
  },
  subject: toSubject({
    billId: mark.billId,
    toName: mark.billName,
    toEmoji: emoji,
    merchantLogo: senderLogo,
  }),
});

/** The Done for you entry id of a charge match: `purchase` is the charge as it was before the match. */
export const getChargeEntryId = (
  purchase: Pick<OpenPurchase, 'id' | 'updatedAt'>,
) => `charge-${purchase.id}-${purchase.updatedAt}`;

/** What an automatic mark records, with no Undo: a take-back is the bill's own. */
export const toAutoMarkSealed = (
  billId: string,
  billName: string,
  emoji: string | null,
): DoneForYouSealed => ({
  title: DONE_FOR_YOU_ENGINE_WORDS.autoMarked(billName),
  detail: null,
  why: AUTO_PAY_ENGINE_WORDS.formToggle,
  undo: null,
  subject: toSubject({ billId, toName: billName, toEmoji: emoji }),
});

/** What a charge matched to a bill records, with the Undo that puts it back. */
export const toChargeSealed = (
  result: ChargeMatchResult,
  emoji: string | null,
): DoneForYouSealed => ({
  title: AUTO_PAY_ENGINE_WORDS.matchedOne(result.billName),
  detail: DONE_FOR_YOU_ENGINE_WORDS.chargeMatched,
  why: null,
  undo: { kind: 'charge', result },
  subject: toPurchaseSubject(result.purchase, {
    billId: result.billId,
    toName: result.billName,
    toEmoji: emoji,
  }),
});
