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
  derivePayKind,
  removePick,
  toCarriedPicks,
  toNameKey,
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
  /** The day of the month it is charged; 31 is the last day. */
  dueDay: number;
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
    // Past the deposit already received, which may have landed a few days early.
    const from = Math.max(today, last + 7 * DAY_MS);
    return days !== null && isRecent(21)
      ? {
          kind: 'twiceMonthly',
          anchor: Math.min(...days.map((day) => toBillDueOn(day, from))),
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
    if (!isMonthly) return [];
    const dueDay = median(dates.map(toMonthDay));
    return [
      {
        name: getName(list.at(-1)!),
        cents: amounts.at(-1)!,
        dueOn: toNextMonthly(dueDay, last, today),
        dueDay,
      },
    ];
  });

/** The pay and monthly bills a linked account's own history shows. Anything unsure is left out. */
export function findRegularMoney(
  purchases: readonly OpenPurchase[],
  today: DateOnly,
): RegularMoney {
  return { pay: findPay(purchases, today), bills: findBills(purchases, today) };
}

type Carried = SetupAnswers['carried'];

/** Ids the bank's own findings carry, so a second look can drop what was unticked. */
const FOUND_PAY_ID = 'found-pay';
const FOUND_BILL_PREFIX = 'found-bill:';

const toBillSchedule = ({ dueOn, dueDay }: FoundBill): Schedule => ({
  kind: 'monthly',
  anchor: dueOn,
  monthDays: [dueDay],
});

const toFoundEntry = (bill: FoundBill): Carried['bills'][number] => ({
  id: `${FOUND_BILL_PREFIX}${toNameKey(bill.name)}`,
  value: {
    name: bill.name,
    emoji: null,
    priority: 'must',
    orderIndex: 0,
    groupId: null,
    amount: { lowCents: bill.cents, highCents: bill.cents },
    timing: { kind: 'date', schedule: toBillSchedule(bill) },
    ending: { onDate: null, afterCount: null },
    fundedBy: { kind: 'suggested' },
    stanceOverride: null,
  },
});

/** Adds a found bill, or fills only what the one already there by that name is missing. */
const mergeBill = (answers: SetupAnswers, bill: FoundBill): SetupAnswers => {
  const { carried, picks } = answers;
  const own = picks.find(
    (pick) => toNameKey(pick.name) === toNameKey(bill.name),
  );
  if (!own) {
    const entry = toFoundEntry(bill);
    const added = toCarriedPicks(
      { incomes: [], bills: [entry], envelopes: [], goals: [] },
      answers.way,
    );
    return {
      ...answers,
      carried: { ...carried, bills: [...carried.bills, entry] },
      picks: [...picks, ...added],
    };
  }
  const schedule = carried.bills.find(({ id }) => id === own.carriedId)?.value
    .timing.schedule;
  const isDue =
    own.kind === 'bill' &&
    own.dueOn === null &&
    (schedule === undefined ||
      schedule.kind === 'monthly' ||
      schedule.kind === 'irregular');
  const bills = carried.bills.map((entry) =>
    isDue && entry.id === own.carriedId
      ? {
          ...entry,
          value: {
            ...entry.value,
            timing: {
              kind: 'date' as const,
              schedule: toBillSchedule(bill),
            },
          },
        }
      : entry,
  );
  return {
    ...answers,
    carried: { ...carried, bills },
    picks: picks.map((pick) =>
      pick.id === own.id
        ? {
            ...pick,
            // The bank's figure is what leaves each month.
            ...(pick.cents === null
              ? { cents: bill.cents, per: 'month' as const }
              : {}),
            ...(isDue ? { dueOn: bill.dueOn, dueDay: bill.dueDay } : {}),
          }
        : pick,
    ),
  };
};

/** The found pay over the first carried income, which keeps its names; other incomes stay. */
const mergePay = (
  answers: SetupAnswers,
  pay: FoundPay | null,
  today: DateOnly,
): SetupAnswers => {
  const { carried } = answers;
  const [first, ...others] = carried.incomes;
  if (pay === null) {
    return first?.id !== FOUND_PAY_ID
      ? answers
      : {
          ...answers,
          pay: null,
          schedule: null,
          payKind: null,
          payName: '',
          carried: { ...carried, incomes: others },
        };
  }
  const own = first?.id === FOUND_PAY_ID ? undefined : first;
  const found = {
    amount: pay.amount,
    schedule: pay.schedule,
    accountId: pay.accountId,
    startDate: pay.schedule.anchor ?? today,
  };
  const income: Carried['incomes'][number] = own
    ? { id: own.id, value: { ...own.value, ...found } }
    : {
        id: FOUND_PAY_ID,
        value: {
          sourceId: null,
          sourceName: pay.name,
          payLineName: DEFAULT_PAY_LINE_NAME,
          stanceOverride: null,
          isKeptFree: null,
          ending: { onDate: null, afterCount: null },
          ...found,
        },
      };
  const typed = first?.id === FOUND_PAY_ID ? '' : answers.payName.trim();
  return {
    ...answers,
    pay: pay.amount,
    schedule: pay.schedule,
    payKind: derivePayKind(pay.amount, pay.schedule),
    payName: typed || income.value.sourceName,
    hours: null,
    carried: { ...carried, incomes: [income, ...others] },
  };
};

/** Lays what was found (less anything unticked) over the answers, with the linked account: nothing already given is replaced but the pay. Found bills start as Must. */
export function applyFoundMoney(
  answers: SetupAnswers,
  { pay, bills }: RegularMoney,
  accountId: string,
  today: DateOnly,
): SetupAnswers {
  const names = new Set(bills.map((bill) => toNameKey(bill.name)));
  const cleared = answers.picks
    .filter(
      (pick) =>
        pick.carriedId?.startsWith(FOUND_BILL_PREFIX) &&
        !names.has(toNameKey(pick.name)),
    )
    .reduce((next, pick) => removePick(next, pick.id), answers);
  const merged = bills.reduce(mergeBill, cleared);
  return { ...mergePay(merged, pay, today), payAccountId: accountId };
}
