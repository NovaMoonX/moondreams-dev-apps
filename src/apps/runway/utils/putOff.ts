import { addUtcDays } from '@apps/runway/engine/dates';
import type { BillReminderDoc, DateOnly } from '@apps/runway/types';

const PUT_OFF_DAYS = [1, 3, 7] as const;

/** The days a payment can be put off to: a few days ahead while still before its due date, then the due date itself. */
export const getPutOffDays = (today: DateOnly, dueOn: DateOnly) => [
  ...PUT_OFF_DAYS.map((days) => ({ days, on: addUtcDays(today, days) })).filter(
    ({ on }) => on < dueOn,
  ),
  { days: null, on: dueOn },
];

/** The day a payment is put off to while that day is still ahead, or null when it is on the to-pay list. */
export const getPutOffUntil = (
  reminders: readonly BillReminderDoc[],
  billId: string,
  dueOn: DateOnly,
  today: DateOnly,
) => {
  const reminder = reminders.find(
    (entry) => entry.billId === billId && entry.dueOn === dueOn,
  );
  return reminder && reminder.remindOn > today && dueOn > today
    ? reminder.remindOn
    : null;
};

/** A payment's Pay on day has come and its due date has not, so it can be put off. */
export const canPutOff = (
  payment: { payOn: DateOnly; dueOn: DateOnly },
  today: DateOnly,
) =>
  payment.payOn < payment.dueOn &&
  payment.payOn <= today &&
  today < payment.dueOn;
