import { useAppSelector } from '@/store';
import {
  getProtectedLineIds,
  toRecordLines,
} from '@apps/runway/engine/confirm';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getLineTitle } from '@apps/runway/engine/differences';
import {
  selectComingDays,
  selectConfirmedRecord,
  selectDraft,
} from '@apps/runway/store/selectors/runwaySelectors';
import { isLightWant } from '@apps/runway/utils/setAmounts';

import { listLineNames, listPayCovers } from './factBuilders';
import type { AskDay } from './types';

export const useIsConfirmedPay = (dayKey: string | null) =>
  useAppSelector(
    (state) => dayKey !== null && !!selectConfirmedRecord(state, dayKey),
  );

/** The coming income day Ask was opened from; null for a confirmed day or none. */
export function useAskDay(dayKey: string | null): AskDay | null {
  const today = todayAsUtcDate();
  const view = useAppSelector((state) =>
    dayKey === null || selectConfirmedRecord(state, dayKey) !== null
      ? null
      : selectDraft(state, dayKey, today),
  );
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const items = useAppSelector((state) => state.runway.items);
  if (!view) return null;

  const { day, draft } = view;
  const lines = toRecordLines(draft, view.items);
  const named = listLineNames(lines);
  const nextDayOn = comingDays.find((coming) => coming.on > day.on)?.on ?? null;
  const held = {
    billLineIds: new Set(
      draft.lines.flatMap((line) => (line.bill === null ? [] : [line.lineId])),
    ),
    goalIds: new Set(
      items.flatMap((item) => (item.kind === 'goal' ? [item.id] : [])),
    ),
    protectedIds: getProtectedLineIds(draft, nextDayOn),
  };

  return {
    on: day.on,
    covers: listPayCovers(draft.lines, named),
    parts: draft.lines
      .flatMap((line, at) =>
        line.bill === null ||
        line.repaysFree ||
        line.cents <= 0 ||
        line.cents >= line.bill.totalCents
          ? []
          : [
              {
                itemId: line.itemId,
                name: named[at].name,
                cents: line.cents,
                demandCents: line.demandCents,
                totalCents: line.bill.totalCents,
                setAsideCents: line.bill.setAsideCents ?? 0,
                shortCents: line.shortBy,
                dueOn: line.bill.dueOn,
              },
            ],
      )
      .sort((a, b) => a.dueOn - b.dueOn),
    wants: lines
      .filter((line) => isLightWant(line, held))
      .map((line) => getLineTitle(line) || 'Bill')
      .reverse(),
  };
}
