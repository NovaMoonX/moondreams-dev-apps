import { useState } from 'react';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';
import { Check } from 'lucide-react';

import FormSheet from '@/components/FormSheet';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import MoneyInput from '@/components/MoneyInput';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { PillGroup } from '@/components/PillGroup';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import { toRange, type SetupHours } from '@apps/runway/utils/setupAnswers';
import {
  centsToInputValue,
  formatCentsShort,
  parseMoneyToCents,
} from '@/utils/moneyUtils';

const MAX_HOURS = 168;

const readHours = (text: string) => {
  const value = Number(text);
  return text.trim() !== '' && value > 0 && value <= MAX_HOURS ? value : null;
};

interface HoursSheetProps {
  initial: SetupHours | null;
  onClose: () => void;
  onUse: (hours: SetupHours) => void;
}

function HoursSheet({ initial, onClose, onUse }: HoursSheetProps) {
  // Hours saved for one paycheck are not a week's, so those two start empty.
  const weekly = initial?.often ? initial : null;
  const [often, setOften] = useState(initial?.often ?? null);
  const [rate, setRate] = useState(
    centsToInputValue(initial?.rateCents ?? null),
  );
  const [low, setLow] = useState(weekly ? String(weekly.lowHours) : '');
  const [high, setHigh] = useState(weekly ? String(weekly.highHours) : '');
  const [keep, setKeep] = useState(String(initial?.keepPercent ?? 85));

  const rateCents = parseMoneyToCents(rate);
  const lowHours = readHours(low);
  const highHours = readHours(high);
  const hours =
    often !== null &&
    rateCents !== null &&
    rateCents > 0 &&
    lowHours !== null &&
    highHours !== null &&
    highHours >= lowHours
      ? { often, rateCents, lowHours, highHours, keepPercent: Number(keep) }
      : null;
  const range = hours ? toRange(hours) : null;

  const isDirty =
    rate !== centsToInputValue(initial?.rateCents ?? null) ||
    often !== (initial?.often ?? null) ||
    low !== (weekly ? String(weekly.lowHours) : '') ||
    high !== (weekly ? String(weekly.highHours) : '') ||
    keep !== String(initial?.keepPercent ?? 85);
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
        <div className='space-y-2'>
          <Label>{SETUP_FLOW_WORDS.howPaid}</Label>
          <PillGroup
            label={SETUP_FLOW_WORDS.howPaid}
            value={often}
            onChange={setOften}
            options={[
              { value: 'weekly', label: SETUP_FLOW_WORDS.everyWeek },
              { value: 'everyOtherWeek', label: SETUP_FLOW_WORDS.everyOther },
              { value: 'twiceMonthly', label: SETUP_FLOW_WORDS.twiceMonth },
              { value: 'monthly', label: SETUP_FLOW_WORDS.onceMonth },
            ]}
          />
        </div>
        <div className='space-y-1'>
          <Label>{SETUP_FLOW_WORDS.rate}</Label>
          <MoneyInput
            value={rate}
            onChange={setRate}
            ariaLabel={SETUP_FLOW_WORDS.rate}
          />
        </div>
        <div className='grid grid-cols-2 gap-2'>
          {[
            {
              id: 'low',
              label: SETUP_FLOW_WORDS.fewest,
              value: low,
              set: setLow,
            },
            {
              id: 'high',
              label: SETUP_FLOW_WORDS.most,
              value: high,
              set: setHigh,
            },
          ].map((field) => (
            <div key={field.id} className='flex flex-col justify-end gap-1'>
              <Label>{field.label}</Label>
              <Input
                aria-label={field.label}
                inputMode='decimal'
                value={field.value}
                onChange={(event) => field.set(event.target.value)}
              />
            </div>
          ))}
        </div>
        <div className='space-y-2'>
          <Label>{SETUP_FLOW_WORDS.reaches}</Label>
          <PillGroup
            label={SETUP_FLOW_WORDS.reaches}
            value={keep}
            onChange={setKeep}
            options={[
              { value: '100', label: SETUP_FLOW_WORDS.keepAll },
              { value: '85', label: SETUP_FLOW_WORDS.keep85 },
              { value: '80', label: SETUP_FLOW_WORDS.keep80 },
            ]}
          />
        </div>
        {range && (
          <InlineNotice tone='success' icon={Check}>
            <span className='flex items-center justify-between gap-2'>
              <span className='min-w-0'>
                <MaskedText>
                  {SETUP_FLOW_WORDS.hoursResult(
                    formatCentsShort(range.lowCents),
                    formatCentsShort(range.highCents),
                  )}
                </MaskedText>
              </span>
              <ValuesEyeButton />
            </span>
          </InlineNotice>
        )}
        <p className='text-muted-foreground text-sm'>
          {SETUP_FLOW_WORDS.hoursNote}
        </p>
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
