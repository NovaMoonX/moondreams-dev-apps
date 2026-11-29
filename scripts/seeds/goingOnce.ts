import { toInquiryId } from '../../functions/src/apps/going-once/inquiryView.ts';
import {
  FIXTURE_USERS,
  type SeedContext,
  type SeedResult,
  EMPTY_SEED_RESULT,
} from './types.ts';

const SALE_ID = 'seed-going-once-fall-clear-out';

// A fixed id from the link alphabet, so the seeded page opens by hand: /going-once/s/<id>.
export const SEED_SALE_LINK_ID = 'seedsalefall23456789abcdef';
const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

// A 16x12 solid-colour JPEG split into the bytes every colour shares and the few that set it, so the seed needs no asset files.
const JPEG_START = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAMABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwA=',
  'base64',
);
const JPEG_ENDS = [
  'd9a28a2b80eb3fffd9',
  'b54514541cc7ffd9',
  'e928a28ae03acfffd9',
  '7514515ca6e7ffd9',
  '7d14515d2729ffd9',
  '9a8a28ae33d53fffd9',
];
export const JPEG_SIZE = { width: 16, height: 12 };

/** The status fields of a thing; the shapes `src/apps/going-once/types.ts` reads. */
export interface SeedStatusFields {
  status: 'AVAILABLE' | 'PENDING' | 'SOLD' | 'WITHDRAWN';
  pending: {
    inquiryId: null;
    buyerName: string | null;
    pickupOn: number | null;
    markedBy: string;
    markedAt: number;
  } | null;
  sale: {
    priceCents: number;
    method: 'CASH' | 'VENMO' | 'ZELLE' | 'OTHER' | null;
    soldOn: number;
    buyerName: string | null;
    markedBy: string;
    markedAt: number;
  } | null;
  statusHistory: {
    kind: 'MARK_PENDING' | 'MARK_SOLD' | 'TAKE_OFF';
    status: SeedStatusFields['status'];
    byUid: string;
    at: number;
    priceCents: number | null;
    fromPriceCents: number | null;
    buyerName: string | null;
    pickupOn: number | null;
  }[];
}

export type SeedStatus =
  | { kind: 'AVAILABLE' }
  | {
      kind: 'PENDING';
      by: string;
      buyerName: string | null;
      /** Days from today to the pickup day, or `'saturday'` for the coming one. */
      pickup: number | 'saturday' | null;
      daysAgo: number;
    }
  | {
      kind: 'SOLD';
      by: string;
      priceCents: number;
      method: 'CASH' | 'VENMO' | 'ZELLE' | 'OTHER' | null;
      daysAgo: number;
      /** Held for someone first. */
      heldFor?: string;
    }
  | { kind: 'WITHDRAWN'; by: string; daysAgo: number };

const HOUR_MS = 3_600_000;

export interface SeedInquiry {
  itemId: string;
  itemTitle: string;
  name: string;
  contact: string;
  message: string;
  sentAt: number;
  sendCount?: number;
  /** The sale's days the buyer said work; null (the default) for an inquiry from before days were asked. */
  pickupDays?: number[] | null;
  needsAnotherDay?: boolean;
  anotherDayNote?: string | null;
  handled?: { by: string; at: number };
}

/** An inquiry exactly as the server files it (same id, same fields), so the seeded Inbox matches a live one. */
export function buildSeedInquiry(saleId: string, seed: SeedInquiry) {
  const isEmail = seed.contact.includes('@');
  return {
    id: toInquiryId(
      seed.itemId,
      isEmail ? seed.contact : seed.contact.replace('+', ''),
    ),
    saleId,
    itemId: seed.itemId,
    itemTitleAtSend: seed.itemTitle,
    bundleId: null,
    bundleLabelAtSend: null,
    name: seed.name,
    email: isEmail ? seed.contact : null,
    phone: isEmail ? null : seed.contact,
    message: seed.message,
    pickupDays: seed.pickupDays ?? null,
    needsAnotherDay: seed.needsAnotherDay ?? false,
    anotherDayNote:
      seed.needsAnotherDay === true ? (seed.anotherDayNote ?? null) : null,
    status: seed.handled === undefined ? 'NEW' : 'HANDLED',
    handledBy: seed.handled?.by ?? null,
    handledAt: seed.handled?.at ?? null,
    sendCount: seed.sendCount ?? 1,
    createdAt: seed.sentAt,
    lastSentAt: seed.sentAt,
    contactClearedAt: null,
  };
}

