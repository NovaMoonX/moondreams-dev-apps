// Generated from src/apps/runway/engine/comingDays.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { LOOKAHEAD_MONTHS } from './engineConstants.js';
import type {
  BillVersion,
  DayOverrideSealed,
  MoneyRange,
  OpenVersion,
  Pairing,
  PayLineVersion,
  PlanItemDoc,
  SourceVersion,
  Stance,
} from '../runwayTypes.js';

import { addUtcMonths, DAY_MS, toDayKey } from './dates.js';
import { percentOf } from './money.js';
import { resolveCurrentOrNext, resolveVersion } from './resolve.js';
import { effectiveStance, pick } from './stance.js';
import { occurrences } from './schedule.js';

export interface ComingDay {
  dayKey: string;
  payLineId: string;
  sourceId: string | null;
  on: number;
  sourceName: string | null;
  payLineName: string;
  amount: MoneyRange;
  /** The pay line's own stance; null means the plan's applies. */
  stanceOverride: Stance | null;
  /** The person kept this one-time pay free of the plan's shares. */
  isKeptFree?: boolean;
  /** No bill, envelope or goal share counts on it unless the item names this pay: it is kept free, or its pay-first rows take all of it. */
  carriesNoShares?: boolean;
}

/** Whether pay-first rows take all of a pay, even at the top of its range: 100% of it, or set amounts that add up to its top. "The rest" is left out, since it only takes what other rows leave. */
export function takesWholePay(
  pairings: readonly Pairing[],
  amount: MoneyRange,
): boolean {
  const exactCents = pairings.reduce(
    (total, { amount: entry }) =>
      total + (entry.kind === 'exact' ? entry.cents : 0),
    0,
  );
  const dayBps = pairings.reduce(
    (total, { amount: entry }) =>
      total +
      (entry.kind === 'percent' && entry.of === 'dayMoney' ? entry.bps : 0),
    0,
  );
  const result =
    pairings.length > 0 &&
    (dayBps >= 10_000 ||
      exactCents + percentOf(amount.highCents, dayBps) >= amount.highCents);
  return result;
}

const getPaySet = (
  payLine: readonly Pairing[],
  source: readonly Pairing[] | undefined,
) => (payLine.length > 0 ? payLine : (source ?? []));

/** Each income day's own pay-first set, by day key, for the days that have one. */
export function getDayPairingMap(
  days: readonly {
    id: string;
    override: { pairings: Pairing[] | null } | null;
  }[],
): Map<string, readonly Pairing[]> {
  const result = new Map(
    days.flatMap((day) =>
      day.override?.pairings ? [[day.id, day.override.pairings] as const] : [],
    ),
  );
  return result;
}

/**
 * Coming days with each day's own pay-first set applied where it has one, which can take the whole pay
 * or give it back. When no day is left to carry shares, every day carries them again, so bills and
 * envelopes show as short instead of silently asking no pay at all.
 */
export function withDayPairings<D extends ComingDay>(
  days: readonly D[],
  dayPairings: ReadonlyMap<string, readonly Pairing[] | null> = new Map(),
): D[] {
  const applied = days.map((day) => {
    const own = dayPairings.get(day.dayKey) ?? null;
    if (own === null) return day;
    const carriesNoShares =
      day.isKeptFree === true || takesWholePay(own, day.amount);
    return carriesNoShares === (day.carriesNoShares === true)
      ? day
      : { ...day, carriesNoShares };
  });
  return withAllCarryGuard(applied);
}

/** Only a one-time pay can be kept free; a repeating one that was written so still carries shares. */
export const isKeptFreePay = (payload: {
  isKeptFree?: boolean | null;
  schedule: { kind: string };
}) => payload.isKeptFree === true && payload.schedule.kind === 'once';

/** When every one of these would carry no shares, none does, so bills show as short instead of asking no pay at all. */
export function withAllCarryGuard<T extends { carriesNoShares?: boolean }>(
  items: readonly T[],
): T[] {
  const result =
    items.length > 0 && items.every((item) => item.carriesNoShares === true)
      ? items.map((item) => ({ ...item, carriesNoShares: false }))
      : [...items];
  return result;
}

const isPayLine = (version: OpenVersion): version is PayLineVersion =>
  version.kind === 'payLine';
const isSource = (version: OpenVersion): version is SourceVersion =>
  version.kind === 'source';
const isBill = (version: OpenVersion): version is BillVersion =>
  version.kind === 'bill';

