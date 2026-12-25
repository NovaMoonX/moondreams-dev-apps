import type { Hourly, MoneyRange } from '@apps/runway/types';
import { toAmountDraft, type AmountDraft } from '@apps/runway/utils/rangeInput';
import { centsToInputValue, parseMoneyToCents } from '@/utils/moneyUtils';

const MAX_HOURS = 168;

/** The hours fields as typed. */
export interface HoursDraft {
  rate: string;
  low: string;
  high: string;
  keep: string;
}

export const EMPTY_HOURS_DRAFT: HoursDraft = {
  rate: '',
  low: '',
  high: '',
  keep: '85',
};

const toMinutes = (text: string) => {
  const hours = Number(text);
  return text.trim() !== '' && hours > 0 && hours <= MAX_HOURS
    ? Math.round(hours * 60)
    : null;
};

export const toHours = (minutes: number) =>
  Math.round((minutes / 60) * 100) / 100;

export const readHoursDraft = (draft: HoursDraft): Hourly | null => {
  const rateCents = parseMoneyToCents(draft.rate);
  const minutesLow = toMinutes(draft.low);
  const minutesHigh = toMinutes(draft.high);
  return rateCents !== null &&
    rateCents > 0 &&
    minutesLow !== null &&
    minutesHigh !== null &&
    minutesHigh >= minutesLow
    ? {
        rateCents,
        minutesLow,
        minutesHigh,
        keepPercent: Number(draft.keep),
      }
    : null;
};

/** The typed amount after leaving "By the hour": what the hours made, shown the way now chosen. */
export const carryHourly = (
  draft: AmountDraft,
  range: MoneyRange | null,
  mode: AmountDraft['mode'],
): AmountDraft =>
  range === null
    ? { ...draft, mode }
    : { ...toAmountDraft(range, null), stance: draft.stance, mode };

export const toHoursDraft = (hourly: Hourly): HoursDraft => ({
  rate: centsToInputValue(hourly.rateCents),
  low: String(toHours(hourly.minutesLow)),
  high: String(toHours(hourly.minutesHigh)),
  keep: String(hourly.keepPercent),
});

export const isHoursDraft = (value: unknown): value is HoursDraft =>
  typeof value === 'object' &&
  value !== null &&
  ['rate', 'low', 'high', 'keep'].every(
    (key) => typeof (value as Record<string, unknown>)[key] === 'string',
  );
