import assert from 'node:assert/strict';

import type { Firestore } from 'firebase-admin/firestore';

import {
  findInstitutionLogo,
  INSTITUTION_LOGOS_PATH,
  learnInstitutionLogo,
  toInstitutionKey,
  toSafeLogo,
} from '../../functions/src/apps/runway/institutionLogos.ts';
import { planEmailPurchaseFill } from '../../functions/src/apps/runway/email/fillEmailPurchasesPlan.ts';
import { toShopName } from '../../functions/src/apps/runway/email/parseAlert.ts';
import {
  normalizeTransaction,
  toDomain,
  toRegistrableDomain,
} from '../../functions/src/apps/runway/link/normalize.ts';
import {
  fillFromMerchantList,
  findMerchant,
  isKnownBusiness,
  merchantDocId,
  merchantEntityDocId,
  MERCHANT_NAMES_PATH,
  toMerchantEntries,
  toMerchantKey,
  toMerchantWrite,
} from '../../functions/src/apps/runway/merchantNames.ts';

// A name read from an email by a model ("Amazon.com") reaches the same entry the bank's name does.
['Amazon.com', 'amazon.com', 'www.amazon.com'].forEach((read) =>
  assert.equal(toMerchantKey(toShopName(read)), toMerchantKey('Amazon'), read),
);
assert.equal(toMerchantKey(toShopName('Target.com')), toMerchantKey('Target'));

// Eligibility: only a business Plaid recognised, never a transfer, loan or card payment, income or bank fee.
const raw = {
  merchantEntityId: 'eyg8o8',
  merchantName: 'Blue Bottle Coffee',
  categoryPrimary: 'FOOD_AND_DRINK',
};
assert.equal(isKnownBusiness(raw), true);
assert.equal(isKnownBusiness({ ...raw, merchantEntityId: null }), false);
assert.equal(isKnownBusiness({ ...raw, merchantEntityId: undefined }), false);
assert.equal(isKnownBusiness({ ...raw, merchantEntityId: '  ' }), false);
assert.equal(isKnownBusiness({ ...raw, merchantName: null }), false);
assert.equal(isKnownBusiness({ ...raw, merchantName: ' ' }), false);
assert.equal(isKnownBusiness({ ...raw, categoryPrimary: null }), true);
[
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'LOAN_PAYMENTS',
  'INCOME',
  'BANK_FEES',
  'transfer_out',
].forEach((categoryPrimary) =>
  assert.equal(
    isKnownBusiness({ ...raw, categoryPrimary }),
    false,
    categoryPrimary,
  ),
);

// The flag reaches the normalized charge from Plaid's fields.
const tx = (extra: Record<string, unknown>) =>
  normalizeTransaction({
    id: 't',
    pendingId: null,
    accountId: 'a',
    date: '2026-02-03',
    amount: 4.5,
    merchantName: 'Blue Bottle Coffee',
    logoUrl: 'https://logos.example/bb.png',
    name: 'SQ *BLUE BOTTLE #123',
    category: 'food_and_drink_coffee',
    categoryPrimary: 'FOOD_AND_DRINK',
    merchantEntityId: 'eyg8o8',
    isPending: false,
    ...extra,
  });
assert.equal(tx({})?.isKnownBusiness, true);
assert.equal(tx({ merchantEntityId: null })?.isKnownBusiness, false);
assert.equal(tx({ categoryPrimary: 'TRANSFER_OUT' })?.isKnownBusiness, false);

