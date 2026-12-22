import { useState } from 'react';

import { Button, Label } from '@moondreamsdev/dreamer-ui/components';

import AmountHero from '@/components/AmountHero';
import AppSelect from '@/components/AppSelect';
import { PillGroup } from '@/components/PillGroup';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import SetupPage from '@apps/runway/screens/start/SetupPage';
import {
  isPickReady,
  toNameKey,
  updatePick,
  type SetupAnswers,
  type SetupPick,
} from '@apps/runway/utils/setupAnswers';
import { toBillDueOn } from '@apps/runway/utils/setupPlan';
import { canFocusFieldOnOpen } from '@/utils/focusUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { centsToInputValue, parseMoneyToCents } from '@/utils/moneyUtils';

/** The word for a carried rhythm that is neither each paycheck nor each month; null when there is none. */
const readRhythm = (answers: SetupAnswers, pick: SetupPick) => {
  const words = SETUP_FLOW_WORDS.eachRhythm;
  if (pick.kind === 'bill') {
    const schedule = answers.carried.bills.find(
      ({ id }) => id === pick.carriedId,
    )?.value.timing.schedule;
    if (schedule?.kind === 'weekly') return words.weekly;
    if (schedule?.kind === 'everyOtherWeek') return words.every2Weeks;
    if (schedule?.kind === 'twiceMonthly') return words.twiceMonthly;
    return schedule?.intervalMonths === 12 ? words.yearly : null;
  }
  if (pick.per !== null) return null;
  const cadence = [...answers.carried.envelopes, ...answers.carried.goals].find(
    ({ id }) => id === pick.carriedId,
  )?.value.funding.cadence;
  return cadence?.kind === 'calendar' && cadence.period !== 'monthly'
    ? words[cadence.period]
    : null;
};

const PILL_DAYS = [1, 15];
const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);

interface AmountPageProps {
  answers: SetupAnswers;
  pick: SetupPick;
  at: number;
  total: number;
  isCounted: boolean;
  onChange: (next: SetupAnswers) => void;
  /** Moves on; given the answers to move on with when this page just changed them. */
  onNext: (next?: SetupAnswers) => void;
}

function AmountPage({
  answers,
  pick,
  at,
  total,
  isCounted,
  onChange,
  onNext,
}: AmountPageProps) {
  const [text, setText] = useState(
    pick.cents === null ? '' : centsToInputValue(pick.cents),
  );
  const day =
    pick.dueDay ??
    (pick.dueOn === null ? null : new Date(pick.dueOn).getUTCDate());
  const [isOtherDay, setIsOtherDay] = useState(
    day !== null && !PILL_DAYS.includes(day),
  );
  const carriedSchedule = answers.carried.bills.find(
    ({ id }) => id === pick.carriedId,
  )?.value.timing.schedule;
  // A carried bill that isn't monthly keeps its own rhythm, which a day of the month can't say.
  const asksDue =
    pick.kind === 'bill' &&
    (carriedSchedule === undefined || carriedSchedule.kind === 'monthly');

  const getBlocker = () => {
    if (pick.cents === null || pick.cents <= 0)
      return SETUP_FLOW_WORDS.needAmount;
    return isPickReady(pick) ? null : SETUP_FLOW_WORDS.needDue;
  };
  const blocker = getBlocker();
  const getTitle = () => {
    if (pick.kind !== 'bill') return SETUP_FLOW_WORDS.envelopeTitle(pick.name);
    if (!asksDue) return SETUP_FLOW_WORDS.amountTitle(pick.name);
    return toNameKey(pick.name) === 'debt'
      ? SETUP_FLOW_WORDS.debtTitle(pick.name.toLowerCase())
      : SETUP_FLOW_WORDS.monthlyBillTitle(pick.name);
  };
  const setDay = (next: number) =>
    onChange(
      updatePick(answers, pick.id, {
        dueOn: toBillDueOn(next, todayAsUtcDate()),
        dueDay: next,
      }),
    );

  return (
    <SetupPage
      title={getTitle()}
      count={
        isCounted && at > 0 ? SETUP_FLOW_WORDS.countOf(at, total) : undefined
      }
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
            onClick={() => onNext()}
          >
            {SETUP_FLOW_WORDS.next}
          </Button>
          <Button
            type='button'
            variant='tertiary'
            className='text-primary! min-h-10 font-medium'
            onClick={() =>
              onNext(updatePick(answers, pick.id, { isSkipped: true }))
            }
          >
            {SETUP_FLOW_WORDS.skip}
          </Button>
        </>
      }
    >
      <div
        role='group'
        aria-label={SETUP_FLOW_WORDS.amountLabel(pick.name)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && blocker === null) onNext();
        }}
      >
        <AmountHero
          focusOnOpen={canFocusFieldOnOpen() && text === ''}
          label={readRhythm(answers, pick) ?? SETUP_FLOW_WORDS.amount}
          value={text}
          onChange={(value) => {
            setText(value);
            const cents = parseMoneyToCents(value);
            onChange(
              updatePick(answers, pick.id, {
                cents: cents !== null && cents > 0 ? cents : null,
              }),
            );
          }}
        />
      </div>
      {asksDue && (
        <div className='space-y-3 text-center [&_[role=group]]:justify-center'>
          <Label className='block'>{SETUP_FLOW_WORDS.dueOn}</Label>
          <PillGroup
            label={SETUP_FLOW_WORDS.dueOn}
            value={isOtherDay ? 'other' : day === null ? null : String(day)}
            options={[
              { value: '1', label: SETUP_FLOW_WORDS.firstDay },
              { value: '15', label: SETUP_FLOW_WORDS.fifteenth },
              { value: 'other', label: SETUP_FLOW_WORDS.otherDay },
            ]}
            onChange={(value) => {
              setIsOtherDay(value === 'other');
              if (value !== 'other') setDay(Number(value));
            }}
          />
          {isOtherDay && (
            <div className='space-y-1'>
              <Label>{SETUP_FLOW_WORDS.dayOfMonth}</Label>
              <AppSelect
                value={
                  day === null || PILL_DAYS.includes(day) ? '' : String(day)
                }
                options={DAYS.filter((value) => !PILL_DAYS.includes(value)).map(
                  (value) => ({ value: String(value), text: String(value) }),
                )}
                onChange={(value) => setDay(Number(value))}
              />
            </div>
          )}
          {pick.dueOn !== null && (
            <p className='text-muted-foreground text-sm'>
              {SETUP_FLOW_WORDS.nextDue(formatDateOrdinalUTC(pick.dueOn))}
            </p>
          )}
        </div>
      )}
      {pick.kind !== 'bill' && (
        <div className='space-y-3 text-center [&_[role=group]]:justify-center'>
          <Label className='block'>{SETUP_FLOW_WORDS.each}</Label>
          <PillGroup
            label={SETUP_FLOW_WORDS.each}
            value={pick.per}
            options={[
              { value: 'pay', label: SETUP_FLOW_WORDS.eachPay },
              { value: 'month', label: SETUP_FLOW_WORDS.eachMonth },
            ]}
            onChange={(per) => onChange(updatePick(answers, pick.id, { per }))}
          />
        </div>
      )}
    </SetupPage>
  );
}

export default AmountPage;
