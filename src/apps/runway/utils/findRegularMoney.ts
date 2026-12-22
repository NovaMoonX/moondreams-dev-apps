import { toDisplayCase } from '@/utils/optionMatchUtils';
import { DAY_MS, daysInUtcMonth } from '@apps/runway/engine/dates';
import { isOwnMoveKind } from '@apps/runway/engine/matching';
import {
  getMerchantWords,
  isSameMerchant,
} from '@apps/runway/engine/storeNames';
import { DEFAULT_PAY_LINE_NAME } from '@apps/runway/constants';
import { toBillDueOn } from '@apps/runway/utils/setupPlan';
import {
  withCarried,
  type SetupAnswers,
} from '@apps/runway/utils/setupAnswers';
import type {
  Cents,
  DateOnly,
  MoneyRange,
  OpenPurchase,
  Schedule,
} from '@apps/runway/types';

export interface FoundPay {
  name: string;
  amount: MoneyRange;
  schedule: Schedule;
  accountId: string;
}

export interface FoundBill {
  name: string;
  cents: Cents;
  dueOn: DateOnly;
}

export interface RegularMoney {
  pay: FoundPay | null;
  bills: FoundBill[];
}

const MIN_PAY_CENTS = 10_000;
/** The most a pay or a bill may vary and still count as the same one. */
const PAY_SPREAD = 1.5;
const BILL_SPREAD = 1.25;
const NOT_PAY = /^INCOME_(INTEREST|DIVIDENDS|TAX_REFUND)/;
const NOT_BILL = /^(FOOD_AND_DRINK|TRANSPORTATION_GAS|TRANSFER_|INCOME_)/;

const getName = (purchase: OpenPurchase) => {
  const name = (purchase.merchant ?? purchase.label ?? '').trim();
  return name === name.toUpperCase()
    ? toDisplayCase(name, { style: 'title' })
    : name;
};

const isSettledBankCharge = (purchase: OpenPurchase) =>
  purchase.source === 'link' &&
  purchase.status !== 'pending' &&
  purchase.pairedWithId === null &&
  !isOwnMoveKind(purchase);

const isPayDeposit = (purchase: OpenPurchase) => {
  const category = purchase.category ?? '';
  return (
    isSettledBankCharge(purchase) &&
    purchase.amountCents <= -MIN_PAY_CENTS &&
    purchase.accountId !== null &&
    (purchase.paidByCardId ?? null) === null &&
    purchase.refundOfId === null &&
    !NOT_PAY.test(category) &&
    (category.startsWith('INCOME_') || category === 'TRANSFER_IN_DEPOSIT')
  );
};

const isBillCharge = (purchase: OpenPurchase) =>
  isSettledBankCharge(purchase) &&
  purchase.amountCents > 0 &&
  !NOT_BILL.test(purchase.category ?? '');

const groupByName = (purchases: OpenPurchase[]) =>
  [...purchases]
    .sort((a, b) => a.date - b.date)
    .reduce<{ words: string[]; list: OpenPurchase[] }[]>((groups, purchase) => {
      const words = getMerchantWords(getName(purchase));
      const found = groups.find((group) => isSameMerchant(group.words, words));
      return found
        ? groups.map((group) =>
            group === found
              ? { ...group, list: [...group.list, purchase] }
              : group,
          )
        : [...groups, { words, list: [purchase] }];
    }, []);

const isSteady = (amounts: number[], spread: number) =>
  Math.max(...amounts) <= Math.min(...amounts) * spread;

const toGaps = (dates: DateOnly[]) =>
  dates.slice(1).map((date, index) => (date - dates[index]) / DAY_MS);

const isWithin = (gaps: number[], low: number, high: number) =>
  gaps.every((gap) => gap >= low && gap <= high);

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** A day of the month, with the last few days of a month read as "the last day". */
const toMonthDay = (date: DateOnly) => {
  const at = new Date(date);
  const day = at.getUTCDate();
  const length = daysInUtcMonth(at.getUTCFullYear(), at.getUTCMonth());
  return day >= length - 1 && day >= 28 ? 31 : day;
};

/** The two days a twice-a-month pay lands on, or null when the dates don't settle around two. */
const toTwiceDays = (dates: DateOnly[]) => {
  if (dates.length < 3) return null;
  const days = dates.map(toMonthDay);
  const early = days.filter((day) => day <= 17);
  const late = days.filter((day) => day > 17);
  const isTight = (list: number[]) =>
    list.length > 0 && Math.max(...list) - Math.min(...list) <= 3;
  const alternates = days.every(
    (day, index) => index === 0 || day <= 17 !== days[index - 1] <= 17,
  );
  return alternates && isTight(early) && isTight(late)
    ? [median(early), median(late)]
    : null;
};

const stepTo = (last: DateOnly, step: number, today: DateOnly) =>
  last +
  Math.max(1, Math.ceil((today - last) / (step * DAY_MS))) * step * DAY_MS;