// Normalizer: one key whatever the bank appends.
assert.equal(toMerchantKey('AMZN Mktp US*2K3AB1'), 'amzn mktp us');
assert.equal(toMerchantKey('AMZN Mktp US'), 'amzn mktp us');
assert.equal(toMerchantKey('amzn mktp us*ZZ99'), 'amzn mktp us');
assert.equal(toMerchantKey('SQ *BLUE BOTTLE #123'), 'blue bottle');
assert.equal(toMerchantKey('Blue Bottle Coffee #4410'), 'blue bottle coffee');
assert.equal(toMerchantKey('TST* Sweetgreen 0042'), 'sweetgreen');
assert.equal(toMerchantKey('PAYPAL *SPOTIFY'), 'spotify');
assert.equal(toMerchantKey('7-Eleven 33021'), 'eleven');
assert.equal(toMerchantKey('Café  Nero'), 'cafe nero');
assert.equal(toMerchantKey('12345'), null);
assert.equal(toMerchantKey('*ABC'), null);
assert.equal(toMerchantKey(null), null);
assert.equal(toMerchantKey(undefined), null);
assert.match(merchantDocId('amzn mktp us'), /^[0-9a-f]{24}$/);
assert.equal(
  merchantDocId(toMerchantKey('AMZN Mktp US*2K3AB1') as string),
  merchantDocId(toMerchantKey('AMZN Mktp US') as string),
);

// Entries: the clean name and the bank's descriptor both carry the same display fields; others are ignored.
const amazon = tx({
  merchantName: 'Amazon',
  name: 'AMZN Mktp US*2K3AB1',
  logoUrl: 'https://logos.example/amazon.png',
  category: 'general_merchandise_online_marketplaces',
});
const entries = toMerchantEntries(
  [
    amazon,
    amazon,
    tx({ merchantEntityId: null, merchantName: 'Joe', name: 'JOE 77' }),
    tx({ categoryPrimary: 'BANK_FEES', merchantName: 'Overdraft' }),
  ].flatMap((entry) => (entry ? [entry] : [])),
);
assert.equal(entries.length, 3, 'the name, the descriptor and the entity');
assert.deepEqual(
  entries.map(({ name, logo, category }) => ({ name, logo, category })),
  Array.from({ length: 3 }, () => ({
    name: 'Amazon',
    logo: 'https://logos.example/amazon.png',
    category: 'GENERAL_MERCHANDISE_ONLINE_MARKETPLACES',
  })),
);
assert.deepEqual(
  new Set(entries.map(({ id }) => id)),
  new Set([
    merchantDocId('amazon'),
    merchantDocId('amzn mktp us'),
    merchantEntityDocId('eyg8o8'),
  ]),
);
// A generic or one-word descriptor that doesn't hold the name never becomes an alias for everyone.
const aliasCount = (merchantName: string, name: string) => {
  const one = tx({ merchantName, name, merchantEntityId: null });
  return one
    ? toMerchantEntries([{ ...one, isKnownBusiness: true }]).length
    : 0;
};
assert.equal(
  aliasCount('Blue Bottle', 'SQ *COFFEE 1234'),
  1,
  'one generic word',
);
assert.equal(aliasCount('Blue Bottle', 'POS DEBIT 4411'), 1, 'banking words');
assert.equal(
  aliasCount('Blue Bottle', 'SQ *BLUE BOTTLE OAK'),
  2,
  'holds the name',
);
assert.equal(
  aliasCount('Amazon', 'AMZN Mktp US*2K3AB1'),
  2,
  'a named descriptor',
);
// A name that equals the descriptor makes one entry; a charge with a logo wins over one without.
const shellTx = (extra: Record<string, unknown>) =>
  tx({
    merchantName: 'Shell',
    name: 'Shell',
    merchantEntityId: null,
    ...extra,
  });
const plain = shellTx({ logoUrl: null });
assert.equal(
  toMerchantEntries(plain ? [{ ...plain, isKnownBusiness: true }] : []).length,
  1,
);
const shell = shellTx({ logoUrl: null });
const shellLogo = shellTx({ logoUrl: 'https://logos.example/shell.png' });
assert.equal(
  toMerchantEntries(
    [shell, shellLogo].flatMap((e) =>
      e ? [{ ...e, isKnownBusiness: true }] : [],
    ),
  )[0].logo,
  'https://logos.example/shell.png',
);

