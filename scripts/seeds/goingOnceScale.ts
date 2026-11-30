import {
  buildSeedInquiry,
  buildSeedStatus,
  EMPTY_OPTIONALS,
  JPEG_SIZE,
  OPEN_SALE_FIELDS,
  uploadSeedPhoto,
  type SeedStatus,
} from './goingOnce.ts';
import {
  EMPTY_SEED_RESULT,
  FIXTURE_USERS,
  type SeedContext,
  type SeedResult,
} from './types.ts';

const SALE_ID = 'seed-going-once-scale';
const THING_COUNT = 50;
const DAY_MS = 86_400_000;

/** 40 days in five stretches, a few months of Saturdays among them, so the day pickers and lists are checked full. */
const SCALE_PICKUP_DAYS = [
  ...Array.from({ length: 12 }, (_, index) => 2 + index),
  ...Array.from({ length: 10 }, (_, index) => 20 + index),
  ...Array.from({ length: 8 }, (_, index) => 40 + index),
  ...[55, 58, 63, 70, 77, 84, 91, 98, 105, 112],
];
const MINUTE_MS = 60_000;
const CONDITIONS = ['NEW', 'LIKE_NEW', 'GOOD', 'FAIR', 'WELL_USED'] as const;
const NOUNS = [
  'Armchair',
  'Bookcase',
  'Blender',
  'Bike rack',
  'Camp stove',
  'Desk lamp',
  'Dresser',
  'Espresso machine',
  'Fan',
  'Guitar',
  'Hammock',
  'Ironing board',
  'Kettle',
  'Mirror',
  'Nightstand',
  'Ottoman',
  'Printer',
  'Record player',
  'Shoe rack',
  'Toaster',
];
/** A fitting Marketplace category for most nouns, copied exactly from the template's list; the rest have none. */
const CATEGORIES: Record<string, string> = {
  Bookcase: 'Furniture//Living Room Furniture//Bookcases',
  Blender:
    'Home & Kitchen//Kitchen & Dining//Small Kitchen Appliances//Mixers & Blenders',
  'Camp stove':
    'Sporting Goods//Outdoor Recreation//Camping & Hiking//Camping Cooking Supplies//Camping Stoves & Burners',
  Dresser: 'Furniture//Bedroom Furniture//Dressers',
  'Espresso machine':
    'Home & Kitchen//Kitchen & Dining//Small Kitchen Appliances//Coffee Makers & Espresso Machines',
  Fan: 'Tools & Home Improvement//Home Heating & Cooling//Fans',
  Guitar: 'Musical Instruments//Guitars & Basses//Acoustic Guitars',
  Hammock: 'Patio & Garden//Outdoor Furniture//Hammocks',
  'Ironing board':
    'Home & Kitchen//Household Supplies & Cleaning//Laundry Supplies//Ironing Boards',
  Mirror: 'Home & Kitchen//Home Decor//Decorative Accents//Mirrors',
  Printer: 'Electronics//Printers & Scanners//Printers, Copiers & Fax Machines',
  Toaster:
    'Home & Kitchen//Kitchen & Dining//Small Kitchen Appliances//Toasters & Toaster Ovens',
  Nightstand: 'Furniture//Bedroom Furniture//Nightstands',
  Ottoman: 'Furniture//Living Room Furniture//Ottomans & Footstools',
};

const MATERIALS = ['oak', 'steel', 'walnut', 'wicker', 'glass', 'linen'];

const NEW_INQUIRY_COUNT = 12;
const HANDLED_INQUIRY_COUNT = 200;

const BUYERS = ['Nate', 'Dev', 'Priya', 'Marcus', 'Lena'];
const METHODS = ['CASH', 'VENMO', 'ZELLE', 'OTHER'] as const;

/** Four Pending (one with a long name), eight Sold and three taken off the list; the rest stay Available. */
const buildStatus = (
  index: number,
  people: { maya: string; theo: string },
): SeedStatus => {
  if (index % 12 === 3)
    return {
      kind: 'PENDING',
      by: people.theo,
      buyerName:
        index === 3
          ? 'Alexandra Wilhelmina Featherstonehaugh-Smythe'
          : BUYERS[index % BUYERS.length],
      pickup: index % 24 === 15 ? null : 'saturday',
      daysAgo: 1 + (index % 3),
    };
  if (index % 6 === 2)
    return {
      kind: 'SOLD',
      by: index % 4 === 2 ? people.maya : people.theo,
      priceCents: (4 + ((index * 5) % 40)) * 500,
      method: index % 8 === 2 ? null : METHODS[index % METHODS.length],
      daysAgo: 1 + (index % 5),
      heldFor: index % 4 === 0 ? BUYERS[index % BUYERS.length] : undefined,
    };
  if ([7, 19, 43].includes(index))
    return { kind: 'WITHDRAWN', by: people.maya, daysAgo: 1 + (index % 4) };
  return { kind: 'AVAILABLE' };
};