/** A seeded hold's pickup day as the date-only value a date picker writes, counted from the seed's "now". */
export function getSeedPickupOn(
  now: number,
  pickup: number | 'saturday' | null,
) {
  if (pickup === null) return null;
  const today = new Date(now);
  const untilSaturday = (6 - today.getDay() + 7) % 7 || 7;
  // The person's calendar day (local getters), stored as UTC midnight.
  return Date.UTC(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + (pickup === 'saturday' ? untilSaturday : pickup),
  );
}

/** Builds a thing's status fields relative to the seed's "now", so the sale reads the same on any day. */
export function buildSeedStatus(
  status: SeedStatus,
  now: number,
): SeedStatusFields {
  const today = new Date(now);
  const dayOnly = (offset: number) =>
    Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + offset);
  const getPickupOn = (pickup: number | 'saturday' | null) =>
    getSeedPickupOn(now, pickup);
  if (status.kind === 'AVAILABLE')
    return {
      status: 'AVAILABLE',
      pending: null,
      sale: null,
      statusHistory: [],
    };
  if (status.kind === 'PENDING') {
    const at = now - status.daysAgo * DAY_MS;
    const pickupOn = getPickupOn(status.pickup);
    return {
      status: 'PENDING',
      pending: {
        inquiryId: null,
        buyerName: status.buyerName,
        pickupOn,
        markedBy: status.by,
        markedAt: at,
      },
      sale: null,
      statusHistory: [
        {
          kind: 'MARK_PENDING',
          status: 'PENDING',
          byUid: status.by,
          at,
          priceCents: null,
          fromPriceCents: null,
          buyerName: status.buyerName,
          pickupOn,
        },
      ],
    };
  }
  if (status.kind === 'SOLD') {
    const at = now - status.daysAgo * DAY_MS;
    const held =
      status.heldFor === undefined
        ? []
        : [
            {
              kind: 'MARK_PENDING' as const,
              status: 'PENDING' as const,
              byUid: status.by,
              at: at - 3 * HOUR_MS,
              priceCents: null,
              fromPriceCents: null,
              buyerName: status.heldFor,
              pickupOn: null,
            },
          ];
    return {
      status: 'SOLD',
      pending: null,
      sale: {
        priceCents: status.priceCents,
        method: status.method,
        soldOn: dayOnly(-status.daysAgo),
        buyerName: status.heldFor ?? null,
        markedBy: status.by,
        markedAt: at,
      },
      statusHistory: [
        ...held,
        {
          kind: 'MARK_SOLD',
          status: 'SOLD',
          byUid: status.by,
          at,
          priceCents: status.priceCents,
          fromPriceCents: null,
          buyerName: null,
          pickupOn: null,
        },
      ],
    };
  }
  const at = now - status.daysAgo * DAY_MS;
  return {
    status: 'WITHDRAWN',
    pending: null,
    sale: null,
    statusHistory: [
      {
        kind: 'TAKE_OFF',
        status: 'WITHDRAWN',
        byUid: status.by,
        at,
        priceCents: null,
        fromPriceCents: null,
        buyerName: null,
        pickupOn: null,
      },
    ],
  };
}

type SeedCondition = 'NEW' | 'LIKE_NEW' | 'GOOD' | 'FAIR' | 'WELL_USED';

/** A thing's optional fields as an older thing has them: every key present, nothing filled in. */
export const EMPTY_OPTIONALS = {
  description: null as string | null,
  brandModel: null as string | null,
  size: null as string | null,
  category: null as string | null,
  originalPriceCents: null as number | null,
  showOriginalPrice: false,
  boughtFrom: null as string | null,
  boughtOn: null as number | null,
  boughtUrl: null as string | null,
  boughtUrlPreview: null as {
    title: string | null;
    description: string | null;
    imageUrl: string | null;
    siteName: string | null;
    fetchedAt: number;
  } | null,
  showBoughtUrl: false,
  notes: null as string | null,
  isDraft: false,
};

const CAT_BUNDLE_ID = 'seed-go-bundle-cat-stuff';
const LIVING_ROOM_BUNDLE_ID = 'seed-go-bundle-living-room';

