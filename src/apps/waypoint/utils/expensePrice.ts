export type PriceBasis = 'total' | 'each';

/** What the person typed for a price; `basis` stays `null` until a shared expense has been asked. */
export interface PriceDraft {
  mode: 'amount' | 'range';
  basis: PriceBasis | null;
  amount: string;
  min: string;
  max: string;
}

export function parseAmount(value: string): number | null {
  const parsed = Number(value);
  return value.trim() === '' || !Number.isFinite(parsed) || parsed < 0
    ? null
    : parsed;
}

const roundCents = (value: number) => Math.round(value * 100) / 100;

export function formatMoney(value: number): string {
  const rounded = roundCents(value);
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rounded);
}

export const formatMoneyRange = (min: number, max: number) =>
  `${formatMoney(min)}–${formatMoney(max)}`;

export type PriceReading =
  | { kind: 'exact'; value: number }
  | { kind: 'range'; min: number; max: number }
  | null;

export function readPrice(price: PriceDraft): PriceReading {
  if (price.mode === 'amount') {
    const value = parseAmount(price.amount);
    return value === null ? null : { kind: 'exact', value };
  }
  const min = parseAmount(price.min);
  const max = parseAmount(price.max);
  return min === null || max === null || max < min
    ? null
    : { kind: 'range', min, max };
}

export interface WorkedLines {
  lines: string[];
  result: string | null;
  note: string | null;
}

const joinNames = (names: string[]) =>
  names.length > 0 && names.length <= 3 ? ` · ${names.join(', ')}` : '';

/** The sum behind a shared price, line by line, for the amount question to show at body size. */
export function getWorkedLines({
  price,
  headcount,
  names,
  customSplit,
}: {
  price: PriceDraft;
  headcount: number;
  names: string[];
  customSplit: 'kept' | 'reset' | null;
}): WorkedLines | null {
  const reading = readPrice(price);
  if (reading === null || headcount <= 1 || price.basis === null) {
    return null;
  }
  if (customSplit === 'kept') {
    return { lines: ['Shared with amounts you set'], result: null, note: null };
  }
  const note =
    customSplit === 'reset'
      ? 'Your custom split starts over as an even one.'
      : null;
  const people = `${headcount} people`;
  const show = (scale: number) =>
    reading.kind === 'exact'
      ? formatMoney(reading.value * scale)
      : formatMoneyRange(reading.min * scale, reading.max * scale);
  if (price.basis === 'total') {
    return {
      lines: [`${show(1)} total`, `÷ ${people}`],
      result: `= ${show(1 / headcount)} each`,
      note,
    };
  }
  return {
    lines: [`${show(1)} each`, `× ${people}${joinNames(names)}`],
    result: `= ${show(headcount)} total`,
    note,
  };
}