// Refresh: write when missing, changed, or older than a week; keep a stored logo Plaid now leaves out.
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 24);
const entry = {
  id: 'x',
  name: 'Shell',
  logo: 'https://logos.example/shell.png',
  domain: null as string | null,
  category: 'TRANSPORTATION_GAS',
  isEntity: false,
  domains: [] as string[],
};
const stored = {
  name: 'Shell',
  logo: entry.logo,
  domain: null,
  isDomainUnclear: false,
  category: entry.category,
};
assert.deepEqual(toMerchantWrite(entry, undefined, NOW), {
  ...stored,
  domainVotes: {},
  seenAt: NOW,
});
assert.equal(
  toMerchantWrite(entry, { ...stored, seenAt: NOW - DAY }, NOW),
  null,
);
assert.equal(
  toMerchantWrite(entry, { ...stored, seenAt: NOW - 8 * DAY }, NOW)?.seenAt,
  NOW,
);
assert.equal(
  toMerchantWrite(
    { ...entry, name: 'Shell Oil' },
    { ...stored, seenAt: NOW - DAY },
    NOW,
  )?.name,
  'Shell Oil',
);
assert.equal(
  toMerchantWrite(
    { ...entry, logo: null },
    { ...stored, seenAt: NOW - DAY },
    NOW,
  ),
  null,
  'a missing logo never rewrites or erases one',
);
assert.equal(
  Object.keys(toMerchantWrite(entry, undefined, NOW) ?? {})
    .sort()
    .join(),
  'category,domain,domainVotes,isDomainUnclear,logo,name,seenAt',
  'a document holds nothing about a person',
);

// Websites: from the charge's own, else the merchant counterparty's; a processor's is never taken; a bare host counts.
const mark = (extra: Record<string, unknown>) =>
  tx({ logoUrl: null, ...extra });
assert.equal(
  mark({ website: 'https://www.netflix.com/browse' })?.merchantDomain,
  'netflix.com',
);
assert.equal(mark({ website: 'netflix.com' })?.merchantDomain, 'netflix.com');
assert.equal(mark({ website: 'not a site' })?.merchantDomain, null);
assert.equal(mark({ website: 'localhost' })?.merchantDomain, null);
assert.equal(mark({ website: 'javascript:alert(1)' })?.merchantDomain, null);
const counterparties = [
  {
    name: 'Square',
    type: 'payment_processor',
    website: 'squareup.com',
    logo_url: 'https://logos.example/sq.png',
  },
  {
    name: 'Google Cloud',
    type: 'merchant',
    website: 'cloud.google.com',
    logo_url: 'https://logos.example/gc.png',
  },
];
const viaParty = mark({ counterparties });
assert.equal(viaParty?.merchantDomain, 'cloud.google.com');
assert.equal(viaParty?.merchantLogo, 'https://logos.example/gc.png');
assert.equal(
  mark({ counterparties: [counterparties[0]] })?.merchantDomain,
  null,
  'a processor lends no website',
);
assert.equal(
  mark({ counterparties: [counterparties[0]] })?.merchantLogo,
  null,
  'a processor lends no logo',
);
assert.equal(
  mark({ website: 'netflix.com', counterparties })?.merchantDomain,
  'netflix.com',
  'the charge own website wins',
);
assert.equal(
  mark({ counterparties: [{ name: 'X', website: 'x.example' }] })
    ?.merchantDomain,
  'x.example',
  'a counterparty with no type counts',
);
assert.equal(mark({ merchantEntityId: 'abc' })?.merchantEntityId, 'abc');

// The shared list learns the website by votes on a name; an entity document never votes.
const learned = (
  merchantDomain: string | null,
  merchantEntityId: string | null = 'e1',
) => {
  const one = tx({
    merchantName: 'Delta',
    name: 'Delta',
    logoUrl: null,
    website: merchantDomain,
    merchantEntityId,
  });
  return one ? toMerchantEntries([one]) : [];
};
const byName = (list: ReturnType<typeof learned>) =>
  list.find(({ isEntity }) => !isEntity);
