// Generated from src/apps/runway/engine/depositDays.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { buildComingDays, describeDay, type ComingDay } from './comingDays.js';
import { getRecordChain, toSplit, type EffectiveSplit } from './correct.js';
import { DAY_MS } from './dates.js';
import { OVERDUE_DAYS } from './engineConstants.js';
import type { DepositDay } from './matching.js';
import type {
  DayStatus,
  MoneyRange,
  OpenDay,
  OpenRecord,
  OpenVersion,
  PlanItemDoc,
} from '../runwayTypes.js';

export type ListedStatus = 'coming' | DayStatus;

export interface ListedDay extends ComingDay {
  status: ListedStatus;
  isOverdue: boolean;
  arrivedOn: number | null;
}

const toSet = (key: string) => new Set(key === '' ? [] : key.split(','));

/** Days from the last weeks that passed without being confirmed or marked, still waiting for the person. */
export const buildOverdueDays = (
  items: readonly PlanItemDoc[],
  versions: readonly OpenVersion[],
  today: number,
  settled: ReadonlySet<string>,
) =>
  buildComingDays(items, versions, today, today - OVERDUE_DAYS * DAY_MS).filter(
    (day) => day.on < today && !settled.has(day.dayKey),
  );

/**
 * Every income day the Days list shows: the ones still to settle (coming, changed, overdue and not
 * arrived) in date order, and the confirmed ones, newest first.
 */
export const getListedDays = (
  items: readonly PlanItemDoc[],
  versions: readonly OpenVersion[],
  today: number,
  openDays: readonly OpenDay[],
) => {
  const byId = new Map(openDays.map((day) => [day.id, day]));
  const settled = toSet(
    openDays
      .filter((day) => day.status !== 'draft')
      .map((day) => day.id)
      .join(','),
  );
  const toListed = (day: ComingDay): ListedDay => {
    const doc = byId.get(day.dayKey);
    return {
      ...day,
      status: doc?.status ?? 'coming',
      isOverdue: day.on < today,
      arrivedOn: doc?.arrivedOn ?? null,
    };
  };
  const waiting = [
    ...buildOverdueDays(items, versions, today, settled),
    ...buildComingDays(items, versions, today).filter(
      (day) => !settled.has(day.dayKey),
    ),
  ].map(toListed);
  const fromDocs = (status: DayStatus, since: number) =>
    openDays
      .filter((doc) => doc.status === status && doc.expectedOn >= since)
      .flatMap((doc) => {
        const described = describeDay(versions, {
          payLineId: doc.payLineId,
          sourceId: doc.sourceId,
          expectedOn: doc.expectedOn,
        });
        return described ? [toListed(described)] : [];
      });
  const notArrived = fromDocs('notArrived', today - OVERDUE_DAYS * DAY_MS);
  const open = [...waiting, ...notArrived].sort(
    (a, b) =>
      a.on - b.on || (a.dayKey < b.dayKey ? -1 : a.dayKey > b.dayKey ? 1 : 0),
  );
  const confirmed = fromDocs('confirmed', 0).sort(
    (a, b) => b.on - a.on || (a.dayKey < b.dayKey ? -1 : 1),
  );
  return { open, confirmed };
};

export type ListedDays = ReturnType<typeof getListedDays>;

export const toChainsByDay = (records: readonly OpenRecord[]) => {
  const byDay = records.reduce<Map<string, OpenRecord[]>>((acc, record) => {
    acc.set(record.dayId, [...(acc.get(record.dayId) ?? []), record]);
    return acc;
  }, new Map());
  const result = new Map(
    [...byDay].map(([dayId, group]) => [dayId, getRecordChain(group)]),
  );
  return result;
};

export const toSplitsByDay = (chains: ReturnType<typeof toChainsByDay>) => {
  const result = new Map(
    [...chains].flatMap(([dayId, chain]) =>
      chain.length === 0 ? [] : [[dayId, toSplit(chain[chain.length - 1])]],
    ),
  );
  return result;
};

/** The income days a deposit may be: those still to settle and the confirmed ones whose records are read, the latter at the amount they stand on now. */
export const getDepositDays = (
  listed: ListedDays,
  splits: ReadonlyMap<string, EffectiveSplit>,
): DepositDay[] => {
  const toDay = (day: ListedDay, amount: MoneyRange): DepositDay => ({
    dayKey: day.dayKey,
    expectedOn: day.on,
    arrivedOn: day.arrivedOn,
    amount,
    payLineId: day.payLineId,
  });
  return [
    ...listed.open.flatMap((day) =>
      day.status === 'notArrived' ? [] : [toDay(day, day.amount)],
    ),
    ...listed.confirmed.flatMap((day) => {
      const split = splits.get(day.dayKey);
      return split === undefined
        ? []
        : [
            toDay(day, {
              lowCents: split.arrivedCents,
              highCents: split.arrivedCents,
            }),
          ];
    }),
  ];
};
