import { addUtcDays, DAY_MS } from '../../engine/dates.js';
import { findBrandKeeps, hasBareBill } from '../../engine/itemLogos.js';
import type { MatchSealed, OpenPurchase } from '../../runwayTypes.js';
import { reworkPath, type ReworkState } from '../reworkState.js';
import { readMemory } from './autoPay.js';
import {
  isPastDeadline,
  logPassFailure,
  planDoc,
  sealFor,
  type PassContext,
} from './passKit.js';

/** Re-reads the bill's kept brand and writes the new one only when it still differs; keys and sources stay as they are. */
async function keepOne(
  ctx: PassContext,
  itemId: string,
  brand: { logo: string | null; domain: string | null },
): Promise<boolean> {
  const ref = planDoc(ctx, `items/${itemId}`);
  return ctx.firestore.runTransaction(async (transaction) => {
    const header = await transaction.get(ref);
    if (!header.exists || (header.get('archivedAt') ?? null) !== null) {
      return false;
    }
    const kept = readMemory(ctx, header.get('matchSealed'));
    const next = {
      logo: brand.logo ?? kept.logo,
      domain: brand.domain ?? kept.domain,
    };
    if (next.logo === kept.logo && next.domain === kept.domain) return false;
    transaction.update(ref, {
      matchSealed: sealFor(ctx, {
        merchantKeys: [...kept.keys],
        sourceKeys: [...kept.sources],
        ...next,
      } satisfies MatchSealed),
    });
    return true;
  });
}

/** How far back a bill with no logo looks for the charge that paid it, past the recent window: a quarterly bill's last charge included. */
const LOOKBACK_DAYS = 100;
const LOOKBACK_EVERY_MS = 7 * DAY_MS;

/** The older charges, read at most once a week and only while a live bill has no logo; the stamp sits on the plan's server-only rework state. */
async function readLookback(
  ctx: PassContext,
  isBare: boolean,
): Promise<readonly OpenPurchase[]> {
  if (!isBare) return [];
  const ref = ctx.firestore.doc(reworkPath(ctx.uid));
  const lastAt =
    ((await ref.get()).data() as ReworkState | undefined)?.brandLookbackAt ?? 0;
  if (ctx.now - lastAt < LOOKBACK_EVERY_MS) return [];
  const older = await ctx.lists.purchasesBetween(
    addUtcDays(ctx.from, -LOOKBACK_DAYS),
    ctx.from,
  );
  // update, never set: a plan deleted mid-run must not get its rework state back.
  await ref.update({ brandLookbackAt: ctx.now });
  return older;
}

/** Every level: a bill wears the logo and website of its newest matched charge for good, so it still does once the charge leaves the window; a bill still bare looks back past the window once a week. A quiet write: no change entry, no Done for you entry. */
export async function runBrandKeeps(
  ctx: PassContext,
  limit: number,
): Promise<number> {
  const { versions, purchases, items } = ctx.input;
  const [{ matchKeys }, matchBrands] = await Promise.all([
    ctx.lists.sort(),
    ctx.lists.matchBrands(),
  ]);
  const archived = new Set(
    items.filter((item) => item.archivedAt !== null).map((item) => item.id),
  );
  const find = (read: readonly OpenPurchase[]) =>
    findBrandKeeps({
      versions,
      purchases: read,
      matchKeys,
      matchBrands,
    }).filter(({ itemId }) => !archived.has(itemId));
  const recent = find(purchases);
  const isBare = hasBareBill({
    versions,
    matchBrands,
    skip: new Set([...archived, ...recent.map(({ itemId }) => itemId)]),
  });
  const older = await readLookback(ctx, isBare).catch((error: unknown) => {
    logPassFailure('brandKeep', ctx, error);
    return [];
  });
  const keeps = older.length === 0 ? recent : find([...older, ...purchases]);
  return keeps.reduce<Promise<number>>(async (previous, keep) => {
    const count = await previous;
    if (count >= limit || isPastDeadline(ctx)) return count;
    const isWritten = await keepOne(ctx, keep.itemId, keep.brand).catch(
      (error: unknown) => {
        logPassFailure('brandKeep', ctx, error);
        return false;
      },
    );
    return isWritten ? count + 1 : count;
  }, Promise.resolve(0));
}
