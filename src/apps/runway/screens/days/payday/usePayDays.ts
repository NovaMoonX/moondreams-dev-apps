import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  selectComingDays,
  selectListedDays,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getNextPayOn } from '@apps/runway/utils/paydaySteps';

/** The income days dated the same day as this one (that did arrive or may yet), and the date of the next pay after it. */
export function usePayDays(dayKey: string) {
  const today = todayAsUtcDate(useNow(60_000));
  const listed = useAppSelector((state) => selectListedDays(state, today));
  const coming = useAppSelector((state) => selectComingDays(state, today));
  const all = [...listed.open, ...listed.confirmed];
  const on = all.find((day) => day.dayKey === dayKey)?.on ?? null;
  const days = all.filter(
    (day) => day.on === on && day.status !== 'notArrived',
  );
  return {
    today,
    days,
    allDays: all,
    nextPayOn: on === null ? null : getNextPayOn(on, [...all, ...coming]),
  };
}
