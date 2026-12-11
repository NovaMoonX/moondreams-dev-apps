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
  /** "$116 each · $232 total": the same figures as the rows, for any one-line summary. */
  summary: string;
}

const getFirstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

const joinNames = (names: string[]) => {
  const firsts = names.map((name) => getFirstName(name).toLowerCase());
  const shown = names.map((name, index) =>
    firsts.filter((first) => first === firsts[index]).length > 1
      ? name.trim()
      : getFirstName(name),
  );
  return names.length > 0 && names.length <= 3 ? ` · ${shown.join(', ')}` : '';
};

/** A figure and its word stay on one line when a summary wraps. */
const NBSP = '\u00a0';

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
  const people = `${headcount} people`;
  const show = (scale: number) =>
    reading.kind === 'exact'
      ? formatMoney(reading.value * scale)
      : formatMoneyRange(reading.min * scale, reading.max * scale);
  if (customSplit === 'kept') {
    return {
      lines: ['Shared with amounts you set'],
      result: null,
      note: null,
      summary: `${show(1)}${NBSP}${price.basis}`,
    };
  }
  const note =
    customSplit === 'reset'
      ? 'Your custom split starts over as an even one.'
      : null;
  if (price.basis === 'total') {
    return {
      lines: [`${show(1)} total`, `÷ ${people}`],
      result: `= ${show(1 / headcount)} each`,
      note,
      summary: `${show(1 / headcount)}${NBSP}each · ${show(1)}${NBSP}total`,
    };
  }
  return {
    lines: [`${show(1)} each`, `× ${people}${joinNames(names)}`],
    result: `= ${show(headcount)} total`,
    note,
    summary: `${show(1)}${NBSP}each · ${show(headcount)}${NBSP}total`,
  };
}

/** One line for a price: the worked figures when it is shared and has a basis, the plain figure otherwise. */
export function getPriceSummary({
  price,
  headcount,
  customSplit,
}: {
  price: PriceDraft;
  headcount: number;
  customSplit: 'kept' | 'reset' | null;
}): string {
  const reading = readPrice(price);
  if (reading === null) {
    return '';
  }
  const worked = getWorkedLines({
    price,
    headcount,
    names: [],
    customSplit,
  });
  if (worked !== null) {
    return worked.summary;
  }
  return reading.kind === 'exact'
    ? formatMoney(reading.value)
    : formatMoneyRange(reading.min, reading.max);
}
