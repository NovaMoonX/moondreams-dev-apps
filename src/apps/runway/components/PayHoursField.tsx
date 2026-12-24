import type { ReactNode } from 'react';

import { Input, Label } from '@moondreamsdev/dreamer-ui/components';

import { PillGroup } from '@/components/PillGroup';
import { useLocalStorageState } from '@/hooks/useLocalStorageState';
import {
  centsToInputValue,
  formatCents,
  formatCentsShort,
} from '@/utils/moneyUtils';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { PAY_HOURS_WORDS } from '@apps/runway/constants';
import { getPayFromHours, type PayHours } from '@apps/runway/utils/payHours';

type Entry = 'hours' | 'amount';

const STORAGE_KEY = 'runway-pay-entry';

const parseEntry = (stored: unknown): Entry | null =>
  stored === 'hours' || stored === 'amount' ? stored : null;

interface PayHoursFieldProps {
  /** Null for a pay not entered by the hour, or one whose amount is the bank's: only the amount shows. */
  pay: PayHours | null;
  hours: string;
  onHours: (hours: string, amount: string) => void;
  isDisabled?: boolean;
  /** The amount below was saved earlier and the hours behind it were not. */
  isAmountSaved?: boolean;
  /** Told whether the hours lead, so the amount does not take focus. */
  children: (isByHours: boolean) => ReactNode;
}

function PayHoursField({
  pay,
  hours,
  onHours,
  isDisabled = false,
  isAmountSaved = false,
  children,
}: PayHoursFieldProps) {
  const [entry, setEntry] = useLocalStorageState<Entry>(
    STORAGE_KEY,
    'hours',
    parseEntry,
  );
  if (pay === null) return <>{children(false)}</>;
  const isByHours = entry === 'hours';
  const cents = getPayFromHours(hours, pay);
  const label = PAY_HOURS_WORDS.field[pay.often];

  return (
    <div className='space-y-3'>
      <div className='flex justify-center'>
        <PillGroup
          label={PAY_HOURS_WORDS.choice}
          options={[
            { value: 'hours', label: PAY_HOURS_WORDS.hours },
            { value: 'amount', label: PAY_HOURS_WORDS.amount },
          ]}
          value={entry}
          onChange={setEntry}
        />
      </div>
      {isByHours && (
        <div className='space-y-1'>
          <Label>{label}</Label>
          <Input
            aria-label={label}
            inputMode='decimal'
            value={hours}
            disabled={isDisabled}
            onChange={(event) => {
              const text = event.target.value;
              const filled = getPayFromHours(text, pay);
              onHours(text, filled === null ? '' : centsToInputValue(filled));
            }}
          />
          {isAmountSaved && hours === '' && (
            <p className='text-muted-foreground text-sm'>
              {PAY_HOURS_WORDS.notKept}
            </p>
          )}
          {cents !== null && (
            <p className='text-muted-foreground text-sm'>
              <MaskedText>
                {PAY_HOURS_WORDS.worked(
                  Number(hours),
                  formatCents(pay.hourly.rateCents),
                  formatCentsShort(cents),
                  pay.hourly.keepPercent < 100,
                )}
              </MaskedText>
            </p>
          )}
        </div>
      )}
      {children(isByHours)}
    </div>
  );
}

export default PayHoursField;