const teach = (
  site: string | null,
  stored: Parameters<typeof toMerchantWrite>[1],
  at = NOW,
) => toMerchantWrite(byName(learned(site)) as never, stored, at);
assert.equal(byName(learned('delta.com'))?.domain, 'delta.com');
assert.equal(
  byName(learned('help.delta.com'))?.domain,
  'delta.com',
  'a subdomain is the same site',
);
assert.equal(
  toRegistrableDomain('https://shop.example.co.uk/x'),
  'example.co.uk',
);
assert.equal(toRegistrableDomain('www.netflix.com'), 'netflix.com');
assert.equal(toDomain('http://10.0.0.1/'), null, 'an IP address is no website');
assert.equal(toDomain('shop.example.123'), null, 'a numeric TLD is no website');
assert.equal(
  learned('delta.com').find(({ isEntity }) => isEntity)?.id,
  merchantEntityDocId('e1'),
);
const one = teach('delta.com', undefined);
assert.deepEqual(one?.domainVotes, { 'delta.com': 1 });
assert.equal(one?.domain, null, 'one sighting is not yet a winner');
assert.equal(one?.isDomainUnclear, true);
const two = teach('help.delta.com', { ...one, seenAt: NOW - DAY });
assert.equal(two?.domain, 'delta.com', 'two sightings of one site win');
assert.equal(two?.isDomainUnclear, false);
assert.equal(
  teach('delta.com', { ...two, seenAt: NOW - DAY }),
  null,
  'the winner seen again writes nothing',
);
const stray = teach('deltafaucet.com', { ...two, seenAt: NOW - DAY });
assert.equal(stray?.domain, 'delta.com', 'one stray vote does not unseat it');
const rivals = toMerchantWrite(
  byName(learned('deltafaucet.com', 'e2')) as never,
  {
    ...two,
    domainVotes: { 'delta.com': 2, 'deltafaucet.com': 1 },
    seenAt: NOW - DAY,
  },
  NOW,
);
assert.equal(rivals?.domain, null, 'under twice the runner-up is unclear');
assert.equal(rivals?.isDomainUnclear, true);
const recovered = [1, 2].reduce(
  (doc) => teach('delta.com', { ...doc, seenAt: NOW - DAY }) ?? doc,
  rivals,
);
assert.equal(recovered?.domain, 'delta.com', 'votes recover after a stray');
assert.equal(recovered?.isDomainUnclear, false);
assert.equal(
  teach(null, { ...two, seenAt: NOW - DAY }),
  null,
  'a missing website never erases one',
);
const legacy = teach(null, {
  name: 'Delta',
  logo: null,
  domain: 'delta.com',
  isDomainUnclear: false,
  category: null,
  seenAt: NOW - DAY,
});
assert.equal(
  legacy?.domain,
  'delta.com',
  'a document written before votes keeps its website',
);
const sixSites = teach('f.com', {
  ...two,
  domainVotes: Object.fromEntries(
    ['a', 'b', 'c', 'd', 'e'].map((site, at) => [`${site}.com`, at + 1]),
  ),
  seenAt: NOW - DAY,
});
assert.equal(Object.keys(sixSites?.domainVotes ?? {}).length, 5);
assert.equal(
  sixSites?.domainVotes?.['f.com'],
  undefined,
  'the least seen is dropped',
);
const twoInOnePage = toMerchantEntries(
  ['delta.com', 'deltafaucet.com'].flatMap((site, index) => {
    const one = tx({
      merchantName: 'Delta',
      name: 'Delta',
      logoUrl: null,
      website: site,
      merchantEntityId: `e${index}`,
    });
    return one ? [one] : [];
  }),
);
assert.deepEqual(byName(twoInOnePage)?.domains, [
  'delta.com',
  'deltafaucet.com',
]);
assert.equal(
  twoInOnePage.filter(({ isEntity }) => isEntity).length,
  2,
  'each entity keeps its own',
);
const entityWrite = toMerchantWrite(
  twoInOnePage.find(({ isEntity }) => isEntity) as never,
  {
    name: 'Delta',
    logo: null,
    domain: 'other.com',
    isDomainUnclear: false,
    category: null,
    seenAt: NOW - DAY,
  },
  NOW,
);
assert.equal(entityWrite?.isDomainUnclear, false, 'an entity is never unclear');
assert.equal(entityWrite?.domainVotes, undefined, 'an entity never votes');