const toPaySchedule = (dates: DateOnly[], today: DateOnly): Schedule | null => {
  const gaps = toGaps(dates);
  const last = dates.at(-1)!;
  const isRecent = (days: number) => today - last <= days * DAY_MS;
  if (isWithin(gaps, 6, 8)) {
    return isRecent(11)
      ? { kind: 'weekly', anchor: stepTo(last, 7, today), monthDays: [] }
      : null;
  }
  const sameWeekday = dates.every(
    (date) => new Date(date).getUTCDay() === new Date(last).getUTCDay(),
  );
  if (isWithin(gaps, 13, 15) && sameWeekday) {
    return isRecent(20)
      ? {
          kind: 'everyOtherWeek',
          anchor: stepTo(last, 14, today),
          monthDays: [],
        }
      : null;
  }
  if (isWithin(gaps, 12, 19)) {
    const days = toTwiceDays(dates);
    return days !== null && isRecent(21)
      ? {
          kind: 'twiceMonthly',
          anchor: Math.min(...days.map((day) => toBillDueOn(day, today))),
          monthDays: days,
        }
      : null;
  }
  if (isWithin(gaps, 27, 34)) {
    const day = median(dates.map(toMonthDay));
    return isRecent(40)
      ? {
          kind: 'monthly',
          anchor: toNextMonthly(day, last, today),
          monthDays: [day],
        }
      : null;
  }
  return null;
};

/** The next date on `day` that is after the last one seen and not before today. */
const toNextMonthly = (day: number, last: DateOnly, today: DateOnly) => {
  const from = Math.max(today, last + 15 * DAY_MS);
  const at = new Date(from);
  const inMonth = (offset: number) => {
    const year = at.getUTCFullYear();
    const month = at.getUTCMonth() + offset;
    return Date.UTC(year, month, Math.min(day, daysInUtcMonth(year, month)));
  };
  return inMonth(0) >= from ? inMonth(0) : inMonth(1);
};

const findPay = (
  purchases: readonly OpenPurchase[],
  today: DateOnly,
): FoundPay | null => {
  const found = groupByName(purchases.filter(isPayDeposit)).flatMap(
    ({ list }) => {
      const dates = list.map((purchase) => purchase.date);
      const amounts = list.map((purchase) => -purchase.amountCents);
      const isOneAccount = new Set(list.map((p) => p.accountId)).size === 1;
      if (list.length < 2 || !isOneAccount) return [];
      if (!isSteady(amounts, PAY_SPREAD)) return [];
      const schedule = toPaySchedule(dates, today);
      return schedule === null
        ? []
        : [
            {
              name: getName(list.at(-1)!),
              amount: {
                lowCents: Math.min(...amounts),
                highCents: Math.max(...amounts),
              },
              schedule,
              accountId: list.at(-1)!.accountId!,
            },
          ];
    },
  );
  return found.sort((a, b) => b.amount.lowCents - a.amount.lowCents)[0] ?? null;
};

const findBills = (
  purchases: readonly OpenPurchase[],
  today: DateOnly,
): FoundBill[] =>
  groupByName(purchases.filter(isBillCharge)).flatMap(({ words, list }) => {
    const dates = list.map((purchase) => purchase.date);
    const amounts = list.map((purchase) => purchase.amountCents);
    const last = dates.at(-1)!;
    const isMonthly =
      words.length > 0 &&
      list.length >= 2 &&
      isWithin(toGaps(dates), 26, 35) &&
      today - last <= 40 * DAY_MS &&
      isSteady(amounts, BILL_SPREAD);
    return isMonthly
      ? [
          {
            name: getName(list.at(-1)!),
            cents: amounts.at(-1)!,
            dueOn: toNextMonthly(median(dates.map(toMonthDay)), last, today),
          },
        ]
      : [];
  });

/** The pay and monthly bills a linked account's own history shows. Anything unsure is left out. */
export function findRegularMoney(
  purchases: readonly OpenPurchase[],
  today: DateOnly,
): RegularMoney {
  return { pay: findPay(purchases, today), bills: findBills(purchases, today) };
}

/** Puts what was found (less anything unticked) into the answers, with the linked account. Found bills start as Must. */
export function applyFoundMoney(
  answers: SetupAnswers,
  { pay, bills }: RegularMoney,
  accountId: string,
  today: DateOnly,
): SetupAnswers {
  const incomes: SetupAnswers['carried']['incomes'] =
    pay === null
      ? []
      : [
          {
            id: 'found-pay',
            value: {
              sourceId: null,
              sourceName: pay.name,
              payLineName: DEFAULT_PAY_LINE_NAME,
              amount: pay.amount,
              stanceOverride: null,
              accountId: pay.accountId,
              isKeptFree: null,
              schedule: pay.schedule,
              ending: { onDate: null, afterCount: null },
              startDate: pay.schedule.anchor ?? today,
            },
          },
        ];
  const carried = {
    incomes,
    bills: bills.map((bill, index) => ({
      id: `found-bill-${index}`,
      value: {
        name: bill.name,
        emoji: null,
        priority: 'must' as const,
        orderIndex: 0,
        groupId: null,
        amount: { lowCents: bill.cents, highCents: bill.cents },
        timing: {
          kind: 'date' as const,
          schedule: {
            kind: 'monthly' as const,
            anchor: bill.dueOn,
            monthDays: [new Date(bill.dueOn).getUTCDate()],
          },
        },
        ending: { onDate: null, afterCount: null },
        fundedBy: { kind: 'suggested' as const },
        stanceOverride: null,
      },
    })),
    envelopes: [],
    goals: [],
  };
  return { ...withCarried(answers, carried), payAccountId: accountId };
}
