import { useAppSelector } from '@/store';
import { selectBillCover } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectComingDays } from '@apps/runway/store/selectors/runwaySelectors';
import { getBillShorts } from '@apps/runway/utils/homeCards';

/** The bills short before the next pay, the same ones wherever they are counted or listed. */
export function useBillShorts(today: number) {
  const billCover = useAppSelector(selectBillCover);
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  return getBillShorts(billCover, comingDays, today);
}
