import { createHash } from 'node:crypto';

import type { Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';

import { toComparable } from '../../vendor/optionMatchUtils.js';
import type { NormalizedTransaction } from './link/provider.js';

/**
 * The one merchant list every Runway plan shares, readable only by Functions (no rule matches this path). A document
 * holds a shop's name, https logo, website host and Plaid category and when it was last seen, never a person, amount, date,
 * account or count of people. A second document per Plaid entity id (`entity:<id>`) names one company whatever it is
 * called, so its website is never unclear.
 */
export const MERCHANT_NAMES_PATH = 'apps/runway/merchantNames';

const REFRESH_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const KEEP_FOR_MS = 365 * 24 * 60 * 60 * 1000;
const PRUNE_LIMIT = 200;
const BATCH_LIMIT = 400;
const MIN_KEY_LENGTH = 3;

export interface MerchantNameDoc {
  name: string;
  logo: string | null;
  /** The shop's website host, learned only from the bank provider's answer; null when none was sent or the name is unclear. */
  domain: string | null;
  /** Two different websites were sent under this name (two companies sharing it): the domain stays null for good. Missing reads as false. */
  isDomainUnclear: boolean;
  category: string | null;
  seenAt: number;
}

const NOT_A_SHOP_CATEGORIES = new Set([
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'LOAN_PAYMENTS',
  'INCOME',
  'BANK_FEES',
]);

/** Only a charge Plaid itself recognised as a known business with a clean name teaches the list; never a transfer, loan or card payment, income or bank fee. */
export const isKnownBusiness = (raw: {
  merchantEntityId?: string | null;
  merchantName: string | null;
  categoryPrimary?: string | null;
}) =>
  Boolean(raw.merchantEntityId?.trim()) &&
  Boolean(raw.merchantName?.trim()) &&
  !NOT_A_SHOP_CATEGORIES.has(raw.categoryPrimary?.trim().toUpperCase() ?? '');

const PROCESSOR_PREFIX = /^\s*(?:sq|tst|sp|pp|paypal)\s*\*\s*/i;

/** The text a merchant is looked up by: a card processor's prefix ("SQ *") removed, everything after a later `*` or `#` and every digit dropped. Null when too little is left to mean one shop. */
export function toMerchantKey(text: string | null | undefined) {
  if (typeof text !== 'string') return null;
  const key = toComparable(
    text.replace(PROCESSOR_PREFIX, '').split(/[*#]/)[0].replace(/\d+/g, ' '),
  );
  return key.length >= MIN_KEY_LENGTH ? key : null;
}

/** A Firestore-safe id for a key. */
export const merchantDocId = (key: string) =>
  createHash('sha256').update(key).digest('hex').slice(0, 24);

/** The id of the document kept for a Plaid entity id. */
export const merchantEntityDocId = (entityId: string) =>
  merchantDocId(`entity:${entityId}`);

export interface MerchantEntry {
  id: string;
  name: string;
  logo: string | null;
  domain: string | null;
  category: string | null;
  /** The entry is keyed by an entity id, so its domain can never be unclear. */
  isEntity: boolean;
  /** Two charges of this name in one page brought different websites. */
  isConflict: boolean;
}

const GENERIC_WORDS = new Set([
  'pos',
  'debit',
  'credit',
  'card',
  'checkcard',
  'purchase',
  'payment',
  'ach',
  'online',
  'recurring',
  'visa',
  'mastercard',
  'transfer',
  'withdrawal',
]);

/** A bank descriptor teaches the list only when it names the shop: it holds the clean name (or the reverse), or it is two or more words with no generic banking word, so a bare "SQ *COFFEE" or "POS DEBIT" never renames another shop for everyone. */
const isNamedAlias = (aliasKey: string, nameKey: string | null) => {
  if (nameKey === null || aliasKey === nameKey) return false;
  if (aliasKey.includes(nameKey) || nameKey.includes(aliasKey)) return true;
  const words = aliasKey.split(' ').filter(Boolean);
  return words.length >= 2 && !words.some((word) => GENERIC_WORDS.has(word));
};

/** One entry per distinct key: the clean name and the bank's own descriptor as an alias, both carrying the same display fields. The first of a key keeps its place, but one with a logo wins. */
export function toMerchantEntries(
  transactions: readonly Pick<
    NormalizedTransaction,
    | 'merchant'
    | 'merchantLogo'
    | 'merchantDomain'
    | 'merchantEntityId'
    | 'bankName'
    | 'category'
    | 'isKnownBusiness'
  >[],
) {
  const entries = transactions
    .filter(({ isKnownBusiness: isKnown, merchant }) => isKnown && merchant)
    .flatMap(
      ({
        merchant,
        merchantLogo,
        merchantDomain,
        merchantEntityId,
        bankName,
        category,
      }) => {
        const name = (merchant as string).slice(0, 100);
        const shared = {
          name,
          logo: merchantLogo,
          domain: merchantDomain,
          category,
          isConflict: false,
        };
        return [
          ...(merchantEntityId
            ? [
                {
                  ...shared,
                  id: merchantEntityDocId(merchantEntityId),
                  isEntity: true,
                },
              ]
            : []),
          ...[merchant, bankName].flatMap((text, index): MerchantEntry[] => {
            const key = toMerchantKey(text);
            return key === null ||
              (index === 1 && !isNamedAlias(key, toMerchantKey(merchant)))
              ? []
              : [{ ...shared, id: merchantDocId(key), isEntity: false }];
          }),
        ];
      },
    );
  return [
    ...entries
      .reduce((byId, entry) => {
        const first = byId.get(entry.id);
        return first === undefined
          ? byId.set(entry.id, entry)
          : byId.set(entry.id, mergeEntries(first, entry));
      }, new Map<string, MerchantEntry>())
      .values(),
  ];
}

/** Two entries of one key: the first keeps its place unless it has no logo; different websites under a name make it unclear. */
const mergeEntries = (first: MerchantEntry, next: MerchantEntry) => {
  const winner = first.logo ? first : next;
  const isConflict =
    !first.isEntity &&
    (first.isConflict ||
      next.isConflict ||
      (first.domain !== null &&
        next.domain !== null &&
        first.domain !== next.domain));
  return {
    ...winner,
    domain: isConflict ? null : (first.domain ?? next.domain),
    isConflict,
  };
};

/** What to write for an entry, or null when the stored document already says it and was seen within the week. A field Plaid sends empty keeps the stored value, so a missing logo never erases one. */
export function toMerchantWrite(
  entry: MerchantEntry,
  stored: Partial<MerchantNameDoc> | undefined,
  now: number,
): MerchantNameDoc | null {
  const storedDomain =
    typeof stored?.domain === 'string' ? stored.domain : null;
  const isUnclear =
    !entry.isEntity &&
    (stored?.isDomainUnclear === true ||
      entry.isConflict ||
      (entry.domain !== null &&
        storedDomain !== null &&
        entry.domain !== storedDomain));
  const next = {
    name: entry.name,
    logo: entry.logo ?? stored?.logo ?? null,
    domain: isUnclear ? null : (entry.domain ?? storedDomain),
    isDomainUnclear: isUnclear,
    category: entry.category ?? stored?.category ?? null,
  };
  const isSame =
    stored !== undefined &&
    stored.name === next.name &&
    (stored.logo ?? null) === next.logo &&
    storedDomain === next.domain &&
    (stored.isDomainUnclear ?? false) === next.isDomainUnclear &&
    (stored.category ?? null) === next.category &&
    typeof stored.seenAt === 'number' &&
    now - stored.seenAt < REFRESH_AFTER_MS;
  return isSame ? null : { ...next, seenAt: now };
}

/** Keeps the list current from one page of bank charges, resolving with how many shops it wrote a logo for. Never throws: the sync must not wait on or fail for it. */
export async function learnMerchants(
  firestore: Firestore,
  transactions: readonly NormalizedTransaction[],
  now: number,
): Promise<number> {
  try {
    const entries = toMerchantEntries(transactions);
    if (entries.length === 0) return 0;
    const refs = entries.map(({ id }) =>
      firestore.doc(`${MERCHANT_NAMES_PATH}/${id}`),
    );
    const stored = await firestore.getAll(...refs);
    const writes = entries.flatMap((entry, index) => {
      const next = toMerchantWrite(
        entry,
        stored[index].data() as Partial<MerchantNameDoc> | undefined,
        now,
      );
      return next === null ? [] : [{ ref: refs[index], data: next }];
    });
    const batches = Array.from(
      { length: Math.ceil(writes.length / BATCH_LIMIT) },
      (_, at) => writes.slice(at * BATCH_LIMIT, (at + 1) * BATCH_LIMIT),
    );
    await batches.reduce(async (done, batch) => {
      await done;
      const write = firestore.batch();
      batch.forEach(({ ref, data }) => write.set(ref, data));
      await write.commit();
    }, Promise.resolve());
    return writes.filter(({ data }) => data.logo !== null).length;
  } catch {
    logger.warn('runway.merchantNames.learnFailed');
    return 0;
  }
}

export type Known = Pick<
  MerchantNameDoc,
  'name' | 'logo' | 'domain' | 'category'
> & {
  seenAt: number | null;
};

/** The domain is null whenever the name is unclear, so no reader can take a guess for a fact. */
const toKnown = (found: Partial<MerchantNameDoc>, name: string): Known => ({
  name,
  logo: typeof found.logo === 'string' ? found.logo : null,
  domain:
    typeof found.domain === 'string' && found.isDomainUnclear !== true
      ? found.domain
      : null,
  category: typeof found.category === 'string' ? found.category : null,
  seenAt: typeof found.seenAt === 'number' ? found.seenAt : null,
});

/** The list's entry for text read from an email, or null when there is none or the list can't be read. A caller that has Plaid's entity id gets the entity's entry first, since it names one company. */
export async function findMerchant(
  firestore: Firestore,
  text: string | null | undefined,
  entityId?: string | null,
): Promise<Known | null> {
  const key = toMerchantKey(text);
  if (key === null && !entityId) return null;
  try {
    const read = async (id: string) =>
      (await firestore.doc(`${MERCHANT_NAMES_PATH}/${id}`).get()).data() as
        Partial<MerchantNameDoc> | undefined;
    const isUsable = (found: Partial<MerchantNameDoc> | undefined) =>
      found !== undefined &&
      typeof found.name === 'string' &&
      found.name !== '';
    const byEntity = entityId
      ? await read(merchantEntityDocId(entityId))
      : undefined;
    const found = isUsable(byEntity)
      ? byEntity
      : key === null
        ? undefined
        : await read(merchantDocId(key));
    return found && isUsable(found) && typeof found.name === 'string'
      ? toKnown(found, found.name)
      : null;
  } catch {
    logger.warn('runway.merchantNames.lookupFailed');
    return null;
  }
}

/** The list's entries for several texts at once (one read), keyed by the text given; a text with no entry is left out. Null when the list can't be read, so a caller never takes an outage for a miss. */
export async function findMerchants(
  firestore: Firestore,
  texts: readonly (string | null)[],
) {
  const wanted = [...new Set(texts)].flatMap((text) => {
    const key = toMerchantKey(text);
    return text === null || key === null
      ? []
      : [
          {
            text,
            ref: firestore.doc(`${MERCHANT_NAMES_PATH}/${merchantDocId(key)}`),
          },
        ];
  });
  if (wanted.length === 0) return new Map<string, Known>();
  try {
    const snapshots = await firestore.getAll(...wanted.map(({ ref }) => ref));
    return new Map(
      snapshots.flatMap((snapshot, index): [string, Known][] => {
        const found = snapshot.data() as Partial<MerchantNameDoc> | undefined;
        return found && typeof found.name === 'string' && found.name !== ''
          ? [[wanted[index].text, toKnown(found, found.name)]]
          : [];
      }),
    );
  } catch {
    logger.warn('runway.merchantNames.lookupFailed');
    return null;
  }
}

/** Deletes shops not seen for a year, a small capped batch per call. Never throws. */
export async function pruneMerchants(firestore: Firestore, now: number) {
  try {
    const old = await firestore
      .collection(MERCHANT_NAMES_PATH)
      .where('seenAt', '<', now - KEEP_FOR_MS)
      .limit(PRUNE_LIMIT)
      .get();
    if (old.empty) return;
    const batch = firestore.batch();
    old.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    logger.info('runway.merchantNames.pruned', { count: old.size });
  } catch {
    logger.warn('runway.merchantNames.pruneFailed');
  }
}
