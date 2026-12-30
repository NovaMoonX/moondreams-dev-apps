import { addUtcDays } from '@apps/runway/engine/dates';
import { AUTO_PAY_DAYS } from '@apps/runway/engine/engineConstants';
import type { Cents, DateOnly, OpenPurchase } from '@apps/runway/types';

export interface BillPreset {
  name: string;
  amountCents: Cents | null;
  dueOn: DateOnly | null;
  charge?: OpenPurchase;
}

export const toChargePreset = (charge: OpenPurchase): BillPreset => ({
  name: charge.label?.trim() || charge.merchant?.trim() || '',
  amountCents: charge.amountCents,
  dueOn: charge.date,
  charge,
});

// A mark dated before the plan's start counts nowhere, so a charge inside the plan never takes such a day.
export const getChargeDueWindow = (
  chargeOn: DateOnly,
  planStart: DateOnly | null,
) => {
  const from = addUtcDays(chargeOn, -AUTO_PAY_DAYS.pickDaysAfter);
  return {
    from:
      planStart !== null && chargeOn >= planStart
        ? Math.max(from, planStart)
        : from,
    to: addUtcDays(chargeOn, AUTO_PAY_DAYS.pickDaysBefore),
  };
};

// Kept out of the URL like an open item request: the Bills screen's add form reads it once and drops it when the form closes.
let preset: BillPreset | null = null;

export const setBillPreset = (next: BillPreset | null) => {
  preset = next;
};

export const getBillPreset = () => preset;
