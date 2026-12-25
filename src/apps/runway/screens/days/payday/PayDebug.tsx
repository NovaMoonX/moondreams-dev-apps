import { useState } from 'react';

import BehindTheScenesRow from '@/components/debug/BehindTheScenesRow';
import RawDataSheet from '@/components/debug/RawDataSheet';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  selectBillPayments,
  selectEffectiveSplit,
} from '@apps/runway/store/selectors/runwaySelectors';
import { selectComingDraft } from '@apps/runway/store/selectors/lookaheadSelectors';

import { getLineNote } from '@apps/runway/utils/paydaySteps';

function PayDebugSheet({
  dayKey,
  onClose,
}: {
  dayKey: string;
  onClose: () => void;
}) {
  const today = todayAsUtcDate(useNow(60_000));
  const progress = useAppSelector(
    (state) => state.runway.plan?.paydaySteps ?? null,
  );
  const record = useAppSelector((state) => selectEffectiveSplit(state, dayKey));
  const view = useAppSelector((state) =>
    selectComingDraft(state, dayKey, today),
  );
  const payments = useAppSelector((state) => selectBillPayments(state, today));
  const lines = record?.lines ?? view?.draft.lines ?? [];

  return (
    <RawDataSheet
      isOpen
      onClose={onClose}
      title='Behind the scenes'
      value={{
        dayKey,
        stored: progress?.filter((entry) => entry.dayKey === dayKey),
        isConfirmed: record !== null,
        items: lines.map((line) => ({
          line,
          note: 'reason' in line ? getLineNote(line, today) : null,
          payments: payments[line.itemId] ?? null,
        })),
      }}
    />
  );
}

function PayDebug({ dayKey }: { dayKey: string }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <BehindTheScenesRow onClick={() => setIsOpen(true)} />
      {isOpen && (
        <PayDebugSheet dayKey={dayKey} onClose={() => setIsOpen(false)} />
      )}
    </>
  );
}

export default PayDebug;
