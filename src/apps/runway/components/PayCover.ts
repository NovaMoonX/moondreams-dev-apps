import { createContext, useContext } from 'react';

import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatCents } from '@/utils/moneyUtils';
import { PAYDAY_WORDS } from '@apps/runway/constants';
import type { Cents } from '@apps/runway/types';

/** What Free to Spend covers of each bill whose row on the payday's second step would not say it; empty everywhere else. */
export const PayCoverContext = createContext<Readonly<Record<string, Cents>>>(
  {},
);

/** The words a bill's row adds, without the amount when it is the whole figure beside it. */
export function useRowCover(billId: string, totalCents: Cents | null) {
  const cents = useContext(PayCoverContext)[billId];
  const { isHidden } = useValuesHidden();
  if (cents === undefined) return null;
  return PAYDAY_WORDS.rowCovers(
    isHidden || cents === totalCents ? null : formatCents(cents),
  );
}
