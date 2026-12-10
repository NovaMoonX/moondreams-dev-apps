import type { Cents, DateOnly } from '@apps/runway/types';

export interface BillPreset {
  name: string;
  amountCents: Cents | null;
  dueOn: DateOnly | null;
}

// Kept out of the URL like an open item request: the Bills screen's add form reads it once and drops it when the form closes.
let preset: BillPreset | null = null;

export const setBillPreset = (next: BillPreset | null) => {
  preset = next;
};

export const getBillPreset = () => preset;