interface SeedThing {
  id: string;
  title: string;
  photoCount: number;
  condition: SeedCondition;
  askingPriceCents: number | null;
  floorPriceCents: number | null;
  optionals?: Partial<typeof EMPTY_OPTIONALS>;
  bundleId?: string;
  isBundleOnly?: boolean;
  status?: (people: { maya: string; theo: string }) => SeedStatus;
}

// The table in canvas.md "Example data"; today there is Mon Nov 2.
const SEED_THINGS: SeedThing[] = [
  {
    id: 'gray-sofa',
    title: 'Gray sofa',
    photoCount: 5,
    condition: 'LIKE_NEW',
    askingPriceCents: 35000,
    floorPriceCents: 30000,
    optionals: {
      description:
        'Three-seat sofa in light gray fabric. No stains, smoke-free home.',
      brandModel: 'West Elm Haven',
      category:
        'Furniture//Living Room Furniture//Sofas, Loveseats & Sectionals',
      size: '84 in wide',
      originalPriceCents: 129900,
      showOriginalPrice: true,
      boughtFrom: 'West Elm',
      boughtOn: Date.UTC(2023, 2, 14),
      boughtUrl: 'https://www.westelm.com/products/haven-sofa/',
      showBoughtUrl: true,
      boughtUrlPreview: {
        title: 'Haven Sofa',
        description: 'A deep, comfortable sofa with a clean, modern shape.',
        imageUrl: null,
        siteName: 'West Elm',
        fetchedAt: Date.UTC(2025, 9, 1),
      },
      notes: 'Delivery was $120. The legs unscrew, so it fits through a door.',
    },
  },
  {
    id: 'dining-chairs',
    title: 'Dining chairs (set of 4)',
    photoCount: 4,
    condition: 'GOOD',
    askingPriceCents: 12000,
    floorPriceCents: null,
  },
  {
    id: 'coffee-table',
    title: 'Coffee table',
    photoCount: 4,
    condition: 'GOOD',
    askingPriceCents: 6000,
    floorPriceCents: null,
  },
  {
    id: 'floor-lamp',
    title: 'Floor lamp',
    photoCount: 3,
    condition: 'GOOD',
    askingPriceCents: 2500,
    floorPriceCents: null,
    bundleId: LIVING_ROOM_BUNDLE_ID,
    optionals: {
      description: 'Brushed brass with a linen shade.',
    },
  },
  {
    id: 'area-rug',
    title: 'Area rug',
    photoCount: 4,
    condition: 'WELL_USED',
    askingPriceCents: 3000,
    floorPriceCents: null,
  },
  {
    id: 'plant-stand',
    title: 'Plant stand',
    photoCount: 3,
    condition: 'LIKE_NEW',
    askingPriceCents: 1500,
    floorPriceCents: null,
    bundleId: LIVING_ROOM_BUNDLE_ID,
  },
  {
    id: 'road-bike',
    title: 'Road bike',
    photoCount: 6,
    condition: 'GOOD',
    askingPriceCents: 20000,
    floorPriceCents: 16000,
    optionals: {
      brandModel: 'Trek Domane',
      category: 'Sporting Goods//Outdoor Recreation//Cycling//Bicycles',
      size: '56 cm frame',
      notes: 'New tires last spring. Pedals not included.',
    },
  },
  {
    id: 'oak-desk',
    title: 'Oak desk',
    photoCount: 5,
    condition: 'GOOD',
    askingPriceCents: 15000,
    floorPriceCents: 12000,
    optionals: {
      description: 'Solid oak with a small ring mark near the left corner.',
      size: '60 x 30 in',
      originalPriceCents: 24000,
      boughtFrom: 'Craigslist',
      notes: 'Two drawers; the left one sticks in humid weather.',
    },
    status: ({ theo }) => ({
      kind: 'PENDING',
      by: theo,
      buyerName: 'Nate',
      pickup: 'saturday',
      daysAgo: 2,
    }),
  },
  {
    id: 'monitor',
    title: '27" monitor',
    photoCount: 7,
    condition: 'GOOD',
    askingPriceCents: 9000,
    floorPriceCents: null,
    optionals: {
      brandModel: 'Dell U2720Q',
      category:
        'Electronics//Computers, Laptops & Tablets//Computer Peripherals & Accessories//Monitors',
      originalPriceCents: 54900,
      showOriginalPrice: true,
      boughtFrom: 'Best Buy',
    },
    status: ({ theo }) => ({
      kind: 'PENDING',
      by: theo,
      buyerName: 'Dev',
      pickup: null,
      daysAgo: 1,
    }),
  },
  {
    id: 'stand-mixer',
    title: 'Stand mixer',
    photoCount: 4,
    condition: 'LIKE_NEW',
    askingPriceCents: 18000,
    floorPriceCents: null,
    status: ({ theo }) => ({
      kind: 'SOLD',
      by: theo,
      priceCents: 17000,
      method: 'VENMO',
      daysAgo: 2,
    }),
  },
  {
    id: 'bookshelf',
    title: 'Bookshelf',
    photoCount: 3,
    condition: 'FAIR',
    askingPriceCents: 4000,
    floorPriceCents: null,
    bundleId: LIVING_ROOM_BUNDLE_ID,
    status: ({ maya }) => ({
      kind: 'SOLD',
      by: maya,
      priceCents: 4000,
      method: 'CASH',
      daysAgo: 3,
    }),
  },
  {
    id: 'cast-iron-pan',
    title: 'Cast iron pan',
    photoCount: 2,
    condition: 'GOOD',
    askingPriceCents: 2500,
    floorPriceCents: 2000,
    status: ({ theo }) => ({
      kind: 'SOLD',
      by: theo,
      priceCents: 1500,
      method: 'CASH',
      daysAgo: 1,
    }),
  },
  {
    id: 'wall-mirror',
    title: 'Wall mirror',
    photoCount: 1,
    condition: 'LIKE_NEW',
    askingPriceCents: 4500,
    floorPriceCents: null,
  },
  {
    id: 'bluetooth-speaker',
    title: 'Bluetooth speaker',
    photoCount: 1,
    condition: 'GOOD',
    askingPriceCents: null,
    floorPriceCents: null,
  },
  {
    id: 'desk-chair',
    title: 'Desk chair',
    photoCount: 3,
    condition: 'FAIR',
    askingPriceCents: 4000,
    floorPriceCents: null,
    status: ({ maya }) => ({ kind: 'WITHDRAWN', by: maya, daysAgo: 1 }),
  },
  {
    id: 'cat-tree',
    title: 'Cat tree',
    photoCount: 2,
    condition: 'GOOD',
    askingPriceCents: 4500,
    floorPriceCents: null,
    bundleId: CAT_BUNDLE_ID,
    isBundleOnly: true,
  },
  {
    id: 'cat-carrier',
    title: 'Cat carrier',
    photoCount: 2,
    condition: 'LIKE_NEW',
    askingPriceCents: 2000,
    floorPriceCents: null,
    bundleId: CAT_BUNDLE_ID,
  },
  {
    id: 'litter-box',
    title: 'Litter box with scoop',
    photoCount: 1,
    condition: 'GOOD',
    askingPriceCents: 1200,
    floorPriceCents: null,
    bundleId: CAT_BUNDLE_ID,
  },
];

