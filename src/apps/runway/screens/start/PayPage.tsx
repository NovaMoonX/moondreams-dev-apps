import { useState } from 'react';

import { Button, Label } from '@moondreamsdev/dreamer-ui/components';
import { Clock } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import AmountHero from '@/components/AmountHero';
import AppSelect from '@/components/AppSelect';
import { PillGroup } from '@/components/PillGroup';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import HoursSheet from '@apps/runway/screens/start/HoursSheet';
import SetupPage from '@apps/runway/screens/start/SetupPage';
import {
  setHours,
  setPay,
  setSchedule,
  toRange,
  type SetupAnswers,
} from '@apps/runway/utils/setupAnswers';
import { toMonthlySchedule } from '@apps/runway/utils/setupPlan';
import { canFocusFieldOnOpen } from '@/utils/focusUtils';
import { centsToInputValue, parseMoneyToCents } from '@/utils/moneyUtils';

const DAYS = Array.from({ length: 30 }, (_, index) => index + 2).filter(
  (day) => day !== 15 && day !== 31,
);

const toInput = (cents: number | undefined) =>
  cents ? centsToInputValue(cents) : '';

interface PayPageProps {
  answers: SetupAnswers;
  onChange: (next: SetupAnswers) => void;
  onNext: () => void;
}

function PayPage({ answers, onChange, onNext }: PayPageProps) {
  const kind = answers.payKind ?? 'steady';
  const isRange = kind === 'varies';
  const isMonthly = kind === 'monthly';
  const [low, setLow] = useState(toInput(answers.pay?.lowCents));
  const [high, setHigh] = useState(toInput(answers.pay?.highCents));
  const [isHoursOpen, setIsHoursOpen] = useState(false);
  const day =
    answers.schedule?.kind === 'monthly'
      ? (answers.schedule.monthDays[0] ?? null)
      : null;
  const [isOtherDay, setIsOtherDay] = useState(
    day !== null && ![1, 15, 31].includes(day),
  );

  const save = (nextLow: string, nextHigh: string) => {
    const lowCents = parseMoneyToCents(nextLow);
    const highCents = isRange ? parseMoneyToCents(nextHigh) : lowCents;
    onChange(
      setPay(
        answers,
        lowCents === null || lowCents <= 0
          ? null
          : // Zero until the high end is typed, so a range is never saved as one amount.
            { lowCents, highCents: highCents ?? 0 },
      ),
    );
  };
  const lowCents = parseMoneyToCents(low) ?? 0;
  const highCents = parseMoneyToCents(high) ?? 0;
  const getBlocker = () => {
    if (lowCents <= 0 || (isRange && highCents <= 0))
      return SETUP_FLOW_WORDS.needPay;
    if (isRange && highCents < lowCents) return SETUP_FLOW_WORDS.needHigh;
    if (isMonthly && day === null) return SETUP_FLOW_WORDS.needDay;
    return null;
  };
  const blocker = getBlocker();
  const pickDay = (next: number) =>
    onChange(setSchedule(answers, toMonthlySchedule(next, todayAsUtcDate())));
  const title = {
    steady: SETUP_FLOW_WORDS.steadyTitle,
    varies: SETUP_FLOW_WORDS.variesTitle,
    monthly: SETUP_FLOW_WORDS.monthlyTitle,
  }[kind];

  return (
    <SetupPage
      title={title}
      footer={
        <>
          {blocker && (
            <p className='text-muted-foreground text-center text-sm'>
              {blocker}
            </p>
          )}
          <Button
            type='button'
            size='lg'
            disabled={blocker !== null}
            onClick={onNext}
          >
            {SETUP_FLOW_WORDS.next}
          </Button>
        </>
      }
    >
      {!isMonthly && (
        <p className='text-muted-foreground -mt-2 text-sm'>
          {SETUP_FLOW_WORDS.takeHome}
        </p>
      )}
      <div
        onKeyDown={(event) => {
          if (event.key === 'Enter' && blocker === null) onNext();
        }}
      >
        <AmountHero
          focusOnOpen={canFocusFieldOnOpen() && low === ''}
          label={
            {
              steady: SETUP_FLOW_WORDS.steadyLabel,
              varies: SETUP_FLOW_WORDS.variesLabel,
              monthly: SETUP_FLOW_WORDS.monthlyLabel,
            }[kind]
          }
          value={low}
          onChange={(value) => {
            setLow(value);
            save(value, high);
          }}
          isRange={isRange}
          highValue={high}
          onHighChange={(value) => {
            setHigh(value);
            save(low, value);
          }}
          rangeLabels={{
            low: SETUP_FLOW_WORDS.lowLabel,
            high: SETUP_FLOW_WORDS.highLabel,
          }}
        />
      </div>
      {isRange && (
        <>
          <ActionGroup isRoomy>
            <ActionRow
              isGrouped
              isRoomy
              hasChevron
              icon={<Clock />}
              label={SETUP_FLOW_WORDS.unsure}
              subtitle={SETUP_FLOW_WORDS.unsureSub}
              onClick={() => setIsHoursOpen(true)}
            />
          </ActionGroup>
          <p className='text-muted-foreground text-sm'>
            {SETUP_FLOW_WORDS.variesNote}
          </p>
        </>
      )}
      {isMonthly && (
        <div className='space-y-3 text-center [&_[data-pill]]:max-[359px]:px-2 [&_[role=group]]:justify-center'>
          <Label className='block'>{SETUP_FLOW_WORDS.whichDay}</Label>
          <PillGroup
            label={SETUP_FLOW_WORDS.whichDay}
            value={isOtherDay ? 'other' : day === null ? null : String(day)}
            options={[
              { value: '31', label: SETUP_FLOW_WORDS.lastDay },
              { value: '1', label: SETUP_FLOW_WORDS.firstDay },
              { value: '15', label: SETUP_FLOW_WORDS.fifteenth },
              { value: 'other', label: SETUP_FLOW_WORDS.other },
            ]}
            onChange={(value) => {
              setIsOtherDay(value === 'other');
              if (value !== 'other') pickDay(Number(value));
            }}
          />
          {isOtherDay && (
            <div className='space-y-1'>
              <Label>{SETUP_FLOW_WORDS.dayOfMonth}</Label>
              <AppSelect
                value={
                  day === null || [1, 15, 31].includes(day) ? '' : String(day)
                }
                options={DAYS.map((value) => ({
                  value: String(value),
                  text: String(value),
                }))}
                onChange={(value) => pickDay(Number(value))}
              />
            </div>
          )}
        </div>
      )}
      {isHoursOpen && (
        <HoursSheet
          initial={answers.hours}
          onClose={() => setIsHoursOpen(false)}
          onUse={(hours) => {
            const range = toRange(hours);
            setLow(toInput(range.lowCents));
            setHigh(toInput(range.highCents));
            onChange(setHours(answers, hours));
            setIsHoursOpen(false);
          }}
        />
      )}
    </SetupPage>
  );
}

export default PayPage;