// Readers: an unclear name has no website and, when rivals share it, no logo; the entity document is read first.
const listDocs = new Map<string, unknown>([
  [
    `${MERCHANT_NAMES_PATH}/${merchantDocId('delta')}`,
    {
      name: 'Delta',
      logo: 'https://logos.example/delta.png',
      domain: null,
      domainVotes: { 'delta.com': 2, 'deltafaucet.com': 1 },
      isDomainUnclear: true,
      category: null,
      seenAt: 1,
    },
  ],
  [
    `${MERCHANT_NAMES_PATH}/${merchantEntityDocId('e9')}`,
    {
      name: 'Delta Air Lines',
      logo: 'https://logos.example/delta.png',
      domain: 'delta.com',
      isDomainUnclear: false,
      category: null,
      seenAt: 2,
    },
  ],
]);
const listStore = {
  doc: (path: string) => ({
    path,
    get: async () => ({ data: () => listDocs.get(path) }),
  }),
  getAll: async (...refs: { path: string }[]) =>
    refs.map((ref) => ({ data: () => listDocs.get(ref.path) })),
} as unknown as Firestore;
assert.equal((await findMerchant(listStore, 'Delta'))?.domain, null);
assert.equal(
  (await findMerchant(listStore, 'Delta'))?.logo,
  null,
  'rival companies share no logo by name',
);
assert.equal(
  (await findMerchant(listStore, 'Delta', 'e9'))?.domain,
  'delta.com',
);
assert.equal(
  (await findMerchant(listStore, 'Delta', 'e9'))?.logo,
  'https://logos.example/delta.png',
  'an entity keeps its logo',
);
assert.equal(
  (await findMerchant(listStore, 'Delta', 'e9'))?.name,
  'Delta Air Lines',
);
assert.equal((await findMerchant(listStore, 'Delta', 'nope'))?.domain, null);

// A bank charge missing its website and logo is filled from the entity document; only charges missing something are read.
const bare = tx({
  merchantName: 'Delta Air Lines',
  name: 'DELTA AIR 0062',
  logoUrl: null,
  website: null,
  merchantEntityId: 'e9',
});
assert.ok(bare);
const [filledBare] = await fillFromMerchantList(listStore, [bare]);
assert.equal(filledBare.merchantDomain, 'delta.com');
assert.equal(filledBare.merchantLogo, 'https://logos.example/delta.png');
const complete = {
  ...bare,
  merchantLogo: 'https://x.test/l.png',
  merchantDomain: 'x.test',
};
let reads = 0;
const countingStore = {
  doc: listStore.doc.bind(listStore),
  getAll: async (...refs: { path: string }[]) => {
    reads += 1;
    return refs.map((ref) => ({ data: () => listDocs.get(ref.path) }));
  },
} as unknown as Firestore;
const [kept] = await fillFromMerchantList(countingStore, [complete]);
assert.equal(reads, 0, 'a charge with both reads nothing');
assert.equal(kept.merchantDomain, 'x.test');
await fillFromMerchantList(countingStore, [bare, { ...bare }]);
assert.equal(reads, 1, 'one read for the page');

// Email fill-in: a hit gives the clean name, logo and category; a miss or a failing read gives nothing.
const docs = new Map<string, unknown>([
  [
    `${MERCHANT_NAMES_PATH}/${merchantDocId('amzn mktp us')}`,
    {
      name: 'Amazon',
      logo: 'https://logos.example/amazon.png',
      domain: 'amazon.com',
      isDomainUnclear: false,
      category: null,
      seenAt: 1,
    },
  ],
]);
const fake = (fail: boolean) =>
  ({
    doc: (path: string) => ({
      get: async () => {
        if (fail) throw new Error('down');
        return { data: () => docs.get(path) };
      },
    }),
  }) as unknown as Firestore;
assert.deepEqual(await findMerchant(fake(false), 'AMZN Mktp US*9X8Y7Z'), {
  name: 'Amazon',
  logo: 'https://logos.example/amazon.png',
  domain: 'amazon.com',
  category: null,
  seenAt: 1,
});
assert.equal(await findMerchant(fake(false), 'Corner Deli'), null);
assert.equal(await findMerchant(fake(false), null), null);
assert.equal(await findMerchant(fake(true), 'AMZN Mktp US'), null);