/** The finish fields of a sale that is still open. */
export const OPEN_SALE_FIELDS = {
  status: 'OPEN',
  finishedAt: null,
  finishedBy: null,
  contactsClearAt: null,
  contactsClearedAt: null,
} as const;

const FINISHED_SALE_ID = 'seed-going-once-spring-sale';

const getPhotoPath = (thingId: string, photoId: string) =>
  `apps/going-once/sales/${SALE_ID}/items/seed-go-${thingId}/${photoId}.jpg`;

const getSeedBucket = () =>
  process.env.STORAGE_BUCKET ??
  process.env.VITE_FIREBASE_STORAGE_BUCKET ??
  'moondreams-dev-apps.firebasestorage.app';

const getStorageEmulatorHost = () =>
  process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? '127.0.0.1:9199';

/** Makes the seeded sale's public photo copies with the same code the trigger runs, so the seeded page shows photos even when the Functions emulator is down or points at another bucket. Emulators only. */
async function makeSeedCopies() {
  process.env.FIREBASE_CONFIG ??= JSON.stringify({
    projectId: process.env.GCLOUD_PROJECT ?? 'moondreams-dev-apps',
    storageBucket: getSeedBucket(),
  });
  process.env.FIREBASE_STORAGE_EMULATOR_HOST = getStorageEmulatorHost();
  const { syncSaleCopies } =
    await import('../../functions/src/apps/going-once/salePhotoCopies.ts');
  return syncSaleCopies(SALE_ID);
}

