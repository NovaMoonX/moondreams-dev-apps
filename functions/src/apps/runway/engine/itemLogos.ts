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

export interface ItemPurchaseBrands {
  /** From the newest charge matched to the item by its `billRef` or `costRef`. */
  byRef: ItemBrands;
  /** From the newest charge named like what a bill has learned; a guess, never kept. */
  byKey: ItemBrands;
}

/** The logo or website a bill or horizon cost's own charges carry: `byRef` from the newest charge matched to it (a bill's `billRef`, a cost's `costRef`), `byKey`, for a bill, from the newest one named like what it has learned. Envelopes and goals never have one. */
export function getPurchaseBrands(
  versions: readonly OpenVersion[],
  purchases: readonly OpenPurchase[],
  matchKeys: Readonly<Record<string, string[]>>,
): ItemPurchaseBrands {
  const branded = purchases.filter((purchase) =>
    hasBrand(toPurchaseBrand(purchase)),
  );
  const refs = branded.reduce((acc, purchase) => {
    const itemId = purchase.billRef?.billId ?? purchase.costRef?.itemId ?? null;
    return itemId === null ? acc : keepNewest(acc, itemId, purchase);
  }, new Map<string, OpenPurchase>());
  const keyed = branded.reduce(
    (acc, purchase) =>
      getMerchantKeys(purchase).reduce(
        (inner, key) => keepNewest(inner, key, purchase),
        acc,
      ),
    new Map<string, OpenPurchase>(),
  );
  const items = [...newestVersions(versions).values()].filter(
    (version) => version.kind === 'bill' || version.kind === 'horizon',
  );
  const toBrands = (
    found: ReadonlyArray<readonly [string, OpenPurchase | null]>,
  ) =>
    new Map(
      found.flatMap(([itemId, purchase]) =>
        purchase ? [[itemId, toPurchaseBrand(purchase)] as const] : [],
      ),
    );
  return {
    byRef: toBrands(items.map((v) => [v.itemId, refs.get(v.itemId) ?? null])),
    byKey: toBrands(
      items.map((version) => [
        version.itemId,
        version.kind === 'bill'
          ? (matchKeys[version.itemId] ?? []).reduce<OpenPurchase | null>(
              (best, key) => {
                const candidate = keyed.get(key);
                return candidate &&
                  (best === null || isNewer(candidate, best) > 0)
                  ? candidate
                  : best;
              },
              null,
            )
          : null,
      ]),
    ),
  };
}

export interface ItemLogoInput {
  versions: readonly OpenVersion[];
  /** What each bill kept from its matched charges. */
  matchBrands: Readonly<Record<string, MatchBrand>>;
  purchaseBrands: ItemPurchaseBrands;
  /** The bank logo of each card, by card id. */
  cardLogos: ReadonlyMap<string, string>;
  getDomainLogo: (domain: string) => string | null;
}

/** The logo each bill or horizon cost wears, by item id. A card's annual fee wears its bank's, then the newest matched charge's, the logo the bill kept and last a charge named like it; an item with an emoji of its own wears that instead, so it never appears here. */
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
        src(input.purchaseBrands.byRef.get(version.itemId)) ??
        src(input.matchBrands[version.itemId]) ??
        src(input.purchaseBrands.byKey.get(version.itemId));
      return logo === undefined || logo === null
        ? []
        : [[version.itemId, logo] as const];
    }),
  );
}

export interface BrandKeep {
  itemId: string;
  brand: MatchBrand;
}

/** The brand each bill should keep: its newest ref-matched charge's logo and website, the kept ones standing where that charge has none (a kept logo only while the charge names no other website than the kept one). A bill whose kept brand already is that, and a card's annual fee, are absent. */
export function findBrandKeeps(input: {
  versions: readonly OpenVersion[];
  purchases: readonly OpenPurchase[];
  matchKeys: Readonly<Record<string, string[]>>;
  matchBrands: Readonly<Record<string, MatchBrand>>;
}): BrandKeep[] {
  const { byRef } = getPurchaseBrands(
    input.versions,
    input.purchases,
    input.matchKeys,
  );
  return [...newestVersions(input.versions).values()].flatMap((version) => {
    const found = byRef.get(version.itemId);
    if (version.kind !== 'bill' || version.payload.cardFeeOf || !found) {
      return [];
    }
    const kept = input.matchBrands[version.itemId];
    const keptSite = kept?.domain ?? null;
    const isSameSite =
      found.domain === null || keptSite === null || found.domain === keptSite;
    const brand = {
      logo: found.logo ?? (isSameSite ? (kept?.logo ?? null) : null),
      domain: found.domain ?? kept?.domain ?? null,
    };
    return brand.logo === (kept?.logo ?? null) &&
      brand.domain === (kept?.domain ?? null)
      ? []
      : [{ itemId: version.itemId, brand }];
  });
}

/** Whether a live bill (not a card fee, not in `skip`) has no kept logo yet: what makes the server look past its recent window. */
export function hasBareBill(input: {
  versions: readonly OpenVersion[];
  matchBrands: Readonly<Record<string, MatchBrand>>;
  skip: ReadonlySet<string>;
}): boolean {
  return [...newestVersions(input.versions).values()].some(
    (version) =>
      version.kind === 'bill' &&
      !version.payload.cardFeeOf &&
      !input.skip.has(version.itemId) &&
      (input.matchBrands[version.itemId]?.logo ?? null) === null,
  );
}
