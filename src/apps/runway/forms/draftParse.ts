import {
  CALENDAR_PERIODS,
  STANCE_FOLLOW_PLAN,
  STANCES,
} from '@apps/runway/constants';
import type { FundingFormData } from '@apps/runway/forms/fundingFlow';
import type { FromWhenValue } from '@apps/runway/utils/fromWhen';
import type { AmountDraft } from '@apps/runway/utils/rangeInput';

export type Check = (value: unknown) => boolean;

export const isText: Check = (value) => typeof value === 'string';
export const isNullableText: Check = (value) =>
  value === null || typeof value === 'string';
export const isFlag: Check = (value) => typeof value === 'boolean';
export const isWholeNumber: Check = (value) => Number.isInteger(value);
export const isTextList: Check = (value) =>
  Array.isArray(value) && value.every((entry) => typeof entry === 'string');

export const isOneOf =
  (options: readonly string[]): Check =>
  (value) =>
    typeof value === 'string' && options.includes(value);
export const isNullableOneOf =
  (options: readonly string[]): Check =>
  (value) =>
    value === null || isOneOf(options)(value);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A kept draft with `defaults` under its own keys, so a draft kept before a key was added to the form still has every key `readDraftFields` checks. */
export const withDraftDefaults = (
  stored: unknown,
  defaults: Record<string, unknown>,
) => (isRecord(stored) ? { ...defaults, ...stored } : stored);

/** Reads a kept draft back as `T`, or null unless it has exactly the checked keys with values that pass their checks. */
export function readDraftFields<T extends object>(
  stored: unknown,
  checks: { [K in keyof T]-?: Check },
): T | null {
  if (!isRecord(stored)) return null;
  const keys = Object.keys(checks) as (keyof T & string)[];
  if (Object.keys(stored).length !== keys.length) return null;
  if (!keys.every((key) => checks[key](stored[key]))) return null;
  return Object.fromEntries(keys.map((key) => [key, stored[key]])) as T;
}

export const isAmountDraft: Check = (value) =>
  readDraftFields<AmountDraft>(value, {
    mode: isOneOf(['exact', 'range']),
    low: isText,
    high: isText,
    stance: isOneOf([STANCE_FOLLOW_PLAN, ...STANCES]),
  }) !== null;

/** `{ choice, newText }` of a PickOrCreate. */
export const isPickOrCreate: Check = (value) =>
  readDraftFields<{ choice: string; newText: string }>(value, {
    choice: isText,
    newText: isText,
  }) !== null;

export const isFromWhen: Check = (value) =>
  readDraftFields<FromWhenValue>(value, {
    choice: isOneOf(['now', 'date', 'fromDay', 'dayOnly', 'stretch']),
    date: isText,
    dayKey: isText,
    stretch: isOneOf(['count', 'until']),
    count: isText,
    until: isText,
  }) !== null;

/** What an edit form keeps beside its fields: the change's note and when it starts. */
export interface KeptChange {
  note: string;
  from: FromWhenValue;
  /** Null until a "Kept in" account is picked on the edit page. */
  keptInPick: { accountId: string | null } | null;
}

export const keptChangeChecks: { [K in keyof KeptChange]-?: Check } = {
  note: isText,
  from: isFromWhen,
  keptInPick: (value) =>
    value === null ||
    readDraftFields<{ accountId: string | null }>(value, {
      accountId: isNullableText,
    }) !== null,
};

/** Reads `{ formData, note, from }` back, with the form's own fields read by `parseForm`. */
export function readKeptWithChange<T>(
  stored: unknown,
  parseForm: (formData: unknown) => T | null,
): ({ formData: T } & KeptChange) | null {
  const draft = readDraftFields<{ formData: unknown } & KeptChange>(
    withDraftDefaults(stored, { keptInPick: null }),
    { formData: () => true, ...keptChangeChecks },
  );
  const formData = draft ? parseForm(draft.formData) : null;
  return draft && formData !== null ? { ...draft, formData } : null;
}

/** The checks for the funding questions an envelope's and a goal's form share. */
export const fundingFieldChecks: { [K in keyof FundingFormData]-?: Check } = {
  often: isOneOf([...CALENDAR_PERIODS, 'paycheck', 'none']),
  amount: isText,
  mode: isOneOf(['exact', 'range', 'percent', 'rest']),
  cadence: isOneOf(['everyIncomeDay', 'every2', 'every3', 'chosen']),
  dayKeys: isTextList,
  sourceId: isNullableText,
  pay: (value) =>
    value === null ||
    readDraftFields<{ payLineId: string; monthDay: number | null }>(value, {
      payLineId: isText,
      monthDay: (day) => day === null || isWholeNumber(day),
    }) !== null,
};
