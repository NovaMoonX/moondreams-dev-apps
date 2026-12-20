// Generated from src/apps/runway/engine/refill.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type {
  Cents,
  DateOnly,
  RefillBelow,
  RefillMark,
} from '../runwayTypes.js';

/** The share of its limit an envelope may be set to fill again below; a whole percent from 1 to 99. */
export const isRefillPercent = (value: number) =>
  Number.isInteger(value) && value >= 1 && value <= 99;

/** The level, in cents, an envelope at its limit must fall below before pays fill it again; null when it has none that sits below the limit. */
export function getRefillBelowCents(
  maxCents: Cents | null,
  refillBelow: RefillBelow | null | undefined,
): Cents | null {
  if (maxCents === null || maxCents <= 0 || refillBelow == null) return null;
  const cents =
    refillBelow.kind === 'cents'
      ? refillBelow.cents
      : Math.round((maxCents * refillBelow.percent) / 100);
  return cents > 0 && cents < maxCents ? cents : null;
}

export interface RefillEnvelope {
  itemId: string;
  maxCents: Cents | null;
  refillBelow: RefillBelow | null;
  heldCents: Cents;
  /** What each loaded entry did to it, newest first: plus in, minus out. */
  movedCents: readonly Cents[];
  /** The last day it was seen at its limit or under its level, kept for what the loaded entries no longer reach. */
  refillMark: RefillMark | null;
}

/** The newest day an envelope was either at its limit or under its start-again level, from what it holds now and what each loaded entry did to it (newest first); null when none reaches either. */
export function getLatestRefillMark(
  maxCents: Cents,
  belowCents: Cents,
  heldCents: Cents,
  entries: readonly { on: DateOnly; cents: Cents }[],
  today: DateOnly,
): RefillMark | null {
  const isDecided = (held: Cents) => held >= maxCents || held < belowCents;
  if (isDecided(heldCents)) return { on: today, heldCents };
  const found = entries.reduce<{ held: Cents; mark: RefillMark | null }>(
    (acc, entry, index) => {
      if (acc.mark !== null) return acc;
      const held = acc.held - entry.cents;
      // It held this before the entry, so since the entry before it, else since its own day.
      return {
        held,
        mark: isDecided(held)
          ? { on: (entries[index + 1] ?? entry).on, heldCents: held }
          : null,
      };
    },
    { held: heldCents, mark: null },
  );
  return found.mark;
}

/** Whether a kept mark says the envelope was at its limit (true), under its level (false), or neither at today's limit and level (null). */
export function readRefillMark(
  mark: RefillMark | null,
  maxCents: Cents,
  belowCents: Cents,
): boolean | null {
  if (mark === null) return null;
  if (mark.heldCents >= maxCents) return true;
  if (mark.heldCents < belowCents) return false;
  return null;
}

/**
 * The envelopes holding at least their start-again level but less than their limit that are waiting
 * rather than filling: walking their money back from today, they were at their limit more recently
 * than below the level. Nothing older than the loaded entries is guessed at, so an envelope whose
 * entries never reach either waits only when its kept mark says it was last at today's limit.
 */
export function getRefillWaitingIds(
  envelopes: readonly RefillEnvelope[],
): Set<string> {
  const isWaiting = ({
    maxCents,
    refillBelow,
    heldCents,
    movedCents,
    refillMark,
  }: RefillEnvelope) => {
    const below = getRefillBelowCents(maxCents, refillBelow);
    if (below === null || maxCents === null) return false;
    if (heldCents < below || heldCents >= maxCents) return false;
    const found = movedCents.reduce<{ held: Cents; answer: boolean | null }>(
      (acc, cents) => {
        if (acc.answer !== null) return acc;
        const held = acc.held - cents;
        if (held >= maxCents) return { held, answer: true };
        if (held < below) return { held, answer: false };
        return { held, answer: null };
      },
      { held: heldCents, answer: null },
    );
    if (found.answer !== null) return found.answer;
    return readRefillMark(refillMark, maxCents, below) === true;
  };
  const result = new Set(
    envelopes.filter(isWaiting).map((envelope) => envelope.itemId),
  );
  return result;
}

/** Whether a waiting envelope still waits at this held figure: a preview that takes it under its level ends the wait. */
export const isStillWaiting = (
  isWaiting: boolean,
  maxCents: Cents | null,
  refillBelow: RefillBelow | null,
  heldCents: Cents,
) => {
  const below = getRefillBelowCents(maxCents, refillBelow);
  return isWaiting && below !== null && heldCents >= below;
};
