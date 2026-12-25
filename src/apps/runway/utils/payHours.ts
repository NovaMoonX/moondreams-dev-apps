import type { RootState } from '@/store';
import {
  getHourlyRange,
  toPayOften,
  type PayOften,
} from '@apps/runway/engine/hourlyPay';
import { resolveCurrentOrNext } from '@apps/runway/engine/resolve';
import type {
  Cents,
  Hourly,
  PayLineSealed,
  PayLineVersion,
} from '@apps/runway/types';

const MAX_PAY_HOURS: Record<PayOften, number> = {
  weekly: 168,
  everyOtherWeek: 336,
  twiceMonthly: 384,
  monthly: 744,
};

export interface PayHours {
  hourly: Hourly;
  often: PayOften;
}

export const selectPayLineOn = (
  state: RootState,
  payLineId: string,
  on: number,
): PayLineSealed | null =>
  resolveCurrentOrNext(
    state.runway.versions.filter(
      (version): version is PayLineVersion => version.kind === 'payLine',
    ),
    payLineId,
    on,
  )?.payload ?? null;

export const toPayHours = (pay: PayLineSealed | null): PayHours | null => {
  const often = toPayOften(pay?.schedule.kind ?? null);
  return pay?.hourly && often !== null ? { hourly: pay.hourly, often } : null;
};

/** What the hours worked in one whole paycheck bring home; null while they can't be read. */
export const getPayFromHours = (
  text: string,
  { hourly, often }: PayHours,
): Cents | null => {
  const hours = Number(text);
  if (text.trim() === '' || !(hours >= 0 && hours <= MAX_PAY_HOURS[often]))
    return null;
  const minutes = Math.round(hours * 60);
  // No `often` here: these are one paycheck's minutes, not a week's.
  return getHourlyRange(
    { ...hourly, minutesLow: minutes, minutesHigh: minutes },
    null,
  ).lowCents;
};
