// What a place is and how saving, removing and leaving change the database. No Firebase here, so the checks can run
// it with plain Node; `src/data/places.ts` sends what these build in one multi-path update.

/**
 * How big a place is: the stops the size slider labels, in round numbers of each unit (owner, Dec 22: miles by
 * default, kilometers as a setting, `src/lib/units.ts`), and the range it slides over. The smallest is 500 ft, 150 m
 * (owner, Dec 29: "let's stick with 500ft. That's what Life360 does as well"), above the 100 m geofence Android and
 * iOS need to wake the phone, so a place's own size is its geofence. A place keeps its size in meters whichever unit
 * made it.
 */
export const PLACE_SIZE_STOPS = {
  // 500 ft, 0.2 mi, 0.3 mi.
  imperial: [
    { label: 'Block', meters: 152 },
    { label: 'Neighborhood', meters: 322 },
    { label: 'Big area', meters: 483 },
  ],
  metric: [
    { label: 'Block', meters: 150 },
    { label: 'Neighborhood', meters: 300 },
    { label: 'Big area', meters: 500 },
  ],
} as const;
export type SizeUnit = keyof typeof PLACE_SIZE_STOPS;
export const MIN_PLACE_RADIUS_M = 150;
/**
 * The smallest size the database still takes: Waybi 0.1.7 and older can save down to 60 m (200 ft) until they're
 * updated. This version reads any smaller place as MIN_PLACE_RADIUS_M (readFields), so it draws, watches and alerts at
 * 500 ft; the rule moves up to MIN_PLACE_RADIUS_M once older versions are blocked.
 */
export const OLDEST_MIN_PLACE_RADIUS_M = 60;
export const MAX_PLACE_RADIUS_M = 500;
/** A new place starts at the smallest size, Block (500 ft). */
export const defaultRadius = (unit: SizeUnit) =>
  PLACE_SIZE_STOPS[unit][0].meters;

export const PLACE_NAME_LIMIT = 40;
/**
 * The design holds about 8 places a circle; these keep a list readable and a phone's watched places within reach.
 * Only the app holds to them: the database rules can't count.
 */
export const MAX_PLACES_PER_CIRCLE = 25;
export const MAX_OWN_PLACES = 50;

/**
 * Where a tap on "Gym is a place in Family now" goes: the place's own page, with **People can hear when I'm here** on
 * it. The function sends `/places/added/{who added it}/{pid}` (placeFromSpot.ts); a place's key here is those two.
 */
export function addedPlaceKeyOf(path: unknown): string | null {
  const parts =
    typeof path === 'string'
      ? /^\/places\/added\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{8,64})$/.exec(
          path,
        )
      : null;
  return parts ? `${parts[1]}/${parts[2]}` : null;
}

/** The picture a place's row shows. */
export const PLACE_KINDS = [
  'home',
  'work',
  'school',
  'gym',
  'store',
  'food',
  'cafe',
  'park',
  'health',
  'worship',
  'library',
  'airport',
  'hotel',
  'fuel',
  'pin',
] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

/** The names offered under the name field, each with the picture it brings. */
export const QUICK_PLACE_NAMES: readonly { name: string; kind: PlaceKind }[] = [
  { name: 'Home', kind: 'home' },
  { name: 'Work', kind: 'work' },
  { name: 'School', kind: 'school' },
  { name: 'Gym', kind: 'gym' },
];

export type Spot = { lat: number; lng: number };

/** What a person sets on a place. */
export type PlaceFields = Spot & {
  name: string;
  kind: PlaceKind;
  radiusM: number;
  /**
   * The address everyone who sees the place sees with its name (owner, Dec 23: "Place visibility should also include
   * the address"): the one the search found, or "Near" the street at a dropped pin; '' when Waybi couldn't name one.
   */
  address: string;
};

/** The longest address the rules take; a longer one is cut. */
export const MAX_ADDRESS_LENGTH = 200;

/** An address as saved: trimmed and cut to fit, or null when there's none, so the database keeps no empty one. */
export const cleanAddress = (address: string): string | null => {
  const trimmed = address.trim().slice(0, MAX_ADDRESS_LENGTH).trim();
  return trimmed.length > 0 ? trimmed : null;
};

