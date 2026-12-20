// Generated from src/apps/runway/engine/refill.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type {
  Cents,
  FundingRule,
  OpenRecord,
  RefillBelow,
} from '../runwayTypes.js';
import type { ComingDay } from './comingDays.js';
import { selectRuleDays } from './schedule.js';

/** The share of its limit an envelope may be set to fill again below; a whole percent from 1 to 99. */
export const isRefillPercent = (value: number) =>
  Number.isInteger(value) && value >= 1 && value <= 99;

/** The level, in cents, an envelope at its limit must fall below before pays fill it again; null when it has none that sits below the limit. */
export function getRefillBelowCents(
  maxCents: Cents | null,
  refillBelow: RefillBelow | null,
): Cents | null {
  if (maxCents === null || maxCents <= 0 || refillBelow === null) return null;
  const cents =
    refillBelow.kind === 'cents'
      ? refillBelow.cents
      : Math.round((maxCents * refillBelow.percent) / 100);
  return cents > 0 && cents < maxCents ? cents : null;
}

/** A past income day as the wait reads it: a scheduled one, or a confirmed day the schedule no longer reaches. */
export type RefillDay = Pick<ComingDay, 'dayKey' | 'on' | 'sourceId'> & {
  carriesNoShares?: boolean;
};

export interface RefillEnvelope {
  itemId: string;
  maxCents: Cents | null;
  refillBelow: RefillBelow | null;
  funding: FundingRule;
  /** First day the funding in force today applies; earlier pays say nothing about it. */
  fundingFrom: number;
  heldCents: Cents;
}

/**
 * The envelopes holding at least their start-again level but less than their limit that are waiting
 * rather than filling: the latest confirmed pay their funding counts asked nothing of them, which a
 * pay does only once they are full. A pay cut short still asked, so it never starts the wait.
 */
export function getRefillWaitingIds(
  envelopes: readonly RefillEnvelope[],
  pastDays: readonly RefillDay[],
  records: readonly OpenRecord[],
): Set<string> {
  const confirmed = new Map(
    records.flatMap((record) =>
      record.kind === 'confirmed' ? [[record.dayId, record] as const] : [],
    ),
  );
  const days = pastDays.filter((day) => confirmed.has(day.dayKey));
  const isWaiting = (envelope: RefillEnvelope) => {
    const below = getRefillBelowCents(envelope.maxCents, envelope.refillBelow);
    if (
      below === null ||
      envelope.maxCents === null ||
      envelope.funding.amount.kind === 'rest'
    )
      return false;
    if (envelope.heldCents < below || envelope.heldCents >= envelope.maxCents)
      return false;
    const latest = selectRuleDays(
      envelope.funding,
      days.filter((day) => day.on >= envelope.fundingFrom),
    ).reduce<RefillDay | null>(
      (last, day) => (last === null || day.on >= last.on ? day : last),
      null,
    );
    if (latest === null) return false;
    const asked = confirmed
      .get(latest.dayKey)
      ?.payload.lines.some(
        (line) => line.itemId === envelope.itemId && line.demandCents > 0,
      );
    return asked === false;
  };
  const result = new Set(
    envelopes.filter(isWaiting).map((envelope) => envelope.itemId),
  );
  return result;
}
