import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import HoursFields from '@apps/runway/components/HoursFields';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import { toRange, type SetupHours } from '@apps/runway/utils/setupAnswers';
import { readHoursDraft, type HoursDraft } from '@apps/runway/utils/hoursDraft';
import { centsToInputValue } from '@/utils/moneyUtils';

interface HoursSheetProps {
  initial: SetupHours | null;
  onClose: () => void;
  onUse: (hours: SetupHours) => void;
}

function HoursSheet({ initial, onClose, onUse }: HoursSheetProps) {
  // Hours saved for one paycheck are not a week's, so those two start empty.
  const weekly = initial?.often ? initial : null;
  const [often, setOften] = useState(initial?.often ?? null);
  const [start] = useState<HoursDraft>(() => ({
    rate: centsToInputValue(initial?.rateCents ?? null),
    low: weekly ? String(weekly.lowHours) : '',
    high: weekly ? String(weekly.highHours) : '',
    keep: String(initial?.keepPercent ?? 85),
  }));
  const [draft, setDraft] = useState(start);

  const hourly = readHoursDraft(draft);
  const hours =
    often !== null && hourly !== null
      ? {
          often,
          rateCents: hourly.rateCents,
          lowHours: Number(draft.low),
          highHours: Number(draft.high),
          keepPercent: hourly.keepPercent,
        }
      : null;
  const range = hours ? toRange(hours) : null;

  const isDirty =
    often !== (initial?.often ?? null) ||
    JSON.stringify(draft) !== JSON.stringify(start);
  const requestClose = useDiscardGuard({ isDirty, onClose });

  return (
    <FormSheet
      isOpen
      onClose={requestClose}
      title={SETUP_FLOW_WORDS.hoursTitle}
    >
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm'>
          {SETUP_FLOW_WORDS.hoursBody}
        </p>
        <HoursFields
          often={often}
          onOftenChange={setOften}
          value={draft}
          onChange={(patch) =>
            setDraft((current) => ({ ...current, ...patch }))
          }
          range={range}
          resultAction={<ValuesEyeButton />}
        />
      </div>
      <ModalFooterActions
        note={hours ? undefined : SETUP_FLOW_WORDS.hoursMissing}
        rightActions={
          <Button
            type='button'
            disabled={!hours}
            onClick={() => hours && onUse(hours)}
          >
            {SETUP_FLOW_WORDS.useRange}
          </Button>
        }
      />
    </FormSheet>
  );
}

export default HoursSheet;