/** What a search result reads as an address: its name, then the town and the rest. */
export const addressOf = (found: { name: string; detail: string }) =>
  [found.name, found.detail]
    .filter((part) => part.trim().length > 0)
    .join(', ');

/** What the server's street lookup names at a spot; each only when Geoapify had it. */
export type SpotNames = {
  street?: string;
  town?: string;
  neighborhood?: string;
  area?: string;
};

/**
 * The line for a dropped pin: the street it's near, or else the next largest thing that has a name (owner, Dec 23:
 * "Fallback to the next largest key element... near a neighborhood, an area or the city"): the neighborhood, then the
 * park, lake, trail or district, then the town, with the town after the rest when it adds something. '' when Waybi
 * could name nothing (the place page then shows the spot's numbers, `spotLine`).
 */
export function pinAddress(names: SpotNames | null | undefined): string {
  const clean = (value: string | undefined) => value?.trim() ?? '';
  const town = clean(names?.town);
  const near =
    clean(names?.street) || clean(names?.neighborhood) || clean(names?.area);
  if (near)
    return town && town !== near ? `Near ${near}, ${town}` : `Near ${near}`;
  return town ? `Near ${town}` : '';
}

/**
 * A spot as short map numbers, "30.2672, -97.7431": four decimals (about 11 m), plain, so they paste into any map
 * app. A place's page shows them when it has no address (owner, Dec 24: "why not show an abbreviated longitude and
 * latitude"). Worked out from the point when shown, never saved as the address, so a later lookup or edit can still
 * give it a real one.
 */
export const spotLine = (spot: { lat: number; lng: number }): string =>
  `${spot.lat.toFixed(4)}, ${spot.lng.toFixed(4)}`;

/** `waybi/userPlaces/{uid}/{pid}`: the maker's own copy, with the circles it is in. */
export type OwnPlace = PlaceFields & {
  pid: string;
  createdAt: number;
  updatedAt: number;
  circleIds: string[];
};

/** `waybi/circlePlaces/{cid}/{pid}`: a circle's copy, with who added it. */
export type CirclePlace = PlaceFields & {
  pid: string;
  cid: string;
  createdBy: string;
  addedByName: string;
  createdAt: number;
  updatedAt: number;
  updatedBy: string;
};

/** One place as Places lists it: once, whichever circles it is in. */
export type VisiblePlace = PlaceFields & {
  /** Unique in a list: a circle copy is the maker's id and the place's, since a place id alone is the client's pick. */
  key: string;
  pid: string;
  createdBy: string;
  addedByName: string | null;
  isMine: boolean;
  /** A circle's copy its maker left with that circle: anyone there can change it, and it stands apart per circle. */
  isLeft: boolean;
  circleIds: string[];
  /** When it was made, from the maker's or the circle's copy (0 when unknown); the new-place card goes by it. */
  createdAt: number;
};

/** A path under `waybi` and what goes there; `null` removes it. */
export type Writes = Record<string, unknown>;

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};

const isKind = (value: unknown): value is PlaceKind =>
  PLACE_KINDS.includes(value as PlaceKind);

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/** A size in range, in whole meters, as saved. */
export const clampRadius = (meters: number) =>
  Math.round(clamp(meters, MIN_PLACE_RADIUS_M, MAX_PLACE_RADIUS_M));

/** A size from the slider: in range, landing on one of the unit's stops when it is within 12 m of one. */
export function settleRadius(meters: number, unit: SizeUnit): number {
  const inRange = clampRadius(meters);
  const near = PLACE_SIZE_STOPS[unit].find(
    (stop) => Math.abs(stop.meters - inRange) <= 12,
  );
  return near ? near.meters : inRange;
}

/** The label of the stop a size sits on, in either unit, or null between stops. */
export const sizeLabel = (meters: number) =>
  [...PLACE_SIZE_STOPS.imperial, ...PLACE_SIZE_STOPS.metric].find(
    (stop) => stop.meters === meters,
  )?.label ?? null;

/** A typed name, tidied, or null when nothing is left. */
export function cleanPlaceName(value: string): string | null {
  const name = value.replace(/\s+/g, ' ').trim().slice(0, PLACE_NAME_LIMIT);
  return name === '' ? null : name;
}

/**
 * The picture for the kind of place the address search found, by its category (`commercial.supermarket`): the first
 * rule whose start matches, or null when none fits.
 */