/**
 * Splits `from`..`to` where an item's version in force can change, so a schedule that changes from a
 * date ahead applies from that date and the old one stops the day before.
 */
function getSegments(
  versions: readonly { effectiveFrom: number; effectiveUntil: number | null }[],
  from: number,
  to: number,
) {
  const starts = [
    ...new Set([
      from,
      ...versions
        .flatMap((entry) => [entry.effectiveFrom, entry.effectiveUntil])
        .filter(
          (date): date is number => date !== null && date > from && date <= to,
        ),
    ]),
  ].sort((a, b) => a - b);
  const result = starts.map((start, index) => ({
    start,
    end: index + 1 < starts.length ? starts[index + 1] - DAY_MS : to,
  }));
  return result;
}

/**
 * The income days from `today` through `LOOKAHEAD_MONTHS` ahead (or `until`), computed from each pay
 * line's schedule and never stored. Each day takes its amount from the version in force on that date.
 */
export function buildComingDays(
  items: readonly PlanItemDoc[],
  versions: readonly OpenVersion[],
  today: number,
  from: number = today,
  until: number = addUtcMonths(today, LOOKAHEAD_MONTHS),
): ComingDay[] {
  const payLineVersions = versions.filter(isPayLine);
  const sourceVersions = versions.filter(isSource);
  const result = items
    .filter((item) => item.kind === 'payLine' && item.archivedAt === null)
    .flatMap((item) => {
      const own = payLineVersions.filter((entry) => entry.itemId === item.id);
      const lastDay =
        item.endedAt === null ? until : Math.min(until, item.endedAt);
      const sourceName =
        item.parentId === null
          ? null
          : (resolveCurrentOrNext(sourceVersions, item.parentId, from)?.payload
              .name ?? null);
      return getSegments(own, from, lastDay).flatMap(({ start, end }) => {
        const scheduled = resolveCurrentOrNext(own, item.id, start);
        if (!scheduled) return [];
        return occurrences(
          scheduled.payload.schedule,
          scheduled.payload.ending,
          start,
          end,
        ).map((on): ComingDay => {
          const inForce = resolveVersion(own, item.id, on) ?? scheduled;
          return {
            dayKey: toDayKey(item.id, on),
            payLineId: item.id,
            sourceId: item.parentId,
            on,
            sourceName,
            payLineName: inForce.payload.name,
            amount: inForce.payload.amount,
            stanceOverride: inForce.payload.stanceOverride ?? null,
            isKeptFree: isKeptFreePay(inForce.payload),
            carriesNoShares:
              isKeptFreePay(inForce.payload) ||
              takesWholePay(
                getPaySet(
                  inForce.payload.pairings,
                  item.parentId === null
                    ? undefined
                    : resolveCurrentOrNext(sourceVersions, item.parentId, on)
                        ?.payload.pairings,
                ),
                inForce.payload.amount,
              ),
          };
        });
      });
    })
    .sort(
      (a, b) =>
        a.on - b.on || (a.dayKey < b.dayKey ? -1 : a.dayKey > b.dayKey ? 1 : 0),
    );
  return result;
}

/**
 * The coming days carried on to the latest of `dates` when it is past the lookahead, so what is left
 * toward a far date is split over every pay through it. Otherwise the days given, unchanged.
 */
export function extendComingDays<D extends ComingDay>(
  days: readonly D[],
  items: readonly PlanItemDoc[],
  versions: readonly OpenVersion[],
  today: number,
  dates: readonly (number | null)[],
  dayPairings: ReadonlyMap<string, readonly Pairing[] | null> = new Map(),
): readonly (D | ComingDay)[] {
  const listedUntil = addUtcMonths(today, LOOKAHEAD_MONTHS);
  const through = Math.max(listedUntil, ...dates.map((date) => date ?? 0));
  if (through === listedUntil) return days;
  const later = buildComingDays(
    items,
    versions,
    today,
    listedUntil + DAY_MS,
    through,
  );
  return [...days, ...withDayPairings(later, dayPairings)];
}

const oneTimeCache = new WeakMap<object, ReadonlySet<string>>();

/** The pay lines that pay once (a freelance payment, a bonus), by id, one set per list of versions. */
export function getOneTimePayLineIds(
  versions: readonly OpenVersion[],
): ReadonlySet<string> {
  const known = oneTimeCache.get(versions);
  if (known) return known;
  const result = new Set(
    versions
      .filter(isPayLine)
      .filter((version) => version.payload.schedule.kind === 'once')
      .map((version) => version.itemId),
  );
  oneTimeCache.set(versions, result);
  return result;
}

