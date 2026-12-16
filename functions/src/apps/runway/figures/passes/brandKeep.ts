import { findBrandKeeps } from '../../engine/itemLogos.js';
import type { MatchSealed } from '../../runwayTypes.js';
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

/** Every level: a bill wears the logo and website of its newest matched charge for good, so it still does once the charge leaves the window. A quiet write: no change entry, no Done for you entry. */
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
  const keeps = findBrandKeeps({
    versions,
    purchases,
    matchKeys,
    matchBrands,
  }).filter(({ itemId }) => !archived.has(itemId));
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