const CATEGORY_KINDS: readonly [string, PlaceKind][] = [
  ['sport.fitness', 'gym'],
  // A library is filed under education, so it comes first.
  ['education.library', 'library'],
  ['airport', 'airport'],
  ['accommodation', 'hotel'],
  ['service.vehicle.fuel', 'fuel'],
  // A house the search knows as a home. A name alone ("Jordan's") never brings the home picture: it could be a shop.
  ['building.residential', 'home'],
  ['catering.cafe', 'cafe'],
  ['catering', 'food'],
  ['commercial', 'store'],
  ['education', 'school'],
  ['childcare', 'school'],
  ['healthcare', 'health'],
  ['leisure.park', 'park'],
  ['national_park', 'park'],
  ['natural', 'park'],
  ['religion', 'worship'],
  ['office', 'work'],
];
export function kindForCategory(
  category: string | undefined,
): PlaceKind | null {
  if (!category) return null;
  const match = CATEGORY_KINDS.find(
    ([start]) => category === start || category.startsWith(`${start}.`),
  );
  return match ? match[1] : null;
}

/** Words in a name that say what kind of place it is, checked as whole words, in this order. */
const NAME_KINDS: readonly [RegExp, PlaceKind][] = [
  [/\b(gym|fitness|crossfit|yoga)\b/i, 'gym'],
  [
    /\b(school|academy|elementary|college|university|daycare|preschool)\b/i,
    'school',
  ],
  [/\b(office|work|hq)\b/i, 'work'],
  [/\b(cafe|café|coffee|starbucks)\b/i, 'cafe'],
  [/\b(restaurant|grill|diner|pizza|pizzeria|bistro|kitchen)\b/i, 'food'],
  [
    /\b(store|shop|market|mart|supermarket|grocery|mall|target|walmart|costco|depot)\b/i,
    'store',
  ],
  [/\b(park|playground|trail|beach)\b/i, 'park'],
  [/\b(hospital|clinic|doctor|dentist|pharmacy|urgent care)\b/i, 'health'],
  [/\b(church|mosque|temple|synagogue|chapel)\b/i, 'worship'],
  [/\b(library)\b/i, 'library'],
  [/\b(airport)\b/i, 'airport'],
  [/\b(hotel|motel)\b/i, 'hotel'],
  [/\b(gas station)\b/i, 'fuel'],
  [/\b(home|house)\b/i, 'home'],
];

/**
 * The picture a name suggests: a quick name's own, else the kind of place the search found, else a word in the name
 * ("Lincoln Elementary", "Joe's Pizza"), else a pin. The person can always pick another.
 */
export const kindForName = (name: string, category?: string): PlaceKind =>
  QUICK_PLACE_NAMES.find(
    (quick) => quick.name.toLowerCase() === name.trim().toLowerCase(),
  )?.kind ??
  kindForCategory(category) ??
  NAME_KINDS.find(([words]) => words.test(name))?.[1] ??
  'pin';

/** Each picture's name, as the Icon row and the picker say it ("Icon: Store"). */
export const KIND_NAMES: Record<PlaceKind, string> = {
  home: 'Home',
  work: 'Work',
  school: 'School',
  gym: 'Gym',
  store: 'Store',
  food: 'Food',
  cafe: 'Cafe',
  park: 'Park',
  health: 'Health',
  worship: 'Worship',
  library: 'Library',
  airport: 'Airport',
  hotel: 'Hotel',
  fuel: 'Gas',
  pin: 'Pin',
};

/**
 * The picture a place keeps while its name is typed or changed (Dec 30: a picked icon stays when the name changes).
 * One the person picked on this screen always stays. A saved place's picture follows the new name only while it is
 * still the one its old name would bring: one that differs was picked before, so it stays. Nothing extra is saved to
 * tell the two apart, so the place's record and its database rule stay as they are.
 */
export function kindWhileNaming({
  picked,
  savedKind,
  savedName,
  name,
  category,
}: {
  picked: PlaceKind | null;
  savedKind?: PlaceKind;
  savedName?: string;
  name: string;
  category?: string;
}): PlaceKind {
  if (picked) return picked;
  if (savedKind && savedName !== undefined) {
    const wasAutomatic = savedKind === kindForName(savedName, category);
    if (!wasAutomatic || name === savedName) return savedKind;
  }
  return kindForName(name, category);
}

