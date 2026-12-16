// Generated from src/apps/runway/engine/itemLogos.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { getMerchantKeys } from './autoPay.js';
import type { MatchBrand, OpenPurchase, OpenVersion } from '../runwayTypes.js';

type ItemBrands = ReadonlyMap<string, MatchBrand>;

const hasBrand = (brand: MatchBrand) =>
  brand.logo !== null || brand.domain !== null;

const toPurchaseBrand = (purchase: OpenPurchase): MatchBrand => ({
  logo: purchase.merchantLogo?.startsWith('https://')
    ? purchase.merchantLogo
    : null,
  domain: purchase.merchantDomain ?? null,
});

const isNewer = (a: OpenPurchase, b: OpenPurchase) =>
  a.date - b.date || a.createdAt - b.createdAt || (a.id < b.id ? 1 : -1);

const keepNewest = <K>(
  acc: Map<K, OpenPurchase>,
  key: K,
  purchase: OpenPurchase,
) => {
  const seen = acc.get(key);
  return seen && isNewer(seen, purchase) > 0 ? acc : acc.set(key, purchase);
};

const newestVersions = (versions: readonly OpenVersion[]) =>
  versions.reduce<Map<string, OpenVersion>>((acc, version) => {
    const seen = acc.get(version.itemId);
    return seen && seen.createdAt >= version.createdAt
      ? acc
      : acc.set(version.itemId, version);
  }, new Map());

/** The logo or website a bill or horizon cost's own charges carry: the newest charge matched to it (a bill's `billRef`, a cost's `costRef`), else, for a bill, the newest one named like what it has learned. Envelopes and goals never have one. */
export function getPurchaseBrands(
  versions: readonly OpenVersion[],
  purchases: readonly OpenPurchase[],
  matchKeys: Readonly<Record<string, string[]>>,
): Map<string, MatchBrand> {
  const branded = purchases.filter((purchase) =>
    hasBrand(toPurchaseBrand(purchase)),
  );
  const byRef = branded.reduce((acc, purchase) => {
    const itemId = purchase.billRef?.billId ?? purchase.costRef?.itemId ?? null;
    return itemId === null ? acc : keepNewest(acc, itemId, purchase);
  }, new Map<string, OpenPurchase>());
  const byKey = branded.reduce(
    (acc, purchase) =>
      getMerchantKeys(purchase).reduce(
        (inner, key) => keepNewest(inner, key, purchase),
        acc,
      ),
    new Map<string, OpenPurchase>(),
  );
  const found = [...newestVersions(versions).values()].flatMap((version) => {
    if (version.kind !== 'bill' && version.kind !== 'horizon') return [];
    const matched =
      byRef.get(version.itemId) ??
      (version.kind === 'bill'
        ? (matchKeys[version.itemId] ?? []).reduce<OpenPurchase | null>(
            (best, key) => {
              const candidate = byKey.get(key);
              return candidate &&
                (best === null || isNewer(candidate, best) > 0)
                ? candidate
                : best;
            },
            null,
          )
        : null);
    return matched === undefined || matched === null
      ? []
      : [[version.itemId, toPurchaseBrand(matched)] as const];
  });
  return new Map(found);
}

export interface ItemLogoInput {
  versions: readonly OpenVersion[];
  /** What each bill kept from its matched charges. */
  matchBrands: Readonly<Record<string, MatchBrand>>;
  purchaseBrands: ItemBrands;
  /** The bank logo of each card, by card id. */
  cardLogos: ReadonlyMap<string, string>;
  getDomainLogo: (domain: string) => string | null;
}

/** The logo each bill or horizon cost wears, by item id. A card's annual fee wears its bank's, then come the logo the bill kept from its matched charges and the newest charge's; an item with an emoji of its own wears that instead, so it never appears here. */
export function getItemLogos(input: ItemLogoInput): Map<string, string> {
  const src = (brand: MatchBrand | undefined) =>
    brand?.logo ??
    (brand?.domain ? input.getDomainLogo(brand.domain) : null) ??
    null;
  return new Map(
    [...newestVersions(input.versions).values()].flatMap((version) => {
      if (version.kind !== 'bill' && version.kind !== 'horizon') return [];
      if ((version.payload.emoji ?? '').trim() !== '') return [];
      const logo =
        (version.kind === 'bill' && version.payload.cardFeeOf
          ? input.cardLogos.get(version.payload.cardFeeOf)
          : undefined) ??
        src(input.matchBrands[version.itemId]) ??
        src(input.purchaseBrands.get(version.itemId));
      return logo === undefined || logo === null
        ? []
        : [[version.itemId, logo] as const];
    }),
  );
}