/** Uploads a seeded photo to the Storage emulator; a bucket the app isn't configured for leaves the photo unreadable. */
export async function uploadSeedPhoto(path: string, colorIndex: number) {
  const bucket = getSeedBucket();
  const host = getStorageEmulatorHost();
  const body = Buffer.concat([
    JPEG_START,
    Buffer.from(JPEG_ENDS[colorIndex % JPEG_ENDS.length], 'hex'),
  ]);
  const response = await fetch(
    `http://${host}/v0/b/${bucket}/o?name=${encodeURIComponent(path)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg', Authorization: 'Bearer owner' },
      body,
    },
  ).catch(() => null);
  return { isUploaded: response?.ok === true, sizeBytes: body.length };
}

/** Maya's second, small sale: finished 25 days ago with its buyers' details due to clear in 5, one thing of each kind that was left over. */
async function seedFinishedSale(context: SeedContext) {
  const maya = FIXTURE_USERS.goingOnceSeller;
  const theo = FIXTURE_USERS.goingOnceCoSeller;
  const sale = context.firestore
    .collection('apps')
    .doc('going-once')
    .collection('sales')
    .doc(FINISHED_SALE_ID);
  const finishedAt = context.now - 25 * DAY_MS;
  await sale.set({
    id: FINISHED_SALE_ID,
    name: 'Spring garage sale',
    pickupArea: 'Ballard, Seattle',
    buyerNote: null,
    paymentMethods: [],
    household: null,
    currency: 'USD',
    timeZone: 'America/Los_Angeles',
    ownerUid: maya.uid,
    createdBy: maya.uid,
    members: [maya.uid, theo.uid],
    memberJoinedAt: { [theo.uid]: context.now - 38 * DAY_MS },
    publicLinkId: null,
    publicLinkChangedAt: null,
    status: 'FINISHED',
    finishedAt,
    finishedBy: maya.uid,
    contactsClearAt: finishedAt + 30 * DAY_MS,
    contactsClearedAt: null,
    createdAt: context.now - 40 * DAY_MS,
    lastEditedAt: null,
  });

  const things: {
    id: string;
    title: string;
    askingPriceCents: number;
    status: SeedStatus;
  }[] = [
    {
      id: 'garden-bench',
      title: 'Garden bench',
      askingPriceCents: 8000,
      status: { kind: 'AVAILABLE' },
    },
    {
      id: 'toolbox',
      title: 'Toolbox',
      askingPriceCents: 3500,
      status: {
        kind: 'PENDING',
        by: theo.uid,
        buyerName: 'Ravi',
        pickup: 1,
        daysAgo: 26,
      },
    },
    {
      id: 'patio-chairs',
      title: 'Patio chairs (pair)',
      askingPriceCents: 6000,
      status: {
        kind: 'SOLD',
        by: theo.uid,
        priceCents: 5000,
        method: 'CASH',
        daysAgo: 27,
        heldFor: 'Ana',
      },
    },
  ];
  await Promise.all(
    things.map(async (thing, index) => {
      const itemId = `seed-go-${thing.id}`;
      const createdAt = context.now - 39 * DAY_MS + index * 10 * MINUTE_MS;
      const photoId = `${itemId}-photo-1`;
      const path = `apps/going-once/sales/${FINISHED_SALE_ID}/items/${itemId}/${photoId}.jpg`;
      const upload = await uploadSeedPhoto(path, index + 2);
      await sale
        .collection('items')
        .doc(itemId)
        .set({
          id: itemId,
          saleId: FINISHED_SALE_ID,
          title: thing.title,
          condition: 'GOOD',
          askingPriceCents: thing.askingPriceCents,
          floorPriceCents: null,
          ...EMPTY_OPTIONALS,
          photos: [
            {
              id: photoId,
              path,
              ...JPEG_SIZE,
              sizeBytes: upload.sizeBytes,
              createdAt,
            },
          ],
          bundleId: null,
          isBundleOnly: false,
          ...buildSeedStatus(thing.status, context.now),
          createdBy: maya.uid,
          createdAt,
          lastEditedAt: null,
          lastEditedBy: null,
        });
    }),
  );

  const inquiries: SeedInquiry[] = [
    {
      itemId: 'seed-go-toolbox',
      itemTitle: 'Toolbox',
      name: 'Ravi',
      contact: '2065550166',
      message: 'Can I pick the toolbox up tomorrow?',
      sentAt: context.now - 26 * DAY_MS,
      handled: { by: theo.uid, at: context.now - 26 * DAY_MS + HOUR_MS },
    },
    {
      itemId: 'seed-go-patio-chairs',
      itemTitle: 'Patio chairs (pair)',
      name: 'Ana',
      contact: 'ana.k@example.com',
      message: 'Are the chairs still around?',
      sentAt: context.now - 28 * DAY_MS,
      handled: { by: theo.uid, at: context.now - 28 * DAY_MS + HOUR_MS },
    },
  ];
  await Promise.all(
    inquiries.map((inquiry) => {
      const stored = buildSeedInquiry(FINISHED_SALE_ID, inquiry);
      return sale.collection('inquiries').doc(stored.id).set(stored);
    }),
  );
  return 1 + things.length + inquiries.length;
}

export async function seedGoingOnce(context: SeedContext): Promise<SeedResult> {
  const maya = FIXTURE_USERS.goingOnceSeller;
  const theo = FIXTURE_USERS.goingOnceCoSeller;
  const sale = context.firestore
    .collection('apps')
    .doc('going-once')
    .collection('sales')
    .doc(SALE_ID);

  const day = (offset: number) =>
    Date.UTC(
      new Date(context.now).getFullYear(),
      new Date(context.now).getMonth(),
      new Date(context.now).getDate() + offset,
    );

  await sale.set({
    id: SALE_ID,
    name: 'Fall clear-out',
    pickupArea: 'Capitol Hill, Seattle',
    buyerNote: 'Evenings and weekends.',
    paymentMethods: ['Cash', 'Venmo', 'Zelle'],
    pickupDays: [
      ...[10, 11, 12, 14].map(day),
      ...[35, 36, 37, 38, 39, 40, 41].map(day),
    ],
    household: { hasCats: true, hasDogs: false, isSmokeFree: true },
    currency: 'USD',
    timeZone: 'America/Los_Angeles',
    ownerUid: maya.uid,
    createdBy: maya.uid,
    members: [maya.uid, theo.uid, FIXTURE_USERS.partnerOne.uid],
    memberJoinedAt: {
      [theo.uid]: context.now - 5 * DAY_MS,
      [FIXTURE_USERS.partnerOne.uid]: context.now - 3 * DAY_MS,
    },
    publicLinkId: SEED_SALE_LINK_ID,
    publicLinkChangedAt: context.now - 4 * DAY_MS,
    ...OPEN_SALE_FIELDS,
    createdAt: context.now - 6 * DAY_MS,
    lastEditedAt: null,
  });

  await context.firestore
    .collection('apps')
    .doc('going-once')
    .collection('publicLinks')
    .doc(SEED_SALE_LINK_ID)
    .set({
      id: SEED_SALE_LINK_ID,
      saleId: SALE_ID,
      createdBy: maya.uid,
      createdAt: context.now - 4 * DAY_MS,
    });

  await context.firestore
    .collection('apps')
    .doc('going-once')
    .collection('people')
    .doc(maya.uid)
    .set({
      householdDefaults: { hasCats: true, hasDogs: false, isSmokeFree: true },
    });

  const waitingEmail = 'sam@example.test';
  await context.firestore
    .collection('apps')
    .doc('going-once')
    .collection('emailInvites')
    .doc(`${SALE_ID}_${waitingEmail}`)
    .set({
      saleId: SALE_ID,
      email: waitingEmail,
      invitedBy: maya.uid,
      saleName: 'Fall clear-out',
      inviterName: 'Maya',
      createdAt: context.now - 2 * DAY_MS,
    });

  const things = await Promise.all(
    SEED_THINGS.map(async (thing, thingIndex) => {
      const itemId = `seed-go-${thing.id}`;
      const createdAt = context.now - 5 * DAY_MS + thingIndex * 10 * MINUTE_MS;
      const photos = await Promise.all(
        Array.from({ length: thing.photoCount }, async (_, photoIndex) => {
          const id = `${itemId}-photo-${photoIndex + 1}`;
          const path = getPhotoPath(thing.id, id);
          const upload = await uploadSeedPhoto(path, thingIndex + photoIndex);
          return {
            photo: {
              id,
              path,
              ...JPEG_SIZE,
              sizeBytes: upload.sizeBytes,
              createdAt: createdAt + photoIndex * MINUTE_MS,
            },
            isUploaded: upload.isUploaded,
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
          askingPriceCents: thing.askingPriceCents,
          floorPriceCents: thing.floorPriceCents,
          ...EMPTY_OPTIONALS,
          ...thing.optionals,
          photos: photos.map(({ photo }) => photo),
          bundleId: thing.bundleId ?? null,
          isBundleOnly: thing.isBundleOnly ?? false,
          ...buildSeedStatus(
            thing.status?.({ maya: maya.uid, theo: theo.uid }) ?? {
              kind: 'AVAILABLE',
            },
            context.now,
          ),
          createdBy: maya.uid,
          createdAt,
          lastEditedAt: null,
          lastEditedBy: null,
        });
      return photos;
    }),
  );

  const emptyChange = {
    itemId: null,
    itemStatus: null,
    priceCents: null,
    fromPriceCents: null,
  };
  const bundleBase = {
    saleId: SALE_ID,
    status: 'ACTIVE',
    dealItemIds: null,
    sale: null,
    keptAtGoneCount: null,
    createdBy: maya.uid,
    lastEditedAt: null,
    lastEditedBy: null,
  };
  await sale
    .collection('bundles')
    .doc(CAT_BUNDLE_ID)
    .set({
      ...bundleBase,
      id: CAT_BUNDLE_ID,
      name: 'Cat stuff',
      itemIds: [
        'seed-go-cat-tree',
        'seed-go-cat-carrier',
        'seed-go-litter-box',
      ],
      priceCents: 6700,
      history: [
        {
          ...emptyChange,
          kind: 'CREATE',
          byUid: maya.uid,
          at: context.now - 2 * DAY_MS,
          priceCents: 6700,
        },
      ],
      createdAt: context.now - 2 * DAY_MS,
    });
  // The bookshelf sold on its own, so the bundle's price dropped by its $40 asking price.
  await sale
    .collection('bundles')
    .doc(LIVING_ROOM_BUNDLE_ID)
    .set({
      ...bundleBase,
      id: LIVING_ROOM_BUNDLE_ID,
      name: 'Living room extras',
      itemIds: [
        'seed-go-floor-lamp',
        'seed-go-plant-stand',
        'seed-go-bookshelf',
      ],
      priceCents: 3000,
      history: [
        {
          ...emptyChange,
          kind: 'CREATE',
          byUid: maya.uid,
          at: context.now - 4 * DAY_MS,
          priceCents: 7000,
        },
        {
          kind: 'THING_LEFT',
          byUid: maya.uid,
          at: context.now - 3 * DAY_MS,
          itemId: 'seed-go-bookshelf',
          itemStatus: 'SOLD',
          priceCents: 3000,
          fromPriceCents: 7000,
        },
      ],
      createdAt: context.now - 4 * DAY_MS,
    });

  const sofa = { itemId: 'seed-go-gray-sofa', itemTitle: 'Gray sofa' };
  const inquiries: SeedInquiry[] = [
    {
      ...sofa,
      name: 'Priya',
      contact: '2065550142',
      message: 'Could I come see it Thursday after 6?',
      pickupDays: [day(10), day(11)],
      sentAt: context.now - 2 * HOUR_MS,
    },
    {
      ...sofa,
      name: 'Dan',
      contact: 'dan.w@example.com',
      message: 'Hi! Is the Gray sofa still available?',
      pickupDays: [day(12), day(14), day(36)],
      sentAt: context.now - 3 * HOUR_MS,
    },
    {
      itemId: 'seed-go-road-bike',
      itemTitle: 'Road bike',
      name: 'Marcus',
      contact: 'marcus.l@example.com',
      message: 'What size is the frame?',
      pickupDays: [day(10), day(11), day(12)],
      sentAt: context.now - 4 * HOUR_MS,
    },
    {
      itemId: 'seed-go-oak-desk',
      itemTitle: 'Oak desk',
      name: 'Lena',
      contact: '2065550177',
      message: "If the pickup falls through I'd take it",
      sentAt: context.now - DAY_MS,
    },
    {
      itemId: 'seed-go-oak-desk',
      itemTitle: 'Oak desk',
      name: 'Nate',
      contact: '2065550123',
      message: 'I can pick it up Saturday morning.',
      sentAt: context.now - 2 * DAY_MS,
      handled: { by: theo.uid, at: context.now - 2 * DAY_MS + HOUR_MS },
    },
    {
      itemId: 'seed-go-monitor',
      itemTitle: '27" monitor',
      name: 'Dev',
      contact: 'dev.r@example.com',
      message: 'Does it come with the stand and cable?',
      sentAt: context.now - 2 * DAY_MS - 3 * HOUR_MS,
      handled: { by: theo.uid, at: context.now - DAY_MS - 20 * HOUR_MS },
    },
    {
      itemId: 'seed-go-stand-mixer',
      itemTitle: 'Stand mixer',
      name: 'Jo',
      contact: '2065550188',
      message: 'Would you take $150 for the mixer?',
      sentAt: context.now - 4 * DAY_MS,
      handled: { by: maya.uid, at: context.now - 3 * DAY_MS - 20 * HOUR_MS },
    },
    {
      itemId: 'seed-go-bookshelf',
      itemTitle: 'Bookshelf',
      name: 'Kim',
      contact: 'kim.o@example.com',
      message: 'Is the bookshelf still around? I can come tonight.',
      sentAt: context.now - 5 * DAY_MS,
      handled: { by: theo.uid, at: context.now - 4 * DAY_MS - 18 * HOUR_MS },
    },
    {
      itemId: 'seed-go-deleted-side-table',
      itemTitle: 'Side table',
      name: 'Rosa',
      contact: 'rosa.t@example.com',
      message: 'Is the side table still around?',
      sentAt: context.now - 6 * DAY_MS,
      handled: { by: maya.uid, at: context.now - 5 * DAY_MS },
    },
    {
      ...sofa,
      name: 'Morgan',
      contact: 'morgan.m@example.com',
      message:
        "Hi! I saw the sofa on your page and I'm really interested. I'm moving into a third-floor walk-up on Saturday, so before I make the trip I wanted to ask a few things. First, how deep is the seat? My doorway is narrow and I'd like to be sure it fits through, and the stairwell turns twice. Second, does it come apart at all, like legs that unscrew or a back that lifts off?\n\nI have a friend with a pickup truck who can help me carry it, so I can come any evening this week after 6, or Sunday afternoon if that suits you better. I'd bring cash, or send it with Venmo ahead of time if you would rather hold it for me until then.\n\nOne more thing: are there any pets or smoke in the home? I'm allergic to cat hair, so a quick honest answer would help me a lot. Thanks so much, and sorry for all the questions!",
      sentAt: context.now - 5 * HOUR_MS,
      pickupDays: [],
      needsAnotherDay: true,
      anotherDayNote: 'Weekday evenings after 6',
    },
  ];
  await Promise.all(
    inquiries.map((inquiry) => {
      const stored = buildSeedInquiry(SALE_ID, inquiry);
      return sale.collection('inquiries').doc(stored.id).set(stored);
    }),
  );

  const uploads = things.flat();
  if (uploads.some(({ isUploaded }) => !isUploaded)) {
    console.warn(
      'Going Once seed: could not upload photos to the Storage emulator, so the things list photos that cannot be opened.',
    );
  }

  const copies = await makeSeedCopies().catch((error: unknown) => {
    console.warn(
      `Going Once seed: the public page has no photo copies yet; the Functions emulator makes them when it runs. (${error instanceof Error ? error.message : String(error)})`,
    );
    return null;
  });
  if (copies !== null && copies.failed > 0) {
    console.warn(
      `Going Once seed: ${copies.failed} photo copies failed; see the log lines above.`,
    );
  }

  const finishedDocuments = await seedFinishedSale(context);

  return {
    ...EMPTY_SEED_RESULT,
    firestoreDocuments: 3 + SEED_THINGS.length + 2 + 9 + finishedDocuments,
  };
}
