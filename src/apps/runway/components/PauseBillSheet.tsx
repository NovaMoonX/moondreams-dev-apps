import { useState } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';

import DateInput from '@/components/DateInput';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { toDateInputValue } from '@/utils/dateInputUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import ChangeReason from '@apps/runway/components/ChangeReason';
import ChangeSteps from '@apps/runway/components/ChangeSteps';
import {
  CHANGE_WORDS,
  FORM_FLOW_WORDS,
  MAX_CHANGE_DAYS_AHEAD,
  PAUSE_BILL_WORDS as WORDS,
} from '@apps/runway/constants';
import { addUtcDays, todayAsUtcDate } from '@apps/runway/engine/dates';
import { occurrences } from '@apps/runway/engine/schedule';
import { useChangeFlow } from '@apps/runway/forms/useChangeFlow';
import type { BillSealed } from '@apps/runway/types';
import { INITIAL_FROM_WHEN } from '@apps/runway/utils/fromWhen';

interface PauseBillSheetProps {
  itemId: string;
  payload: BillSealed;
  /** A payment already marked paid, which a pause can't reach. */
  paidDueOn: number | null;
  onClose: () => void;
  onCancel: () => void;
}

type Length = 'next' | 'few' | 'until';

const FEW = '3';

/** Pausing a bill asks only how long: it costs nothing through a day, then comes back. */
function PauseBillSheet({
  itemId,
  payload,
  paidDueOn,
  onClose,
  onCancel,
}: PauseBillSheetProps) {
  const today = todayAsUtcDate();
  const lastPickable = addUtcDays(today, MAX_CHANGE_DAYS_AHEAD);
  const dues = occurrences(
    payload.timing.schedule,
    payload.ending,
    today,
    lastPickable,
  ).filter((on) => paidDueOn === null || on > paidDueOn);
  const [length, setLength] = useState<Length>(
    dues.length > 0 ? 'next' : 'until',
  );
  const [count, setCount] = useState(FEW);
  const [date, setDate] = useState('');
  const toUntil = (next: Length, typedCount: string, typedDate: string) => {
    if (next === 'until') return typedDate;
    const nth = next === 'next' ? 1 : Number.parseInt(typedCount, 10);
    const on = dues[nth - 1];
    return on === undefined ? '' : toDateInputValue(on);
  };
  const getFrom = (next: Length, typedCount: string, typedDate: string) => ({
    ...INITIAL_FROM_WHEN,
    choice: 'stretch' as const,
    stretch: 'until' as const,
    until: toUntil(next, typedCount, typedDate),
  });
  const [startFrom] = useState(() => getFrom(length, FEW, ''));
  const flow = useChangeFlow({
    itemId,
    kind: 'bill',
    current: payload,
    candidate: { ...payload, amount: { lowCents: 0, highCents: 0 } },
    onDone: onClose,
    initialFrom: startFrom,
  });
  const pick = (next: Length, typedCount: string, typedDate: string) => {
    setLength(next);
    setCount(typedCount);
    setDate(typedDate);
    flow.setFrom(getFrom(next, typedCount, typedDate));
  };
  const requestClose = useDiscardGuard({
    isDirty: flow.note.trim() !== '',
    onClose: onCancel,
    isBusy: flow.isSaving,
    title: FORM_FLOW_WORDS.discardChange,
  });
  const blocker = flow.getBlocker(null);
  const options: { value: Length; label: string }[] = [
    ...(dues.length > 0
      ? [
          { value: 'next' as const, label: WORDS.next },
          { value: 'few' as const, label: WORDS.few },
        ]
      : []),
    { value: 'until', label: WORDS.until },
  ];

  return (
    <FormSheet
      isOpen
      onClose={requestClose}
      title={WORDS.title(payload.name)}
      actions={<ValuesEyeButton />}
    >
      <ChangeSteps
        isReason={flow.step !== 'form'}
        reason={<ChangeReason flow={flow} onClose={requestClose} isTitled />}
      >
        <div className='space-y-4'>
          <PillGroup
            label={WORDS.heading}
            options={options}
            value={length}
            onChange={(next) => pick(next, count, date)}
          />
          {length === 'few' && (
            <Input
              type='number'
              inputMode='numeric'
              min={1}
              variant='outline'
              aria-label={WORDS.countLabel}
              value={count}
              onChange={(event) => pick(length, event.target.value, date)}
            />
          )}
          {length === 'until' && (
            <DateInput
              variant='outline'
              aria-label={WORDS.dateLabel}
              min={toDateInputValue(today)}
              max={toDateInputValue(lastPickable)}
              value={date}
              onChange={(event) => pick(length, count, event.target.value)}
            />
          )}
          {flow.span?.kind === 'version' &&
            flow.span.effectiveUntil !== null && (
              <p className='text-muted-foreground text-sm text-pretty'>
                {WORDS.through(
                  formatDateOrdinalUTC(
                    addUtcDays(flow.span.effectiveUntil, -1),
                  ),
                )}
              </p>
            )}
          <ModalFooterActions
            note={
              flow.error ??
              (blocker !== null && length === 'few' ? WORDS.badCount : blocker)
            }
            cancelAction={
              <Button type='button' variant='secondary' onClick={requestClose}>
                Cancel
              </Button>
            }
            rightActions={
              <Button
                type='button'
                disabled={blocker !== null}
                onClick={() => flow.setStep('reason')}
              >
                {CHANGE_WORDS.review}
              </Button>
            }
          />
        </div>
      </ChangeSteps>
    </FormSheet>
  );
}

export default PauseBillSheet;
