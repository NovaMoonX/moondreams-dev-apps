import {
  HOME_WORDS,
  MONEY_CARD_WORDS,
  NEEDS_LOOK_WORDS,
} from '@apps/runway/constants';
import type { FreeToSpendFigure } from '@apps/runway/engine/balances';
import { formatCents } from '@/utils/moneyUtils';

/** The Free to Spend figure in the words Home's card and its detail both use. */
export function describeFreeToSpend(figure: FreeToSpendFigure) {
  if (figure.kind === 'unknown') {
    return { label: HOME_WORDS.freeToSpend, value: HOME_WORDS.notSet };
  }
  if (figure.kind === 'over') {
    return {
      label: HOME_WORDS.freeToSpend,
      value: `${HOME_WORDS.overAssigned} ${formatCents(figure.cents)}`,
    };
  }
  return { label: HOME_WORDS.freeToSpend, value: formatCents(figure.cents) };
}

/** The line under Free to Spend, on Home's card and its page; `nextDate` is the next pay's day in words, null when none is planned. It says the rest is taken care of only when `isAllCovered`: nothing in the plan is short, undated or skipped. While amounts are hidden, being over is only "Something needs a look", and the line never tells covered from short. */
export function getMoneySentence(
  figure: FreeToSpendFigure,
  nextDate: string | null,
  isHidden: boolean,
  isAllCovered: boolean,
) {
  if (figure.kind === 'unknown') return MONEY_CARD_WORDS.unknown;
  if (figure.kind === 'over') {
    return isHidden
      ? NEEDS_LOOK_WORDS.title
      : MONEY_CARD_WORDS.over(formatCents(figure.cents), nextDate);
  }
  if (figure.cents === 0) return MONEY_CARD_WORDS.zero(nextDate);
  if (nextDate === null) return MONEY_CARD_WORDS.noNextPay;
  return isAllCovered && !isHidden
    ? MONEY_CARD_WORDS.untilCovered(nextDate)
    : MONEY_CARD_WORDS.until(nextDate);
}