// Existing email purchases: an unanswered one moves into Needs a home and takes what the list knows; a placed one is never moved.
const known = {
  name: 'Amazon',
  logo: 'https://logos.example/amazon.png',
  category: 'GENERAL_MERCHANDISE_ONLINE_MARKETPLACES',
  seenAt: null,
};
const emailed = (
  extra: Record<string, unknown> = {},
  view: Record<string, unknown> = {},
) => ({
  needsHome: false,
  createdAt: 100,
  updatedAt: 100,
  merchantCheckedAt: null,
  payload: {
    merchant: 'AMZN Mktp US*2K3AB1',
    merchantLogo: null,
    category: null,
    assignedBy: null,
    ruleId: null,
    pairedWithId: null,
    incomeDayId: null,
    lines: [{ envelopeId: null, cents: 500, via: 'free' }],
    ...extra,
  },
  ...view,
});
assert.deepEqual(planEmailPurchaseFill(emailed(), known, NOW), {
  needsHome: true,
  patch: {
    merchant: 'Amazon',
    merchantLogo: known.logo,
    category: known.category,
  },
});
assert.deepEqual(planEmailPurchaseFill(emailed(), null, NOW), {
  needsHome: true,
  patch: null,
});
const placed = [
  emailed({ lines: [{ envelopeId: 'e1', cents: 500, via: 'free' }] }),
  emailed({ ruleId: 'r1' }),
  emailed({ assignedBy: 'person' }),
  emailed({ pairedWithId: 'p' }),
  emailed({ incomeDayId: 'd' }),
  emailed({}, { updatedAt: 200 }),
];
placed.forEach((view) =>
  assert.equal(planEmailPurchaseFill(view, null, NOW)?.needsHome ?? null, null),
);
// A purchase already in Needs a home keeps its name when the person touched it, and still takes the logo.
assert.deepEqual(
  planEmailPurchaseFill(
    emailed({ merchant: 'Mom stuff' }, { needsHome: true, updatedAt: 200 }),
    known,
    NOW,
  ),
  {
    needsHome: null,
    patch: { merchantLogo: known.logo, category: known.category },
  },
);
// A website the list knows is filled even when the logo is already there; one already stored is never replaced.
assert.deepEqual(
  planEmailPurchaseFill(
    emailed({ merchantLogo: known.logo }, { needsHome: true }),
    { ...known, domain: 'amazon.com' },
    NOW,
  )?.patch,
  { merchantDomain: 'amazon.com' },
);
assert.equal(
  planEmailPurchaseFill(
    emailed(
      { merchantLogo: known.logo, merchantDomain: 'a.com' },
      { needsHome: true },
    ),
    { ...known, domain: 'amazon.com' },
    NOW,
  ),
  null,
);
// A category the person set stays.
assert.deepEqual(
  planEmailPurchaseFill(
    emailed({ category: 'X' }, { needsHome: true }),
    known,
    NOW,
  )?.patch,
  { merchant: 'Amazon', merchantLogo: known.logo },
);
// Already filled, or a miss checked within the week: nothing to read or write; a week later it is tried again.
assert.equal(
  planEmailPurchaseFill(
    emailed({ merchantLogo: known.logo }, { needsHome: true }),
    known,
    NOW,
  ),
  null,
);
const missed = emailed({}, { needsHome: true, merchantCheckedAt: NOW - DAY });
assert.equal(planEmailPurchaseFill(missed, known, NOW), null);
assert.notEqual(
  planEmailPurchaseFill(
    { ...missed, merchantCheckedAt: NOW - 8 * DAY },
    known,
    NOW,
  ),
  null,
);
// A logo the list learned after the last check is taken at once, not a week later; one it already had is not.
assert.deepEqual(
  planEmailPurchaseFill(missed, { ...known, seenAt: NOW - DAY / 2 }, NOW)?.patch
    ?.merchantLogo,
  known.logo,
);
assert.equal(
  planEmailPurchaseFill(missed, { ...known, seenAt: NOW - 2 * DAY }, NOW),
  null,
);

