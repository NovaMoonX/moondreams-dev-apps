import { useEffect, useRef } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { saveMatchBrands } from '@apps/runway/store/actions/autoPayActions';
import {
  selectBills,
  selectItemPurchaseBrands,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly, MatchBrand } from '@apps/runway/types';

const MAX_PER_WRITE = 20;

/** Once the plan is open, keeps on each bill the logo or website its matched charges carry when it has kept none, so a bill whose charges are out of the window still wears it. One try per bill per visit; a failure is quiet. */
export function useMatchBrandBackfill(today: DateOnly) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const isReady = useAppSelector(
    (state) =>
      state.runway.keyStatus === 'ready' &&
      state.runway.isMatchKeysLoaded &&
      state.runway.isLoaded,
  );
  const matchBrands = useAppSelector((state) => state.runway.matchBrands);
  const { byRef: purchaseBrands } = useAppSelector(selectItemPurchaseBrands);
  const bills = useAppSelector((state) => selectBills(state, today));
  const tried = useRef(new Set<string>());

  useEffect(() => {
    if (uid === null || !isReady) return;
    const pending = bills
      .filter(
        ({ item, version }) =>
          !version.payload.cardFeeOf &&
          !tried.current.has(item.id) &&
          !matchBrands[item.id] &&
          purchaseBrands.has(item.id),
      )
      .slice(0, MAX_PER_WRITE)
      .map(({ item }) => item.id);
    if (pending.length === 0) return;
    pending.forEach((id) => tried.current.add(id));
    const brands = Object.fromEntries(
      pending.flatMap((id) => {
        const brand = purchaseBrands.get(id);
        return brand ? [[id, brand] as [string, MatchBrand]] : [];
      }),
    );
    void getRunwayEncryption(uid)
      .then((encryption) => saveMatchBrands(uid, encryption, brands))
      .catch(() => undefined);
  }, [uid, isReady, bills, matchBrands, purchaseBrands]);
}
