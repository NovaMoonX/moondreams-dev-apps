import type { CsvCell } from '@/utils/csvUtils';
import { formatDayRuns } from '@/utils/dayRunUtils';
import type { Bundle, Item, ItemCondition, Sale } from '@apps/going-once/types';
import { getBundleParts, isSoloLocked } from '@apps/going-once/utils/bundles';
import {
  formatAskingPrice,
  formatShownOriginalPrice,
  getItemName,
  getListingDetailLines,
  isListable,
  sortItems,
} from '@apps/going-once/utils/listing';
import {
  CONDITION_LABELS,
  MAX_STORE_URL_LENGTH,
} from '@apps/going-once/constants';
import { formatHousehold } from '@apps/going-once/utils/household';
import { formatPaymentMethods } from '@apps/going-once/utils/paymentMethods';
import { getUpcomingDays } from '@apps/going-once/utils/pickupDays';

/** Facebook takes this many listings per bulk upload file. */
export const MARKETPLACE_ROWS_PER_FILE = 50;
const MAX_TITLE = 150;
const MAX_DESCRIPTION = 5000;

/** The conditions Facebook's bulk upload accepts; "Well used" has no closer match than Fair. */
const MARKETPLACE_CONDITIONS: Record<ItemCondition, string> = {
  NEW: 'New',
  LIKE_NEW: 'Used - Like New',
  GOOD: 'Used - Good',
  FAIR: 'Used - Fair',
  WELL_USED: 'Used - Fair',
};

/** The first four rows of Facebook's Marketplace Bulk Upload Template, word for word; listings start on row 5. */
const TEMPLATE_HEAD: CsvCell[][] = [
  ['Facebook Marketplace Bulk Upload Template'],
  [
    'You can create up to 50 listings at once. When you are finished, be sure to save or export this as an XLS/XLSX file.',
  ],
  [
    'REQUIRED | Plain text (up to 150 characters',
    'REQUIRED | A whole number in $',
    'REQUIRED | Supported values: "New"; "Used - Like New"; "Used - Good"; "Used - Fair"',
    'OPTIONAL | Plain text (up to 5000 characters)',
    'OPTIONAL | Type of listing',
  ],
  ['TITLE', 'PRICE', 'CONDITION', 'DESCRIPTION', 'CATEGORY'],
];

/** The things a Marketplace upload holds, by name so each file holds the same things on every save: Available, listable and sellable on their own (never one held for its bundle). */
export function getMarketplaceThings(items: Item[], bundles: Bundle[]): Item[] {
  const itemsById = Object.fromEntries(items.map((item) => [item.id, item]));
  const isBundleLocked = (item: Item) => {
    const bundle = bundles.find((found) => found.id === item.bundleId) ?? null;
    return (
      bundle !== null &&
      isSoloLocked(item, bundle, getBundleParts(bundle, itemsById).deal.length)
    );
  };
  return sortItems(
    items.filter(
      (item) =>
        item.status === 'AVAILABLE' &&
        isListable(item) &&
        !isBundleLocked(item),
    ),
    'name',
  );
}

/** What Facebook's columns can't hold as the thing has it, counted for the sheet: no condition, a Well used condition (listed as Fair) and a price with cents (rounded to the dollar). */
export function getMarketplaceCaveats(things: Item[]) {
  return {
    noCategory: things.filter((item) => item.category === null).length,
    noCondition: things.filter((item) => item.condition === null).length,
    wellUsed: things.filter((item) => item.condition === 'WELL_USED').length,
    withCents: things.filter(
      (item) =>
        item.askingPriceCents !== null && item.askingPriceCents % 100 !== 0,
    ).length,
  };
}

/** What the description says about the sale around the thing: only what the public page already shows. */
export interface MarketplaceSaleContext {
  sale: Pick<
    Sale,
    | 'name'
    | 'pickupArea'
    | 'buyerNote'
    | 'paymentMethods'
    | 'pickupDays'
    | 'household'
    | 'timeZone'
  >;
  /** The public page's address up to the thing's id ("https://…/going-once/s/abc"), or `null` while the page is off. */
  salePageUrl: string | null;
  now: number;
}

const NO_SALE: MarketplaceSaleContext = {
  sale: {
    name: '',
    pickupArea: null,
    buyerNote: null,
    paymentMethods: [],
    pickupDays: [],
    household: null,
    timeZone: null,
  },
  salePageUrl: null,
  now: 0,
};

type ListingItem = Pick<
  Item,
  | 'id'
  | 'title'
  | 'askingPriceCents'
  | 'condition'
  | 'description'
  | 'brandModel'
  | 'size'
  | 'originalPriceCents'
  | 'showOriginalPrice'
  | 'showBoughtUrl'
  | 'boughtUrl'
