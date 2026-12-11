import type { ComparePricePeriod } from '@/lib/compare/types';

export interface PricePerUnitInput {
  priceMinor: number | null;
  pricePeriod: ComparePricePeriod | null;
  units: number;
  sharers: number;
}

export interface PricePerUnit {
  totalMinor: number;
  perUnitMinor: number;
  perUnitEachMinor: number;
}

/** A price worked out for one unit and for one sharer of it, in integer minor units rounded half up. `null` without a price or units. */
export function pricePerUnit({
  priceMinor,
  pricePeriod,
  units,
  sharers,
}: PricePerUnitInput): PricePerUnit | null {
  if (
    priceMinor === null ||
    pricePeriod === null ||
    priceMinor <= 0 ||
    units <= 0
  ) {
    return null;
  }
  const people = sharers < 1 ? 1 : sharers;
  const totalMinor =
    pricePeriod === 'TOTAL' ? priceMinor : Math.round(priceMinor * units);
  const perUnitMinor =
    pricePeriod === 'PER_UNIT' ? priceMinor : Math.round(priceMinor / units);
  const perUnitEachMinor = Math.round(totalMinor / units / people);
  return { totalMinor, perUnitMinor, perUnitEachMinor };
}
