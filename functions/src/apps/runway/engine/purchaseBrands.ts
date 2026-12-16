// Generated from src/apps/runway/engine/purchaseBrands.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { getMerchantKeys } from './autoPay.js';
import type { MatchBrand, OpenPurchase } from '../runwayTypes.js';

const toBrand = (purchase: OpenPurchase): MatchBrand => ({
  logo: purchase.merchantLogo?.startsWith('https://')
    ? purchase.merchantLogo
    : null,
  domain: purchase.merchantDomain ?? null,
});

const isBranded = (brand: MatchBrand) =>
  brand.logo !== null || brand.domain !== null;

const isNewer = (a: OpenPurchase, b: OpenPurchase) =>
  a.date - b.date || a.createdAt - b.createdAt || (a.id < b.id ? 1 : -1);

/** The newest synced bank charge that carries a logo or website, by each comparable name it goes by. */
export const getSyncedBrandsByKey = (
  purchases: readonly OpenPurchase[],
): Map<string, OpenPurchase> =>
  purchases
    .filter((purchase) => purchase.source === 'link')
    .filter((purchase) => isBranded(toBrand(purchase)))
    .reduce((acc, purchase) => {
      getMerchantKeys(purchase).forEach((key) => {
        const seen = acc.get(key);
        if (!seen || isNewer(purchase, seen) > 0) acc.set(key, purchase);
      });
      return acc;
    }, new Map<string, OpenPurchase>());

/** The logo and website a purchase wears: its own, else those of the newest synced charge with the same merchant key; null when neither knows one. */
export const borrowPurchaseBrand = (
  purchase: OpenPurchase,
  byKey: ReadonlyMap<string, OpenPurchase>,
): MatchBrand | null => {
  const own = toBrand(purchase);
  if (isBranded(own)) return own;
  const donor = getMerchantKeys(purchase)
    .flatMap((key) => byKey.get(key) ?? [])
    .reduce<OpenPurchase | null>(
      (best, candidate) =>
        best === null || isNewer(candidate, best) > 0 ? candidate : best,
      null,
    );
  return donor === null ? null : toBrand(donor);
};
