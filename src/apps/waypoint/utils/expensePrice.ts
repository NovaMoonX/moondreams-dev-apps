export type PriceBasis = 'total' | 'each';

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
  /** "$116 each · $232 total": the same figures as the rows, for any one-line summary. */
  summary: string;
}

const joinNames = (names: string[]) =>
  names.length > 0 && names.length <= 3
    ? ` · ${names.map((name) => name.trim().split(/\s+/)[0] ?? name).join(', ')}`
    : '';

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
    return {
      lines: ['Shared with amounts you set'],
      result: null,
      note: null,
      summary: 'Shared with amounts you set',
    };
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
      summary: `${show(1 / headcount)} each · ${show(1)} total`,
    };
  }
  return {
    lines: [`${show(1)} each`, `× ${people}${joinNames(names)}`],
    result: `= ${show(headcount)} total`,
    note,
    summary: `${show(1)} each · ${show(headcount)} total`,
  };
}

/** One line for a price: the worked figures when it is shared and has a basis, the plain figure otherwise. */
export function getPriceSummary({
  price,
  headcount,
}: {
  price: PriceDraft;
  headcount: number;
}): string {
  const reading = readPrice(price);
  if (reading === null) {
    return '';
  }
  const worked = getWorkedLines({
    price,
    headcount,
    names: [],
    customSplit: null,
  });
  if (worked !== null) {
    return worked.summary;
  }
  return reading.kind === 'exact'
    ? formatMoney(reading.value)
    : formatMoneyRange(reading.min, reading.max);
}
