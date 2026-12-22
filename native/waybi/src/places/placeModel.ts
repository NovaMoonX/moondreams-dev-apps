// What a place is and how saving, removing and leaving change the database. No Firebase here, so the checks can run
// it with plain Node; `src/data/places.ts` sends what these build in one multi-path update.

/** How big a place is: the stops the size slider labels, and the range it slides over (Android wants 100 m or more). */
export const PLACE_SIZE_STOPS = [
  { label: 'Building', meters: 100 },
  { label: 'Block', meters: 150 },
  { label: 'Neighborhood', meters: 300 },
  { label: 'Big area', meters: 500 },
] as const;
export const MIN_PLACE_RADIUS_M = 100;
export const MAX_PLACE_RADIUS_M = 500;
export const DEFAULT_PLACE_RADIUS_M = 150;

export const PLACE_NAME_LIMIT = 40;
/** The design holds about 8 places a circle; these keep a list readable and a phone's watched places within reach. */
export const MAX_PLACES_PER_CIRCLE = 25;
export const MAX_OWN_PLACES = 50;

/** The picture a place's row shows. */
export const PLACE_KINDS = ['home', 'work', 'school', 'gym', 'pin'] as const;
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
};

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
  pid: string;
  createdBy: string;
  addedByName: string | null;
  isMine: boolean;
  circleIds: string[];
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

/** A size in range, whole meters, landing on a labeled stop when it is within 12 m of one. */
export function settleRadius(meters: number): number {
  const inRange = Math.round(
    clamp(meters, MIN_PLACE_RADIUS_M, MAX_PLACE_RADIUS_M),
  );
  const near = PLACE_SIZE_STOPS.find(
    (stop) => Math.abs(stop.meters - inRange) <= 12,
  );
  return near ? near.meters : inRange;
}

/** The label of the stop a size sits on, or null between stops. */
export const sizeLabel = (meters: number) =>
  PLACE_SIZE_STOPS.find((stop) => stop.meters === meters)?.label ?? null;

/** A typed name, tidied, or null when nothing is left. */
export function cleanPlaceName(value: string): string | null {
  const name = value.replace(/\s+/g, ' ').trim().slice(0, PLACE_NAME_LIMIT);
  return name === '' ? null : name;
}

/** The picture a name suggests: a quick name's own, else a pin. */
export const kindForName = (name: string): PlaceKind =>
  QUICK_PLACE_NAMES.find(
    (quick) => quick.name.toLowerCase() === name.trim().toLowerCase(),
  )?.kind ?? 'pin';

function readFields(record: Record<string, unknown>): PlaceFields | null {
  const { name, kind, lat, lng, radiusM } = record;
  return typeof name === 'string' &&
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    typeof radiusM === 'number'
    ? { name, kind: isKind(kind) ? kind : 'pin', lat, lng, radiusM }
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
 * circle's places that aren't theirs, a place in two circles listing both. A circle's copy of the person's own place
 * that they left there earlier stays the circle's, so it shows as the circle's.
 */
export function mergePlaces(
  uid: string,
  own: OwnPlace[],
  byCircle: CirclePlace[][],
): VisiblePlace[] {
  const ownIds = new Set(own.map((place) => place.pid));
  const mine: VisiblePlace[] = own.map((place) => ({
    ...pickFields(place),
    pid: place.pid,
    createdBy: uid,
    addedByName: null,
    isMine: true,
    circleIds: place.circleIds,
  }));
  const shared = byCircle
    .flat()
    .filter((place) => !ownIds.has(place.pid))
    .reduce<Map<string, VisiblePlace>>((found, place) => {
      const seen = found.get(place.pid);
      if (seen) {
        seen.circleIds.push(place.cid);
        return found;
      }
      return found.set(place.pid, {
        ...pickFields(place),
        pid: place.pid,
        createdBy: place.createdBy,
        addedByName: place.addedByName || null,
        isMine: false,
        circleIds: [place.cid],
      });
    }, new Map());
  return [...mine, ...shared.values()];
}

const pickFields = ({ name, kind, lat, lng, radiusM }: PlaceFields) => ({
  name,
  kind,
  lat,
  lng,
  radiusM,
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
  /** The circles the place was in before this save (none for a new place). */
  circlesBefore: string[];
  circlesAfter: string[];
  /** The maker's name as their circles know it, kept on each circle's copy. */
  addedByName: string;
  isNew: boolean;
  /** The database's server timestamp placeholder. */
  stamp: unknown;
};

/**
 * Saving a place of the person's own: their copy, a whole copy in each circle it joins, the changed fields in each
 * circle it stays in (who added it and when stay as they were), and removal from the circles it left. Members' quiet switches for a removed circle copy
 * are theirs to clear, so they stay; the rules refuse a new one once the copy is gone.
 */
export function savePlaceWrites(input: SaveInput): Writes {
  const { uid, pid, fields, circlesBefore, circlesAfter, stamp } = input;
  const body = {
    name: fields.name,
    kind: fields.kind,
    lat: fields.lat,
    lng: fields.lng,
    radiusM: settleRadius(fields.radiusM),
  };
  const own = input.isNew
    ? {
        [`userPlaces/${uid}/${pid}`]: {
          ...body,
          createdAt: stamp,
          updatedAt: stamp,
          ...(circlesAfter.length > 0
            ? {
                circles: Object.fromEntries(
                  circlesAfter.map((cid) => [cid, true]),
                ),
              }
            : {}),
        },
      }
    : {
        ...Object.fromEntries(
          Object.entries(body).map(([key, value]) => [
            `userPlaces/${uid}/${pid}/${key}`,
            value,
          ]),
        ),
        [`userPlaces/${uid}/${pid}/updatedAt`]: stamp,
        ...Object.fromEntries(
          circlesAfter.map((cid) => [
            `userPlaces/${uid}/${pid}/circles/${cid}`,
            true,
          ]),
        ),
        ...Object.fromEntries(
          circlesBefore
            .filter((cid) => !circlesAfter.includes(cid))
            .map((cid) => [`userPlaces/${uid}/${pid}/circles/${cid}`, null]),
        ),
      };
  const added = circlesAfter
    .filter((cid) => !circlesBefore.includes(cid))
    .map((cid) => [
      `circlePlaces/${cid}/${pid}`,
      {
        ...body,
        createdBy: uid,
        addedByName: input.addedByName,
        createdAt: stamp,
        updatedAt: stamp,
        updatedBy: uid,
      },
    ]);
  const kept = circlesAfter
    .filter((cid) => circlesBefore.includes(cid))
    .flatMap((cid) =>
      Object.entries({ ...body, updatedAt: stamp, updatedBy: uid }).map(
        ([key, value]) => [`circlePlaces/${cid}/${pid}/${key}`, value],
      ),
    );
  const removed = circlesBefore
    .filter((cid) => !circlesAfter.includes(cid))
    .map((cid) => [`circlePlaces/${cid}/${pid}`, null]);
  return { ...own, ...Object.fromEntries([...added, ...kept, ...removed]) };
}

/** Deleting one of the person's own places: their copy and every circle's copy go together. */
export const removePlaceWrites = (
  uid: string,
  pid: string,
  circleIds: string[],
): Writes => ({
  [`userPlaces/${uid}/${pid}`]: null,
  ...Object.fromEntries(
    circleIds.map((cid) => [`circlePlaces/${cid}/${pid}`, null]),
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
  [`circlePlaces/${cid}/${pid}/radiusM`]: settleRadius(fields.radiusM),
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
