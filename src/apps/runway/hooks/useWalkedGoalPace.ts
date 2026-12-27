import { useMemo } from 'react';

import { store, useAppSelector } from '@/store';
import { usePriorityDial } from '@apps/runway/hooks/usePriorityDial';
import {
  runSliced,
  useSettledReading,
  useSettledValue,
} from '@apps/runway/hooks/useSettledReading';
import {
  walkLayeredSteps,
  type PreviewChange,
} from '@apps/runway/store/selectors/previewSelectors';
import { getSubjectId } from '@apps/runway/utils/changeReading';
import { readGoalPaceIn } from '@apps/runway/utils/walkedPace';

/** The row's pace for a goal with an unsaved change, once walked; undefined until it matches the change. */
export function useWalkedGoalPace(changeJson: string | null, today: number) {
  const ledger = useAppSelector((state) => state.runway);
  const { dial } = usePriorityDial();
  const settled = useSettledValue(changeJson);
  const read = useMemo(
    () =>
      settled === null
        ? null
        : async (pause: () => Promise<void>) => {
            const state = { ...store.getState(), runway: ledger };
            const change = JSON.parse(settled) as PreviewChange;
            const { layered, after } = await runSliced(
              walkLayeredSteps(state, today, change),
              pause,
            );
            await pause();
            return readGoalPaceIn(layered, today, getSubjectId(change) ?? '', {
              dial,
              steps: after.steps,
              heldCents:
                change.kind === 'addItem' ? change.heldCents : undefined,
            });
          },
    [settled, ledger, today, dial],
  );
  const { value } = useSettledReading(read);
  return changeJson === settled ? (value ?? undefined) : undefined;
}
