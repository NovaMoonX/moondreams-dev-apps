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

/** The line under Free to Spend, on Home's card and its page; `nextDate` is the next pay's day in words, null when none is planned. While amounts are hidden, being over is only "Something needs a look". */
export function getMoneySentence(
  figure: FreeToSpendFigure,
  nextDate: string | null,
  isHidden: boolean,
) {
  if (figure.kind === 'unknown') return MONEY_CARD_WORDS.unknown;
  if (figure.kind === 'over') {
    return isHidden
      ? NEEDS_LOOK_WORDS.title
      : MONEY_CARD_WORDS.over(formatCents(figure.cents), nextDate);
  }
  if (figure.cents === 0) return MONEY_CARD_WORDS.zero(nextDate);
  return nextDate === null
    ? MONEY_CARD_WORDS.noNextPay
    : MONEY_CARD_WORDS.until(nextDate);
}