const buildThing = (index: number) => {
  const noun = NOUNS[index % NOUNS.length];
  const material = MATERIALS[(index * 3) % MATERIALS.length];
  const isLong = index % 11 === 0;
  return {
    id: `scale-thing-${index + 1}`,
    title: isLong
      ? `${noun}, ${material} finish, with the original box, manual and every spare part it came with`
      : `${noun} (${material}) ${index + 1}`,
    isUnlisted: index % 9 === 4,
    photoCount: 1 + (index % 3),
    condition: CONDITIONS[index % CONDITIONS.length],
    askingPriceCents: (5 + ((index * 7) % 60)) * 500,
    floorPriceCents: index % 4 === 0 ? (3 + ((index * 7) % 60)) * 500 : null,
    optionals: {
      category: CATEGORIES[noun] ?? null,
      ...(index % 3 === 0
        ? {
            description: `A ${material} ${noun.toLowerCase()} in steady use for a few years.`,
            brandModel: index % 6 === 0 ? 'Made in Sweden' : null,
            notes: index % 5 === 0 ? 'Smells faintly of cedar.' : null,
          }
        : {}),
    },
  };
};

const ids = (indexes: number[]) =>
  indexes.map((index) => `seed-go-${buildThing(index).id}`);
const getAsking = (index: number) => buildThing(index).askingPriceCents;
const sumAsking = (indexes: number[]) =>
  indexes.reduce((total, index) => total + getAsking(index), 0);

const FREE_INDEXES = Array.from(
  { length: THING_COUNT },
  (_, index) => index,
).filter(
  (index) =>
    !buildThing(index).isUnlisted &&
    buildStatus(index, { maya: '', theo: '' }).kind === 'AVAILABLE',
);
const BIG_INDEXES = FREE_INDEXES.slice(0, 12);
const SMALL_INDEXES = FREE_INDEXES.slice(12, 15);
/** Held together for one buyer; the last went off the list on its own first. */
const HELD_INDEXES = [15, 27, 39, 43];
const HELD_DEAL_INDEXES = HELD_INDEXES.slice(0, 3);

/** Enough small bundles that the Things tab folds its bundles list behind "Show all". */
const PAIR_INDEXES = FREE_INDEXES.slice(15)
  .filter((index) => !HELD_INDEXES.includes(index))
  .slice(0, 6);
const PAIR_NAMES = ['Desk pair', 'Lamp pair', 'Kitchen pair'];
const toPairId = (pair: number) => `seed-go-bundle-scale-pair-${pair + 1}`;

const BIG_BUNDLE_ID = 'seed-go-bundle-scale-big';
const SMALL_BUNDLE_ID = 'seed-go-bundle-scale-small';
const HELD_BUNDLE_ID = 'seed-go-bundle-scale-held';

const getBundleOf = (index: number) => {
  if (BIG_INDEXES.includes(index))
    return { id: BIG_BUNDLE_ID, isOnly: BIG_INDEXES.indexOf(index) < 2 };
  if (SMALL_INDEXES.includes(index))
    return { id: SMALL_BUNDLE_ID, isOnly: false };
  if (HELD_INDEXES.includes(index))
    return { id: HELD_BUNDLE_ID, isOnly: false };
  if (PAIR_INDEXES.includes(index))
    return {
      id: toPairId(Math.floor(PAIR_INDEXES.indexOf(index) / 2)),
      isOnly: false,
    };
  return null;
};

