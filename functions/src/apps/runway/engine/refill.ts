// Generated from src/apps/runway/engine/refill.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type { Cents, RefillBelow } from '../runwayTypes.js';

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

export interface RefillEnvelope {
  itemId: string;
  maxCents: Cents | null;
  refillBelow: RefillBelow | null;
  heldCents: Cents;
  /** What each loaded entry did to it, newest first: plus in, minus out. */
  movedCents: readonly Cents[];
}

/**
 * The envelopes holding at least their start-again level but less than their limit that are waiting
 * rather than filling: walking their money back from today, they were at their limit more recently
 * than below the level. Nothing older than the loaded entries is guessed at, so an envelope whose
 * entries never reach either fills as before.
 */
export function getRefillWaitingIds(
  envelopes: readonly RefillEnvelope[],
): Set<string> {
  const isWaiting = ({
    maxCents,
    refillBelow,
    heldCents,
    movedCents,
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
    return found.answer === true;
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
