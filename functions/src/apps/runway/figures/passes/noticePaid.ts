import { getUndoneDueDays } from '../../engine/autoPay.js';
import {
  describeNoticeMark,
  getHeldFor,
  getMarkCardId,
  getNoticeEntryId,
  toMarkPayload,
  toNoticeSealed,
  toPaymentChangeSealed,
} from '../../engine/autoPayWrite.js';
import {
  findNoticeMarks,
  toNoticeBills,
  type NoticeEvent,
  type NoticeMark,
} from '../../engine/bankNotices.js';
import { formatSentenceMoney } from '../../engine/doneText.js';
import { countMarks, getPaidMoveId } from '../../engine/progress.js';
import type { WrittenPaidMark } from '../../runwayTypes.js';
import { findPayment, moveDoc, moveRef } from './autoPay.js';
import {
  createDone,
  isPastDeadline,
  logPassFailure,
  markLedgerWrite,
  planDoc,
  writePaymentChange,
  type PassContext,
} from './passKit.js';

/** The payments a "payment sent" email settles, as the phone's selector found them. */
async function readNoticeMarks(ctx: PassContext): Promise<NoticeMark[]> {
  const { input, figures } = ctx;
  const events = (await ctx.lists.emailEvents()).flatMap(
    (event): NoticeEvent[] =>
      event.outcome === 'notice' && event.bankNotice
        ? [
            {
              id: event.id,
              receivedAt: event.receivedAt,
              expiresAt: event.expiresAt,
              answer: event.noticeAnswer,
              notice: event.bankNotice,
            },
          ]
        : [],
  );
  const isWorthReading = events.some(
    (event) =>
      event.notice.kind === 'paymentSent' &&
      event.answer === null &&
      event.expiresAt > ctx.now,
  );
  if (!isWorthReading) return [];
  const { matchKeys } = await ctx.lists.sort();
  return findNoticeMarks({
    events,
    bills: toNoticeBills({
      bills: figures.detail.bills,
      payments: figures.detail.payments,
      moves: input.moves,
      matchKeys,
      undone: getUndoneDueDays(input.moves),
      startDate: input.plan.startDate ?? null,
      recentFrom: ctx.from,
    }),
    today: ctx.today,
    now: ctx.now,
  });
}

/** Marks one payment paid; false, writing nothing, when any mark was made for it since the moves were read. */
async function markOne(ctx: PassContext, mark: NoticeMark): Promise<boolean> {
  const payment = findPayment(ctx, mark.billId, mark.dueOn);
  const payload = toMarkPayload({
    amountCents: mark.amountCents,
    fundedCents: payment ? getHeldFor(payment, mark.amountCents) : 0,
    paidOn: mark.paidOn,
    cardId: getMarkCardId(
      ctx.figures.level,
      ctx.input.versions,
      mark.billId,
      mark.dueOn,
    ),
    auto: { isEstimate: false, purchaseId: null },
  });
  const id = getPaidMoveId(
    mark.billId,
    mark.dueOn,
    countMarks(ctx.input.moves, mark.billId, mark.dueOn),
  );
  const senderLogo =
    (await ctx.lists.emailEvents()).find((event) => event.id === mark.eventId)
      ?.senderLogo ?? null;
  return ctx.firestore.runTransaction(async (transaction) => {
    const [planSnap, slot] = await Promise.all([
      transaction.get(planDoc(ctx, '')),
      transaction.get(moveRef(ctx, id)),
    ]);
    // A mark made since the read, even one taken back, is the person's: never step past it.
    if (!planSnap.exists || slot.exists) return false;
    const written: WrittenPaidMark = {
      moveId: id,
      billId: mark.billId,
      dueOn: mark.dueOn,
      ...payload,
    };
    markLedgerWrite(transaction, ctx, planSnap, [mark.dueOn]);
    transaction.set(moveRef(ctx, id), moveDoc(ctx, written, null, id));
    writePaymentChange(
      transaction,
      ctx,
      toPaymentChangeSealed(
        written,
        mark.billName,
        false,
        describeNoticeMark(
          mark.billName,
          mark.dueOn,
          formatSentenceMoney(mark.amountCents),
        ),
      ),
      mark.billId,
    );
    createDone(
      transaction,
      ctx,
      getNoticeEntryId(id),
      'emailPaid',
      toNoticeSealed(
        mark,
        ctx.looks.get(mark.billId)?.emoji ?? null,
        senderLogo,
      ),
    );
    return true;
  });
}

/** Pass 8, after the autopay marks (Track only): each payment a live "payment sent" bank email settles marked paid, in due order, with an entry in Done for you and the Undo the phone wrote. Link and Plan never run it. */
export async function runNoticePaid(
  ctx: PassContext,
  limit: number,
): Promise<number> {
  if (ctx.figures.level !== 'track') return 0;
  const marks = await readNoticeMarks(ctx);
  return marks.reduce<Promise<number>>(async (previous, mark) => {
    const count = await previous;
    if (count >= limit || isPastDeadline(ctx)) return count;
    const isWritten = await markOne(ctx, mark).catch((error: unknown) => {
      logPassFailure('noticePaid', ctx, error);
      return false;
    });
    return isWritten ? count + 1 : count;
  }, Promise.resolve(0));
}
