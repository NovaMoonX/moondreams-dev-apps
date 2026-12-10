import { describeReachedEnding, toSubject } from '../../engine/doneText.js';
import { DONE_FOR_YOU_ENGINE_WORDS } from '../../engine/engineConstants.js';
import {
  listReachedEndings,
  type ReachedEnding,
} from '../../engine/endings.js';
import { getEndChangeId } from '../../engine/horizonLinks.js';
import type {
  ChangeDoc,
  ChangeSealed,
  PlanItemDoc,
} from '../../runwayTypes.js';
import {
  createDone,
  isPastDeadline,
  logPassFailure,
  planDoc,
  sealFor,
  type PassContext,
} from './passKit.js';

async function endOne(
  ctx: PassContext,
  { itemId, endedOn, name }: ReachedEnding,
): Promise<boolean> {
  const headerRef = planDoc(ctx, `items/${itemId}`);
  const baseId = getEndChangeId(itemId);
  const baseRef = planDoc(ctx, `changes/${baseId}`);
  const retakenId = `${baseId}_${endedOn}`;
  const retakenRef = planDoc(ctx, `changes/${retakenId}`);
  return ctx.firestore.runTransaction(async (transaction) => {
    const [header, baseTaken, retakenTaken] = await Promise.all([
      transaction.get(headerRef),
      transaction.get(baseRef),
      transaction.get(retakenRef),
    ]);
    if (!header.exists) return false;
    if (((header.data() as Partial<PlanItemDoc>).endedAt ?? null) !== null) {
      return false;
    }
    if (baseTaken.exists && retakenTaken.exists) return false;
    const entryId = baseTaken.exists ? retakenId : baseId;
    const entry: ChangeDoc = {
      id: entryId,
      kind: 'ended',
      createdAt: Date.now(),
      effectiveFrom: endedOn,
      itemIds: [itemId],
      sealed: sealFor(ctx, {
        summary: describeReachedEnding(name, endedOn),
        note: null,
      } satisfies ChangeSealed),
    };
    transaction.update(headerRef, { endedAt: endedOn, heldReleasedOn: null });
    transaction.create(planDoc(ctx, `changes/${entryId}`), entry);
    createDone(transaction, ctx, `ended-${itemId}-${endedOn}`, 'ended', {
      title: DONE_FOR_YOU_ENGINE_WORDS.ended(name),
      detail: null,
      why: DONE_FOR_YOU_ENGINE_WORDS.endedWhy,
      undo: null,
      subject: toSubject({
        itemId,
        toName: name,
        toEmoji: ctx.looks.get(itemId)?.emoji ?? null,
      }),
    });
    return true;
  });
}

/** At every level: each pay line whose own ending has been reached is marked ended, once, with its History line and Done for you entry. */
export async function runEndedItems(
  ctx: PassContext,
  limit: number,
): Promise<number> {
  const { items, versions, days } = ctx.input;
  const reached = listReachedEndings(items, versions, days, ctx.today);
  return reached.reduce<Promise<number>>(async (previous, ending) => {
    const count = await previous;
    if (count >= limit || isPastDeadline(ctx)) return count;
    const isEnded = await endOne(ctx, ending).catch((error: unknown) => {
      logPassFailure('endedItem', ctx, error);
      return false;
    });
    return isEnded ? count + 1 : count;
  }, Promise.resolve(0));
}
