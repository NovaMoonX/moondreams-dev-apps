import { pricePerUnit, type PricePerUnit } from '@/lib/compare/price';
import type { CompareCandidate, CompareFact } from '@/lib/compare/types';
import { getDayCount } from '@/utils/dateRangeUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import { toWebLink } from '@/utils/urlUtils';
import type {
  StayIdeaDetails,
  TripIdea,
  TripSpace,
} from '@apps/waypoint/types';

const DAY_MS = 86_400_000;

export const STAY_FACT_KEYS = [
  'sleeps',
  'bedrooms',
  'beds',
  'bathrooms',
] as const;
export type StayFactKey = (typeof STAY_FACT_KEYS)[number];

export const STAY_FACT_LABELS: Record<StayFactKey, string> = {
  sleeps: 'Sleeps',
  bedrooms: 'Bedrooms',
  beds: 'Beds',
  bathrooms: 'Bathrooms',
};

const WEEKDAY_FORMAT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  timeZone: 'UTC',
});

export const emptyStayCandidate = (
  linkUrl: string | null,
): CompareCandidate => ({
  linkUrl,
  priceMinor: null,
  pricePeriod: null,
  currency: null,
  facts: {},
  location: null,
  marks: {},
  isShortlisted: false,
  pickedAt: null,
});

export const emptyStay = (linkUrl: string | null): StayIdeaDetails => ({
  candidate: emptyStayCandidate(linkUrl),
  firstNightIndex: null,
  lastNightIndex: null,
});

export const getTripNightCount = (trip: TripSpace) =>
  Math.max(1, getDayCount(trip.startDate, trip.endDate) - 1);

/** The nights a stay idea covers, clamped to the trip's current nights (the dates may have moved since). */
export function getStayNights(trip: TripSpace, stay: StayIdeaDetails) {
  const tripNights = getTripNightCount(trip);
  const first = Math.min(
    Math.max(stay.firstNightIndex ?? 0, 0),
    tripNights - 1,
  );
  const last = Math.min(
    Math.max(stay.lastNightIndex ?? tripNights - 1, first),
    tripNights - 1,
  );
  return {
    first,
    last,
    count: last - first + 1,
    isAll: first === 0 && last === tripNights - 1,
  };
}

const weekdayOf = (trip: TripSpace, dayIndex: number) =>
  WEEKDAY_FORMAT.format(new Date(trip.startDate + dayIndex * DAY_MS));

export const getNightOptionLabel = (trip: TripSpace, nightIndex: number) =>
  `${weekdayOf(trip, nightIndex)} night`;

export const getNightPhrase = (count: number) =>
  `${count} ${count === 1 ? 'night' : 'nights'}`;

/** "All 4 nights", "Both nights" or "1 night" for the whole trip. */
export const getAllNightsLabel = (count: number) =>
  count === 1 ? '1 night' : count === 2 ? 'Both nights' : `All ${count} nights`;

/** The whole trip's nights, "Fri night" for one night, or "Fri to Sun" for a part of the trip. */
export function getStayNightsLabel(trip: TripSpace, stay: StayIdeaDetails) {
  const { first, last, count, isAll } = getStayNights(trip, stay);
  if (isAll) return getAllNightsLabel(count);
  if (count === 1) return getNightOptionLabel(trip, first);
  return `${weekdayOf(trip, first)} to ${weekdayOf(trip, last + 1)}`;
}

export const getStayCurrency = (trip: TripSpace, stay: StayIdeaDetails) =>
  stay.candidate.currency ?? trip.defaultCurrency ?? 'USD';

const currencyFormatters = new Map<string, Intl.NumberFormat | null>();

const getCurrencyFormatter = (currency: string) => {
  if (!currencyFormatters.has(currency)) {
    currencyFormatters.set(currency, makeCurrencyFormatter(currency));
  }
  return currencyFormatters.get(currency) ?? null;
};

function makeCurrencyFormatter(currency: string) {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency });
  } catch {
    return null;
  }
}

export function formatStayMoney(minor: number, currency: string) {
  const formatter = currency === 'USD' ? null : getCurrencyFormatter(currency);
  if (formatter === null) return formatCentsShort(minor);
  const text = formatter.format(minor / 100);
  return minor % 100 === 0 ? text.replace(/\.00$/, '') : text;
}

export function getStayPrice(
  trip: TripSpace,
  stay: StayIdeaDetails,
): PricePerUnit | null {
  return pricePerUnit({
    priceMinor: stay.candidate.priceMinor,
    pricePeriod: stay.candidate.pricePeriod,
    units: getStayNights(trip, stay).count,
    sharers: Object.keys(trip.members).length,
  });
}

/** A listing fact as typed: one or two digits. */
export const FACT_PATTERN = /^\d{1,2}$/;

/** The price question's worked rows: a night, the stay's nights, and a night each when several share it. */
export function getStayPriceRows(trip: TripSpace, stay: StayIdeaDetails) {
  const price = getStayPrice(trip, stay);
  if (price === null) return [];
  const currency = getStayCurrency(trip, stay);
  const money = (minor: number) => formatStayMoney(minor, currency);
  const nights = getStayNights(trip, stay).count;
  const people = Object.keys(trip.members).length;
  return [
    { label: 'A night', value: money(price.perUnitMinor) },
    { label: `Total for ${getNightPhrase(nights)}`, value: money(price.totalMinor) },
    ...(people > 1
      ? [{ label: `A night each, for ${people} people`, value: money(price.perUnitEachMinor) }]
      : []),
  ];
}