// Bank logos: a name is found through its legal ending, a logo is kept only as https or an image, and a document holds a bank and nothing else.
assert.equal(
  toInstitutionKey('Capital One, N.A.'),
  toInstitutionKey('capital one'),
);
assert.equal(toInstitutionKey('Chase Bank'), 'chase');
assert.equal(toInstitutionKey('US Bank'), 'us bank', 'too short without Bank');
assert.equal(toInstitutionKey('TD Bank, N.A.'), 'td bank');
assert.equal(toInstitutionKey('Citibank Online'), 'citibank online');
assert.notEqual(
  toInstitutionKey('Citibank Online'),
  toInstitutionKey('Citibank'),
  'an unlisted ending is not guessed away',
);
assert.equal(toInstitutionKey('Bank of America, N.A.'), 'bank of america');
assert.equal(toInstitutionKey('Wells Fargo & Company'), 'wells fargo company');
assert.equal(toInstitutionKey('N A'), null);
assert.equal(toInstitutionKey(null), null);
assert.equal(toSafeLogo('javascript:alert(1)'), null);
assert.equal(toSafeLogo('http://logos.example/a.png'), null);
assert.equal(toSafeLogo('data:image/svg+xml;base64,PHN2Zz4='), null);
assert.equal(
  toSafeLogo('data:image/png;base64,iVBOR=='),
  'data:image/png;base64,iVBOR==',
);
assert.equal(
  toSafeLogo('https://logos.example/a.png'),
  'https://logos.example/a.png',
);
const bankDocs = new Map<string, Record<string, unknown>>();
const bankStore = (fail: boolean) =>
  ({
    doc: (path: string) => ({
      get: async () => {
        if (fail) throw new Error('down');
        return { data: () => bankDocs.get(path) };
      },
      set: async (data: Record<string, unknown>) => {
        bankDocs.set(path, data);
      },
    }),
  }) as unknown as Firestore;
await learnInstitutionLogo(
  bankStore(false),
  ['Capital One', 'Capital One, N.A.', null],
  'data:image/png;base64,iVBOR==',
  NOW,
);
assert.equal(bankDocs.size, 1, 'two spellings of one bank share a document');
assert.equal(
  Object.keys([...bankDocs.values()][0])
    .sort()
    .join(),
  'logo,name,seenAt',
  'a document holds nothing about a person',
);
await learnInstitutionLogo(
  bankStore(false),
  ['Capital One Financial'],
  'https://logos.example/co.png',
  NOW,
);
assert.equal(bankDocs.size, 2);
await learnInstitutionLogo(
  bankStore(false),
  ['capital one, n.a.'],
  'https://logos.example/co-new.png',
  NOW,
);
assert.equal(bankDocs.size, 2, 'the same bank keeps its one document');
assert.equal(
  [...bankDocs.values()].find(
    (doc) => doc.logo === 'https://logos.example/co-new.png',
  )?.name,
  'Capital One',
  'a new logo keeps the name already stored',
);
bankDocs.clear();
await learnInstitutionLogo(
  bankStore(false),
  ['Capital One', 'Capital One, N.A.', null],
  'data:image/png;base64,iVBOR==',
  NOW,
);
assert.equal(
  await learnInstitutionLogo(bankStore(false), ['Chase'], 'not a logo', NOW),
  true,
  'no logo to share is done',
);
assert.equal(
  await learnInstitutionLogo(
    bankStore(true),
    ['Chase'],
    'https://logos.example/c.png',
    NOW,
  ),
  false,
  'a failed write is tried again',
);
assert.equal(bankDocs.size, 1, 'a bad logo teaches nothing');
assert.deepEqual(
  await findInstitutionLogo(bankStore(false), 'CAPITAL ONE BANK, N.A.'),
  { name: 'Capital One', logo: 'data:image/png;base64,iVBOR==' },
);
assert.ok(
  bankDocs.has(`${INSTITUTION_LOGOS_PATH}/${merchantDocId('capital one')}`),
);
assert.equal(await findInstitutionLogo(bankStore(false), 'Chase'), null);
assert.equal(await findInstitutionLogo(bankStore(true), 'Capital One'), null);

console.log('runwayMerchantNames: ok');
