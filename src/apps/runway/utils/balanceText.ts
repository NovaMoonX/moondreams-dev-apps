import { HOME_WORDS, MONEY_CARD_WORDS } from '@apps/runway/constants';
import type { FreeToSpendFigure } from '@apps/runway/engine/balances';
import { formatCents } from '@/utils/moneyUtils';
import type { Cents } from '@apps/runway/types';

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

/** The line under Free to Spend, on Home's card and its page; `nextDate` is the next pay's day in words, null when none is planned. It says the rest is taken care of only when `isAllCovered`: nothing in the plan is short, undated, due or skipped. Before the first confirmed pay it names that pay instead, after saying the figure is the bank's when bank-backed. While amounts are hidden, one line stands for over, zero and any amount, so the words never give the figure away. */
export function getMoneySentence(
  figure: FreeToSpendFigure,
  nextDate: string | null,
  isHidden: boolean,
  isAllCovered: boolean,
  isBeforeFirstPay = false,
  isBankBacked = false,
  drawn: readonly {
    names: readonly string[];
    cents: Cents;
    isSelfPaid?: boolean;
  }[] = [],
) {
  if (figure.kind === 'unknown') return MONEY_CARD_WORDS.unknown;
  // Nothing is called the person's to enjoy while a bill due now counts on it.
  if (drawn.length > 0 && figure.kind === 'amount' && figure.cents > 0) {
    return drawn
      .map(({ names, cents, isSelfPaid }) => {
        const part = cents >= figure.cents ? 'all' : formatCents(cents);
        const say = isSelfPaid
          ? MONEY_CARD_WORDS.mayTake
          : MONEY_CARD_WORDS.needed;
        return say(names, isHidden ? null : part);
      })
      .join(' ');
  }
  if (isHidden) return MONEY_CARD_WORDS.hidden(nextDate);
  if (figure.kind === 'over') {
    return MONEY_CARD_WORDS.over(formatCents(figure.cents), nextDate);
  }
  if (figure.cents === 0)
    return isAllCovered
      ? MONEY_CARD_WORDS.zero(nextDate)
      : MONEY_CARD_WORDS.zeroOpen(nextDate);
  if (nextDate === null) return MONEY_CARD_WORDS.noNextPay;
  if (isBeforeFirstPay) {
    return isBankBacked
      ? MONEY_CARD_WORDS.firstPayBank(nextDate)
      : MONEY_CARD_WORDS.firstPay(nextDate);
  }
  return isAllCovered
    ? MONEY_CARD_WORDS.untilCovered(nextDate)
    : MONEY_CARD_WORDS.until(nextDate);
}
