import { useState } from 'react';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';

import DateInput from '@/components/DateInput';
import { PillGroup } from '@/components/PillGroup';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import SetupPage from '@apps/runway/screens/start/SetupPage';
import {
  setPayName,
  setSchedule,
  type SetupAnswers,
} from '@apps/runway/utils/setupAnswers';
import { toPaySchedule } from '@apps/runway/utils/setupPlan';
import { fromDateInputValue, toDateInputValue } from '@/utils/dateInputUtils';

type Often = Parameters<typeof toPaySchedule>[0];

const readOften = (answers: SetupAnswers): Often | null => {
  const kind = answers.schedule?.kind;
  return kind === 'weekly' ||
    kind === 'everyOtherWeek' ||
    kind === 'twiceMonthly' ||
    kind === 'monthly'
    ? kind
    : null;
};

interface PaydayPageProps {
  answers: SetupAnswers;
  onChange: (next: SetupAnswers) => void;
  onNext: () => void;
}

function PaydayPage({ answers, onChange, onNext }: PaydayPageProps) {
  const [date, setDate] = useState(() => {
    const anchor = answers.schedule?.anchor ?? null;
    return anchor === null ? '' : toDateInputValue(anchor);
  });
  const [often, setOften] = useState(() => readOften(answers));
  const today = todayAsUtcDate();
  const nextOn = date === '' ? null : (fromDateInputValue(date) ?? null);
  const isPast = nextOn !== null && nextOn < today;

  const save = (nextDate: string, nextOften: Often | null) => {
    const picked = nextDate === '' ? null : fromDateInputValue(nextDate);
    onChange(
      setSchedule(
        answers,
        picked && picked >= today && nextOften
          ? toPaySchedule(nextOften, picked)
          : null,
      ),
    );
  };
  const getBlocker = () => {
    if (nextOn === null || isPast) return SETUP_FLOW_WORDS.needDate;
    return often === null ? SETUP_FLOW_WORDS.needOften : null;
  };
  const blocker = getBlocker();

  return (
    <SetupPage
      title={SETUP_FLOW_WORDS.paydayTitle}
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
      <div className='space-y-1'>
        <Label>{SETUP_FLOW_WORDS.paydayLabel}</Label>
        <DateInput
          aria-label={SETUP_FLOW_WORDS.paydayLabel}
          min={toDateInputValue(today)}
          value={date}
          onChange={(event) => {
            setDate(event.target.value);
            save(event.target.value, often);
          }}
        />
      </div>
      <div className='space-y-2'>
        <Label>{SETUP_FLOW_WORDS.howOften}</Label>
        <PillGroup<Often>
          label={SETUP_FLOW_WORDS.howOften}
          value={often}
          options={[
            { value: 'weekly', label: SETUP_FLOW_WORDS.everyWeek },
            { value: 'everyOtherWeek', label: SETUP_FLOW_WORDS.everyOther },
            { value: 'twiceMonthly', label: SETUP_FLOW_WORDS.twiceMonth },
            { value: 'monthly', label: SETUP_FLOW_WORDS.onceMonth },
          ]}
          onChange={(value) => {
            setOften(value);
            save(date, value);
          }}
        />
      </div>
      <div className='space-y-1'>
        <Label>{SETUP_FLOW_WORDS.whoPays}</Label>
        <Input
          aria-label={SETUP_FLOW_WORDS.whoPays}
          maxLength={60}
          value={answers.payName}
          onChange={(event) =>
            onChange(setPayName(answers, event.target.value))
          }
        />
      </div>
    </SetupPage>
  );
}

export default PaydayPage;