const pairedCache = new WeakMap<
  object,
  {
    versions: object;
    openDays: object;
    stance: Stance;
    result: Map<string, Record<string, number>>;
  }
>();

/**
 * What each coming pay's "pay these first" set asks of each bill, by bill id and then day key: the
 * day's own set, else its pay line's, else its source's. Only a fixed figure or a share of the
 * day's money or of the bill (at its high end) is known ahead, counted only as far as the day's money
 * reaches once its other pairings have theirs; a share of what remains or the rest of the day is left out.
 * A bill share reads the bill's version on the pay day, not its payment's due day, so a change dated
 * between the two is seen a pay late; the draft itself reads the payment.
 */
export function getPairedByBill(
  versions: readonly OpenVersion[],
  openDays: readonly {
    id: string;
    override: Pick<DayOverrideSealed, 'pairings'>;
  }[],
  days: readonly ComingDay[],
  stance: Stance,
): Map<string, Record<string, number>> {
  const known = pairedCache.get(days);
  if (
    known &&
    known.versions === versions &&
    known.openDays === openDays &&
    known.stance === stance
  )
    return known.result;
  const payLines = versions.filter(isPayLine);
  const sources = versions.filter(isSource);
  const bills = versions.filter(isBill);
  const overrides = new Map(
    openDays.map((day) => [day.id, day.override.pairings]),
  );
  const pairingsOf = (day: ComingDay): readonly Pairing[] => {
    const own = overrides.get(day.dayKey);
    if (own) return own;
    const line =
      resolveCurrentOrNext(payLines, day.payLineId, day.on)?.payload.pairings ??
      [];
    if (line.length > 0 || day.sourceId === null) return line;
    return (
      resolveCurrentOrNext(sources, day.sourceId, day.on)?.payload.pairings ??
      []
    );
  };
  const result = days.reduce((acc, day) => {
    const money = pick(
      effectiveStance(stance, day.stanceOverride),
      day.amount,
      'income',
    );
    const asks = pairingsOf(day).map(({ targetItemId, amount }) => ({
      targetItemId,
      cents:
        amount.kind === 'exact'
          ? amount.cents
          : amount.kind === 'percent' && amount.of === 'dayMoney'
            ? percentOf(money, amount.bps)
            : amount.kind === 'billShare'
              ? percentOf(
                  resolveCurrentOrNext(bills, targetItemId, day.on)?.payload
                    .amount.highCents ?? 0,
                  amount.bps,
                )
              : null,
    }));
    const asked = asks.reduce((sum, ask) => sum + (ask.cents ?? 0), 0);
    asks.forEach(({ targetItemId, cents }) => {
      if (cents === null || acc.get(targetItemId)?.[day.dayKey] !== undefined)
        return;
      const fundable = Math.min(cents, Math.max(0, money - (asked - cents)));
      acc.set(targetItemId, {
        ...acc.get(targetItemId),
        [day.dayKey]: fundable,
      });
    });
    return acc;
  }, new Map<string, Record<string, number>>());
  pairedCache.set(days, { versions, openDays, stance, result });
  return result;
}

/** A day that has a document, described from the plan as it stood on its date; null when its pay line no longer resolves. */
export function describeDay(
  versions: readonly OpenVersion[],
  day: { payLineId: string; sourceId: string | null; expectedOn: number },
): ComingDay | null {
  const payLine = resolveCurrentOrNext(
    versions.filter(isPayLine),
    day.payLineId,
    day.expectedOn,
  );
  if (!payLine) return null;
  const sourceVersion =
    day.sourceId === null
      ? null
      : resolveCurrentOrNext(
          versions.filter(isSource),
          day.sourceId,
          day.expectedOn,
        );
  const result: ComingDay = {
    dayKey: toDayKey(day.payLineId, day.expectedOn),
    payLineId: day.payLineId,
    sourceId: day.sourceId,
    on: day.expectedOn,
    sourceName: sourceVersion?.payload.name ?? null,
    payLineName: payLine.payload.name,
    amount: payLine.payload.amount,
    stanceOverride: payLine.payload.stanceOverride ?? null,
    isKeptFree: isKeptFreePay(payLine.payload),
    carriesNoShares:
      isKeptFreePay(payLine.payload) ||
      takesWholePay(
        getPaySet(payLine.payload.pairings, sourceVersion?.payload.pairings),
        payLine.payload.amount,
      ),
  };
  return result;
}