function readFields(record: Record<string, unknown>): PlaceFields | null {
  const { name, kind, lat, lng, radiusM, address } = record;
  return typeof name === 'string' &&
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    typeof radiusM === 'number'
    ? {
        name,
        kind: isKind(kind) ? kind : 'pin',
        lat,
        lng,
        // A place saved smaller by an older version grows to the smallest size (OLDEST_MIN_PLACE_RADIUS_M).
        radiusM: Math.max(radiusM, MIN_PLACE_RADIUS_M),
        address: typeof address === 'string' ? address : '',
      }
    : null;
}

/** A person's `waybi/userPlaces/{uid}` value, newest first; a row the rules would refuse is left out. */
export function readOwnPlaces(value: unknown): OwnPlace[] {
  return Object.entries(asRecord(value))
    .flatMap(([pid, raw]) => {
      const record = asRecord(raw);
      const fields = readFields(record);
      if (!fields) return [];
      return [
        {
          ...fields,
          pid,
          createdAt: Number(record.createdAt) || 0,
          updatedAt: Number(record.updatedAt) || 0,
          circleIds: Object.keys(asRecord(record.circles)),
        },
      ];
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** A circle's `waybi/circlePlaces/{cid}` value, in name order. */
export function readCirclePlaces(cid: string, value: unknown): CirclePlace[] {
  return Object.entries(asRecord(value))
    .flatMap(([pid, raw]) => {
      const record = asRecord(raw);
      const fields = readFields(record);
      const { createdBy, addedByName, updatedBy } = record;
      if (!fields || typeof createdBy !== 'string') return [];
      return [
        {
          ...fields,
          pid,
          cid,
          createdBy,
          addedByName: typeof addedByName === 'string' ? addedByName : '',
          createdAt: Number(record.createdAt) || 0,
          updatedAt: Number(record.updatedAt) || 0,
          updatedBy: typeof updatedBy === 'string' ? updatedBy : createdBy,
        },
      ];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The pids a person turned "People can hear when I'm here" off for, by circle (`waybi/placeQuiet/{uid}`). */
export function readQuiet(value: unknown): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(asRecord(value)).map(([cid, pids]) => [
      cid,
      Object.keys(asRecord(pids)),
    ]),
  );
}

/**
 * Everything Places shows, each place once: the person's own first (their copy is the one they edit), then each
 * circle's places, a place in two circles listing both. Copies are matched by maker and id together, so a copy
 * someone else wrote under the same id stays apart. A copy whose maker has left that circle (the person themselves
 * included, when their own copy no longer lists it) belongs to that circle alone and shows on its own, since anyone
 * there can change it and it can drift from the maker's other copies.
 */
export function mergePlaces(
  uid: string,
  own: OwnPlace[],
  byCircle: CirclePlace[][],
  memberIdsOf: (cid: string) => string[] = () => [],
): VisiblePlace[] {
  const listed = new Set(
    own.flatMap((place) => place.circleIds.map((cid) => `${cid}/${place.pid}`)),
  );
  const mine: VisiblePlace[] = own.map((place) => ({
    ...pickFields(place),
    key: `${uid}/${place.pid}`,
    pid: place.pid,
    createdBy: uid,
    addedByName: null,
    isMine: true,
    isLeft: false,
    circleIds: place.circleIds,
    createdAt: place.createdAt,
  }));
  const shared = byCircle
    .flat()
    .filter(
      (place) =>
        place.createdBy !== uid || !listed.has(`${place.cid}/${place.pid}`),
    )
    .reduce<Map<string, VisiblePlace>>((found, place) => {
      const isLeft =
        place.createdBy === uid ||
        !memberIdsOf(place.cid).includes(place.createdBy);
      const key = `${isLeft ? `${place.cid}:` : ''}${place.createdBy}/${place.pid}`;
      const seen = found.get(key);
      if (seen) {
        seen.circleIds.push(place.cid);
        return found;
      }
      return found.set(key, {
        ...pickFields(place),
        key,
        pid: place.pid,
        createdBy: place.createdBy,
        addedByName: place.addedByName || null,
        isMine: false,
        isLeft,
        circleIds: [place.cid],
        createdAt: place.createdAt,
      });
    }, new Map());
  return [...mine, ...shared.values()];
}

const pickFields = ({
  name,
  kind,
  lat,
  lng,
  radiusM,
  address,
}: PlaceFields) => ({
  name,
  kind,
  lat,
  lng,
  radiusM,
  address,
});

const EARTH_RADIUS_M = 6_371_000;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Meters between two spots along the ground. */
export function distanceM(a: Spot, b: Spot): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) *
      Math.cos(toRadians(b.lat)) *
      Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The place someone standing at a spot is shown with on the map: the smallest that holds them, so overlapping places
 * never both claim one person. Null when they're in none.
 */
export const placeHolding = <T extends PlaceFields>(
  spot: Spot,
  places: T[],
): T | null =>
  places
    .filter((place) => distanceM(spot, place) <= place.radiusM)
    .sort((a, b) => a.radiusM - b.radiusM)[0] ?? null;

/** The places the main map draws: the picked circle's (the person's own among them), or with no circle, their own. */
export const mapPlacesFor = (places: VisiblePlace[], cid: string | null) =>
  cid === null
    ? places.filter((place) => place.isMine)
    : places.filter((place) => place.circleIds.includes(cid));

/** The places a spot is inside, the nearest centre first: what "already a place here" offers. */
export const placesAt = <T extends PlaceFields>(spot: Spot, places: T[]): T[] =>
  places
    .map((place) => ({ place, meters: distanceM(spot, place) }))
    .filter(({ place, meters }) => meters <= place.radiusM)
    .sort((a, b) => a.meters - b.meters)
    .map(({ place }) => place);

type SaveInput = {
  uid: string;
  pid: string;
  fields: PlaceFields;
  /** The circles the person's copy listed before this save (none for a new place). */
  circlesBefore: string[];
  /** The circles it should be in after; any the person isn't in are dropped. */
  circlesAfter: string[];
  /** The circles the person is in now (`waybi/userCircles`): no path a rule guards by membership is written for others. */
  myCircleIds: string[];
  /** Circles that already hold a copy of this place (one the person left there before and has come back to). */
  circlesWithCopy: string[];
  /** The maker's name as their circles know it, kept on each circle's new copy. */
  addedByName: string;
  isNew: boolean;
  /** The database's server timestamp placeholder. */
  stamp: unknown;
};

const fieldWrites = (prefix: string, values: Record<string, unknown>) =>
  Object.entries(values).map(([key, value]) => [`${prefix}/${key}`, value]);

/**
 * Saving a place of the person's own: their copy; a whole copy in each circle it joins, or only the fields where the
 * circle already has one; the changed fields in each circle it stays in (who added it and when stay as they were);
 * and removal from the circles it left. A circle the person is no longer in only loses its line on their copy, since
 * the rules refuse anything else there.
 */
export function savePlaceWrites(input: SaveInput): Writes {
  const { uid, pid, fields, myCircleIds, stamp } = input;
  const isMember = (cid: string) => myCircleIds.includes(cid);
  const before = input.circlesBefore;
  const after = input.circlesAfter.filter(isMember);
  const address = cleanAddress(fields.address);
  // A whole copy leaves out an address it hasn't got; a change writes null, which removes an old one.
  const body = {
    name: fields.name,
    kind: fields.kind,
    lat: fields.lat,
    lng: fields.lng,
    radiusM: clampRadius(fields.radiusM),
    ...(address ? { address } : {}),
  };
  const change = { ...body, address, updatedAt: stamp, updatedBy: uid };
  const ownPath = `userPlaces/${uid}/${pid}`;
  const own = input.isNew
    ? [
        [
          ownPath,
          {
            ...body,
            createdAt: stamp,
            updatedAt: stamp,
            ...(after.length > 0
              ? { circles: Object.fromEntries(after.map((cid) => [cid, true])) }
              : {}),
          },
        ],
      ]
    : [
        ...fieldWrites(ownPath, { ...body, address, updatedAt: stamp }),
        ...after.map((cid) => [`${ownPath}/circles/${cid}`, true]),
        ...before
          .filter((cid) => !after.includes(cid))
          .map((cid) => [`${ownPath}/circles/${cid}`, null]),
      ];
  const joined = after
    .filter((cid) => !before.includes(cid))
    .flatMap((cid) =>
      input.circlesWithCopy.includes(cid)
        ? fieldWrites(`circlePlaces/${cid}/${pid}`, change)
        : [
            [
              `circlePlaces/${cid}/${pid}`,
              {
                ...body,
                createdBy: uid,
                addedByName: input.addedByName,
                createdAt: stamp,
                updatedAt: stamp,
                updatedBy: uid,
              },
            ],
          ],
    );
  const kept = after
    .filter((cid) => before.includes(cid))
    .flatMap((cid) => fieldWrites(`circlePlaces/${cid}/${pid}`, change));
  const removed = before
    .filter((cid) => !after.includes(cid) && isMember(cid))
    .map((cid) => [`circlePlaces/${cid}/${pid}`, null]);
  return Object.fromEntries([...own, ...joined, ...kept, ...removed]);
}

/** Deleting one of the person's own places: their copy, and the copy in every circle it is in that they're still in. */
export const removePlaceWrites = (
  uid: string,
  pid: string,
  circleIds: string[],
  myCircleIds: string[],
): Writes => ({
  [`userPlaces/${uid}/${pid}`]: null,
  ...Object.fromEntries(
    circleIds
      .filter((cid) => myCircleIds.includes(cid))
      .map((cid) => [`circlePlaces/${cid}/${pid}`, null]),
  ),
});

/** A member changing a place its maker left with the circle: only the fields, signed by them. */
export const editLeftPlaceWrites = (
  uid: string,
  cid: string,
  pid: string,
  fields: PlaceFields,
  stamp: unknown,
): Writes => ({
  [`circlePlaces/${cid}/${pid}/name`]: fields.name,
  [`circlePlaces/${cid}/${pid}/kind`]: fields.kind,
  [`circlePlaces/${cid}/${pid}/lat`]: fields.lat,
  [`circlePlaces/${cid}/${pid}/lng`]: fields.lng,
  [`circlePlaces/${cid}/${pid}/radiusM`]: clampRadius(fields.radiusM),
  [`circlePlaces/${cid}/${pid}/address`]: cleanAddress(fields.address),
  [`circlePlaces/${cid}/${pid}/updatedAt`]: stamp,
  [`circlePlaces/${cid}/${pid}/updatedBy`]: uid,
});

/**
 * What leaving a circle does to places, sent with the leave itself: the person's own places stop listing it, their
 * quiet switches there go, and with "Take them with me" the circle's copies of their places go too. With "Leave them
 * with the circle" those copies stay, and anyone still there can change them.
 */
export function leavePlacesWrites(
  uid: string,
  cid: string,
  own: OwnPlace[],
  choice: 'leave' | 'take',
): Writes {
  const inCircle = own.filter((place) => place.circleIds.includes(cid));
  return {
    ...Object.fromEntries(
      inCircle.map((place) => [
        `userPlaces/${uid}/${place.pid}/circles/${cid}`,
        null,
      ]),
    ),
    ...(choice === 'take'
      ? Object.fromEntries(
          inCircle.map((place) => [`circlePlaces/${cid}/${place.pid}`, null]),
        )
      : {}),
    [`placeQuiet/${uid}/${cid}`]: null,
  };
}

/** Whether this person may rename, move or resize a place in a circle: its maker, or anyone once the maker has left it there. */
export const canChangePlace = (
  uid: string,
  place: VisiblePlace,
  memberIds: string[],
) => place.createdBy === uid || !memberIds.includes(place.createdBy);

/** "Home", "Home and Work", "Home, Work and Gym", "Home, Work and 3 more": names for one line of copy. */
export function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

/** The person's own places that are in this circle, which leaving it asks about. */
export const ownPlacesIn = (own: OwnPlace[], cid: string) =>
  own.filter((place) => place.circleIds.includes(cid));
/**
 * The person's circles that already hold their copy of a place, so saving there changes fields rather than writing a
 * whole copy. `goneFrom` names a circle whose copy was just removed but may still be in the last read (Undo).
 */
export const circlesWithOwnCopy = (
  byCircle: Record<string, CirclePlace[]>,
  myCircleIds: string[],
  pid: string,
  uid: string,
  goneFrom?: string,
) =>
  myCircleIds.filter(
    (cid) =>
      cid !== goneFrom &&
      (byCircle[cid] ?? []).some(
        (copy) => copy.pid === pid && copy.createdBy === uid,
      ),
  );
