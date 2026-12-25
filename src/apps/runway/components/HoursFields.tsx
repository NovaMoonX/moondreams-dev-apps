import type { ReactNode } from 'react';

import { Input, Label } from '@moondreamsdev/dreamer-ui/components';
import { Check } from 'lucide-react';

import InlineNotice from '@/components/InlineNotice';
import MoneyInput from '@/components/MoneyInput';
import { PillGroup } from '@/components/PillGroup';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import type { PayOften } from '@apps/runway/engine/hourlyPay';
import type { MoneyRange } from '@apps/runway/types';
import type { HoursDraft } from '@apps/runway/utils/hoursDraft';
import { formatCentsShort } from '@/utils/moneyUtils';

interface HoursFieldsProps {
  often: PayOften | null;
  onOftenChange: (often: PayOften) => void;
  value: HoursDraft;
  onChange: (patch: Partial<HoursDraft>) => void;
  /** The paycheck these hours give; null until every field is filled. */
  range: MoneyRange | null;
  /** Sits at the end of the result, for a sheet with no eye on its title line. */
  resultAction?: ReactNode;
}

/** How often, the rate, the fewest and most hours and what reaches the bank, with the paycheck they give. */
function HoursFields({
  often,
  onOftenChange,
  value,
  onChange,
  range,
  resultAction,
}: HoursFieldsProps) {
  return (
    <div className='space-y-4'>
      <div className='space-y-2'>
        <Label>{SETUP_FLOW_WORDS.howPaid}</Label>
        <PillGroup
          label={SETUP_FLOW_WORDS.howPaid}
          value={often}
          onChange={onOftenChange}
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
          value={value.rate}
          onChange={(rate) => onChange({ rate })}
          ariaLabel={SETUP_FLOW_WORDS.rate}
        />
      </div>
      <div className='grid grid-cols-1 gap-2 min-[360px]:grid-cols-2'>
        {(
          [
            { id: 'low', label: SETUP_FLOW_WORDS.fewest },
            { id: 'high', label: SETUP_FLOW_WORDS.most },
          ] as const
        ).map((field) => (
          <div key={field.id} className='flex flex-col justify-end gap-1'>
            <Label>{field.label}</Label>
            <Input
              aria-label={field.label}
              inputMode='decimal'
              value={value[field.id]}
              onChange={(event) => onChange({ [field.id]: event.target.value })}
            />
          </div>
        ))}
      </div>
      <div className='space-y-2'>
        <Label>{SETUP_FLOW_WORDS.reaches}</Label>
        <PillGroup
          label={SETUP_FLOW_WORDS.reaches}
          value={value.keep}
          onChange={(keep) => onChange({ keep })}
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
                {range.lowCents === range.highCents
                  ? SETUP_FLOW_WORDS.hoursResultOne(
                      formatCentsShort(range.lowCents),
                    )
                  : SETUP_FLOW_WORDS.hoursResult(
                      formatCentsShort(range.lowCents),
                      formatCentsShort(range.highCents),
                    )}
              </MaskedText>
            </span>
            {resultAction}
          </span>
        </InlineNotice>
      )}
      <p className='text-muted-foreground text-sm'>
        {SETUP_FLOW_WORDS.hoursNote}
      </p>
    </div>
  );
}

export default HoursFields;