>;

/** The store's link as the public page shows it: http(s), within its length, no sign-in or fragment; else `null`. */
const toStoreUrl = (value: string | null) => {
  const trimmed = value?.trim() ?? '';
  if (trimmed === '' || trimmed.length > MAX_STORE_URL_LENGTH) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    url.username = '';
    url.password = '';
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
};

const joinBlocks = (blocks: string[]) =>
  blocks.filter((block) => block !== '').join('\n\n');

/** The sale's details buyers see on its page, one per line: where, when, how to pay and the home. */
function getSaleLines({ sale, now }: MarketplaceSaleContext): string[] {
  const days = getUpcomingDays(sale.pickupDays, now, sale.timeZone);
  return [
    sale.pickupArea === null ? '' : `Pickup in ${sale.pickupArea}`,
    days.length === 0 ? '' : `Pickups ${formatDayRuns(days)}`,
    sale.paymentMethods.length === 0
      ? ''
      : `Pay with ${formatPaymentMethods(sale.paymentMethods)}`,
    formatHousehold(sale.household) ?? '',
  ].filter((line) => line !== '');
}

/**
 * The listing's description: the sale's details, the thing's details and its own description, the store's link when
 * shown, the sale's note, and last the thing's public page. Only what buyers already see; the thing's own description
 * gives way when it runs past Facebook's limit, so the link at the end always fits.
 */
function toDescription(
  item: ListingItem,
  context: MarketplaceSaleContext,
): string {
  const details = [
    ...getListingDetailLines(item),
    formatShownOriginalPrice(item) ?? '',
  ].filter((line) => line !== '');
  const storeUrl = item.showBoughtUrl ? toStoreUrl(item.boughtUrl) : null;
  const { sale, salePageUrl } = context;
  const head = joinBlocks([
    getSaleLines(context).join('\n'),
    details.join('\n'),
  ]);
  const tail = joinBlocks([
    storeUrl === null ? '' : `From the store: ${storeUrl}`,
    sale.buyerNote?.trim() ?? '',
    salePageUrl === null
      ? ''
      : `Part of ${sale.name}. See this and more for sale: ${salePageUrl}/${item.id}`,
  ]);
  const own = item.description?.trim() ?? '';
  const room = MAX_DESCRIPTION - head.length - tail.length - 4;
  return joinBlocks([
    head,
    Array.from(own).slice(0, Math.max(0, room)).join(''),
    tail,
  ]).slice(0, MAX_DESCRIPTION);
}

const toRow =
  (context: MarketplaceSaleContext) =>
  (item: Item): CsvCell[] => [
    getItemName(item).slice(0, MAX_TITLE),
    Math.round((item.askingPriceCents ?? 0) / 100),
    item.condition === null ? null : MARKETPLACE_CONDITIONS[item.condition],
    toDescription(item, context),
    item.category,
  ];

/** The things in files of at most 50, each in Facebook's template layout. */
export function toMarketplaceSheets(
  things: Item[],
  context: MarketplaceSaleContext,
): CsvCell[][][] {
  const fileCount = Math.ceil(things.length / MARKETPLACE_ROWS_PER_FILE);
  return Array.from({ length: fileCount }, (_, index) => [
    ...TEMPLATE_HEAD,
    ...things
      .slice(
        index * MARKETPLACE_ROWS_PER_FILE,
        (index + 1) * MARKETPLACE_ROWS_PER_FILE,
      )
      .map(toRow(context)),
  ]);
}

/** "Garage sale - Marketplace.csv", or "… (2 of 3).csv" when split, with characters file systems refuse taken out. */
export function getMarketplaceFileName(
  saleName: string,
  index: number,
  count: number,
): string {
  const base = saleName.replace(/[\\/:*?"<>|]/g, '').trim() || 'Sale';
  const part = count > 1 ? ` (${index + 1} of ${count})` : '';
  return `${base} - Marketplace${part}.csv`;
}

/** The text a seller pastes into one listing by hand: the name, price and condition over the same description the CSV carries. */
export function listingCopyText(
  item: ListingItem,
  context: MarketplaceSaleContext | null,
): string {
  const header = [
    getItemName(item),
    formatAskingPrice(item.askingPriceCents) ?? '',
    item.condition === null
      ? ''
      : `Condition: ${CONDITION_LABELS[item.condition]}`,
  ].filter((line) => line !== '');
  return joinBlocks([
    header.join('\n'),
    toDescription(item, context ?? NO_SALE),
  ]);
}