/** The figure stays are compared on: "$60 a night each", "$180 a night" when one person goes, or "No price yet". */
export function getStayPriceMeta(trip: TripSpace, stay: StayIdeaDetails) {
  const price = getStayPrice(trip, stay);
  if (price === null) return 'No price yet';
  const currency = getStayCurrency(trip, stay);
  return Object.keys(trip.members).length > 1
    ? `${formatStayMoney(price.perUnitEachMinor, currency)} a night each`
    : `${formatStayMoney(price.perUnitMinor, currency)} a night`;
}

/** The sheet's price: "$360 for 2 nights" and the compared figure "$60 a night each for 3". */
export function getStaySheetPrice(trip: TripSpace, stay: StayIdeaDetails) {
  const price = getStayPrice(trip, stay);
  if (price === null) return null;
  const currency = getStayCurrency(trip, stay);
  const money = (minor: number) => formatStayMoney(minor, currency);
  const people = Object.keys(trip.members).length;
  return {
    total: `${money(price.totalMinor)} for ${getNightPhrase(getStayNights(trip, stay).count)}`,
    each:
      people > 1
        ? `${money(price.perUnitEachMinor)} a night each for ${people}`
        : `${money(price.perUnitMinor)} a night`,
  };
}

/** "$60 a night each · Fri to Sun". */
export const getStayRowLine = (trip: TripSpace, stay: StayIdeaDetails) =>
  [getStayPriceMeta(trip, stay), getStayNightsLabel(trip, stay)].join(' · ');

export const getStayFactValue = (
  candidate: CompareCandidate,
  key: StayFactKey,
) => {
  const value = candidate.facts[key]?.value;
  return typeof value === 'number' ? value : null;
};

const count = (value: number, one: string, many: string) =>
  `${value} ${value === 1 ? one : many}`;

/** "Sleeps 6 · 3 bedrooms · 2 baths", or null when none is known. */
export function getStayFactsLine(candidate: CompareCandidate) {
  const sleeps = getStayFactValue(candidate, 'sleeps');
  const bedrooms = getStayFactValue(candidate, 'bedrooms');
  const beds = getStayFactValue(candidate, 'beds');
  const bathrooms = getStayFactValue(candidate, 'bathrooms');
  const parts = [
    sleeps === null ? null : `Sleeps ${sleeps}`,
    bedrooms === null ? null : count(bedrooms, 'bedroom', 'bedrooms'),
    beds === null ? null : count(beds, 'bed', 'beds'),
    bathrooms === null ? null : count(bathrooms, 'bath', 'baths'),
  ].filter((part): part is string => part !== null);
  return parts.length === 0 ? null : parts.join(' · ');
}

/** The typed facts after an edit: an unchanged fact keeps who typed it and when, a new or changed one is the editor's. */
export function applyTypedFacts(
  previous: CompareCandidate['facts'],
  values: Record<StayFactKey, number | null>,
  uid: string,
  now: number,
): Record<string, CompareFact> {
  const kept = Object.fromEntries(
    Object.entries(previous).filter(
      ([key]) => !(STAY_FACT_KEYS as readonly string[]).includes(key),
    ),
  );
  const typed = Object.fromEntries(
    STAY_FACT_KEYS.flatMap((key): [string, CompareFact][] => {
      const value = values[key];
      if (value === null) return [];
      const before = previous[key];
      return [
        [
          key,
          before !== undefined && before.value === value
            ? before
            : {
                value,
                source: {
                  kind: 'TYPED',
                  byUid: uid,
                  at: now,
                  isConfirmed: true,
                },
              },
        ],
      ];
    }),
  );
  return { ...kept, ...typed };
}

/** The uid that typed the stay's facts, when one person typed all of them. */
export function getFactsTypedBy(candidate: CompareCandidate) {
  const sources = Object.values(candidate.facts).map((fact) => fact.source);
  const uids = new Set(
    sources.flatMap((source) =>
      source.kind === 'TYPED' && source.byUid ? [source.byUid] : [],
    ),
  );
  return sources.length > 0 &&
    uids.size === 1 &&
    sources.every((source) => source.kind === 'TYPED')
    ? [...uids][0]
    : null;
}

const KNOWN_SITES: Record<string, string> = {
  airbnb: 'Airbnb',
  vrbo: 'Vrbo',
  booking: 'Booking.com',
  hotels: 'Hotels.com',
  expedia: 'Expedia',
};

/** "Airbnb" for a listing site people know, otherwise the link's host without "www."; null when the link isn't one. */
export function getListingSite(linkUrl: string | null) {
  const link = linkUrl === null ? null : toWebLink(linkUrl);
  const host = link === null ? null : new URL(link).hostname;
  if (!host) return null;
  const bare = host.replace(/^www\./i, '');
  const name = bare.split('.').find((part) => part in KNOWN_SITES);
  return name === undefined ? bare : KNOWN_SITES[name];
}

/** Most votes first, then the lowest price a night each (no price last), then newest. */
export const sortStayIdeas = (trip: TripSpace, ideas: TripIdea[]) => {
  const priceOf = (idea: TripIdea) =>
    (idea.stay === null
      ? null
      : getStayPrice(trip, idea.stay)?.perUnitEachMinor) ??
    Number.POSITIVE_INFINITY;
  return [...ideas].sort(
    (a, b) =>
      b.voterUids.length - a.voterUids.length ||
      (priceOf(a) === priceOf(b) ? 0 : priceOf(a) < priceOf(b) ? -1 : 1) ||
      b.createdAt - a.createdAt,
  );
};