/** Seeds Maya's second sale with 50 things (about 100 photos in the Storage emulator, 6 of them drafts) for checking that the Things tab stays fast; returns the documents written. Emulators only. */
export async function seedGoingOnceScale(
  context: SeedContext,
): Promise<SeedResult> {
  const maya = FIXTURE_USERS.goingOnceSeller;
  const theo = FIXTURE_USERS.goingOnceCoSeller;
  const today = new Date(context.now);
  const saleDays = SCALE_PICKUP_DAYS.map((offset) =>
    Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + offset),
  );
  const scalePickupDays = (index: number) =>
    saleDays.slice(index % 5, (index % 5) + 3);
  const sale = context.firestore
    .collection('apps')
    .doc('going-once')
    .collection('sales')
    .doc(SALE_ID);

  await sale.set({
    id: SALE_ID,
    name: 'Big garage sale (scale test)',
    pickupArea: 'Ballard, Seattle',
    buyerNote: 'Bring a friend for the big pieces.',
    paymentMethods: [
      'Cash',
      'Venmo',
      'Zelle',
      'PayPal',
      'Cash App',
      'Card',
      'Apple Cash',
      'Check or money order in person',
    ],
    pickupDays: saleDays,
    household: { hasCats: false, hasDogs: false, isSmokeFree: false },
    currency: 'USD',
    timeZone: 'America/Los_Angeles',
    ownerUid: maya.uid,
    createdBy: maya.uid,
    members: [maya.uid, theo.uid],
    memberJoinedAt: { [theo.uid]: context.now - 8 * DAY_MS },
    publicLinkId: null,
    publicLinkChangedAt: null,
    ...OPEN_SALE_FIELDS,
    createdAt: context.now - 9 * DAY_MS,
    lastEditedAt: null,
  });

  // Theo has turned the interest push off for this sale, so the switch shows off for him and Maya's stays on.
  await context.firestore
    .collection('apps')
    .doc('going-once')
    .collection('people')
    .doc(theo.uid)
    .set({ inquiryPushOffSaleIds: [SALE_ID] });

  // Eight waiting emails, one of them very long, so People still reads at the cap of ten with Theo.
  const waitingEmails = [
    ...Array.from(
      { length: 7 },
      (_, index) => `helper${index + 1}@example.test`,
    ),
    'a.very.long.email.address.for.a.helper.who.is.waiting@a-surprisingly-long-example-domain.test',
  ];
  await Promise.all(
    waitingEmails.map((email, index) =>
      context.firestore
        .collection('apps')
        .doc('going-once')
        .collection('emailInvites')
        .doc(`${SALE_ID}_${email}`)
        .set({
          saleId: SALE_ID,
          email,
          invitedBy: maya.uid,
          saleName: 'Big garage sale (scale test)',
          inviterName: 'Maya',
          createdAt: context.now - (index + 1) * 3 * MINUTE_MS,
        }),
    ),
  );

  await Promise.all(
    Array.from({ length: THING_COUNT }, async (_, index) => {
      const thing = buildThing(index);
      const itemId = `seed-go-${thing.id}`;
      const createdAt = context.now - 8 * DAY_MS + index * 37 * MINUTE_MS;
      const photos = await Promise.all(
        Array.from({ length: thing.photoCount }, async (_, photoIndex) => {
          const id = `${itemId}-photo-${photoIndex + 1}`;
          const path = `apps/going-once/sales/${SALE_ID}/items/${itemId}/${id}.jpg`;
          const upload = await uploadSeedPhoto(path, index + photoIndex);
          return {
            id,
            path,
            ...JPEG_SIZE,
            sizeBytes: upload.sizeBytes,
            createdAt: createdAt + photoIndex * MINUTE_MS,
          };
        }),
      );
      await sale
        .collection('items')
        .doc(itemId)
        .set({
          id: itemId,
          saleId: SALE_ID,
          title: thing.title,
          condition: thing.condition,
          askingPriceCents: thing.isUnlisted ? null : thing.askingPriceCents,
          floorPriceCents: thing.isUnlisted ? null : thing.floorPriceCents,
          ...EMPTY_OPTIONALS,
          ...thing.optionals,
          photos,
          bundleId: getBundleOf(index)?.id ?? null,
          isBundleOnly: getBundleOf(index)?.isOnly ?? false,
          ...buildSeedStatus(
            HELD_DEAL_INDEXES.includes(index)
              ? {
                  kind: 'PENDING',
                  by: theo.uid,
                  buyerName: 'Priya',
                  pickup: 'saturday',
                  daysAgo: 1,
                }
              : buildStatus(index, { maya: maya.uid, theo: theo.uid }),
            context.now,
          ),
          createdBy: maya.uid,
          createdAt,
          lastEditedAt: null,
          lastEditedBy: null,
        });
    }),
  );

  const bundleBase = {
    saleId: SALE_ID,
    sale: null,
    keptAtGoneCount: null,
    createdBy: maya.uid,
    lastEditedAt: null,
    lastEditedBy: null,
  };
  const emptyChange = {
    itemId: null,
    itemStatus: null,
    priceCents: null,
    fromPriceCents: null,
  };
  const bigPrice = Math.max(0, sumAsking(BIG_INDEXES) - 10000);
  const heldStart = Math.max(0, sumAsking(HELD_INDEXES) - 2000);
  const heldPrice = Math.max(
    0,
    Math.min(heldStart - getAsking(43), sumAsking(HELD_DEAL_INDEXES)),
  );
  const pairBundles = PAIR_NAMES.map((name, pair) => {
    const members = PAIR_INDEXES.slice(pair * 2, pair * 2 + 2);
    const priceCents = Math.max(0, sumAsking(members) - 500);
    const at = context.now - (pair + 1) * 60 * 60 * 1000;
    return {
      ...bundleBase,
      id: toPairId(pair),
      name,
      status: 'ACTIVE',
      itemIds: ids(members),
      dealItemIds: null,
      priceCents,
      history: [
        { ...emptyChange, kind: 'CREATE', byUid: maya.uid, at, priceCents },
      ],
      createdAt: at,
    };
  });
  const bundles = [
    ...pairBundles,
    {
      ...bundleBase,
      id: BIG_BUNDLE_ID,
      name: 'Garage corner: furniture, appliances, lamps and odd extras',
      status: 'ACTIVE',
      itemIds: ids(BIG_INDEXES),
      dealItemIds: null,
      priceCents: bigPrice,
      history: [
        {
          ...emptyChange,
          kind: 'CREATE',
          byUid: maya.uid,
          at: context.now - 3 * DAY_MS,
          priceCents: bigPrice,
        },
      ],
      createdAt: context.now - 3 * DAY_MS,
    },
    {
      ...bundleBase,
      id: SMALL_BUNDLE_ID,
      name: 'Starter set',
      status: 'ACTIVE',
      itemIds: ids(SMALL_INDEXES),
      dealItemIds: null,
      priceCents: Math.max(0, sumAsking(SMALL_INDEXES) - 1500),
      history: [
        {
          ...emptyChange,
          kind: 'CREATE',
          byUid: theo.uid,
          at: context.now - 2 * DAY_MS,
          priceCents: Math.max(0, sumAsking(SMALL_INDEXES) - 1500),
        },
      ],
      createdAt: context.now - 2 * DAY_MS,
    },
    {
      ...bundleBase,
      id: HELD_BUNDLE_ID,
      name: 'Held set',
      status: 'PENDING',
      itemIds: ids(HELD_INDEXES),
      dealItemIds: ids(HELD_DEAL_INDEXES),
      priceCents: heldPrice,
      history: [
        {
          ...emptyChange,
          kind: 'CREATE',
          byUid: maya.uid,
          at: context.now - 4 * DAY_MS,
          priceCents: heldStart,
        },
        {
          ...emptyChange,
          kind: 'THING_LEFT',
          byUid: maya.uid,
          at: context.now - 3 * DAY_MS,
          itemId: ids([43])[0],
          itemStatus: 'WITHDRAWN',
          priceCents: heldPrice,
          fromPriceCents: heldStart,
        },
        {
          ...emptyChange,
          kind: 'MARK_PENDING',
          byUid: theo.uid,
          at: context.now - DAY_MS,
          priceCents: heldPrice,
        },
      ],
      createdAt: context.now - 4 * DAY_MS,
    },
  ];
  await Promise.all(
    bundles.map((bundle) =>
      sale.collection('bundles').doc(bundle.id).set(bundle),
    ),
  );

  // Handled far outnumbers the Inbox's 30 so older pages load, and every third one shares a handled time with its neighbours to exercise the page cursor's tie-break; every fifth sender and message is long.
  await Promise.all(
    Array.from(
      { length: NEW_INQUIRY_COUNT + HANDLED_INQUIRY_COUNT },
      (_, index) => {
        const thing = buildThing(index % THING_COUNT);
        const isHandled = index >= NEW_INQUIRY_COUNT;
        const isLong = index % 5 === 0;
        const stored = buildSeedInquiry(SALE_ID, {
          itemId: `seed-go-${thing.id}`,
          itemTitle: thing.title,
          name: isLong
            ? 'Alexandra Wilhelmina Featherstonehaugh-Smythe'
            : `${BUYERS[index % BUYERS.length]} ${index + 1}`,
          contact: `206555${String(1000 + index).padStart(4, '0')}`,
          message: isLong
            ? 'Hello! I saw this on the link a friend sent me and wondered whether it is still available, whether you would take a little less, and whether I could pick it up on a weekday evening after work because I do not drive on weekends.'
            : 'Is this still available?',
          sentAt: context.now - (index + 1) * 47 * MINUTE_MS,
          pickupDays: index % 4 === 0 ? scalePickupDays(index) : null,
          needsAnotherDay: index % 7 === 3,
          anotherDayNote: index % 7 === 3 ? 'Weekday evenings after 6' : null,
          handled: isHandled
            ? {
                by: index % 2 === 0 ? maya.uid : theo.uid,
                at: context.now - (Math.floor(index / 3) + 1) * 41 * MINUTE_MS,
              }
            : undefined,
        });
        return sale.collection('inquiries').doc(stored.id).set(stored);
      },
    ),
  );

  return {
    ...EMPTY_SEED_RESULT,
    firestoreDocuments:
      2 +
      waitingEmails.length +
      THING_COUNT +
      bundles.length +
      NEW_INQUIRY_COUNT +
      HANDLED_INQUIRY_COUNT,
  };
}
