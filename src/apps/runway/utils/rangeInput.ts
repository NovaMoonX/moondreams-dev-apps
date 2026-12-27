import {
  centsToInputValue,
  parseMoneyToCents,
  formatCentsShort,
} from '@/utils/moneyUtils';
import { FORM_FLOW_WORDS, STANCE_FOLLOW_PLAN } from '@apps/runway/constants';
import type { MoneyRange, Stance } from '@apps/runway/types';

/** What a form holds for an amount: one figure, or a low and a high end, and the stance this item plans at. */
export interface AmountDraft {
  mode: 'exact' | 'range';
  low: string;
  high: string;
  stance: typeof STANCE_FOLLOW_PLAN | Stance;
}

export const EMPTY_AMOUNT_DRAFT: AmountDraft = {
  mode: 'exact',
  low: '',
  high: '',
  stance: STANCE_FOLLOW_PLAN,
};

/** The range a draft holds, equal ends for an exact amount; null while it is not a positive amount (zero too when `allowsZero`: a pause) or a range with a higher top. */
export function parseAmountDraft(
  draft: AmountDraft,
  allowsZero = false,
): MoneyRange | null {
  const low = parseMoneyToCents(draft.low);
  if (low === null || low < 0 || (low === 0 && !allowsZero)) return null;
  if (draft.mode === 'exact') return { lowCents: low, highCents: low };
  const high = parseMoneyToCents(draft.high);
  if (high === null || high <= low) return null;
  return { lowCents: low, highCents: high };
}

/** The item's own stance, null when it follows the plan or the amount is exact. */
export const getStanceOverride = (draft: AmountDraft): Stance | null =>
  draft.mode === 'range' && draft.stance !== STANCE_FOLLOW_PLAN
    ? draft.stance
    : null;

/** The draft a form starts on when it edits an amount that is already saved. */
export function toAmountDraft(
  range: MoneyRange,
  stanceOverride: Stance | null,
): AmountDraft {
  const isExact = range.lowCents === range.highCents;
  const result: AmountDraft = {
    mode: isExact ? 'exact' : 'range',
    low: centsToInputValue(range.lowCents),
    high: isExact ? '' : centsToInputValue(range.highCents),
    stance: stanceOverride ?? STANCE_FOLLOW_PLAN,
  };
  return result;
}

/** "$150.00", or "$100.00 to $140.00" for a range; empty while it is not a whole amount. */
export function describeAmountDraft(
  draft: AmountDraft,
  allowsZero = false,
): string {
  const range = parseAmountDraft(draft, allowsZero);
  if (range === null) return '';
  const result =
    range.lowCents === range.highCents
      ? formatCentsShort(range.lowCents)
      : `${formatCentsShort(range.lowCents)} to ${formatCentsShort(range.highCents)}`;
  return result;
}

/** Eight or more whole-dollar digits, which no amount here can hold. */
export const isTooLong = (text: string) =>
  /^\d{8,}/.test(text.trim().replace(/[$,]/g, ''));

/** Why a draft the person has started typing is not an amount yet; null while it is empty or fine. */
export function getAmountDraftProblem(
  draft: AmountDraft,
  allowsZero = false,
): string | null {
  if (draft.low.trim() === '' || parseAmountDraft(draft, allowsZero) !== null)
    return null;
  const low = parseMoneyToCents(draft.low);
  if (low === null && isTooLong(draft.low)) return FORM_FLOW_WORDS.overLimit;
  if (low === null || low < 0 || (low === 0 && !allowsZero))
    return FORM_FLOW_WORDS.badAmount;
  if (draft.mode === 'range' && draft.high.trim() !== '')
    return FORM_FLOW_WORDS.badRange;
  return null;
}
